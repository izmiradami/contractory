# Security Policy

## Reporting a vulnerability

If you discover a security vulnerability in Contractory, please report it responsibly:

- Open a private security advisory on GitHub, or
- Contact the maintainer directly rather than opening a public issue.

Please include a description of the issue, steps to reproduce, and the potential impact. We will respond as quickly as possible.

## Handling secrets

All environment variables prefixed with `NEXT_PUBLIC_` are exposed to the browser by design and must contain only public values (public RPC URLs, public Supabase anon keys, WalletConnect project IDs).

**Never** commit or expose:

- Wallet private keys or seed phrases
- Supabase service-role keys
- Any server-side secret

All credentials belong in environment variables (e.g. Vercel project settings), never in source code or the repository. A leaked private key can result in irreversible loss of funds.

## How writes are protected

- The public Supabase key can only read the contract list. It cannot write, and it cannot read source code.
- Deployments are recorded by `/api/contracts`. The server reads the owner and address from the chain and accepts a name, ABI and source only if they compile to the deployed bytecode.
- `SUPABASE_SERVICE_ROLE_KEY` exists only on the server. If it leaks, rotate it in Supabase immediately.
- API routes limit request size and rate. The rate limit is per server instance, so use a platform firewall for sustained abuse.
- Scripts load only from our own domain, and browser requests are restricted to a fixed list of services.

## Smart contracts

Contracts deployed through Contractory run on Arc Testnet or Arc mainnet. Mainnet uses real USDC and the built-in templates have not been audited. Always review compatibility and security findings before deploying, and verify deployed contracts on the Arc explorer.

## Threat model

What we protect, most important first:

1. **Users' funds.** Templates must not lock or leak value. The app never asks for a private key or seed phrase, and the wallet signs every transaction.
2. **The contract registry.** Nobody can add, change or claim a record that does not match the chain.
3. **Source code.** It is stored but cannot be read with the public key.
4. **Availability.** Compiling is expensive, so size and rate limits stay on.

Public by design, not a vulnerability: `NEXT_PUBLIC_` values, contract addresses, ABIs and the contract list.

Never weaken these to make a feature work: the bytecode match in `/api/contracts`, row level security, the Content Security Policy and the request limits.
