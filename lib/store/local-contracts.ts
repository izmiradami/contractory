// Browser-side safety net: a deployed contract must never disappear because the
// database write failed.

import type { StoredContract } from '@/components/contracts/types'

const KEY       = 'contractory.contracts.v1'
const FAVORITES = 'contractory.favorites.v1'

function readFavorites(): string[] {
  try { return JSON.parse(localStorage.getItem(FAVORITES) ?? '[]') as string[] } catch { return [] }
}

function readAll(): StoredContract[] {
  try {
    const rows = JSON.parse(localStorage.getItem(KEY) ?? '[]') as StoredContract[]
    return rows.map((r) => ({ ...r, isFavorite: readFavorites().includes(r.id), deployedAt: new Date(r.deployedAt) }))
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
  isFavorite(id: string): boolean {
    return readFavorites().includes(id)
  },
  setFavorite(id: string, isFavorite: boolean): void {
    try {
      const rest = readFavorites().filter((f) => f !== id)
      localStorage.setItem(FAVORITES, JSON.stringify(isFavorite ? [...rest, id] : rest))
    } catch { /* storage unavailable */ }
  },
}
