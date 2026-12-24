'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useAccount }                        from 'wagmi'
import { useActiveArcNetwork }               from '@/hooks/blockchain/use-active-arc-network'
import { contractStore }                     from '@/lib/store/contract-store'
import type { StoredContract }               from '@/components/contracts/types'

interface UseContractsResult {
  contracts:    StoredContract[]
  isLoading:    boolean
  error:        string | null
  refetch:      () => void
  toggle:       (id: string, fav: boolean) => Promise<void>
}

export function useContracts(): UseContractsResult {
  const { address, isConnected }  = useAccount()
  const { chainId }               = useActiveArcNetwork()
  const [contracts, setContracts] = useState<StoredContract[]>([])
  const [isLoading, setIsLoading] = useState(false)
  const [error,     setError]     = useState<string | null>(null)

  const latest = useRef(0)

  const fetch = useCallback(async () => {
    const request = ++latest.current
    if (!address || !isConnected) {
      setContracts([])
      return
    }

    setIsLoading(true)
    setError(null)

    try {
      const result = await contractStore.getByOwner(address, chainId)
      if (request !== latest.current) return   // network or wallet changed meanwhile
      setContracts(result.contracts)
      setError(result.error)
    } catch (err) {
      if (request !== latest.current) return
      setError(err instanceof Error ? err.message : 'Failed to load contracts')
      setContracts([])
    } finally {
      if (request === latest.current) setIsLoading(false)
    }
  }, [address, isConnected, chainId])

  useEffect(() => { fetch() }, [fetch])

  const toggle = useCallback(async (id: string, fav: boolean) => {
    setContracts((prev) => prev.map((c) => c.id === id ? { ...c, isFavorite: fav } : c))
    try {
      await contractStore.toggleFavorite(id, fav)
    } catch {
      setContracts((prev) => prev.map((c) => c.id === id ? { ...c, isFavorite: !fav } : c))
    }
  }, [])

  return { contracts, isLoading, error, refetch: fetch, toggle }
}