'use client'

import { useState, useEffect, useCallback } from 'react'
import { useActiveArcNetwork } from '@/hooks/blockchain/use-active-arc-network'
import { getArcClient } from '@/lib/arc/client'

interface NetworkStatus {
  latestBlock:   bigint | null
  gasPrice:      string          // "$0.01 USDC"
  gasPriceGwei:  string          // "20 Gwei"
  finality:      string          // "< 1s"
  rpcStatus:     'healthy' | 'degraded' | 'down'
  networkStatus: 'healthy' | 'degraded' | 'down'
  lastUpdated:   Date | null
  isLoading:     boolean
}


// Format gas price to USDC display
function formatGasUsdc(gasPriceWei: bigint): string {
  // Estimate: 21000 gas * price = tx cost in 18-dec USDC
  const txCostNative = 21_000n * gasPriceWei
  const txCostErc20  = txCostNative / 10n ** 12n   // → 6 dec
  const dollars      = Number(txCostErc20) / 1_000_000
  return `$${dollars < 0.01 ? '<0.01' : dollars.toFixed(4)} USDC`
}

export function useArcNetwork() {
  const { chainId } = useActiveArcNetwork()
  const [status, setStatus] = useState<NetworkStatus>({
    latestBlock:   null,
    gasPrice:      '~$0.01 USDC',
    gasPriceGwei:  '20 Gwei',
    finality:      '< 1s',
    rpcStatus:     'healthy',
    networkStatus: 'healthy',
    lastUpdated:   null,
    isLoading:     true,
  })

  const fetch = useCallback(async () => {
    const client = getArcClient(chainId)
    try {
      const [block, gasPrice] = await Promise.all([
        client.getBlockNumber(),
        client.getGasPrice(),
      ])

      setStatus({
        latestBlock:   block,
        gasPrice:      formatGasUsdc(gasPrice),
        gasPriceGwei:  `${Number(gasPrice / 10n ** 9n)} Gwei`,
        finality:      '< 1s',
        rpcStatus:     'healthy',
        networkStatus: 'healthy',
        lastUpdated:   new Date(),
        isLoading:     false,
      })
    } catch {
      setStatus((prev) => ({
        ...prev,
        rpcStatus:     'down',
        networkStatus: 'degraded',
        isLoading:     false,
        lastUpdated:   new Date(),
      }))
    }
  }, [chainId])

  useEffect(() => {
    setStatus((prev) => ({ ...prev, latestBlock: null, isLoading: true }))
    fetch()
    // Poll every 10 seconds
    const id = setInterval(fetch, 10_000)
    return () => clearInterval(id)
  }, [fetch])

  return status
}
