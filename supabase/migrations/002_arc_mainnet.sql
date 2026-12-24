-- Arc mainnet support and database lockdown.
-- Run once SUPABASE_SERVICE_ROLE_KEY is set on the server. Safe to run again.
-- No rows are changed or removed.

begin;

-- 1. Per-network uniqueness ------------------------------------------------------
-- The same wallet and nonce give the same contract address on testnet and mainnet.
alter table public.contracts    drop constraint if exists contracts_address_key;
alter table public.contracts    drop constraint if exists contracts_tx_hash_key;
alter table public.transactions drop constraint if exists transactions_tx_hash_key;
create unique index if not exists contracts_chain_address_key on public.contracts (chain_id, address);
create unique index if not exists contracts_chain_tx_key      on public.contracts (chain_id, tx_hash);
create unique index if not exists transactions_chain_tx_key   on public.transactions (chain_id, tx_hash);

-- 72 was never a valid Arc chain id.
alter table public.contracts    alter column chain_id set default 5042002;
alter table public.agents       alter column chain_id set default 5042002;
alter table public.transactions alter column chain_id set default 5042002;

-- Set only by the server after it has checked the deployment on-chain.
alter table public.contracts add column if not exists onchain_checked boolean not null default false;

-- 2. Lockdown --------------------------------------------------------------------
-- The public key ships in the browser, so anyone holds it. It may read the contract
-- list and nothing else. All writes go through the server, which uses the service role.
do $$
declare p record;
begin
  for p in
    select tablename, policyname from pg_policies
    where schemaname = 'public'
      and tablename in ('users', 'contracts', 'agents', 'transactions', 'automations')
  loop
    execute format('drop policy %I on public.%I', p.policyname, p.tablename);
  end loop;
end $$;

alter table public.users        enable row level security;
alter table public.contracts    enable row level security;
alter table public.agents       enable row level security;
alter table public.transactions enable row level security;
alter table public.automations  enable row level security;

revoke all on public.users, public.contracts, public.agents, public.transactions, public.automations
  from anon, authenticated;

-- source_code is left out: people may not want unpublished source to be public.
grant select (id, address, chain_id, name, type, abi, verified, is_favorite, tags,
              deployed_at, deployer, tx_hash, status, metadata, health, owner_address)
  on public.contracts to anon, authenticated;

-- Older testnet rows were never checked, so they stay visible on testnet only.
create policy contracts_public_read on public.contracts for select to anon, authenticated
  using (onchain_checked or chain_id = 5042002);

commit;
