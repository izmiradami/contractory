# Product principles

**Who it is for:** developers who want to put a contract on Arc without setting up a local toolchain.

**The core journey:** connect wallet → pick a template → compile → analyze → deploy → verify → manage. Work that makes this journey safer or shorter comes first.

1. **Real or clearly not ready.** A feature works for real or is shown as "Coming Soon". No mock data and no fake on-chain activity.
2. **Testnet first.** Testnet is the default. Mainnet is a deliberate choice, and the screen says that real USDC is used.
3. **No account.** A wallet is enough. Do not add sign-in unless a feature cannot work without it.
4. **Say what failed.** An error tells the user whether a transaction was sent and what to do next.
5. **Be honest about risk.** Templates are not independently audited, and the app says so. A compatibility score is not a security audit.
