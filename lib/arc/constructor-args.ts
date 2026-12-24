// Constructor argument handling. Values are always shown to and confirmed by the
// person deploying; nothing is filled in silently.

import { getAddress, isAddress, isHex } from 'viem'
import type { AbiParam } from '@/components/contracts/types'

export function getConstructorInputs(abi: unknown[]): AbiParam[] {
  const ctor = (abi as Array<{ type?: string; inputs?: AbiParam[] }>).find((i) => i?.type === 'constructor')
  return ctor?.inputs ?? []
}

/** Starting values for the form. Mainnet leaves anything project-specific blank on purpose. */
export function suggestArg(
  input: AbiParam,
  ctx: { address?: string; contractName: string; isMainnet: boolean },
): string {
  const name = input.name.toLowerCase()
  if (input.type === 'address') return ctx.address ?? ''
  if (name.includes('decimal')) return '18'
  if (ctx.isMainnet) return ''

  if (input.type === 'string') {
    if (name.includes('uri') || name.includes('url')) return 'https://example.com/metadata/{id}.json'
    if (name.includes('symbol')) return 'TEST'
    return ctx.contractName
  }
  if (/^u?int\d*$/.test(input.type)) {
    return name.includes('max') || name.includes('cap') ? '10000' : '1000000'
  }
  if (input.type === 'bool') return 'false'
  return ''
}

function coerce(value: unknown, type: string, components: AbiParam[] | undefined, label: string): unknown {
  const array = type.match(/^(.*)\[(\d*)\]$/)
  if (array) {
    if (!Array.isArray(value)) throw new Error(`${label} must be a JSON array, for example ["1","2"]`)
    if (array[2] && value.length !== Number(array[2])) {
      throw new Error(`${label} needs exactly ${array[2]} items`)
    }
    return value.map((v, i) => coerce(v, array[1], components, `${label}[${i}]`))
  }

  if (type === 'tuple') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error(`${label} must be a JSON object`)
    }
    const record = value as Record<string, unknown>
    return Object.fromEntries((components ?? []).map((c) => [
      c.name, coerce(record[c.name], c.type, c.components, `${label}.${c.name}`),
    ]))
  }

  if (type === 'string') {
    if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} is required`)
    return value
  }

  // JSON numbers above 2^53 have already lost digits, so refuse them instead of rounding.
  if (typeof value === 'number' && !Number.isSafeInteger(value)) {
    throw new Error(`${label} must be a whole number; put large numbers in quotes`)
  }
  const text = String(value ?? '').trim()
  if (!text) throw new Error(`${label} is required`)

  if (type === 'address') {
    if (!isAddress(text)) throw new Error(`${label} is not a valid address`)
    return getAddress(text)
  }
  if (type === 'bool') {
    if (text !== 'true' && text !== 'false') throw new Error(`${label} must be true or false`)
    return text === 'true'
  }

  const int = type.match(/^(u?)int(\d*)$/)
  if (int) {
    if (!/^-?\d+$/.test(text)) throw new Error(`${label} must be a whole number`)
    const n    = BigInt(text)
    const bits = BigInt(int[2] || '256')
    const min  = int[1] ? 0n : -(2n ** (bits - 1n))
    const max  = int[1] ? 2n ** bits - 1n : 2n ** (bits - 1n) - 1n
    if (n < min || n > max) throw new Error(`${label} is out of range for ${type}`)
    // viem's ABI types use number up to 48 bits, but encoding accepts bigint for all.
    return n
  }

  const bytes = type.match(/^bytes(\d*)$/)
  if (bytes) {
    if (!isHex(text, { strict: true }) || text.length % 2 !== 0) throw new Error(`${label} must be 0x-prefixed hex`)
    if (bytes[1] && text.length !== 2 + Number(bytes[1]) * 2) throw new Error(`${label} must be exactly ${bytes[1]} bytes`)
    return text
  }

  throw new Error(`${label}: type ${type} is not supported`)
}

/** Turn form text into typed values, or throw a message that names the field. */
export function parseConstructorArgs(inputs: AbiParam[], values: string[]): unknown[] {
  return inputs.map((input, i) => {
    const label = input.name || `Argument ${i + 1}`
    const raw   = values[i] ?? ''
    if (input.type.endsWith(']') || input.type === 'tuple') {
      let json: unknown
      try { json = JSON.parse(raw) } catch { throw new Error(`${label} must be valid JSON`) }
      return coerce(json, input.type, input.components, label)
    }
    return coerce(raw, input.type, input.components, label)
  })
}

/** The contract to deploy: the last concrete one in the file, since helpers come first. */
export function detectContractName(source: string): string {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
  const names = [...code.matchAll(/(^|[\s;}])(abstract\s+)?contract\s+([A-Za-z_$][\w$]*)/g)]
    .filter((m) => !m[2])
    .map((m) => m[3])
  return names[names.length - 1] ?? ''
}
