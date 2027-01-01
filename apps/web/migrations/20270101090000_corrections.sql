-- Putting mistakes right.
-- A loan can be deleted with everything on it, and brought back for 30 days.
-- A payment is still never edited: a corrected one takes the place of the old one, which stays in the passbook, crossed out.
-- The terms of an open loan can be corrected, as long as they still fit what was recorded on it.

alter table public.loans add column deleted_at timestamptz;
alter table public.bank_loans add column deleted_at timestamptz;
revoke delete on public.loans, public.bank_loans from authenticated;

create function public.delete_loan(which uuid) returns void
language sql security definer set search_path = '' as $$
  update public.loans set deleted_at = now() where id = which and owner_id = auth.uid() and deleted_at is null;
  update public.bank_loans set deleted_at = now() where id = which and owner_id = auth.uid() and deleted_at is null;
$$;

create function public.restore_loan(which uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare link public.funding_links;
begin
  update public.loans set deleted_at = null where id = which and owner_id = auth.uid();
  update public.bank_loans set deleted_at = null where id = which and owner_id = auth.uid();
  -- The bank's money may have been linked to another loan meanwhile. A link that no longer fits is left out.
  for link in
    delete from public.funding_links f using public.loans l, public.bank_loans b
    where l.id = f.loan_id and b.id = f.bank_loan_id and which in (l.id, b.id) and f.owner_id = auth.uid() and l.deleted_at is null and b.deleted_at is null
    returning f.*
  loop
    begin
      insert into public.funding_links values (link.*);
    exception when check_violation then null;
    end;
  end loop;
end $$;

-- For good, with everything on them. Only the functions below call it, for loans that were deleted before.
create function public.erase_loans(which uuid[]) returns void
language sql security definer set search_path = '' as $$
  delete from public.ledger_reversals v using public.ledger_entries e where e.id = v.entry_id and (e.loan_id = any (which) or e.bank_loan_id = any (which));
  delete from public.ledger_entries e where e.loan_id = any (which) or e.bank_loan_id = any (which);
  delete from public.loans where id = any (which);
  delete from public.bank_loans where id = any (which);
$$;
create function public.erase_loan(which uuid) returns void
language sql security definer set search_path = '' as $$
  select public.erase_loans(array(
    select id from public.loans where id = which and owner_id = auth.uid() and deleted_at is not null
    union all select id from public.bank_loans where id = which and owner_id = auth.uid() and deleted_at is not null));
$$;
create function public.erase_old_loans() returns void
language sql security definer set search_path = '' as $$
  select public.erase_loans(array(
    select id from public.loans where deleted_at < now() - interval '30 days'
    union all select id from public.bank_loans where deleted_at < now() - interval '30 days'));
$$;
-- A person can be deleted once they have no loans in the book. Their deleted loans go with them.
create function public.erase_loans_of_person() returns trigger
language plpgsql security definer set search_path = '' as $$
declare gone uuid[] := array(select id from public.loans where borrower_id = old.id and deleted_at is not null);
begin
  if gone <> '{}' then perform public.erase_loans(gone); end if;
  return old;
end $$;
create trigger erase_loans_of_person before delete on public.borrowers for each row execute function public.erase_loans_of_person();
revoke execute on function public.delete_loan, public.restore_loan, public.erase_loan from public, anon;
revoke execute on function public.erase_loans, public.erase_old_loans, public.erase_loans_of_person from public, anon, authenticated;
grant execute on function public.delete_loan, public.restore_loan, public.erase_loan to authenticated;

-- Another device may still send something for a loan that is gone.
create function public.check_not_deleted() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.loans where id = new.loan_id and deleted_at is not null)
    or exists (select 1 from public.bank_loans where id = new.bank_loan_id and deleted_at is not null) then
    raise exception 'loan is deleted' using errcode = '23514';
  end if;
  return new;
end $$;
do $$
declare t text;
begin
  foreach t in array array['ledger_entries', 'closings', 'rate_changes', 'documents', 'funding_links'] loop
    execute format('create trigger check_not_deleted before insert on public.%I for each row execute function public.check_not_deleted()', t);
  end loop;
end $$;

-- Correcting a payment. The old one is reversed by the same insert, so neither can be lost or counted twice.
alter table public.ledger_entries
  add column corrects_id uuid, -- the payment this one takes the place of
  add check (corrects_id <> payment_id);
create or replace view public.active_ledger_entries with (security_invoker = true) as
  select e.* from public.ledger_entries e
  where not exists (select 1 from public.ledger_reversals r where r.entry_id = e.id);
create function public.check_correction() returns trigger
language plpgsql set search_path = '' as $$
begin
  if not exists (select 1 from public.active_ledger_entries e where e.payment_id = new.corrects_id and e.owner_id = new.owner_id
      and e.loan_id is not distinct from new.loan_id and e.bank_loan_id is not distinct from new.bank_loan_id) then
    raise exception 'entry was already changed' using errcode = '23514';
  end if;
  return new;
end $$;
create function public.reverse_corrected() returns trigger
language plpgsql set search_path = '' as $$
begin
  insert into public.ledger_reversals (entry_id, owner_id, reason)
    select e.id, e.owner_id, 'corrected' from public.active_ledger_entries e where e.payment_id = new.corrects_id and e.owner_id = new.owner_id
    on conflict do nothing;
  return null;
end $$;
create trigger check_correction before insert on public.ledger_entries for each row when (new.corrects_id is not null) execute function public.check_correction();
create trigger reverse_corrected after insert on public.ledger_entries for each row when (new.corrects_id is not null) execute function public.reverse_corrected();

-- What is still out of a bank loan: what was lent from it, less what those borrowers have paid back.
create function public.in_use(bank uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(least(f.amount_paise, greatest(l.principal_paise - (
      select coalesce(sum(e.amount_paise), 0) from public.ledger_entries e
      where e.loan_id = l.id and e.kind = 'principal' and not exists (select 1 from public.ledger_reversals r where r.entry_id = e.id)
    ), 0))), 0)::bigint
  from public.funding_links f join public.loans l on l.id = f.loan_id
  where f.bank_loan_id = bank and l.deleted_at is null
$$;
revoke execute on function public.in_use from public, anon, authenticated;
create or replace function public.check_funding() returns trigger
language plpgsql security definer set search_path = '' as $$
declare loan_cap bigint; bank_cap bigint;
begin
  select principal_paise into loan_cap from public.loans where id = new.loan_id and owner_id = new.owner_id for update;
  select principal_paise into bank_cap from public.bank_loans where id = new.bank_loan_id and owner_id = new.owner_id for update;
  if new.amount_paise + (select coalesce(sum(f.amount_paise), 0) from public.funding_links f join public.bank_loans b on b.id = f.bank_loan_id where f.loan_id = new.loan_id and b.deleted_at is null) > loan_cap then
    raise exception 'funding exceeds the loan given' using errcode = '23514';
  end if;
  if new.amount_paise + public.in_use(new.bank_loan_id) > bank_cap then
    raise exception 'funding exceeds the bank loan' using errcode = '23514';
  end if;
  return new;
end $$;

-- Correcting what a loan was agreed on.
create function public.check_terms() returns trigger
language plpgsql security definer set search_path = '' as $$
declare linked bigint;
begin
  if exists (select 1 from public.closings where loan_id = new.id or bank_loan_id = new.id) then
    raise exception 'loan is closed' using errcode = '23514';
  end if;
  if new.start_date not between date '1950-01-01' and public.latest_day() then
    raise exception 'start date is out of range' using errcode = '23514';
  end if;
  if exists (select 1 from public.ledger_entries e where (e.loan_id = new.id or e.bank_loan_id = new.id) and e.paid_on < new.start_date
      and not exists (select 1 from public.ledger_reversals r where r.entry_id = e.id))
    or exists (select 1 from public.rate_changes where (loan_id = new.id or bank_loan_id = new.id) and changed_on < new.start_date) then
    raise exception 'something on it is older than the start' using errcode = '23514';
  end if;
  if tg_table_name = 'bank_loans' then
    linked := public.in_use(new.id);
  else
    select coalesce(sum(f.amount_paise), 0) into linked from public.funding_links f join public.bank_loans b on b.id = f.bank_loan_id where f.loan_id = new.id and b.deleted_at is null;
  end if;
  if linked > new.principal_paise then
    raise exception 'more than that is linked to it' using errcode = '23514';
  end if;
  return new;
end $$;
revoke execute on function public.check_terms from public, anon, authenticated;
create trigger check_terms before update of borrower_id, principal_paise, annual_bps, start_date, compounding on public.loans
  for each row execute function public.check_terms();
create trigger check_terms before update of principal_paise, annual_bps, start_date, repayment, first_due_on, emi_months, emi_paise on public.bank_loans
  for each row execute function public.check_terms();
grant update (borrower_id, principal_paise, annual_bps, start_date, compounding) on public.loans to authenticated;
grant update (principal_paise, annual_bps, start_date, repayment, first_due_on, emi_months, emi_paise) on public.bank_loans to authenticated;

-- The book without deleted loans, or anything on them.
create or replace function public.book_of(who text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with gone as materialized (
    select id from public.loans where owner_id = who and deleted_at is not null
    union all select id from public.bank_loans where owner_id = who and deleted_at is not null
  )
  select jsonb_build_object(
    'borrowers', (select coalesce(jsonb_agg(to_jsonb(b) order by b.name, b.id), '[]') from public.borrowers b where b.owner_id = who),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'borrower_id', p.borrower_id)), '[]') from public.photos p where p.owner_id = who),
    'loans', (select coalesce(jsonb_agg(to_jsonb(l) order by l.start_date desc, l.number desc), '[]') from public.loans l where l.owner_id = who and l.deleted_at is null),
    'bankLoans', (select coalesce(jsonb_agg(to_jsonb(k) order by k.start_date desc, k.id), '[]') from public.bank_loans k where k.owner_id = who and k.deleted_at is null),
    'rates', (select coalesce(jsonb_agg(to_jsonb(r) order by r.changed_on, r.id), '[]') from public.rate_changes r where r.owner_id = who and coalesce(r.loan_id, r.bank_loan_id) not in (select id from gone)),
    'links', (select coalesce(jsonb_agg(to_jsonb(f) order by f.loan_id, f.bank_loan_id), '[]') from public.funding_links f where f.owner_id = who and f.loan_id not in (select id from gone) and f.bank_loan_id not in (select id from gone)),
    'entries', (select coalesce(jsonb_agg(to_jsonb(e) order by e.paid_on, e.created_at, e.id), '[]') from public.ledger_entries e where e.owner_id = who and coalesce(e.loan_id, e.bank_loan_id) not in (select id from gone)),
    'reversals', (select coalesce(jsonb_agg(jsonb_build_object('entry_id', v.entry_id, 'reason', v.reason)), '[]') from public.ledger_reversals v join public.ledger_entries e on e.id = v.entry_id where v.owner_id = who and coalesce(e.loan_id, e.bank_loan_id) not in (select id from gone)),
    'closings', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.closings c where c.owner_id = who and coalesce(c.loan_id, c.bank_loan_id) not in (select id from gone)),
    'followUps', (select coalesce(jsonb_agg(to_jsonb(u) order by u.created_at desc, u.id), '[]') from public.follow_ups u where u.owner_id = who and u.loan_id not in (select id from gone)),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'loan_id', d.loan_id, 'bank_loan_id', d.bank_loan_id, 'kind', d.kind, 'file_name', d.file_name, 'mime_type', d.mime_type, 'size_bytes', d.size_bytes, 'created_at', d.created_at) order by d.created_at, d.id), '[]') from public.documents d where d.owner_id = who and coalesce(d.loan_id, d.bank_loan_id) not in (select id from gone)),
    'lender', (select to_jsonb(n) from public.lender_profiles n where n.owner_id = who)
  )
$$;
create function public.deleted_of(who text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(d order by d.deleted_at desc), '[]') from (
    select l.id, 'lent' as side, b.name, l.number, l.principal_paise, l.start_date, l.deleted_at from public.loans l join public.borrowers b on b.id = l.borrower_id where l.owner_id = who and l.deleted_at is not null
    union all select k.id, 'owe', k.bank_name, null, k.principal_paise, k.start_date, k.deleted_at from public.bank_loans k where k.owner_id = who and k.deleted_at is not null
  ) d
$$;
revoke execute on function public.deleted_of from public, anon, authenticated;
create or replace function public.my_book() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.book_of(auth.uid()) || jsonb_build_object('agreed', public.agreed_by(auth.uid()), 'deleted', public.deleted_of(auth.uid()))
$$;

-- Right after a large import the database does not know yet how many rows came in. Deleting an account would then read all of its
-- entries once for every loan, and take minutes. Counting them first keeps it at seconds.
create function public.count_rows() returns void
language plpgsql security definer set search_path = '' as $$
begin
  analyze public.loans, public.bank_loans, public.ledger_entries;
end $$;
revoke execute on function public.count_rows from public, anon, authenticated;
