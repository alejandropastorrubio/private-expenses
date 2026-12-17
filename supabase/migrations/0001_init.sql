-- Expenses tracker — database setup.
-- The server only ever stores ciphertext: amounts, categories, notes and trips are encrypted
-- on the device (AES-256-GCM) before upload. Visible metadata: row id, timestamps, deleted flag.

-- Encrypted records (expenses and trips).
create table public.records (
  id uuid primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  ciphertext text not null check (length(ciphertext) < 20000),
  deleted boolean not null default false,
  client_updated_at timestamptz not null,
  updated_at timestamptz not null default now()
);
create index records_user_updated_idx on public.records (user_id, updated_at);

-- Vault description: the data key wrapped by each passkey and by the recovery key (all encrypted).
create table public.vault (
  user_id uuid primary key default auth.uid() references auth.users (id) on delete cascade,
  meta jsonb not null,
  updated_at timestamptz not null default now()
);

-- Server clock for the sync cursor; stale writes are ignored (last write wins by device time);
-- ids and owners can never change.
create or replace function public.records_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.client_updated_at < old.client_updated_at then
      return null;
    end if;
    new.id := old.id;
    new.user_id := old.user_id;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger records_touch before insert or update on public.records
for each row execute function public.records_touch();

create or replace function public.vault_touch() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.user_id := old.user_id;
  end if;
  new.updated_at := clock_timestamp();
  return new;
end $$;

create trigger vault_touch before insert or update on public.vault
for each row execute function public.vault_touch();

-- Row Level Security: only the owner, and only with two-factor login (aal2), can touch a row.
alter table public.records enable row level security;
alter table public.vault enable row level security;

create policy "owner with 2FA" on public.records for all to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2');

create policy "owner with 2FA" on public.vault for all to authenticated
  using ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2')
  with check ((select auth.uid()) = user_id and (select auth.jwt() ->> 'aal') = 'aal2');

revoke all on public.records, public.vault from anon;
