import { ARC_MAINNET_ID, type ArcChainId } from '@/lib/arc/networks'
import { SOURCE_FILE, buildSolcInput, explorerCompilerVersion } from '@/lib/arc/solc-input'
import { callExplorer, isVerifiedOnExplorer } from '@/lib/server/explorer'

// The mainnet explorer refuses API calls from servers, so mainnet goes through Sourcify:
// an open verification service that needs no key and whose matches the explorer imports.
// https://docs.sourcify.dev/docs/api/
const SOURCIFY = 'https://sourcify.dev/server/v2'

export interface VerificationInput {
  chainId:         ArcChainId
  address:         string
  contractName:    string
  compilerVersion: string
  source:          string
  constructorArgs: string   // ABI-encoded, 0x-prefixed
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function isVerifiedOnSourcify(chainId: ArcChainId, address: string): Promise<boolean> {
  const res = await fetch(`${SOURCIFY}/contract/${chainId}/${address}`, { signal: AbortSignal.timeout(8_000), cache: 'no-store' })
  if (!res.ok) return false   // 404 means not verified
  const { match } = await res.json() as { match?: string | null }
  return match === 'match' || match === 'exact_match'
}

/** Ask the verifier itself; a browser's claim that a contract is verified is never trusted. */
export async function isVerified(chainId: ArcChainId, address: string): Promise<boolean> {
  try {
    return chainId === ARC_MAINNET_ID
      ? await isVerifiedOnSourcify(chainId, address)
      : await isVerifiedOnExplorer(chainId, address)
  } catch { return false }
}

async function verifyWithSourcify(input: VerificationInput): Promise<boolean> {
  const { outputSelection: _unused, ...settings } = buildSolcInput(input.source).settings
  const res = await fetch(`${SOURCIFY}/verify/${input.chainId}/${input.address}`, {
    method:  'POST',
    headers: { 'Content-Type': 'application/json' },
    body:    JSON.stringify({
      stdJsonInput:       { ...buildSolcInput(input.source), settings },
      compilerVersion:    explorerCompilerVersion(input.compilerVersion).replace(/^v/, ''),
      contractIdentifier: `${SOURCE_FILE}:${input.contractName}`,
    }),
    signal: AbortSignal.timeout(8_000),
  })
  // 409: already verified, which the check below confirms.
  if (!res.ok && res.status !== 409) throw new Error(`Sourcify returned ${res.status}: ${(await res.text()).slice(0, 200)}`)

  for (let i = 0; i < 6; i++) {
    if (await isVerifiedOnSourcify(input.chainId, input.address)) return true
    await pause(2_000)
  }
  return false
}

async function verifyWithExplorer(input: VerificationInput): Promise<boolean> {
  const submitted = await callExplorer(input.chainId, {
    module:                'contract',
    action:                'verifysourcecode',
    contractaddress:       input.address,
    codeformat:            'solidity-standard-json-input',
    sourceCode:            JSON.stringify(buildSolcInput(input.source)),
    contractname:          `${SOURCE_FILE}:${input.contractName}`,
    compilerversion:       explorerCompilerVersion(input.compilerVersion),
    constructorArguements: input.constructorArgs.slice(2),   // spelling is part of the Etherscan API
  })

  const guid = submitted.status === '1' && typeof submitted.result === 'string' ? submitted.result : null
  // No ticket: either refused, or the same contract is already verified.
  if (!guid) return isVerifiedOnExplorer(input.chainId, input.address)

  for (let i = 0; i < 4; i++) {
    await pause(2_500)
    const check = await callExplorer(input.chainId, { module: 'contract', action: 'checkverifystatus', guid })
    const text  = String(check.result ?? '')
    if (/^pass|already verified/i.test(text)) return true
    if (/^fail/i.test(text)) return false
  }
  return false
}

/** Submit source and wait briefly. True only once the verifier confirms the match. */
export function verifyContract(input: VerificationInput): Promise<boolean> {
  return input.chainId === ARC_MAINNET_ID ? verifyWithSourcify(input) : verifyWithExplorer(input)
}
