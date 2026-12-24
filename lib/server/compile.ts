import { SOURCE_FILE, buildSolcInput } from '@/lib/arc/solc-input'

// solc must be required at runtime — not imported (ESM/CJS mismatch)
// eslint-disable-next-line @typescript-eslint/no-require-imports
const solc = require('solc') as { compile: (input: string) => string; version: () => string }

interface SolcOutput {
  errors?: Array<{ severity: string; formattedMessage: string }>
  contracts?: Record<string, Record<string, { abi: unknown[]; evm: { bytecode: { object: string } } }>>
}

export interface CompileOutput {
  abi:             unknown[]
  bytecode:        string
  compilerVersion: string
  warnings:        string[]
  errors:          string[]
}

export function compileContract(source: string, contractName: string): CompileOutput {
  // No import callback is passed, so source can never read files or fetch URLs.
  const output   = JSON.parse(solc.compile(JSON.stringify(buildSolcInput(source)))) as SolcOutput
  const messages = (severity: string) =>
    (output.errors ?? []).filter((e) => e.severity === severity).map((e) => e.formattedMessage)
  const result = { abi: [], bytecode: '0x', compilerVersion: solc.version(), warnings: messages('warning'), errors: messages('error') }
  if (result.errors.length) return result

  // Never fall back to another contract: the wrong one could be deployed for real money.
  const contracts = output.contracts?.[SOURCE_FILE] ?? {}
  if (!Object.hasOwn(contracts, contractName)) {
    const available = Object.keys(contracts).join(', ') || 'none'
    return { ...result, errors: [`Contract "${contractName}" not found. Available: ${available}`] }
  }
  const { abi, evm } = contracts[contractName]
  return { ...result, abi, bytecode: `0x${evm.bytecode.object}` }
}
