import { NextRequest, NextResponse } from 'next/server'

// Per-instance limiter. It blunts bursts from one address; it is not a global quota,
// so keep platform-level protection (e.g. the Vercel firewall) on as well.
const hits = new Map<string, number[]>()

export function rateLimit(req: NextRequest, bucket: string, limit: number, windowMs = 60_000): NextResponse | null {
  // Set by the hosting platform, so a client cannot choose its own value on Vercel.
  const ip  = req.headers.get('x-real-ip') ?? req.headers.get('x-forwarded-for')?.split(',')[0].trim() ?? 'unknown'
  const key = `${bucket}:${ip}`
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs)
  if (recent.length >= limit) {
    return NextResponse.json({ errors: ['Too many requests. Try again in a minute.'] },
      { status: 429, headers: { 'Retry-After': String(Math.ceil(windowMs / 1000)) } })
  }
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5_000) for (const [k, v] of hits) if (now - v[v.length - 1] >= windowMs) hits.delete(k)
  return null
}

export const MAX_SOURCE_LENGTH = 200_000

/** Parse a JSON object while refusing oversized bodies. Returns null when invalid. */
export async function readJson(req: NextRequest, maxLength = MAX_SOURCE_LENGTH * 2): Promise<Record<string, unknown> | null> {
  if (Number(req.headers.get('content-length') ?? 0) > maxLength) return null
  try {
    const text = await req.text()
    if (text.length > maxLength) return null
    const value: unknown = JSON.parse(text)
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null
  } catch { return null }
}

export function isValidSource(source: unknown): source is string {
  return typeof source === 'string' && source.trim() !== '' && source.length <= MAX_SOURCE_LENGTH
}

export function isValidContractName(name: unknown): name is string {
  return typeof name === 'string' && name.length <= 128 && /^[A-Za-z_$][\w$]*$/.test(name)
}
