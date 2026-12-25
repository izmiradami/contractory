// USDC transfers into Arc with Circle's Cross-Chain Transfer Protocol (CCTP V2).
// USDC is burned on the source chain and Circle's Forwarding Service mints it on Arc,
// so the recipient does not need any USDC on Arc beforehand.
// https://developers.circle.com/cctp/howtos/transfer-usdc-with-forwarding-service

import { pad, parseAbi, parseUnits, type Chain } from 'viem'
import { arbitrum, arbitrumSepolia, base, baseSepolia, mainnet, optimism, optimismSepolia, sepolia } from 'viem/chains'
import { ARC_MAINNET_ID, ARC_TESTNET_ID, type ArcChainId } from './networks'

export const ARC_DOMAIN = 26
export const USDC_DECIMALS = 6
/** Accept Circle's Fast Transfer; Circle falls back to a standard one when it has to. */
export const FAST_FINALITY = 1000
/** "cctp-forward", version 0, no extra data. */
export const FORWARD_HOOK = '0x636374702d666f72776172640000000000000000000000000000000000000000' as const
export const ANY_CALLER = pad('0x', { size: 32 })

/** Set a network to false to stop new transfers there. Transfers already on their way still finish. */
export const CCTP_ENABLED: Record<ArcChainId, boolean> = { [ARC_MAINNET_ID]: true, [ARC_TESTNET_ID]: true }

export interface CctpNetwork {
  api:                string
  tokenMessenger:     `0x${string}`
  messageTransmitter: `0x${string}`
}

export interface CctpSource {
  chain:  Chain
  domain: number
  usdc:   `0x${string}`
}

// Addresses: https://developers.circle.com/cctp/references/contract-addresses
export const CCTP_NETWORKS: Record<ArcChainId, CctpNetwork> = {
  [ARC_MAINNET_ID]: {
    api:                'https://iris-api.circle.com',
    tokenMessenger:     '0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d',
    messageTransmitter: '0x81D40F21F12A8F0E3252Bccb954D722d4c464B64',
  },
  [ARC_TESTNET_ID]: {
    api:                'https://iris-api-sandbox.circle.com',
    tokenMessenger:     '0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA',
    messageTransmitter: '0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275',
  },
}

// Addresses: https://developers.circle.com/stablecoins/usdc-contract-addresses
export const CCTP_SOURCES: Record<ArcChainId, CctpSource[]> = {
  [ARC_MAINNET_ID]: [
    { chain: base,     domain: 6, usdc: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' },
    { chain: arbitrum, domain: 3, usdc: '0xaf88d065e77c8cC2239327C5EDb3A432268e5831' },
    { chain: optimism, domain: 2, usdc: '0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85' },
    { chain: mainnet,  domain: 0, usdc: '0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48' },
  ],
  [ARC_TESTNET_ID]: [
    { chain: baseSepolia,     domain: 6, usdc: '0x036CbD53842c5426634e7929541eC2318f3dCF7e' },
    { chain: arbitrumSepolia, domain: 3, usdc: '0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d' },
    { chain: optimismSepolia, domain: 2, usdc: '0x5fd84259d66Cd46123540766Be93DFE6D43130D7' },
    { chain: sepolia,         domain: 0, usdc: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238' },
  ],
}

export function getCctpSource(arcId: ArcChainId, sourceChainId: number): CctpSource {
  const source = CCTP_SOURCES[arcId].find((s) => s.chain.id === sourceChainId)
  if (!source) throw new Error('This source network is not supported')
  return source
}

export const tokenMessengerAbi = parseAbi([
  'function depositForBurnWithHook(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold, bytes hookData)',
])

export const messageTransmitterAbi = parseAbi([
  'function receiveMessage(bytes message, bytes attestation) returns (bool)',
])

export interface CctpQuote {
  /** What arrives on Arc. */
  amount: bigint
  /** Circle's transfer fee plus the delivery fee. Also the most Circle can take. */
  maxFee: bigint
  /** What leaves the wallet on the source chain. */
  total:  bigint
}

export function parseUsdcAmount(text: string): bigint {
  const value = text.trim()
  if (!/^\d{1,12}(\.\d{1,6})?$/.test(value)) throw new Error('Enter an amount such as 5 or 2.50, with at most 6 decimals')
  const amount = parseUnits(value, USDC_DECIMALS)
  if (amount === 0n) throw new Error('Enter an amount above zero')
  return amount
}

/** Reads Circle's fee response. Anything unexpected is an error, never a guess. */
export function buildQuote(amount: bigint, fees: unknown): CctpQuote {
  const fee = Array.isArray(fees)
    ? (fees as Array<{ finalityThreshold?: unknown; minimumFee?: unknown; forwardFee?: { med?: unknown } }>)
        .find((f) => f?.finalityThreshold === FAST_FINALITY)
    : undefined
  const bps     = Number(fee?.minimumFee)
  const forward = Number(fee?.forwardFee?.med)
  if (!fee || fee.minimumFee == null || !(bps >= 0 && bps <= 100) || !Number.isSafeInteger(forward) || forward <= 0) {
    throw new Error('Circle did not return a usable fee. Try again in a minute.')
  }
  // minimumFee is in basis points and can have decimals (1.3). Round up so it is never short.
  const scale    = 10_000n
  const protocol = (amount * BigInt(Math.ceil(bps * Number(scale) - 1e-6)) + 10_000n * scale - 1n) / (10_000n * scale)
  const maxFee   = protocol + BigInt(forward)
  return { amount, maxFee, total: amount + maxFee }
}

export async function fetchQuote(arcId: ArcChainId, source: CctpSource, amount: bigint): Promise<CctpQuote> {
  const res = await fetch(`${CCTP_NETWORKS[arcId].api}/v2/burn/USDC/fees/${source.domain}/${ARC_DOMAIN}?forward=true`)
  if (!res.ok) throw new Error('Circle did not return a fee. Try again in a minute.')
  return buildQuote(amount, await res.json())
}

export function burnArgs(quote: CctpQuote, recipient: `0x${string}`, usdc: `0x${string}`) {
  return [
    quote.total, ARC_DOMAIN, pad(recipient, { size: 32 }), usdc, ANY_CALLER, quote.maxFee, FAST_FINALITY, FORWARD_HOOK,
  ] as const
}

export type CctpStatus =
  | { state: 'waiting' }
  | { state: 'done'; mintTx: `0x${string}` }
  /** Circle signed the transfer but could not deliver it. Anyone can still deliver it. */
  | { state: 'undelivered'; message: `0x${string}`; attestation: `0x${string}` }

const isHexData = (v: unknown): v is `0x${string}` => typeof v === 'string' && /^0x[0-9a-fA-F]+$/.test(v)

export function parseStatus(body: unknown): CctpStatus {
  const m = (body as { messages?: Array<Record<string, unknown>> } | null)?.messages?.[0]
  if (!m) return { state: 'waiting' }
  if ((m.forwardState === 'CONFIRMED' || m.forwardState === 'COMPLETE') && isHexData(m.forwardTxHash) && m.forwardTxHash.length === 66) {
    return { state: 'done', mintTx: m.forwardTxHash }
  }
  if (m.forwardState === 'FAILED' && m.status === 'complete' && isHexData(m.message) && isHexData(m.attestation)) {
    return { state: 'undelivered', message: m.message, attestation: m.attestation }
  }
  return { state: 'waiting' }
}

export async function fetchStatus(arcId: ArcChainId, domain: number, burnTx: `0x${string}`): Promise<CctpStatus> {
  const res = await fetch(`${CCTP_NETWORKS[arcId].api}/v2/messages/${domain}?transactionHash=${burnTx}`)
  // 404 means Circle has not seen the burn yet; other failures are worth another try too.
  return res.ok ? parseStatus(await res.json()) : { state: 'waiting' }
}
