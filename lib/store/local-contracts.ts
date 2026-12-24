// Browser-side safety net: a deployed contract must never disappear because the
// database write failed.

import type { StoredContract } from '@/components/contracts/types'

const KEY = 'contractory.contracts.v1'

function readAll(): StoredContract[] {
  try {
    const rows = JSON.parse(localStorage.getItem(KEY) ?? '[]') as StoredContract[]
    return rows.map((r) => ({ ...r, deployedAt: new Date(r.deployedAt) }))
  } catch { return [] }
}

export const contractKey = (c: Pick<StoredContract, 'chainId' | 'address'>) => `${c.chainId}:${c.address.toLowerCase()}`

export const localContracts = {
  list(owner: string, chainId: number): StoredContract[] {
    return readAll().filter((c) => c.chainId === chainId && c.deployer.toLowerCase() === owner.toLowerCase())
  },
  find(address: string, chainId?: number): StoredContract | null {
    return readAll().find((c) =>
      c.address.toLowerCase() === address.toLowerCase() && (chainId === undefined || c.chainId === chainId)) ?? null
  },
  save(contract: Omit<StoredContract, 'id'>): boolean {
    try {
      const row  = { ...contract, id: `local-${contractKey(contract)}` }
      const rest = readAll().filter((c) => contractKey(c) !== contractKey(contract))
      localStorage.setItem(KEY, JSON.stringify([row, ...rest]))
      return true
    } catch { return false }
  },
  setFavorite(id: string, isFavorite: boolean): void {
    try {
      localStorage.setItem(KEY, JSON.stringify(readAll().map((c) => c.id === id ? { ...c, isFavorite } : c)))
    } catch { /* storage unavailable */ }
  },
}
