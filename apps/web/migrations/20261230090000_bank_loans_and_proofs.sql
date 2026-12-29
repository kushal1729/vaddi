-- Bank loans: what kind, how they are repaid, and when.
alter table public.bank_loans
  add column kind text not null default 'other' check (kind in ('gold', 'home', 'personal', 'other')),
  add column repayment text not null default 'interest' check (repayment in ('emi', 'interest', 'bullet')),
  add column first_due_on date,            -- first EMI or interest date; later ones fall on the same day each month
  add column ends_on date,                 -- the day the whole loan must be repaid or renewed
  add column emi_paise bigint check (emi_paise > 0),
  add constraint dates_in_order check (first_due_on > start_date and ends_on > start_date),
  add constraint repayment_details check (
    case repayment
      when 'emi' then first_due_on is not null and emi_paise is not null and emi_months is not null
      when 'interest' then first_due_on is not null
      else ends_on is not null
    end);

-- A floating rate: each row applies from its day onwards.
create table public.bank_rate_changes (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  bank_loan_id uuid not null,
  annual_bps integer not null check (annual_bps between 0 and 100000),
  changed_on date not null,
  created_at timestamptz not null default now(),
  unique (bank_loan_id, changed_on),
  foreign key (bank_loan_id, owner_id) references public.bank_loans (id, owner_id) on delete cascade
);
create index on public.bank_rate_changes (owner_id);

-- One payment can cover interest and principal, so its rows share payment_id and are reversed together.
alter table public.ledger_entries
  add column payment_id uuid not null default gen_random_uuid(),
  add column is_emi boolean not null default false,
  add check (not is_emi or bank_loan_id is not null);
create index on public.ledger_entries (payment_id);

-- select * was fixed when the view was made, so it needs remaking to include the new columns.
create or replace view public.active_ledger_entries with (security_invoker = true) as
  select e.* from public.ledger_entries e
  where not exists (select 1 from public.ledger_reversals r where r.entry_id = e.id);

-- Promissory notes, cheques, gold receipts.
-- shortcut: files live in Postgres, so access rules and backups cover them; move to S3 when they near the plan's database size.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  loan_id uuid,
  bank_loan_id uuid,
  kind text not null check (kind in ('promissory_note', 'cheque', 'agreement', 'gold_receipt', 'id_proof', 'other')),
  file_name text not null check (length(file_name) between 1 and 200),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp', 'application/pdf')),
  content bytea not null check (octet_length(content) between 1 and 4194304),
  size_bytes integer generated always as (octet_length(content)) stored,
  created_at timestamptz not null default now(),
  check (num_nonnulls(loan_id, bank_loan_id) = 1),
  foreign key (loan_id, owner_id) references public.loans (id, owner_id) on delete cascade,
  foreign key (bank_loan_id, owner_id) references public.bank_loans (id, owner_id) on delete cascade
);
create index on public.documents (owner_id);
create index on public.documents (loan_id);
create index on public.documents (bank_loan_id);

-- A loan entered by mistake can be deleted with its links and files. Its ledger still blocks that once a payment exists.
alter table public.funding_links
  drop constraint funding_links_loan_id_owner_id_fkey,
  drop constraint funding_links_bank_loan_id_owner_id_fkey,
  add foreign key (loan_id, owner_id) references public.loans (id, owner_id) on delete cascade,
  add foreign key (bank_loan_id, owner_id) references public.bank_loans (id, owner_id) on delete cascade;

alter table public.bank_rate_changes enable row level security;
alter table public.documents enable row level security;
create policy own on public.bank_rate_changes to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.documents to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, delete on public.bank_rate_changes to authenticated;
grant select, insert, delete on public.documents to authenticated;

-- Money a borrower has paid back can be lent again, so only what is still out counts against the bank loan.
create or replace function public.check_funding() returns trigger
language plpgsql security definer set search_path = '' as $$
declare loan_cap bigint; bank_cap bigint; still_out bigint;
begin
  select principal_paise into loan_cap from public.loans
    where id = new.loan_id and owner_id = new.owner_id for update;
  select principal_paise into bank_cap from public.bank_loans
    where id = new.bank_loan_id and owner_id = new.owner_id for update;
  if new.amount_paise + (select coalesce(sum(amount_paise), 0) from public.funding_links where loan_id = new.loan_id) > loan_cap then
    raise exception 'funding exceeds the loan given' using errcode = '23514';
  end if;
  select coalesce(sum(least(f.amount_paise, greatest(l.principal_paise - (
      select coalesce(sum(e.amount_paise), 0) from public.ledger_entries e
      where e.loan_id = l.id and e.kind = 'principal'
        and not exists (select 1 from public.ledger_reversals r where r.entry_id = e.id)
    ), 0))), 0) into still_out
    from public.funding_links f join public.loans l on l.id = f.loan_id
    where f.bank_loan_id = new.bank_loan_id;
  if new.amount_paise + still_out > bank_cap then
    raise exception 'funding exceeds the bank loan' using errcode = '23514';
  end if;
  return new;
end $$;
