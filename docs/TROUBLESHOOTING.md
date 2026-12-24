# Troubleshooting

## Wallet not connecting

**Symptom**: RainbowKit modal opens but wallet doesn't connect.

**Fix**:
1. Ensure `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set in `.env.local`
2. Add `http://localhost:3000` to allowed domains in WalletConnect dashboard
3. Try a different browser or disable extensions

## Contract saved in this browser only

**Symptom**: the deployment succeeds, but the server could not save it.

1. Check that `SUPABASE_SERVICE_ROLE_KEY` is set on the server and redeploy after adding it
2. Check that `supabase/migrations/002_arc_mainnet.sql` has been run
3. Check that the Supabase project is not paused

## Compilation errors

**Symptom**: "Contract not found" or compiler errors.

**Fix**:
1. Ensure the `contractName` in the deploy wizard matches the contract name in your Solidity code exactly (case-sensitive)
2. Check for syntax errors in the Problems panel
3. OpenZeppelin imports (`@openzeppelin/...`) require those packages installed in your project — the IDE compiles standalone contracts only

## Deploy failing

**Symptom**: Transaction submitted but no receipt / timeout.

**Fix**:
1. Ensure your wallet is on the network selected in the header (Arc 5042, Arc Testnet 5042002)
2. Ensure you have USDC in your wallet for gas (~$0.01)
3. Check Arc Testnet status at `https://explorer.testnet.arc.io`
4. Increase gas limit in wallet settings

## Supabase connection failing

**Symptom**: Contracts not saving after deploy.

**Fix**:
1. Check `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are correct
2. Ensure you've run the migration SQL in Supabase
3. Check Supabase RLS policies allow insert from your wallet address

## Build failing

**Symptom**: `npm run build` fails.

**Common causes**:
1. Missing environment variables — check all required vars in `.env.local`
2. TypeScript errors — run `npm run type-check` for details
3. solc not installed — run `npm install` again

## Monaco Editor not loading

**Symptom**: White/blank editor area.

**Fix**: Monaco requires client-side rendering. Ensure you're not in a server component. The editor uses `dynamic(() => import(...), { ssr: false })`.
