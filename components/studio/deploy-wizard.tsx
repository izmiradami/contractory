'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useAccount } from 'wagmi'
import { CheckCircle2, Circle, ExternalLink, Loader2, Rocket } from 'lucide-react'
import { useDeploy, type DeployPhase, type PreparedContract } from '@/hooks/features/use-deploy'
import { useArcBalance } from '@/hooks/blockchain/use-arc-balance'
import { useActiveArcNetwork } from '@/hooks/blockchain/use-active-arc-network'
import { CCTP_ENABLED } from '@/lib/arc/cctp'
import { suggestArg } from '@/lib/arc/constructor-args'
import { cn, explorerAddressUrl, explorerTxUrl } from '@/lib/utils'

const STEPS: Array<[DeployPhase, string]> = [
  ['compiling', 'Compile'], ['analyzing', 'Arc analysis'], ['review', 'Review'], ['estimating', 'Gas estimate'],
  ['deploying', 'Sign'], ['confirming', 'Confirm'], ['verifying', 'Verify'], ['saving', 'Save'], ['done', 'Done'],
]

const PRIMARY = 'flex items-center gap-2 rounded-lg bg-accent px-4 py-2.5 text-sm font-medium text-white hover:bg-accent-hover transition-colors disabled:opacity-40 disabled:cursor-not-allowed'
const LINK    = 'inline-flex items-center gap-1 text-xs text-interactive hover:text-interactive-hover transition-colors'

function ReviewForm({ prepared, onDeploy, onCancel }: {
  prepared: PreparedContract
  onDeploy: (values: string[], publishSource: boolean) => void
  onCancel: () => void
}) {
  const { address } = useAccount()
  const { label, isMainnet } = useActiveArcNetwork()
  const [values, setValues] = useState(() => prepared.inputs.map((i) =>
    suggestArg(i, { address, contractName: prepared.contractName, isMainnet })))
  const [publish,  setPublish]  = useState(true)
  const [accepted, setAccepted] = useState(false)

  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); onDeploy(values, publish) }}>
      <p className="text-xs text-text-secondary">
        Deploying <strong className="text-text-primary">{prepared.contractName}</strong> to{' '}
        <strong className={isMainnet ? 'text-status-warning' : 'text-usdc'}>{label}</strong>
      </p>
      {prepared.inputs.map((input, i) => (
        <label key={i} className="block max-w-md space-y-1">
          <span className="text-2xs text-text-tertiary">
            {input.name || `Argument ${i + 1}`} <code className="text-interactive">{input.type}</code>
          </span>
          <input
            type="text"
            value={values[i]}
            onChange={(e) => setValues((prev) => prev.map((v, j) => (j === i ? e.target.value : v)))}
            placeholder={input.type.endsWith(']') ? '["…","…"]' : undefined}
            className="w-full rounded-md border border-border-subtle bg-background-tertiary px-2.5 py-1.5 font-mono text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-accent"
          />
        </label>
      ))}
      <label className="flex max-w-md items-start gap-2 text-2xs text-text-tertiary">
        <input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="mt-0.5" />
        Publish the source (Arc explorer, and Sourcify on mainnet) so others can check it. Anyone will be able to read it.
      </label>
      {isMainnet && (
        <label className="flex max-w-md items-start gap-2 rounded-lg border border-status-warning/20 bg-status-warning/10 px-3 py-2">
          <input type="checkbox" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} className="mt-0.5" />
          <span className="text-2xs text-status-warning">
            Mainnet uses real USDC and deployments cannot be undone. The templates are not audited. I have reviewed the code and the values above.
          </span>
        </label>
      )}
      <div className="flex items-center gap-3">
        <button type="submit" disabled={isMainnet && !accepted} className={PRIMARY}>
          <Rocket size={15} aria-hidden="true" />Deploy to {label}
        </button>
        <button type="button" onClick={onCancel} className="text-xs text-text-tertiary hover:text-text-secondary">Cancel</button>
      </div>
    </form>
  )
}

export function DeployWizard({ source, contractName, score }: { source: string; contractName: string; score: number }) {
  const { phase, prepared, result, error, gasEst, warnings, prepare, deploy, reset } = useDeploy()
  const { isConnected }    = useAccount()
  const { chainId, label, isMainnet } = useActiveArcNetwork()
  const { raw: balance, isLoaded }    = useArcBalance()

  // What gets deployed must be what was reviewed, so an edit sends you back a step.
  useEffect(() => {
    if (phase === 'review' && prepared && prepared.source !== source) reset()
  }, [phase, prepared, source, reset])

  if (phase === 'done' && result) {
    return (
      <div className="space-y-3 p-4">
        <div className="flex items-center gap-2 text-usdc">
          <CheckCircle2 size={16} aria-hidden="true" />
          <p className="text-sm font-medium">Deployed successfully</p>
        </div>
        <div className="space-y-1.5 rounded-lg border border-border-subtle bg-background-secondary p-3 font-mono text-xs">
          <p className="break-all"><span className="text-text-tertiary">Address: </span><span className="text-interactive">{result.address}</span></p>
          <p><span className="text-text-tertiary">Gas paid: </span><span className="text-usdc">{result.gasCost}</span></p>
          <p><span className="text-text-tertiary">Source verified: </span>{result.verified ? 'Yes' : 'No'}</p>
        </div>
        {result.saved !== 'saved' && (
          <p className="text-xs text-status-warning">
            {result.saved === 'local'
              ? 'The server could not save this contract. It is stored in this browser only, so keep the address.'
              : 'This contract could not be saved. Copy the address now.'}
          </p>
        )}
        <div className="flex gap-4">
          <a href={explorerAddressUrl(result.address, result.chainId)} target="_blank" rel="noopener noreferrer" className={LINK}>
            <ExternalLink size={12} aria-hidden="true" />View on explorer
          </a>
          <button onClick={reset} className="ml-auto text-xs text-text-tertiary hover:text-text-secondary">Deploy another</button>
        </div>
      </div>
    )
  }

  const failed  = phase === 'error'
  const current = STEPS.findIndex(([id]) => id === (failed ? error?.phase : phase))

  return (
    <div className="flex items-start gap-6 p-4">
      <ol className="min-w-[110px] space-y-2">
        {STEPS.slice(0, -1).map(([id, text], i) => (
          <li key={id} className="flex items-center gap-2">
            {current > i ? <CheckCircle2 size={14} className="shrink-0 text-usdc" aria-hidden="true" />
              : current === i && !failed ? <Loader2 size={14} className={cn('shrink-0 text-accent', id !== 'review' && 'animate-spin')} aria-hidden="true" />
              : <Circle size={14} className={cn('shrink-0', current === i ? 'text-status-error' : 'text-text-disabled')} aria-hidden="true" />}
            <span className={cn('text-xs', current > i ? 'text-usdc' : current === i ? 'text-text-primary' : 'text-text-disabled')}>{text}</span>
          </li>
        ))}
      </ol>

      <div className="min-w-0 flex-1 space-y-3">
        {gasEst && <p className="text-xs text-text-tertiary">Maximum gas: <span className="font-medium text-usdc">{gasEst}</span></p>}
        {warnings.slice(0, 2).map((w, i) => <p key={i} className="text-2xs text-status-warning">{w}</p>)}

        {error && (
          <div role="alert" className="space-y-1 rounded-lg border border-status-error/20 bg-status-error/10 px-3 py-2">
            <p className="break-words text-xs font-medium text-status-error">{error.message}</p>
            {error.detail && <p className="text-2xs text-status-error">{error.detail}</p>}
            {error.txHash && error.chainId && (
              <a href={explorerTxUrl(error.txHash, error.chainId)} target="_blank" rel="noopener noreferrer" className={LINK}>View transaction</a>
            )}
            {failed && <button onClick={reset} className="block text-2xs text-interactive hover:text-interactive-hover">Start again</button>}
          </div>
        )}

        {phase === 'idle' && (
          <>
            {score < 60 && <p className="text-xs text-status-warning">Score {score}/100. Fix the errors first.</p>}
            {!isConnected && <p className="text-xs text-text-tertiary">Connect your wallet to deploy to {label}.</p>}
            {isConnected && isLoaded && balance === 0n && (
              <p className="text-xs text-status-warning">
                This wallet has no USDC on {label}, which you need for the network fee.
                {CCTP_ENABLED[chainId] && <>{' '}<Link href="/platform/money" className="text-interactive hover:text-interactive-hover">Move USDC to Arc</Link></>}
                {!isMainnet && <>{' '}or get test USDC from the{' '}
                  <a href="https://faucet.circle.com" target="_blank" rel="noopener noreferrer" className="text-interactive hover:text-interactive-hover">Circle faucet</a>.</>}
              </p>
            )}
            <button onClick={() => prepare({ contractName, contractType: 'CUSTOM', source })} disabled={!isConnected || score < 60} className={PRIMARY}>
              <Rocket size={15} aria-hidden="true" />Review deployment
            </button>
          </>
        )}

        {phase === 'review' && prepared && (
          // The key resets values and consent whenever the network changes.
          <ReviewForm key={chainId} prepared={prepared} onCancel={reset} onDeploy={(values, publish) => deploy(prepared, values, chainId, publish)} />
        )}

        {!failed && !['idle', 'review'].includes(phase) && (
          <p role="status" className="animate-pulse text-xs text-text-tertiary">
            {phase === 'deploying' ? 'Approve the request in your wallet…'
              : phase === 'confirming' ? 'Waiting for confirmation…' : 'Working…'}
          </p>
        )}
      </div>
    </div>
  )
}
