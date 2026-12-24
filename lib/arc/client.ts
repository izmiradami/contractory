import { createPublicClient, http, type PublicClient } from 'viem'
import { getArcChain, type ArcChainId } from './networks'

const clients = new Map<ArcChainId, PublicClient>()

/** Read-only client for one Arc network, created once per network. */
export function getArcClient(chainId: ArcChainId): PublicClient {
  let client = clients.get(chainId)
  if (!client) {
    client = createPublicClient({ chain: getArcChain(chainId), transport: http() }) as PublicClient
    clients.set(chainId, client)
  }
  return client
}
