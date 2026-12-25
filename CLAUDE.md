# Contractory

Next.js 15 workspace for writing, compiling and deploying Solidity contracts on Arc. Live at contractory.xyz.

Read before changing behaviour: `docs/PRODUCT.md` (what the product is), `SECURITY.md` (what must stay protected), `docs/ARCHITECTURE.md` (structure).

## Check your work

Run all three before saying a change is done. CI runs the same ones.

```bash
npm run type-check
npm test
npm run build     # needs no secrets
```

- For UI changes, also open the changed page in a browser. A passing build does not prove that a page works.
- After a merge, check contractory.xyz itself. A green build is not proof that production has the change.
- Before merging anything that touches `app/api`, `lib/server`, `supabase/migrations` or the contract templates, run `/code-review medium`.
- `npm run lint` and `tests/e2e` are not in CI yet: lint has existing errors, and some e2e tests may describe older screens.

## Rules that are easy to break

- Chain ids, RPC addresses and explorers live only in `lib/arc/networks.ts`. Mainnet is 5042, testnet is 5042002, and testnet stays the default.
- Native USDC (gas, `msg.value`) has 18 decimals. The ERC-20 interface has 6. Never mix them.
- `NEXT_PUBLIC_ARC_RPC_URL` is deliberately ignored, because old deployments point it at a retired host.
- Database changes are new files in `supabase/migrations`. Never edit a migration that has already run. The owner runs them in the Supabase SQL Editor, so say so in the pull request.
- Vercel deploys on push to `main`. Work on a branch and open a pull request.
