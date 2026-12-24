import { arcExplorerUrl, type ArcChainId } from '@/lib/arc/networks'

export interface ExplorerReply { status?: string; result?: unknown }

export async function callExplorer(chainId: ArcChainId, params: Record<string, string>): Promise<ExplorerReply> {
  const res = await fetch(arcExplorerUrl(chainId, 'api'), {
    method: 'POST',
    body:   new URLSearchParams(params),
    signal: AbortSignal.timeout(8_000),
  })
  if (!res.ok) throw new Error(`Explorer returned ${res.status}`)
  return await res.json() as ExplorerReply
}

/** Ask the explorer itself; a browser's claim that a contract is verified is never trusted. */
export async function isVerifiedOnExplorer(chainId: ArcChainId, address: string): Promise<boolean> {
  try {
    const reply = await callExplorer(chainId, { module: 'contract', action: 'getabi', address })
    return reply.status === '1' && typeof reply.result === 'string' && reply.result.startsWith('[')
  } catch { return false }
}
