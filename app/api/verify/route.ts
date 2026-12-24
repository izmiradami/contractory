import { NextRequest, NextResponse } from 'next/server'
import { isAddress, isHex }          from 'viem'
import { arcExplorerUrl, isArcChainId } from '@/lib/arc/networks'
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

interface ExplorerReply { status?: string; result?: unknown }

async function callExplorer(url: string, params: Record<string, string>): Promise<ExplorerReply> {
  const res = await fetch(url, {
    method: 'POST',
    body:   new URLSearchParams(params),
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) throw new Error(`Explorer returned ${res.status}`)
  return await res.json() as ExplorerReply
}

// POST /api/verify — submit source to the Arc explorer and wait briefly for the result.
// "verified" is true only when the explorer confirms it; a submission alone is not enough.
export async function POST(req: NextRequest) {
  let body: VerifyRequest
  try { body = await req.json() } catch {
    return NextResponse.json({ verified: false, error: 'Invalid request' }, { status: 400 })
  }

  if (
    !isArcChainId(body.chainId) || !isAddress(body.address ?? '') || !isHex(body.constructorArgs ?? '') ||
    !/^[A-Za-z_$][\w$]*$/.test(body.contractName ?? '') ||
    typeof body.compilerVersion !== 'string' || typeof body.source !== 'string' || body.source.length > 500_000
  ) {
    return NextResponse.json({ verified: false, error: 'Invalid request' }, { status: 400 })
  }

  const api  = arcExplorerUrl(body.chainId, 'api')
  const args = body.constructorArgs.slice(2)

  try {
    const submitted = await callExplorer(api, {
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
    if (!guid) return NextResponse.json({ verified: false })

    for (let i = 0; i < 4; i++) {
      await new Promise((r) => setTimeout(r, 2_500))
      const check = await callExplorer(api, { module: 'contract', action: 'checkverifystatus', guid })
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
