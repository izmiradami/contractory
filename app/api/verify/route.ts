import { NextRequest, NextResponse } from 'next/server'
import { isAddress, isHex }          from 'viem'
import { isArcChainId } from '@/lib/arc/networks'
import { callExplorer, isVerifiedOnExplorer } from '@/lib/server/explorer'
import { isValidContractName, isValidSource, rateLimit, readJson } from '@/lib/server/rate-limit'
import { SOURCE_FILE, buildSolcInput, explorerCompilerVersion } from '@/lib/arc/solc-input'
import { createLogger } from '@/packages/logger'

const logger = createLogger('verify-api')

export const maxDuration = 30

interface VerifyRequest {
  chainId:         number
  address:         string
  contractName:    string
  compilerVersion: string
  source:          string
  constructorArgs: string   // ABI-encoded, 0x-prefixed
}

// POST /api/verify — submit source to the Arc explorer and wait briefly for the result.
// "verified" is true only when the explorer confirms it; a submission alone is not enough.
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'verify', 10)
  if (limited) return limited

  const body = await readJson(req) as VerifyRequest | null
  if (
    !body || !isArcChainId(body.chainId) || !isAddress(body.address ?? '') || !isHex(body.constructorArgs ?? '', { strict: true }) ||
    !isValidContractName(body.contractName) || !isValidSource(body.source) ||
    typeof body.compilerVersion !== 'string' || body.compilerVersion.length > 100
  ) {
    return NextResponse.json({ verified: false, error: 'Invalid request' }, { status: 400 })
  }

  const args = body.constructorArgs.slice(2)

  try {
    const submitted = await callExplorer(body.chainId, {
      module:                'contract',
      action:                'verifysourcecode',
      contractaddress:       body.address,
      codeformat:            'solidity-standard-json-input',
      sourceCode:            JSON.stringify(buildSolcInput(body.source)),
      contractname:          `${SOURCE_FILE}:${body.contractName}`,
      compilerversion:       explorerCompilerVersion(body.compilerVersion),
      constructorArguements: args,   // spelling is part of the Etherscan API
    })

    const guid = submitted.status === '1' && typeof submitted.result === 'string' ? submitted.result : null
    // No ticket: either refused, or the same contract is already verified.
    if (!guid) return NextResponse.json({ verified: await isVerifiedOnExplorer(body.chainId, body.address) })

    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 2_500))
      const check = await callExplorer(body.chainId, { module: 'contract', action: 'checkverifystatus', guid })
      const text  = String(check.result ?? '')
      if (/^pass|already verified/i.test(text)) return NextResponse.json({ verified: true })
      if (/^fail/i.test(text)) break
    }
    return NextResponse.json({ verified: false })
  } catch (err) {
    logger.warn('Verification failed', { error: err instanceof Error ? err.message : 'unknown' })
    return NextResponse.json({ verified: false })
  }
}
