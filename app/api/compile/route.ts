import { NextRequest, NextResponse } from 'next/server'
import { compileContract } from '@/lib/server/compile'
import { isValidContractName, isValidSource, rateLimit, readJson } from '@/lib/server/rate-limit'
import { createLogger }    from '@/packages/logger'

const logger = createLogger('compile-api')

export const maxDuration = 30

const failure = (errors: string[], status: number, warnings: string[] = []) =>
  NextResponse.json({ errors, warnings, abi: [], bytecode: '0x' }, { status })

export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'compile', 20)
  if (limited) return limited

  const body = await readJson(req)
  if (!body || !isValidSource(body.source) || !isValidContractName(body.contractName)) {
    return failure(['A contract name and source of at most 200,000 characters are required.'], 400)
  }

  try {
    const result   = compileContract(body.source, body.contractName)
    const warnings = [...result.warnings]
    const code     = body.source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
    if (/\bprevrandao\b/i.test(code)) {
      warnings.push('[Arc] PREVRANDAO always returns 0 on Arc. Use a VRF oracle for randomness.')
    }
    if (/\bselfdestruct\b/i.test(code)) {
      warnings.push('[Arc] SELFDESTRUCT to address(0)/blocklisted/destructed addresses reverts on Arc.')
    }
    if (/\b1e18\b|\b10\s*\*\*\s*18\b/.test(code)) {
      warnings.push('[Arc] Note: native USDC uses 18 decimals; ERC-20 USDC interface uses 6. Never mix them.')
    }
    if (result.errors.length) return failure(result.errors, 422, warnings)
    return NextResponse.json({ ...result, warnings })
  } catch (err) {
    logger.error('Compile error', { error: err instanceof Error ? err.message : 'unknown' })
    return failure(['The compiler failed unexpectedly.'], 500)
  }
}
