# Changelog

All notable changes to Contractory are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.1.0] - Unreleased

### Added
- Arc mainnet (chain id 5042) next to Arc Testnet, with a network switch in the header. Testnet stays the default.
- A review step before every deployment: constructor values are shown and editable, and mainnet needs explicit confirmation.
- Move USDC to Arc Testnet from the Base, Arbitrum, OP and Ethereum testnets with Circle CCTP. Mainnet is built but not open yet. Circle's Forwarding Service delivers it, so no balance on Arc is needed first.
- The deploy panel says so when the wallet has no USDC on the selected Arc network.

### Changed
- New official Arc RPC and explorer hosts. `NEXT_PUBLIC_ARC_RPC_URL` is replaced by `NEXT_PUBLIC_ARC_MAINNET_RPC_URL` and `NEXT_PUBLIC_ARC_TESTNET_RPC_URL`.
- Contracts are listed per network. Run migration `002_arc_mainnet.sql`.

### Fixed
- The side menu starts closed on phones, so pages are readable.
- Mainnet source verification goes through Sourcify, because the mainnet explorer refuses API calls from servers.
- A failed database write no longer hides a deployed contract: it is kept in the browser and the failure is shown.
- "Verified" is shown only after the explorer confirms it, not when source is merely submitted.
- Deployments that would revert, or that the wallet cannot pay for, stop before any gas is spent.
- The compiler no longer silently substitutes another contract from the same file.
- The agent builder no longer claims an on-chain registration that never happened.

### Security
- The public database key can no longer write anything or read source code. Previously anyone could add contracts to any wallet's list.
- Deployments are saved by the server, which checks owner, address and bytecode on-chain.
- Removed the unused sign-in routes, whose session cookie was not signed.
- The code editor is served from our own domain instead of a CDN, with a content security policy and stricter headers.
- API routes limit request size and rate.
- Updated Next.js, viem, wagmi and Supabase; removed about 30 unused packages.
- Templates: job escrow can no longer lock funds, and ERC721/ERC1155 refuse recipients that cannot hold tokens.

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