-- People. A name never identifies anyone: two people may share one, and a loan points at its person by id.
-- Names are kept in lower case with single spaces, and shown with capitals.
create function public.tidy_person() returns trigger
language plpgsql set search_path = '' as $$
begin
  -- Control and direction-changing characters can make one name look like another. Joiners stay: Telugu and Hindi need them.
  new.name := lower(btrim(regexp_replace(regexp_replace(new.name, '[\u0001-\u001F\u007F\u200B\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]', ' ', 'g'), '\s+', ' ', 'g')));
  return new;
end $$;
create trigger tidy_person before insert or update of name on public.borrowers
  for each row execute function public.tidy_person();
update public.borrowers set name = name;

alter table public.borrowers
  add column place text check (length(place) <= 120),
  add column language text check (language in ('en', 'te', 'hi')), -- for reminders; null: the same as the app
  add check (length(phone) <= 20),
  add check (length(notes) <= 1000);
grant update (place, language) on public.borrowers to authenticated;

-- One small picture per person, and one of the owner (borrower_id null). A new picture is a new row, so a device can keep the old id's copy safely.
create table public.photos (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  borrower_id uuid,
  content bytea not null check (octet_length(content) <= 60000 and substr(content, 1, 3) = '\xffd8ff'),
  created_at timestamptz not null default now(),
  unique nulls not distinct (owner_id, borrower_id),
  foreign key (borrower_id, owner_id) references public.borrowers (id, owner_id) on delete cascade
);
alter table public.photos enable row level security;
create policy own on public.photos to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, delete on public.photos to authenticated;

-- Every loan is its own record, with a number that tells it apart from another loan to the same person.
alter table public.loans
  add column number integer not null default 0, -- always set by the trigger below
  add column ends_on date,                      -- the day the borrower agreed to return the principal
  add column pledged text check (length(pledged) <= 500),
  add column guarantor text check (length(guarantor) <= 200),
  add column note_until date,                   -- the last day the promissory note is good for
  add check (ends_on > start_date),
  add check (length(notes) <= 1000);
update public.loans l set number = n.number
  from (select id, row_number() over (partition by owner_id order by created_at, id) as number from public.loans) n where n.id = l.id;
alter table public.loans add unique (owner_id, number);
grant update (ends_on, pledged, guarantor, note_until) on public.loans to authenticated;
create function public.number_loan() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('loan number ' || new.owner_id, 0));
  select coalesce(max(number), 0) + 1 into new.number from public.loans where owner_id = new.owner_id;
  return new;
end $$;
revoke all on function public.number_loan() from public;
create trigger number_loan before insert on public.loans for each row execute function public.number_loan();

-- A loan ends when it is repaid, when the last few rupees are let go, or when the money is lost.
create table public.closings (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  loan_id uuid unique,
  bank_loan_id uuid unique,
  reason text not null check (reason in ('settled', 'written_off')),
  closed_on date not null,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  check (num_nonnulls(loan_id, bank_loan_id) = 1),
  check (reason = 'settled' or loan_id is not null),
  foreign key (loan_id, owner_id) references public.loans (id, owner_id) on delete cascade,
  foreign key (bank_loan_id, owner_id) references public.bank_loans (id, owner_id) on delete cascade
);
create index on public.closings (owner_id);
alter table public.closings enable row level security;
create policy own on public.closings to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, delete on public.closings to authenticated;

alter table public.ledger_entries
  add column mode text check (mode in ('cash', 'upi', 'bank', 'cheque')),
  add check (length(note) <= 500);
alter table public.ledger_reversals add check (length(reason) <= 500);
create or replace view public.active_ledger_entries with (security_invoker = true) as
  select e.* from public.ledger_entries e
  where not exists (select 1 from public.ledger_reversals r where r.entry_id = e.id);

-- Dates. The latest "today" anywhere in the world is at most one day ahead of UTC.
create function public.latest_day() returns date language sql stable set search_path = '' as $$ select (now() at time zone 'UTC')::date + 1 $$;
create function public.check_start() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.start_date not between date '1950-01-01' and public.latest_day() then
    raise exception 'start date is out of range' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_start before insert on public.loans for each row execute function public.check_start();
create trigger check_start before insert on public.bank_loans for each row execute function public.check_start();

create or replace function public.check_paid_on() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.paid_on > public.latest_day() then
    raise exception 'payment is in the future' using errcode = '23514';
  end if;
  -- The interest engine cannot place a payment made before its loan began.
  if exists (select 1 from public.loans where id = new.loan_id and start_date > new.paid_on)
    or exists (select 1 from public.bank_loans where id = new.bank_loan_id and start_date > new.paid_on) then
    raise exception 'payment is before the loan started' using errcode = '23514';
  end if;
  if exists (select 1 from public.closings where loan_id = new.loan_id or bank_loan_id = new.bank_loan_id) then
    raise exception 'loan is closed' using errcode = '23514';
  end if;
  return new;
end $$;
create function public.check_reversal() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.ledger_entries e join public.closings c on c.loan_id = e.loan_id or c.bank_loan_id = e.bank_loan_id where e.id = new.entry_id) then
    raise exception 'loan is closed' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_reversal before insert on public.ledger_reversals for each row execute function public.check_reversal();
create function public.check_closing() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.closed_on > public.latest_day()
    or exists (select 1 from public.loans where id = new.loan_id and start_date > new.closed_on)
    or exists (select 1 from public.bank_loans where id = new.bank_loan_id and start_date > new.closed_on)
    or exists (select 1 from public.active_ledger_entries e where (e.loan_id = new.loan_id or e.bank_loan_id = new.bank_loan_id) and e.paid_on > new.closed_on) then
    raise exception 'closing date is out of range' using errcode = '23514';
  end if;
  return new;
end $$;
create trigger check_closing before insert on public.closings for each row execute function public.check_closing();

-- What was done to collect: reminders, calls, visits, and promises to pay.
create table public.follow_ups (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  loan_id uuid not null,
  kind text not null check (kind in ('reminder', 'call', 'visit', 'promise')),
  promised_on date,
  note text check (length(note) <= 500),
  created_at timestamptz not null default now(),
  check ((kind = 'promise') = (promised_on is not null)),
  foreign key (loan_id, owner_id) references public.loans (id, owner_id) on delete cascade
);
create index on public.follow_ups (owner_id);
create index on public.follow_ups (loan_id);
alter table public.follow_ups enable row level security;
create policy own on public.follow_ups to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, delete on public.follow_ups to authenticated;

-- Where the lender works, how they appear on statements and receipts, and the customs they follow.
create table public.lender_profiles (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  business text check (length(business) <= 100),
  phone text check (length(phone) <= 20),
  address text check (length(address) <= 300),
  licence_no text check (length(licence_no) <= 60),
  licence_until date,
  most_vaddi integer check (most_vaddi between 1 and 2000), -- a limit to warn at, in hundredths per 100 a month
  country text not null default 'IN' check (country ~ '^[A-Z]{2}$'), -- decides the currency and the phone code
  time_zone text not null default 'Asia/Kolkata' check (length(time_zone) <= 60),
  broken_month text not null default 'days' check (broken_month in ('days', 'half', 'full')), -- how a month that has not ended is charged when a loan is closed
  updated_at timestamptz not null default now()
);
alter table public.lender_profiles enable row level security;
create policy own on public.lender_profiles to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.lender_profiles to authenticated;

-- The whole book in one answer, all from the same moment. Files and pictures are listed, not included.
create function public.book_of(who text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'borrowers', (select coalesce(jsonb_agg(to_jsonb(b) order by b.name, b.id), '[]') from public.borrowers b where b.owner_id = who),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'borrower_id', p.borrower_id)), '[]') from public.photos p where p.owner_id = who),
    'loans', (select coalesce(jsonb_agg(to_jsonb(l) order by l.start_date desc, l.number desc), '[]') from public.loans l where l.owner_id = who),
    'bankLoans', (select coalesce(jsonb_agg(to_jsonb(k) order by k.start_date desc, k.id), '[]') from public.bank_loans k where k.owner_id = who),
    'rates', (select coalesce(jsonb_agg(to_jsonb(r) order by r.changed_on, r.id), '[]') from public.bank_rate_changes r where r.owner_id = who),
    'links', (select coalesce(jsonb_agg(to_jsonb(f) order by f.loan_id, f.bank_loan_id), '[]') from public.funding_links f where f.owner_id = who),
    'entries', (select coalesce(jsonb_agg(to_jsonb(e) order by e.paid_on, e.created_at, e.id), '[]') from public.ledger_entries e where e.owner_id = who),
    'reversals', (select coalesce(jsonb_agg(jsonb_build_object('entry_id', v.entry_id, 'reason', v.reason)), '[]') from public.ledger_reversals v where v.owner_id = who),
    'closings', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.closings c where c.owner_id = who),
    'followUps', (select coalesce(jsonb_agg(to_jsonb(u) order by u.created_at desc, u.id), '[]') from public.follow_ups u where u.owner_id = who),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'loan_id', d.loan_id, 'bank_loan_id', d.bank_loan_id, 'kind', d.kind, 'file_name', d.file_name, 'mime_type', d.mime_type, 'size_bytes', d.size_bytes, 'created_at', d.created_at) order by d.created_at, d.id), '[]') from public.documents d where d.owner_id = who),
    'lender', (select to_jsonb(n) from public.lender_profiles n where n.owner_id = who)
  )
$$;
revoke execute on function public.book_of from public, anon, authenticated;
create function public.my_book() returns jsonb
language sql stable security definer set search_path = '' as $$ select public.book_of(auth.uid()) $$;
revoke execute on function public.my_book from public, anon;
grant execute on function public.my_book to authenticated;

-- What a connected app may read: names, amounts and dates. No phone numbers, places, notes, pledges, pictures or proofs.
create or replace function public.shared_book(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who text;
  book jsonb;
begin
  update public.connections c set last_used_at = now()
  where c.secret_hash = sha256(convert_to(token, 'UTF8')) and c.redeemed and c.expires_at > now()
  returning c.owner_id into who;
  if who is null then return null; end if;
  book := public.book_of(who);
  return jsonb_build_object(
    'borrowers', (select coalesce(jsonb_agg(jsonb_build_object('id', b->'id', 'name', b->'name')), '[]') from jsonb_array_elements(book->'borrowers') b),
    'loans', (select coalesce(jsonb_agg(l - '{notes,pledged,guarantor}'::text[]), '[]') from jsonb_array_elements(book->'loans') l),
    'bankLoans', (select coalesce(jsonb_agg(k - 'notes'), '[]') from jsonb_array_elements(book->'bankLoans') k),
    'rates', book->'rates',
    'links', book->'links',
    'entries', (select coalesce(jsonb_agg(e - 'note'), '[]') from jsonb_array_elements(book->'entries') e),
    'reversals', (select coalesce(jsonb_agg(v || '{"reason": ""}'), '[]') from jsonb_array_elements(book->'reversals') v),
    'closings', (select coalesce(jsonb_agg(c - 'note'), '[]') from jsonb_array_elements(book->'closings') c),
    'photos', '[]'::jsonb, 'followUps', '[]'::jsonb, 'documents', '[]'::jsonb, 'lender', null
  );
end $$;
