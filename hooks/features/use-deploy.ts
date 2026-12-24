'use client'

import { useCallback, useRef, useState } from 'react'
import { useAccount, useConfig }         from 'wagmi'
import { getWalletClient, switchChain }  from 'wagmi/actions'
import {
  BaseError, WaitForTransactionReceiptTimeoutError, encodeAbiParameters, encodeDeployData, type Abi, type AbiParameter,
} from 'viem'
import { getArcClient }  from '@/lib/arc/client'
import { ARC_MAINNET_ID, arcNetworkLabel, getArcChain, type ArcChainId } from '@/lib/arc/networks'
import { getConstructorInputs, parseConstructorArgs } from '@/lib/arc/constructor-args'
import { contractStore, type SaveResult } from '@/lib/store/contract-store'
import { eventBus }      from '@/packages/event-bus'
import { createLogger }  from '@/packages/logger'
import { arcUsdc, analyzeArcCompatibility } from '@/packages/blockchain/providers/arc'
import type { AbiItem, AbiParam, ContractType } from '@/components/contracts/types'

const logger = createLogger('deploy')

export type DeployPhase =
  | 'idle' | 'compiling' | 'analyzing' | 'review' | 'estimating' | 'deploying'
  | 'confirming' | 'verifying' | 'saving' | 'done' | 'error'

export interface PreparedContract {
  contractName:    string
  contractType:    ContractType
  source:          string
  abi:             AbiItem[]
  bytecode:        `0x${string}`
  compilerVersion: string
  inputs:          AbiParam[]
}

export interface DeployResult {
  address:  `0x${string}`
  txHash:   `0x${string}`
  chainId:  ArcChainId
  gasCost:  string
  verified: boolean
  saved:    SaveResult
}

export interface DeployError {
  phase:   DeployPhase
  message: string
  detail?: string
  txHash?: `0x${string}`
  chainId?: ArcChainId
}

const usdc = (native: bigint) => arcUsdc.format(arcUsdc.toErc20(native))

function describe(err: unknown): string {
  if (err instanceof BaseError) return err.shortMessage
  return err instanceof Error ? err.message : 'Deployment failed'
}

async function compileSource(source: string, contractName: string) {
  const res  = await fetch('/api/compile', {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({ source, contractName }),
  })
  const data = await res.json() as {
    abi?: AbiItem[]; bytecode?: `0x${string}`; compilerVersion?: string; warnings?: string[]; errors?: string[]
  }
  if (!res.ok || data.errors?.length) throw new Error(data.errors?.[0] ?? 'Compilation failed')
  if (!data.bytecode || data.bytecode === '0x') {
    throw new Error('Compilation produced empty bytecode. Abstract contracts and interfaces cannot be deployed.')
  }
  return {
    abi: data.abi ?? [], bytecode: data.bytecode,
    compilerVersion: data.compilerVersion ?? 'unknown', warnings: data.warnings ?? [],
  }
}

async function verifySource(body: Record<string, unknown>): Promise<boolean> {
  try {
    const res = await fetch('/api/verify', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    })
    return res.ok && ((await res.json()) as { verified?: boolean }).verified === true
  } catch { return false }
}

/** Two steps: prepare() compiles for review, then deploy() sends the reviewed contract. */
export function useDeploy() {
  const { address } = useAccount()
  const config      = useConfig()

  const [phase,    setPhaseState] = useState<DeployPhase>('idle')
  const [prepared, setPrepared]   = useState<PreparedContract | null>(null)
  const [result,   setResult]     = useState<DeployResult | null>(null)
  const [error,    setError]      = useState<DeployError | null>(null)
  const [gasEst,   setGasEst]     = useState<string | null>(null)
  const [warnings, setWarnings]   = useState<string[]>([])
  const phaseRef = useRef<DeployPhase>('idle')
  const busyRef  = useRef(false)

  const setPhase = useCallback((next: DeployPhase) => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])

  const reset = useCallback(() => {
    if (busyRef.current) return
    setPhase('idle'); setPrepared(null); setResult(null); setError(null); setGasEst(null); setWarnings([])
  }, [setPhase])

  const prepare = useCallback(async (opts: { contractName: string; contractType: ContractType; source: string }) => {
    if (busyRef.current) return
    busyRef.current = true
    setError(null); setResult(null); setGasEst(null); setWarnings([])
    try {
      setPhase('compiling')
      if (!opts.contractName) throw new Error('No deployable contract found in the source.')
      const compiled = await compileSource(opts.source, opts.contractName)
      setWarnings(compiled.warnings)

      setPhase('analyzing')
      const blocking = analyzeArcCompatibility(opts.source).filter((i) => i.severity === 'error')
      if (blocking.length) throw new Error(`Fix before deploying: ${blocking.map((e) => e.description).join(' ')}`)

      setPrepared({ ...opts, ...compiled, inputs: getConstructorInputs(compiled.abi) })
      setPhase('review')
    } catch (err) {
      setError({ phase: phaseRef.current, message: describe(err) })
      setPhase('error')
    } finally { busyRef.current = false }
  }, [setPhase])

  const deploy = useCallback(async (contract: PreparedContract, values: string[], chainId: ArcChainId, publishSource: boolean) => {
    if (busyRef.current) return
    if (!address) {
      setError({ phase: 'review', message: 'Connect your wallet before deploying.' })
      return
    }

    let args: unknown[]
    try { args = parseConstructorArgs(contract.inputs, values) } catch (err) {
      setError({ phase: 'review', message: describe(err) })
      return
    }

    busyRef.current = true
    setError(null)
    let txHash: `0x${string}` | undefined
    const client = getArcClient(chainId)
    const abi    = contract.abi as unknown as Abi

    try {
      setPhase('estimating')
      const data = encodeDeployData({ abi, bytecode: contract.bytecode, args })
      // A failed estimate means the deployment would revert, so stop before any gas is spent.
      const [estimated, gasPrice, balance] = await Promise.all([
        client.estimateGas({ account: address, data }),
        client.getGasPrice(),
        client.getBalance({ address }),
      ])
      const gas     = (estimated * 120n) / 100n
      const maxCost = gas * gasPrice
      setGasEst(usdc(maxCost))
      if (balance < maxCost) {
        throw new Error(`Not enough USDC for gas on ${arcNetworkLabel(chainId)}. Need about ${usdc(maxCost)}, wallet has ${usdc(balance)}.`)
      }

      setPhase('deploying')
      await switchChain(config, { chainId })
      const wallet = await getWalletClient(config, { chainId, account: address })
      // Passing `chain` makes viem refuse to send if the wallet is on any other network.
      txHash = await wallet.deployContract({
        abi, bytecode: contract.bytecode, args, account: address, chain: getArcChain(chainId), gas,
      })
      eventBus.emit('tx.pending', { hash: txHash, chainId })

      setPhase('confirming')
      const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 60_000 })
      eventBus.emit('tx.final', { hash: txHash, chainId, success: receipt.status === 'success' })
      if (receipt.status === 'reverted') throw new Error('Contract creation reverted. No contract was deployed.')
      if (!receipt.contractAddress) throw new Error('Transaction confirmed without a contract address.')
      const deployed = receipt.contractAddress
      logger.audit('Deployed', { contractName: contract.contractName, address: deployed, txHash, chainId })

      setPhase('verifying')
      const constructorArgs = contract.inputs.length
        ? encodeAbiParameters(contract.inputs as readonly AbiParameter[], args as never)
        : '0x'
      const submitted = publishSource && await verifySource({
        chainId, address: deployed, contractName: contract.contractName,
        compilerVersion: contract.compilerVersion, source: contract.source, constructorArgs,
      })

      setPhase('saving')
      const { saved, verified } = await contractStore.save({
        address:    deployed,
        chainId,
        name:       contract.contractName,
        type:       contract.contractType,
        abi:        contract.abi,
        sourceCode: contract.source,
        verified:   submitted,
        isFavorite: false,
        tags:       [chainId === ARC_MAINNET_ID ? 'mainnet' : 'testnet'],
        deployedAt: new Date(),
        deployer:   address,
        txHash,
        status:     'active',
        metadata:   { compilerVersion: contract.compilerVersion, constructorArgs },
        health:     submitted ? 90 : 72,
      })

      setResult({
        address: deployed, txHash, chainId, verified, saved,
        gasCost: usdc(receipt.gasUsed * receipt.effectiveGasPrice),
      })
      setPhase('done')
      eventBus.emit('contract.deployed', {
        name: contract.contractName, address: deployed, chainId, type: contract.contractType,
      })
    } catch (err) {
      const timedOut = err instanceof WaitForTransactionReceiptTimeoutError
      const failed   = phaseRef.current
      setError({
        phase: failed, txHash, chainId,
        message: timedOut ? 'The transaction was sent but is not confirmed yet.' : describe(err),
        detail:  timedOut
          ? 'Check it on the explorer before trying again, or you may deploy and pay twice.'
          : failed === 'estimating' ? 'Nothing was sent and no gas was spent.' : undefined,
      })
      setPhase('error')
      eventBus.emit('tx.failed', { hash: txHash ?? '0x0', chainId, reason: describe(err) })
      logger.error('Deploy failed', { error: describe(err), phase: failed })
    } finally { busyRef.current = false }
  }, [address, config, setPhase])

  return { phase, prepared, result, error, gasEst, warnings, prepare, deploy, reset }
}
