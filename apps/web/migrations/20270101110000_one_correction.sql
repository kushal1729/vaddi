-- Two devices may correct the same payment at the same moment. Each then saw it as not corrected yet, and both new ones counted.
-- The second now waits for the first, and is refused like any other that comes too late.
create or replace function public.check_correction() returns trigger
language plpgsql set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.corrects_id::text, 0));
  if not exists (select 1 from public.active_ledger_entries e where e.payment_id = new.corrects_id and e.owner_id = new.owner_id
      and e.loan_id is not distinct from new.loan_id and e.bank_loan_id is not distinct from new.bank_loan_id) then
    raise exception 'entry was already changed' using errcode = '23514';
  end if;
  return new;
end $$;
