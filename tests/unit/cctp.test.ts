import { describe, expect, it } from 'vitest'
import { decodeFunctionData, encodeFunctionData, hexToString, isAddress } from 'viem'
import {
  CCTP_NETWORKS, CCTP_SOURCES, FORWARD_HOOK, buildQuote, burnArgs, parseStatus, parseUsdcAmount, tokenMessengerAbi,
} from '@/lib/arc/cctp'
import { ARC_MAINNET_ID, ARC_TESTNET_ID } from '@/lib/arc/networks'

const USER = '0x7bBF9bb16dD79AD51A97275D3EA62AcE4d7Db18F'
const fees = [
  { finalityThreshold: 2000, minimumFee: 0, forwardFee: { low: 1, med: 2, high: 3 } },
  { finalityThreshold: 1000, minimumFee: 1.3, forwardFee: { low: 40000, med: 57543, high: 90000 } },
]
const hash = `0x${'ab'.repeat(32)}`

describe('CCTP configuration', () => {
  it('never mixes mainnet and testnet', () => {
    expect(CCTP_SOURCES[ARC_MAINNET_ID].every((s) => !s.chain.testnet)).toBe(true)
    expect(CCTP_SOURCES[ARC_TESTNET_ID].every((s) => s.chain.testnet)).toBe(true)
    expect(CCTP_NETWORKS[ARC_MAINNET_ID].tokenMessenger).not.toBe(CCTP_NETWORKS[ARC_TESTNET_ID].tokenMessenger)
    const all = [...CCTP_SOURCES[ARC_MAINNET_ID], ...CCTP_SOURCES[ARC_TESTNET_ID]].map((s) => s.usdc)
    expect(all.every((a) => isAddress(a, { strict: true }))).toBe(true)
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('CCTP quote', () => {
  it("matches Circle's documented example: 10 USDC at 1.3 bps", () => {
    expect(buildQuote(10_000_000n, fees)).toEqual({ amount: 10_000_000n, maxFee: 58_843n, total: 10_058_843n })
  })
  it('rounds the fee up, so a tiny transfer is not short', () => {
    expect(buildQuote(1n, fees).maxFee).toBe(57_544n)
  })
  it.each([null, {}, [], [{ finalityThreshold: 1000 }], [{ finalityThreshold: 1000, minimumFee: 1 }],
    [{ finalityThreshold: 1000, minimumFee: null, forwardFee: { med: 5 } }],
    [{ finalityThreshold: 1000, minimumFee: 9999, forwardFee: { med: 5 } }],
    [{ finalityThreshold: 1000, minimumFee: 1, forwardFee: { med: 'x' } }]])('refuses an unusable fee response %j', (bad) => {
    expect(() => buildQuote(1_000_000n, bad)).toThrow(/usable fee/)
  })
  it.each(['', '0', '-1', '1,5', '1e6', '0.0000001', 'abc', '.5'])('refuses the amount %j', (v) => {
    expect(() => parseUsdcAmount(v)).toThrow()
  })
  it('reads normal amounts', () => {
    expect(parseUsdcAmount(' 2.50 ')).toBe(2_500_000n)
  })
})

describe('CCTP burn call', () => {
  it('sends to the same wallet on Arc and asks Circle to deliver', () => {
    const quote = buildQuote(5_000_000n, fees)
    const usdc  = CCTP_SOURCES[ARC_TESTNET_ID][0].usdc
    const data  = encodeFunctionData({ abi: tokenMessengerAbi, functionName: 'depositForBurnWithHook', args: burnArgs(quote, USER, usdc) })
    const { args } = decodeFunctionData({ abi: tokenMessengerAbi, data })
    expect(args[0]).toBe(quote.total)
    expect(args[1]).toBe(26)
    expect(args[2].toLowerCase()).toBe(`0x${'0'.repeat(24)}${USER.slice(2).toLowerCase()}`)
    expect(args[4]).toBe(`0x${'0'.repeat(64)}`)
    expect(args[5]).toBe(quote.maxFee)
    expect(args[7]).toBe(FORWARD_HOOK)
    expect(hexToString(FORWARD_HOOK).replace(/\0/g, '')).toBe('cctp-forward')
  })
})

describe('CCTP status', () => {
  it('is done only when Circle confirms the delivery', () => {
    expect(parseStatus({ messages: [{ forwardState: 'CONFIRMED', forwardTxHash: hash }] })).toEqual({ state: 'done', mintTx: hash })
    expect(parseStatus({ messages: [{ forwardState: 'PENDING', forwardTxHash: hash }] }).state).toBe('waiting')
    expect(parseStatus({ messages: [{ status: 'complete', attestation: '0xaa', message: '0xbb' }] }).state).toBe('waiting')
    for (const v of [null, {}, { messages: [] }, { messages: [{ forwardState: 'CONFIRMED', forwardTxHash: 'javascript:1' }] }]) {
      expect(parseStatus(v).state).toBe('waiting')
    }
  })
  it('offers self-delivery only with a signed message', () => {
    expect(parseStatus({ messages: [{ forwardState: 'FAILED', status: 'complete', message: '0xbb', attestation: '0xaa' }] }).state).toBe('undelivered')
    expect(parseStatus({ messages: [{ forwardState: 'FAILED', status: 'complete', message: '0xbb', attestation: 'PENDING' }] }).state).toBe('waiting')
  })
})
