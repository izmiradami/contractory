import { afterEach, describe, expect, it, vi } from 'vitest'
import { isVerified, verifyContract } from '@/lib/server/verification'

const input = {
  address: '0x766b2c620be41dfe1b42561b0149fdfacac69cf8', contractName: 'A', source: 'contract A {}',
  compilerVersion: '0.8.39+commit.ce47f2c8.Emscripten.clang', constructorArgs: '0x',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

describe('verification', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('sends mainnet source to Sourcify and trusts only a confirmed match', async () => {
    const calls: Array<[string, RequestInit | undefined]> = []
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      return init?.method === 'POST' ? json({ verificationId: '1' }, 202) : json({ match: 'exact_match' })
    })
    expect(await verifyContract({ ...input, chainId: 5042 })).toBe(true)
    expect(calls.every(([url]) => url.startsWith('https://sourcify.dev/server/v2/'))).toBe(true)
    const body = JSON.parse(String(calls[0][1]?.body))
    expect(body.compilerVersion).toBe('0.8.39+commit.ce47f2c8')
    expect(body.contractIdentifier).toBe('Contract.sol:A')
    expect(body.stdJsonInput.settings.evmVersion).toBe('cancun')
  })

  it('treats an unknown contract or an outage as not verified', async () => {
    vi.stubGlobal('fetch', async () => json({ match: null }, 404))
    expect(await isVerified(5042, input.address)).toBe(false)
    vi.stubGlobal('fetch', async () => { throw new Error('down') })
    expect(await isVerified(5042, input.address)).toBe(false)
  })
})
