# Changelog

All notable changes to Contractory are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.0.0] - 2026-06-27

First public release of Contractory — the open-source Developer OS for the Arc blockchain.

### Added
- Contract Studio with a Monaco-based editor and import-free, Arc-compatible templates (ERC20, ERC721, ERC1155, ERC-8004, ERC-8183).
- In-browser Solidity compilation with a Problems panel.
- Arc Compatibility Analyzer with a 0-100 score and Arc-specific static checks (USDC-native gas, no PREVRANDAO, no forbidden SELFDESTRUCT, safe value transfers).
- Deploy Wizard for deploying contracts to Arc Testnet, paying gas in USDC.
- Contract Control Center with per-contract overview, ABI, functions, events and an AI executive summary backed by real stored data.
- Wallet connection via RainbowKit / wagmi with Sign-In With Ethereum (SIWE).
- Dashboard with quick actions that open Contract Studio preloaded with a chosen template.
- Premium "Coming Soon" previews for planned modules (Explorer, Templates, Security Center, AI Assistant, Payments).

### Changed
- Dashboard redesigned around a hero and quick actions; Recent Contracts wired to real deployments.
- "Verify on ArcScan" now opens the ArcScan verification page for the contract instead of a placeholder action.

### Fixed
- Deployments that revert on-chain are no longer recorded as active contracts.
- Contract detail page no longer crashes on unverified contracts.
- Contracts are stored and queried with the correct Arc Testnet chain id (5042002).
- Cleaned broken UTF-8 characters across the codebase.

### Removed
- Placeholder "one-click fix" flow that simulated applying and deploying fixes.