// Supabase contract persistence
// Replaces DEMO_CONTRACTS with real data after Phase 10

import { createClient } from '@/lib/supabase/client'
import { createLogger } from '@/packages/logger'
import { contractKey, localContracts } from '@/lib/store/local-contracts'
import type { StoredContract, ContractType, ContractStatus } from '@/components/contracts/types'

const logger = createLogger('contract-store')

export type SaveResult = 'saved' | 'local' | 'failed'

function errorText(err: unknown): string {
  return err && typeof err === 'object' && 'message' in err ? String(err.message) : 'unknown error'
}

// source_code is not readable with the public key.
const PUBLIC_COLUMNS =
  'id,address,chain_id,name,type,abi,verified,tags,deployed_at,deployer,tx_hash,status,metadata,health'

// ─── Database row type ────────────────────────────────────────

interface ContractRow {
  id:            string
  address:       string
  chain_id:      number
  name:          string
  type:          string
  abi:           string | null   // JSON stringified
  verified:      boolean
  tags:          string[]
  deployed_at:   string          // ISO
  deployer:      string
  tx_hash:       string
  status:        string
  metadata:      Record<string, string>
  health:        number
}

function rowToContract(row: ContractRow): StoredContract {
  return {
    id:          row.id,
    address:     row.address as `0x${string}`,
    chainId:     row.chain_id,
    name:        row.name,
    type:        row.type as ContractType,
    abi:         row.abi ? JSON.parse(row.abi) : undefined,
    verified:    row.verified,
    isFavorite:  localContracts.isFavorite(row.id),
    tags:        row.tags ?? [],
    deployedAt:  new Date(row.deployed_at),
    deployer:    row.deployer as `0x${string}`,
    txHash:      row.tx_hash as `0x${string}`,
    status:      row.status as ContractStatus,
    metadata:    row.metadata ?? {},
    health:      row.health,
  }
}

// ─── Store API ────────────────────────────────────────────────

export const contractStore = {

  /** Contracts deployed by a wallet on one network, including any saved only in this browser. */
  async getByOwner(ownerAddress: string, chainId: number): Promise<{ contracts: StoredContract[]; error: string | null }> {
    const local = localContracts.list(ownerAddress, chainId)
    let remote: StoredContract[] = []
    let error: string | null = null

    try {
      const { data, error: dbError } = await createClient()
        .from('contracts')
        .select(PUBLIC_COLUMNS)
        .eq('owner_address', ownerAddress.toLowerCase())
        .eq('chain_id', chainId)
        .order('deployed_at', { ascending: false })
      if (dbError) throw dbError
      remote = (data as ContractRow[] ?? []).map(rowToContract)
    } catch (err) {
      logger.error('Could not load contracts', { error: errorText(err) })
      error = 'Saved contracts could not be loaded from the server.'
    }

    const seen      = new Set(remote.map(contractKey))
    const contracts = [...remote, ...local.filter((c) => !seen.has(contractKey(c)))]
      .sort((a, b) => b.deployedAt.getTime() - a.deployedAt.getTime())
    return { contracts, error }
  },

  /** Fetch a single contract. The same address can exist on both networks. */
  async getByAddress(address: string, chainId?: number): Promise<StoredContract | null> {
    try {
      let query = createClient().from('contracts').select(PUBLIC_COLUMNS).eq('address', address.toLowerCase())
      if (chainId !== undefined) query = query.eq('chain_id', chainId)
      const { data, error } = await query.order('deployed_at', { ascending: false }).limit(1)
      if (error) throw error
      if (data?.[0]) return rowToContract(data[0] as ContractRow)
    } catch (err) {
      logger.error('Could not load contract', { error: errorText(err) })
    }
    return localContracts.find(address, chainId)
  },

  /**
   * Record a deployment. The server checks it on-chain before storing it; if that fails
   * the contract is kept in this browser instead.
   */
  async save(contract: Omit<StoredContract, 'id'>): Promise<{ saved: SaveResult; verified: boolean }> {
    try {
      const res = await fetch('/api/contracts', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({
          chainId: contract.chainId, txHash: contract.txHash,
          source: contract.sourceCode, contractName: contract.name,
        }),
      })
      const data = await res.json() as { error?: string; verified?: boolean }
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`)
      return { saved: 'saved', verified: data.verified === true }
    } catch (err) {
      logger.error('Could not save contract', { error: errorText(err), address: contract.address })
      return { saved: localContracts.save(contract) ? 'local' : 'failed', verified: contract.verified }
    }
  },

  /** Favorites are a personal preference, so they stay in this browser. */
  async toggleFavorite(id: string, isFavorite: boolean): Promise<void> {
    localContracts.setFavorite(id, isFavorite)
  },
}
