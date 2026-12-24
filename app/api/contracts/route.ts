import { NextRequest, NextResponse } from 'next/server'
import { createClient }    from '@supabase/supabase-js'
import { isHash }          from 'viem'
import { getArcClient }    from '@/lib/arc/client'
import { ARC_MAINNET_ID, isArcChainId } from '@/lib/arc/networks'
import { compileContract } from '@/lib/server/compile'
import { isVerifiedOnExplorer } from '@/lib/server/explorer'
import { isValidContractName, isValidSource, rateLimit, readJson } from '@/lib/server/rate-limit'
import { createLogger }    from '@/packages/logger'

const logger = createLogger('contracts-api')

export const maxDuration = 30

const fail = (error: string, status: number) => NextResponse.json({ error }, { status })

// POST /api/contracts — record a deployment.
//
// This is the only way to write contracts. No sign-in is needed because nothing the
// caller says is taken on trust: owner and address come from the chain, and the name,
// ABI and source must compile to exactly the bytecode that was deployed.
export async function POST(req: NextRequest) {
  const limited = rateLimit(req, 'contracts', 10)
  if (limited) return limited

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    logger.error('SUPABASE_SERVICE_ROLE_KEY is not set')
    return fail('Saving is not configured.', 503)
  }

  const body = await readJson(req)
  if (!body) return fail('Invalid request', 400)
  const { chainId, txHash, source, contractName } = body
  if (
    typeof chainId !== 'number' || !isArcChainId(chainId) || typeof txHash !== 'string' || !isHash(txHash) ||
    !isValidSource(source) || !isValidContractName(contractName)
  ) return fail('Invalid request', 400)

  try {
    const client  = getArcClient(chainId)
    const receipt = await client.waitForTransactionReceipt({ hash: txHash, timeout: 10_000 })
    const tx      = await client.getTransaction({ hash: txHash })
    if (receipt.status !== 'success' || !receipt.contractAddress || tx.to) {
      return fail('This transaction did not create a contract.', 422)
    }

    const compiled = compileContract(source, contractName)
    if (compiled.errors.length || compiled.bytecode === '0x' ||
        !tx.input.toLowerCase().startsWith(compiled.bytecode.toLowerCase())) {
      return fail('The source does not match the deployed contract.', 422)
    }

    const address  = receipt.contractAddress.toLowerCase()
    const owner    = tx.from.toLowerCase()
    const verified = await isVerifiedOnExplorer(chainId, address)
    const block    = await client.getBlock({ blockNumber: receipt.blockNumber })

    const { error } = await createClient(url, key, { auth: { persistSession: false } })
      .from('contracts')
      .upsert({
        address, chain_id: chainId, name: contractName, type: 'CUSTOM',
        abi: JSON.stringify(compiled.abi), source_code: source, verified,
        tags: [chainId === ARC_MAINNET_ID ? 'mainnet' : 'testnet'],
        deployed_at: new Date(Number(block.timestamp) * 1000).toISOString(),
        deployer: owner, owner_address: owner, tx_hash: txHash.toLowerCase(), status: 'active',
        metadata: { compilerVersion: compiled.compilerVersion },
        health: verified ? 90 : 72, onchain_checked: true,
      }, { onConflict: 'chain_id,address' })
    if (error) throw new Error(error.message)

    return NextResponse.json({ ok: true, verified })
  } catch (err) {
    logger.error('Could not record contract', { error: err instanceof Error ? err.message : 'unknown', txHash })
    return fail('The contract could not be saved.', 502)
  }
}
