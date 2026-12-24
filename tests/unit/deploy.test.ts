import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createRequire } from 'node:module'
import { encodeDeployData, type Abi } from 'viem'
import { detectContractName, getConstructorInputs, parseConstructorArgs, suggestArg } from '@/lib/arc/constructor-args'
import { buildSolcInput, explorerCompilerVersion } from '@/lib/arc/solc-input'
import { TEMPLATES } from '@/components/studio/templates'

const solc = createRequire(import.meta.url)('solc') as { compile: (s: string) => string; version: () => string }
const ADDR = '0x7bBF9bb16dD79AD51A97275D3EA62AcE4d7Db18F'.toLowerCase()
const arg  = (type: string, value: string, components?: never) => parseConstructorArgs([{ name: 'x', type, components }], [value])[0]

describe('constructor arguments', () => {
  it.each(TEMPLATES.map((t) => [t.id, t.source]))('%s compiles and encodes with testnet suggestions', (_id, source) => {
    const name = detectContractName(source)
    const out  = JSON.parse(solc.compile(JSON.stringify(buildSolcInput(source))))
    const c    = out.contracts['Contract.sol'][name]
    const inputs = getConstructorInputs(c.abi)
    const values = inputs.map((i) => suggestArg(i, { address: ADDR, contractName: name, isMainnet: false }))
    const data   = encodeDeployData({ abi: c.abi as Abi, bytecode: `0x${c.evm.bytecode.object}`, args: parseConstructorArgs(inputs, values) })
    expect(data.length).toBeGreaterThan(100)
  })

  it('does not invent token details on mainnet', () => {
    const ctx = { address: ADDR, contractName: 'ArcToken', isMainnet: true }
    expect(suggestArg({ name: 'name_', type: 'string' }, ctx)).toBe('')
    expect(suggestArg({ name: 'initialSupply', type: 'uint256' }, ctx)).toBe('')
    expect(() => arg('uint256', '')).toThrow(/required/)
  })

  it('parses and range-checks values', () => {
    expect(arg('uint256', '1000000000000000000000')).toBe(10n ** 21n)
    expect(arg('bool', 'false')).toBe(false)
    expect(arg('uint8[]', '["1","2"]')).toEqual([1n, 2n])
    expect(() => arg('uint8', '256')).toThrow(/range/)
    expect(() => arg('uint256', '-1')).toThrow(/range/)
    expect(() => arg('uint256', '1.5')).toThrow(/whole/)
    expect(() => arg('uint256[]', '[1000000000000000000000]')).toThrow(/quotes/)
    expect(() => arg('address', '0x123')).toThrow(/address/)
    expect(() => arg('bytes32', '0x12')).toThrow(/32 bytes/)
  })

  it('picks the last concrete contract', () => {
    expect(detectContractName('abstract contract A {}\ncontract Lib {}\n// contract Nope {}\ncontract Main is A {}')).toBe('Main')
    expect(detectContractName('interface I {}')).toBe('')
  })

  it('normalises the compiler version for explorers', () => {
    expect(explorerCompilerVersion(solc.version())).toMatch(/^v\d+\.\d+\.\d+\+commit\.[0-9a-f]+$/)
  })
})

const db = vi.hoisted(() => ({ fail: false, rows: [] as unknown[] }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => {
    const reply = () => db.fail ? { data: null, error: { message: 'down' } } : { data: db.rows, error: null }
    const q: Record<string, unknown> = { then: (ok: (v: unknown) => void) => ok(reply()) }
    for (const m of ['from', 'select', 'eq', 'order', 'limit', 'insert', 'update']) q[m] = () => q
    return q
  },
}))

describe('contract store', () => {
  const store = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), clear: () => store.clear(),
  })
  const contract = {
    address: ADDR as `0x${string}`, chainId: 5042, name: 'T', type: 'CUSTOM' as const, verified: false, isFavorite: false,
    tags: [], deployedAt: new Date(), deployer: ADDR as `0x${string}`, txHash: '0x1' as `0x${string}`,
    status: 'active' as const, metadata: {}, health: 72,
  }
  beforeEach(() => { localStorage.clear(); db.fail = false; db.rows = [] })

  it('keeps a contract when the database write fails, on its own network only', async () => {
    const { contractStore } = await import('@/lib/store/contract-store')
    db.fail = true
    vi.stubGlobal('fetch', async () => new Response('{"error":"down"}', { status: 502 }))
    expect(await contractStore.save(contract)).toMatchObject({ saved: 'local' })
    const mainnet = await contractStore.getByOwner(ADDR.toUpperCase().replace('0X', '0x'), 5042)
    expect(mainnet.contracts).toHaveLength(1)
    expect(mainnet.error).not.toBeNull()
    expect((await contractStore.getByOwner(ADDR, 5042002)).contracts).toHaveLength(0)
    expect((await contractStore.getByAddress(ADDR, 5042))?.deployedAt).toBeInstanceOf(Date)
  })

  it('reports a normal save', async () => {
    vi.stubGlobal('fetch', async () => new Response('{"ok":true,"verified":true}'))
    const { contractStore } = await import('@/lib/store/contract-store')
    expect(await contractStore.save(contract)).toEqual({ saved: 'saved', verified: true })
  })
})
