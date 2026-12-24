// Shared by the compiler and the verifier: verification only matches when both use
// exactly the same settings.

export const SOURCE_FILE = 'Contract.sol'

export const COMPILER_SETTINGS = {
  optimizer:  { enabled: true, runs: 200 },
  evmVersion: 'cancun',
} as const

export function buildSolcInput(source: string, settings: { enabled?: boolean; runs?: number } = {}) {
  return {
    language: 'Solidity',
    sources:  { [SOURCE_FILE]: { content: source } },
    settings: {
      optimizer: {
        enabled: settings.enabled ?? COMPILER_SETTINGS.optimizer.enabled,
        runs:    settings.runs    ?? COMPILER_SETTINGS.optimizer.runs,
      },
      evmVersion: COMPILER_SETTINGS.evmVersion,
      outputSelection: {
        '*': { '*': ['abi', 'evm.bytecode', 'evm.deployedBytecode', 'metadata', 'evm.gasEstimates'] },
      },
    },
  }
}

/** solc-js reports "0.8.35+commit.abc.Emscripten.clang"; explorers expect "v0.8.35+commit.abc". */
export function explorerCompilerVersion(version: string): string {
  const match = version.match(/^v?(\d+\.\d+\.\d+\+commit\.[0-9a-f]+)/)
  return match ? `v${match[1]}` : version
}
