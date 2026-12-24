// Arc network registry: the single source of truth for chain ids, RPCs and explorers.
// Values from https://docs.arc.io/integrate/connect-to-arc

import { defineChain } from 'viem'

export const ARC_MAINNET_ID = 5042
export const ARC_TESTNET_ID = 5042002

export type ArcChainId = typeof ARC_MAINNET_ID | typeof ARC_TESTNET_ID

// The older NEXT_PUBLIC_ARC_RPC_URL is deliberately not read: existing deployments
// set it to the retired testnet host.
const MAINNET_RPC = process.env.NEXT_PUBLIC_ARC_MAINNET_RPC_URL || 'https://rpc.mainnet.arc.io'
const TESTNET_RPC = process.env.NEXT_PUBLIC_ARC_TESTNET_RPC_URL || 'https://rpc.testnet.arc.io'

// Native USDC uses 18 decimals for gas and msg.value. The ERC-20 interface uses 6.
const nativeCurrency = { name: 'USD Coin', symbol: 'USDC', decimals: 18 } as const

export const arcMainnet = defineChain({
  id:             ARC_MAINNET_ID,
  name:           'Arc',
  nativeCurrency,
  rpcUrls:        { default: { http: [MAINNET_RPC] } },
  blockExplorers: { default: { name: 'Arc Explorer', url: 'https://explorer.arc.io' } },
  testnet:        false,
})

export const arcTestnet = defineChain({
  id:             ARC_TESTNET_ID,
  name:           'Arc Testnet',
  nativeCurrency,
  rpcUrls:        { default: { http: [TESTNET_RPC] } },
  blockExplorers: { default: { name: 'Arc Testnet Explorer', url: 'https://explorer.testnet.arc.io' } },
  testnet:        true,
})

/** Testnet comes first so it stays the default until someone chooses mainnet. */
export const ARC_CHAINS = [arcTestnet, arcMainnet] as const

export function isArcChainId(id: number | undefined | null): id is ArcChainId {
  return id === ARC_MAINNET_ID || id === ARC_TESTNET_ID
}

export function getArcChain(id: ArcChainId) {
  return id === ARC_MAINNET_ID ? arcMainnet : arcTestnet
}

export function arcNetworkLabel(id: ArcChainId): string {
  return id === ARC_MAINNET_ID ? 'Arc Mainnet' : 'Arc Testnet'
}

export function arcExplorerUrl(id: ArcChainId, path = ''): string {
  const base = getArcChain(id).blockExplorers.default.url
  return path ? `${base}/${path}` : base
}
