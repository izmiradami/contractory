'use client'

import { useSwitchChain } from 'wagmi'
import { toast }          from 'sonner'
import { useActiveArcNetwork } from '@/hooks/blockchain/use-active-arc-network'
import { ARC_MAINNET_ID, ARC_TESTNET_ID, arcNetworkLabel, type ArcChainId } from '@/lib/arc/networks'
import { cn } from '@/lib/utils'

const OPTIONS: ArcChainId[] = [ARC_TESTNET_ID, ARC_MAINNET_ID]

export function NetworkSwitcher() {
  const { chainId, isWrongWallet }  = useActiveArcNetwork()
  const { switchChain, isPending }  = useSwitchChain()

  return (
    <div role="group" aria-label="Arc network" className="flex items-center rounded-md border border-border-subtle bg-background-tertiary p-0.5">
      {OPTIONS.map((id) => {
        const active = id === chainId
        return (
          <button
            key={id}
            type="button"
            aria-pressed={active}
            disabled={isPending}
            onClick={() => {
              if (active && !isWrongWallet) return
              switchChain({ chainId: id }, {
                onError: () => toast.error(`Could not switch to ${arcNetworkLabel(id)}. Approve the request in your wallet.`),
              })
            }}
            className={cn(
              'rounded px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-60',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent',
              !active && 'text-text-tertiary hover:text-text-secondary',
              active && isWrongWallet && 'bg-status-error/10 text-status-error',
              active && !isWrongWallet && (id === ARC_MAINNET_ID ? 'bg-status-warning/10 text-status-warning' : 'bg-usdc-subtle text-usdc'),
            )}
          >
            {id === ARC_MAINNET_ID ? 'Mainnet' : 'Testnet'}
          </button>
        )
      })}
    </div>
  )
}
