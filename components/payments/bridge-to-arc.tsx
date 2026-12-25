'use client'

import { useState } from 'react'
import { useAccount } from 'wagmi'
import { CheckCircle2, ExternalLink, Loader2 } from 'lucide-react'
import { formatUsdc, useBridge } from '@/hooks/features/use-bridge'
import { useActiveArcNetwork } from '@/hooks/blockchain/use-active-arc-network'
import { CCTP_ENABLED, CCTP_SOURCES, getCctpSource } from '@/lib/arc/cctp'
import { arcNetworkLabel, type ArcChainId } from '@/lib/arc/networks'
import { explorerTxUrl } from '@/lib/utils'

const PRIMARY = 'flex items-center justify-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const FIELD   = 'w-full rounded-md border border-border-subtle bg-background-tertiary px-3 py-2 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-accent'
const LINK    = 'inline-flex items-center gap-1 text-xs text-interactive hover:text-interactive-hover transition-colors'

const PROGRESS: Record<string, string> = {
  switching: 'Approve the network change in your wallet…',
  approving: 'Step 1 of 2: allow Circle to use this exact amount of USDC…',
  burning:   'Step 2 of 2: confirm the transfer in your wallet…',
  claiming:  'Confirm the delivery in your wallet…',
}

function Line({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-text-tertiary">{label}</span>
      <span className={strong ? 'font-semibold text-usdc' : 'text-text-primary'}>{value}</span>
    </div>
  )
}

export function BridgeToArc() {
  const { chainId } = useActiveArcNetwork()
  const bridge = useBridge()
  // The key drops the chosen source and consent when the Arc network changes.
  return <Panel key={chainId} arcId={chainId} bridge={bridge} />
}

function Panel({ arcId, bridge }: { arcId: ArcChainId; bridge: ReturnType<typeof useBridge> }) {
  const { isConnected } = useAccount()
  const { isMainnet }   = useActiveArcNetwork()
  const { phase, quote, pending, mintTx, error, getQuote, send, claim, reset } = bridge
  const [sourceId, setSourceId] = useState(CCTP_SOURCES[arcId][0].chain.id)
  const [amount,   setAmount]   = useState('')
  const [accepted, setAccepted] = useState(false)

  // A quote made for the other Arc network must not be confirmed here.
  const quoteFits = quote?.arcId === arcId
  const showForm  = phase === 'idle' || phase === 'quoting' || (phase === 'review' && !quoteFits)
  const tracked   = pending ? getCctpSource(pending.arcId, pending.sourceChainId) : null

  return (
    <section aria-label="Move USDC to Arc" className="mb-6 max-w-xl rounded-xl border border-border-subtle bg-background-secondary p-5">
      <h2 className="text-base font-semibold text-text-primary">Move USDC to {arcNetworkLabel(pending?.arcId ?? arcId)}</h2>
      <p className="mb-4 mt-1 text-xs text-text-secondary">
        You need USDC on Arc to pay for deployments. Bring it from another network with Circle&apos;s CCTP.
        It arrives at the same wallet address, and you don&apos;t need any balance on Arc first.
      </p>

      {error && <p role="alert" className="mb-3 break-words rounded-lg border border-status-error/20 bg-status-error/10 px-3 py-2 text-xs text-status-error">{error}</p>}

      {showForm && !CCTP_ENABLED[arcId] && (
        <p className="rounded-lg border border-status-warning/20 bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
          This is being tested on Arc Testnet and is not open for mainnet yet. Switch to Testnet to try it.
        </p>
      )}
      {showForm && CCTP_ENABLED[arcId] && (
        <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setAccepted(false); void getQuote(arcId, sourceId, amount) }}>
          <label className="block space-y-1">
            <span className="text-xs text-text-tertiary">From</span>
            <select value={sourceId} onChange={(e) => setSourceId(Number(e.target.value))} className={FIELD}>
              {CCTP_SOURCES[arcId].map(({ chain }) => <option key={chain.id} value={chain.id}>{chain.name}</option>)}
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs text-text-tertiary">USDC to receive on Arc</span>
            <input type="text" inputMode="decimal" placeholder="5" value={amount} onChange={(e) => setAmount(e.target.value)} className={FIELD} />
          </label>
          {!isConnected && <p className="text-xs text-text-tertiary">Connect your wallet to continue.</p>}
          <button type="submit" disabled={!isConnected || !amount.trim() || phase === 'quoting'} className={PRIMARY}>
            {phase === 'quoting' && <Loader2 size={14} className="animate-spin" aria-hidden="true" />}Check the fee
          </button>
        </form>
      )}

      {phase === 'review' && quote && quoteFits && (
        <div className="space-y-3">
          <div className="space-y-1.5 rounded-lg border border-border-subtle bg-background-tertiary p-3 text-xs">
            <Line label="From" value={getCctpSource(arcId, quote.sourceChainId).chain.name} />
            <Line label="Leaves your wallet" value={`${formatUsdc(quote.total)} USDC`} />
            <Line label="Circle's fee" value={`${formatUsdc(quote.maxFee)} USDC`} />
            <Line label="Arrives on Arc" value={`${formatUsdc(quote.amount)} USDC`} strong />
          </div>
          <p className="text-2xs text-text-tertiary">
            The source network also charges its own fee. Contractory charges nothing.
          </p>
          {isMainnet && (
            <label className="flex items-start gap-2 rounded-lg border border-status-warning/20 bg-status-warning/10 px-3 py-2">
              <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5" />
              <span className="text-2xs text-status-warning">This moves real USDC and cannot be undone. I have checked the amounts above.</span>
            </label>
          )}
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => void send()} disabled={!isConnected || (isMainnet && !accepted)} className={PRIMARY}>Move USDC</button>
            <button type="button" onClick={reset} className="text-xs text-text-tertiary hover:text-text-secondary">Cancel</button>
          </div>
        </div>
      )}

      {PROGRESS[phase] && (
        <p role="status" className="flex items-center gap-2 text-sm text-text-secondary">
          <Loader2 size={14} className="shrink-0 animate-spin text-accent" aria-hidden="true" />{PROGRESS[phase]}
        </p>
      )}

      {pending && tracked && ['delivering', 'undelivered', 'done'].includes(phase) && (
        <div className="space-y-3">
          {phase === 'delivering' && (
            <p role="status" className="flex items-start gap-2 text-sm text-text-secondary">
              <Loader2 size={14} className="mt-1 shrink-0 animate-spin text-accent" aria-hidden="true" />
              <span>
                {pending.amount} USDC is on its way from {tracked.chain.name}. This usually takes under a minute, but can take
                around 20 minutes. You can close this page and come back to it in this browser.
              </span>
            </p>
          )}
          {phase === 'done' && (
            <p className="flex items-center gap-2 text-sm font-medium text-usdc">
              <CheckCircle2 size={16} aria-hidden="true" />{pending.amount} USDC arrived on {arcNetworkLabel(pending.arcId)}
            </p>
          )}
          {phase === 'undelivered' && (
            <>
              <p className="text-sm text-status-warning">
                Circle approved the transfer but could not deliver it. Your USDC is not lost. You can deliver it yourself,
                which needs a little USDC on Arc for the network fee.
              </p>
              <button type="button" onClick={() => void claim()} disabled={!isConnected} className={PRIMARY}>Deliver it now</button>
            </>
          )}
          <div className="flex flex-wrap items-center gap-4">
            <a href={`${tracked.chain.blockExplorers?.default.url}/tx/${pending.burnTx}`} target="_blank" rel="noopener noreferrer" className={LINK}>
              <ExternalLink size={12} aria-hidden="true" />Sent on {tracked.chain.name}
            </a>
            {mintTx && (
              <a href={explorerTxUrl(mintTx, pending.arcId)} target="_blank" rel="noopener noreferrer" className={LINK}>
                <ExternalLink size={12} aria-hidden="true" />Received on Arc
              </a>
            )}
            {phase === 'done' && <button type="button" onClick={reset} className="ml-auto text-xs text-text-tertiary hover:text-text-secondary">Move more</button>}
          </div>
        </div>
      )}
    </section>
  )
}
