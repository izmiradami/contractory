-- Arc mainnet support.
-- The same wallet and nonce give the same contract address on testnet and mainnet,
-- so addresses and transaction hashes must be unique per chain, not globally.
-- Safe to run more than once. No rows are changed or removed.

begin;

alter table public.contracts drop constraint if exists contracts_address_key;
alter table public.contracts drop constraint if exists contracts_tx_hash_key;
create unique index if not exists contracts_chain_address_key on public.contracts (chain_id, address);
create unique index if not exists contracts_chain_tx_key      on public.contracts (chain_id, tx_hash);

alter table public.transactions drop constraint if exists transactions_tx_hash_key;
create unique index if not exists transactions_chain_tx_key   on public.transactions (chain_id, tx_hash);

-- 72 was never a valid Arc chain id.
alter table public.contracts    alter column chain_id set default 5042002;
alter table public.agents       alter column chain_id set default 5042002;
alter table public.transactions alter column chain_id set default 5042002;

commit;
