-- Money is whole paise; rates are yearly basis points. The 1e15 cap keeps values exact in JavaScript.
-- (id, owner_id) foreign keys stop a row from pointing at another owner's data.

create table public.borrowers (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  phone text,
  notes text,
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.loans (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  borrower_id uuid not null,
  principal_paise bigint not null check (principal_paise between 1 and 1000000000000000),
  annual_bps integer not null check (annual_bps between 0 and 100000),
  compounding text not null default 'none' check (compounding in ('none', 'yearly')),
  start_date date not null,
  notes text,
  created_at timestamptz not null default now(),
  unique (id, owner_id),
  foreign key (borrower_id, owner_id) references public.borrowers (id, owner_id)
);

create table public.bank_loans (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  bank_name text not null check (length(trim(bank_name)) between 1 and 200),
  principal_paise bigint not null check (principal_paise between 1 and 1000000000000000),
  annual_bps integer not null check (annual_bps between 0 and 100000),
  start_date date not null,
  emi_months integer check (emi_months between 1 and 600), -- null: interest-only
  notes text,
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);

create table public.funding_links (
  loan_id uuid not null,
  bank_loan_id uuid not null,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  amount_paise bigint not null check (amount_paise > 0),
  primary key (loan_id, bank_loan_id),
  foreign key (loan_id, owner_id) references public.loans (id, owner_id),
  foreign key (bank_loan_id, owner_id) references public.bank_loans (id, owner_id)
);

-- Append-only. The client may supply id, so an offline retry cannot record a payment twice.
create table public.ledger_entries (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  loan_id uuid,
  bank_loan_id uuid,
  kind text not null check (kind in ('interest', 'principal')),
  amount_paise bigint not null check (amount_paise between 1 and 1000000000000000),
  paid_on date not null,
  note text,
  created_at timestamptz not null default now(),
  unique (id, owner_id),
  check (num_nonnulls(loan_id, bank_loan_id) = 1),
  foreign key (loan_id, owner_id) references public.loans (id, owner_id),
  foreign key (bank_loan_id, owner_id) references public.bank_loans (id, owner_id)
);

-- A mistake is reversed, never edited.
create table public.ledger_reversals (
  entry_id uuid primary key,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  reason text not null check (length(trim(reason)) > 0),
  created_at timestamptz not null default now(),
  foreign key (entry_id, owner_id) references public.ledger_entries (id, owner_id)
);

create view public.active_ledger_entries with (security_invoker = true) as
  select e.* from public.ledger_entries e
  where not exists (select 1 from public.ledger_reversals r where r.entry_id = e.id);

create index on public.borrowers (owner_id);
create index on public.loans (owner_id);
create index on public.loans (borrower_id);
create index on public.bank_loans (owner_id);
create index on public.funding_links (owner_id);
create index on public.funding_links (bank_loan_id);
create index on public.ledger_entries (owner_id, paid_on);
create index on public.ledger_entries (loan_id);
create index on public.ledger_entries (bank_loan_id);
create index on public.ledger_reversals (owner_id);

-- Definer rights are needed to lock the parent rows, so two links added at once cannot both fit.
create function public.check_funding() returns trigger
language plpgsql security definer set search_path = '' as $$
declare loan_cap bigint; bank_cap bigint;
begin
  select principal_paise into loan_cap from public.loans
    where id = new.loan_id and owner_id = new.owner_id for update;
  select principal_paise into bank_cap from public.bank_loans
    where id = new.bank_loan_id and owner_id = new.owner_id for update;
  if new.amount_paise + (select coalesce(sum(amount_paise), 0) from public.funding_links where loan_id = new.loan_id) > loan_cap then
    raise exception 'funding exceeds the loan given' using errcode = '23514';
  end if;
  if new.amount_paise + (select coalesce(sum(amount_paise), 0) from public.funding_links where bank_loan_id = new.bank_loan_id) > bank_cap then
    raise exception 'funding exceeds the bank loan' using errcode = '23514';
  end if;
  return new;
end $$;
revoke all on function public.check_funding() from public;
create trigger check_funding before insert on public.funding_links
  for each row execute function public.check_funding();

alter table public.borrowers enable row level security;
alter table public.loans enable row level security;
alter table public.bank_loans enable row level security;
alter table public.funding_links enable row level security;
alter table public.ledger_entries enable row level security;
alter table public.ledger_reversals enable row level security;

create policy own on public.borrowers to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.loans to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.bank_loans to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.funding_links to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.ledger_entries to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.ledger_reversals to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);

-- Loan terms cannot be changed after creation. Deletes fail once anything refers to the row.
grant select, insert, delete, update (name, phone, notes) on public.borrowers to authenticated;
grant select, insert, delete, update (notes) on public.loans to authenticated;
grant select, insert, delete, update (notes) on public.bank_loans to authenticated;
grant select, insert, delete on public.funding_links to authenticated;
grant select, insert on public.ledger_entries, public.ledger_reversals to authenticated;
grant select on public.active_ledger_entries to authenticated;
