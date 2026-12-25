import { NextRequest, NextResponse } from 'next/server'
import { isAddress, isHex }          from 'viem'
import { isArcChainId } from '@/lib/arc/networks'
import { isValidContractName, isValidSource, rateLimit, readJson } from '@/lib/server/rate-limit'
import { verifyContract, type VerificationInput } from '@/lib/server/verification'
import { createLogger } from '@/packages/logger'

const logger = createLogger('verify-api')

export const maxDuration = 30

// POST /api/verify — publish source for a deployed contract. "verified" is true only when
// the verifier confirms it; a submission alone is not enough.
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'verify', 10)
  if (limited) return limited

  const body = await readJson(req) as VerificationInput | null
  if (
    !body || !isArcChainId(body.chainId) || !isAddress(body.address ?? '') || !isHex(body.constructorArgs ?? '', { strict: true }) ||
    !isValidContractName(body.contractName) || !isValidSource(body.source) ||
    typeof body.compilerVersion !== 'string' || body.compilerVersion.length > 100
  ) {
    return NextResponse.json({ verified: false, error: 'Invalid request' }, { status: 400 })
  }

  try {
    return NextResponse.json({ verified: await verifyContract(body) })
  } catch (err) {
    logger.warn('Verification failed', { error: err instanceof Error ? err.message : 'unknown' })
    return NextResponse.json({ verified: false })
  }
}
