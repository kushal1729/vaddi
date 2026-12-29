-- The interest engine cannot place a payment made before its loan began.
create function public.check_paid_on() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.loans where id = new.loan_id and start_date > new.paid_on)
    or exists (select 1 from public.bank_loans where id = new.bank_loan_id and start_date > new.paid_on) then
    raise exception 'payment is before the loan started' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_paid_on before insert on public.ledger_entries
  for each row execute function public.check_paid_on();
