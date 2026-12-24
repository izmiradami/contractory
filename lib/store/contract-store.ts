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

// ─── Database row type ────────────────────────────────────────

interface ContractRow {
  id:            string
  address:       string
  chain_id:      number
  name:          string
  type:          string
  abi:           string | null   // JSON stringified
  source_code:   string | null
  verified:      boolean
  is_favorite:   boolean
  tags:          string[]
  deployed_at:   string          // ISO
  deployer:      string
  tx_hash:       string
  status:        string
  metadata:      Record<string, string>
  health:        number
  owner_address: string
}

function rowToContract(row: ContractRow): StoredContract {
  return {
    id:          row.id,
    address:     row.address as `0x${string}`,
    chainId:     row.chain_id,
    name:        row.name,
    type:        row.type as ContractType,
    abi:         row.abi ? JSON.parse(row.abi) : undefined,
    sourceCode:  row.source_code ?? undefined,
    verified:    row.verified,
    isFavorite:  row.is_favorite,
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
        .select('*')
        .eq('owner_address', ownerAddress.toLowerCase())
        .eq('chain_id', chainId)
        .order('deployed_at', { ascending: false })
      if (dbError) throw dbError
      remote = (data ?? []).map(rowToContract)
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
      let query = createClient().from('contracts').select('*').eq('address', address.toLowerCase())
      if (chainId !== undefined) query = query.eq('chain_id', chainId)
      const { data, error } = await query.order('deployed_at', { ascending: false }).limit(1)
      if (error) throw error
      if (data?.[0]) return rowToContract(data[0])
    } catch (err) {
      logger.error('Could not load contract', { error: errorText(err) })
    }
    return localContracts.find(address, chainId)
  },

  /** Save a newly deployed contract. Falls back to this browser and says so. */
  async save(contract: Omit<StoredContract, 'id'>): Promise<SaveResult> {
    try {
      const { error } = await createClient()
        .from('contracts')
        .insert({
          address:       contract.address.toLowerCase(),
          chain_id:      contract.chainId,
          name:          contract.name,
          type:          contract.type,
          abi:           contract.abi ? JSON.stringify(contract.abi) : null,
          source_code:   contract.sourceCode ?? null,
          verified:      contract.verified,
          is_favorite:   contract.isFavorite,
          tags:          contract.tags,
          deployed_at:   contract.deployedAt.toISOString(),
          deployer:      contract.deployer.toLowerCase(),
          tx_hash:       contract.txHash.toLowerCase(),
          status:        contract.status,
          metadata:      contract.metadata,
          health:        contract.health,
          owner_address: contract.deployer.toLowerCase(),
        })
      if (error) throw error
      return 'saved'
    } catch (err) {
      logger.error('Could not save contract', { error: errorText(err), address: contract.address })
      return localContracts.save(contract) ? 'local' : 'failed'
    }
  },

  /** Toggle favorite */
  async toggleFavorite(id: string, isFavorite: boolean): Promise<void> {
    if (id.startsWith('local-')) return localContracts.setFavorite(id, isFavorite)
    const supabase = createClient()
    await supabase
      .from('contracts')
      .update({ is_favorite: isFavorite })
      .eq('id', id)
  },
}
