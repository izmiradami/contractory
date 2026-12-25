'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useAccount, useConfig } from 'wagmi'
import { getWalletClient, switchChain } from 'wagmi/actions'
import {
  BaseError, createPublicClient, createWalletClient, custom, erc20Abi, formatUnits, isHash,
  type EIP1193Provider, type Chain,
} from 'viem'
import {
  CCTP_ENABLED, CCTP_NETWORKS, burnArgs, fetchQuote, fetchStatus, getCctpSource, messageTransmitterAbi, parseUsdcAmount,
  tokenMessengerAbi, USDC_DECIMALS, type CctpQuote,
} from '@/lib/arc/cctp'
import { getArcClient } from '@/lib/arc/client'
import { getArcChain, isArcChainId, type ArcChainId } from '@/lib/arc/networks'

export type BridgePhase = 'idle' | 'quoting' | 'review' | 'switching' | 'approving' | 'burning' | 'delivering' | 'undelivered' | 'claiming' | 'done'

/** A transfer that has left the source chain. Kept in the browser so a reload can pick it up. */
export interface PendingTransfer {
  arcId:         ArcChainId
  sourceChainId: number
  burnTx:        `0x${string}`
  amount:        string
}

const KEY      = 'contractory:usdc-transfer'
const POLL_MS  = 5_000
const QUOTE_MS = 120_000

function loadPending(): PendingTransfer | null {
  try {
    const p = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PendingTransfer | null
    if (!p || !isArcChainId(p.arcId) || !isHash(p.burnTx) || typeof p.amount !== 'string') return null
    getCctpSource(p.arcId, p.sourceChainId)
    return p
  } catch { return null }
}

function storePending(p: PendingTransfer | null) {
  try { if (p) localStorage.setItem(KEY, JSON.stringify(p)); else localStorage.removeItem(KEY) } catch { /* private mode */ }
}

export const formatUsdc = (v: bigint) => formatUnits(v, USDC_DECIMALS)

function describe(err: unknown): string {
  if (err instanceof BaseError) return err.shortMessage
  return err instanceof Error ? err.message : 'The transfer could not be completed'
}

async function switchTo(wallet: { switchChain(a: { id: number }): Promise<void>; addChain(a: { chain: Chain }): Promise<void> }, chain: Chain) {
  try {
    await wallet.switchChain({ id: chain.id })
  } catch (err) {
    const code = (err as { code?: number })?.code ?? (err as { cause?: { code?: number } })?.cause?.code
    if (code === 4001) throw err
    await wallet.addChain({ chain })
    await wallet.switchChain({ id: chain.id })
  }
}

export function useBridge() {
  const config = useConfig()
  const { address, connector } = useAccount()
  const [phase,   setPhase]   = useState<BridgePhase>('idle')
  const [quote,   setQuote]   = useState<(CctpQuote & { at: number; arcId: ArcChainId; sourceChainId: number }) | null>(null)
  const [pending, setPending] = useState<PendingTransfer | null>(null)
  const [mintTx,  setMintTx]  = useState<`0x${string}` | null>(null)
  const [error,   setError]   = useState<string | null>(null)
  const claimData = useRef<{ message: `0x${string}`; attestation: `0x${string}` } | null>(null)
  const busy      = useRef(false)

  const track = useCallback((p: PendingTransfer) => { storePending(p); setPending(p); setPhase('delivering') }, [])

  useEffect(() => {
    const p = loadPending()
    if (p) track(p)
  }, [track])

  // Wait for Circle to deliver. Runs as long as the page is open and resumes after a reload.
  useEffect(() => {
    if (phase !== 'delivering' || !pending) return
    let stop = false
    let timer: ReturnType<typeof setTimeout>
    const poll = async () => {
      try {
        const s = await fetchStatus(pending.arcId, getCctpSource(pending.arcId, pending.sourceChainId).domain, pending.burnTx)
        if (stop) return
        if (s.state === 'done') { storePending(null); setMintTx(s.mintTx); setPhase('done'); return }
        if (s.state === 'undelivered') { claimData.current = s; setPhase('undelivered'); return }
      } catch { /* network trouble: try again */ }
      if (!stop) timer = setTimeout(poll, POLL_MS)
    }
    void poll()
    return () => { stop = true; clearTimeout(timer) }
  }, [phase, pending])

  const getQuote = useCallback(async (arcId: ArcChainId, sourceChainId: number, amountText: string) => {
    setError(null)
    setPhase('quoting')
    try {
      if (!CCTP_ENABLED[arcId]) throw new Error('Transfers to Arc mainnet are not open yet')
      const q = await fetchQuote(arcId, getCctpSource(arcId, sourceChainId), parseUsdcAmount(amountText))
      setQuote({ ...q, at: Date.now(), arcId, sourceChainId })
      setPhase('review')
    } catch (err) { setError(describe(err)); setPhase('idle') }
  }, [])

  const send = useCallback(async () => {
    if (!quote || !address || !connector || busy.current) return
    busy.current = true
    setError(null)
    const { arcId, sourceChainId } = quote
    let sent = false
    try {
      if (Date.now() - quote.at > QUOTE_MS) {
        await getQuote(arcId, sourceChainId, formatUsdc(quote.amount))
        setError('The fee was out of date, so it has been refreshed. Check it and confirm again.')
        return
      }
      const source    = getCctpSource(arcId, sourceChainId)
      const messenger = CCTP_NETWORKS[arcId].tokenMessenger
      const transport = custom(await connector.getProvider() as EIP1193Provider)
      const wallet    = createWalletClient({ account: address, chain: source.chain, transport })
      // Reads go through the wallet as well, so no extra RPC provider sees the user.
      const reader    = createPublicClient({ chain: source.chain, transport })

      setPhase('switching')
      await switchTo(wallet, source.chain)
      if (await reader.getChainId() !== source.chain.id) throw new Error(`Your wallet is not on ${source.chain.name}`)

      const [code, native, balance, allowance] = await Promise.all([
        reader.getCode({ address }),
        reader.getBalance({ address }),
        reader.readContract({ address: source.usdc, abi: erc20Abi, functionName: 'balanceOf', args: [address] }),
        reader.readContract({ address: source.usdc, abi: erc20Abi, functionName: 'allowance', args: [address, messenger] }),
      ])
      // A contract wallet may not exist at the same address on Arc. EIP-7702 accounts still have their key.
      if (code && code !== '0x' && !code.toLowerCase().startsWith('0xef0100')) {
        throw new Error('This is a smart contract wallet. It may not control the same address on Arc, so the transfer was stopped.')
      }
      if (balance < quote.total) throw new Error(`You need ${formatUsdc(quote.total)} USDC on ${source.chain.name}. You have ${formatUsdc(balance)}.`)
      if (native === 0n) throw new Error(`You need a little ${source.chain.nativeCurrency.symbol} on ${source.chain.name} to pay its network fee.`)

      if (allowance < quote.total) {
        setPhase('approving')
        const hash    = await wallet.writeContract({ address: source.usdc, abi: erc20Abi, functionName: 'approve', args: [messenger, quote.total] })
        const receipt = await reader.waitForTransactionReceipt({ hash })
        if (receipt.status !== 'success') throw new Error('The approval failed. No USDC was moved.')
      }

      setPhase('burning')
      const { request } = await reader.simulateContract({
        account: address, address: messenger, abi: tokenMessengerAbi, functionName: 'depositForBurnWithHook',
        args: burnArgs(quote, address, source.usdc),
      })
      const burnTx = await wallet.writeContract(request)
      const p: PendingTransfer = { arcId, sourceChainId, burnTx, amount: formatUsdc(quote.amount) }
      sent = true
      storePending(p)

      try {
        const receipt = await reader.waitForTransactionReceipt({ hash: burnTx })
        if (receipt.status !== 'success') {
          storePending(null)
          sent = false
          throw new Error('The transfer was rejected by the network. No USDC was moved.')
        }
        // A sped-up transaction gets a new hash.
        p.burnTx = receipt.transactionHash
      } catch (err) { if (!sent) throw err }

      track(p)
      setQuote(null)
      switchChain(config, { chainId: arcId }).catch(() => { /* the switcher in the header still works */ })
    } catch (err) {
      setError(describe(err))
      if (!sent) setPhase('review')
    } finally { busy.current = false }
  }, [quote, address, connector, config, getQuote, track])

  /** Deliver the transfer from the user's own wallet when Circle could not. */
  const claim = useCallback(async () => {
    if (!pending || !claimData.current || busy.current) return
    busy.current = true
    setError(null)
    setPhase('claiming')
    try {
      const { arcId } = pending
      await switchChain(config, { chainId: arcId })
      const wallet = await getWalletClient(config, { chainId: arcId })
      const hash   = await wallet.writeContract({
        chain: getArcChain(arcId), address: CCTP_NETWORKS[arcId].messageTransmitter, abi: messageTransmitterAbi,
        functionName: 'receiveMessage', args: [claimData.current.message, claimData.current.attestation],
      })
      const receipt = await getArcClient(arcId).waitForTransactionReceipt({ hash })
      if (receipt.status !== 'success') throw new Error('Delivery failed. The USDC may already have arrived, so check your balance.')
      storePending(null)
      setMintTx(receipt.transactionHash)
      setPhase('done')
    } catch (err) { setError(describe(err)); setPhase('undelivered') } finally { busy.current = false }
  }, [pending, config])

  const reset = useCallback(() => {
    setPhase('idle'); setQuote(null); setPending(null); setMintTx(null); setError(null); claimData.current = null
  }, [])

  return { phase, quote, pending, mintTx, error, getQuote, send, claim, reset }
}
