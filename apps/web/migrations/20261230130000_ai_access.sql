-- Pro: by request, without payment for now. Users cannot approve themselves: they have no grant on approved_at.
create table public.pro_requests (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  requested_at timestamptz not null default now(),
  approved_at timestamptz
);
alter table public.pro_requests enable row level security;
create policy own on public.pro_requests to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert (owner_id) on public.pro_requests to authenticated;

-- Only Pro users can spend the app's own AI allowance.
drop policy own on public.assistant_usage;
create policy own_read on public.assistant_usage for select to authenticated using ((select auth.uid()) = owner_id);
create policy pro_insert on public.assistant_usage for insert to authenticated with check (
  (select auth.uid()) = owner_id
  and exists (select 1 from public.pro_requests r where r.owner_id = (select auth.uid()) and r.approved_at is not null)
);

-- A user's own key for an AI service. It is encrypted with a secret only the web server has.
create table public.ai_keys (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  provider text not null check (provider in ('claude', 'chatgpt', 'gemini', 'groq')),
  last4 text not null check (length(last4) = 4),
  sealed text not null check (length(sealed) <= 2000),
  created_at timestamptz not null default now()
);
alter table public.ai_keys enable row level security;
create policy own on public.ai_keys to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, update, delete on public.ai_keys to authenticated;

-- AI apps the user let read the book. Holds a hash of the one-time code, then of the access token, never either one.
create table public.connections (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references auth."user"(id) on delete cascade,
  app text not null check (length(app) between 1 and 100),
  client_id text not null check (length(client_id) <= 4000),
  redirect_uri text not null check (length(redirect_uri) <= 2000),
  challenge text not null check (length(challenge) = 43),
  secret_hash bytea not null unique,
  redeemed boolean not null default false,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  last_used_at timestamptz
);
create index on public.connections (owner_id);
alter table public.connections enable row level security;
create policy own on public.connections to authenticated using ((select auth.uid()) = owner_id);
grant select (id, owner_id, app, redeemed, created_at, expires_at, last_used_at), delete on public.connections to authenticated;

-- The user pressed Allow: a code that works once, within 5 minutes, and only for the app that asked.
create function public.allow_connection(app text, client_id text, redirect_uri text, challenge text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from public.connections c where c.owner_id = auth.uid() and (not c.redeemed or c.expires_at < now());
  insert into public.connections (owner_id, app, client_id, redirect_uri, challenge, secret_hash, expires_at)
  values (auth.uid(), app, client_id, redirect_uri, challenge, sha256(convert_to(code, 'UTF8')), now() + interval '5 minutes');
  return code;
end $$;
revoke execute on function public.allow_connection from public, anon;
grant execute on function public.allow_connection to authenticated;

-- The app swaps its code for a token that lasts 30 days. Null when anything does not match.
create function public.redeem_code(code text, verifier text, client_id text, redirect_uri text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  token text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  update public.connections c
  set secret_hash = sha256(convert_to(token, 'UTF8')), redeemed = true, expires_at = now() + interval '30 days'
  where c.secret_hash = sha256(convert_to(redeem_code.code, 'UTF8')) and not c.redeemed and c.expires_at > now()
    and c.client_id = redeem_code.client_id and c.redirect_uri = redeem_code.redirect_uri
    and c.challenge = translate(encode(sha256(convert_to(verifier, 'UTF8')), 'base64'), '+/=', '-_');
  return case when found then token end;
end $$;
revoke execute on function public.redeem_code from public;
grant execute on function public.redeem_code to anon, authenticated;

-- What a connected app may read: names, amounts and dates. No phone numbers, notes or proofs.
create function public.shared_book(token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  who text;
begin
  update public.connections c set last_used_at = now()
  where c.secret_hash = sha256(convert_to(token, 'UTF8')) and c.redeemed and c.expires_at > now()
  returning c.owner_id into who;
  if who is null then return null; end if;
  return jsonb_build_object(
    'borrowers', (select coalesce(jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name, b.id), '[]') from public.borrowers b where b.owner_id = who),
    'loans', (select coalesce(jsonb_agg(to_jsonb(l) - 'notes' order by l.start_date desc, l.id), '[]') from public.loans l where l.owner_id = who),
    'bankLoans', (select coalesce(jsonb_agg(to_jsonb(k) - 'notes' order by k.start_date desc, k.id), '[]') from public.bank_loans k where k.owner_id = who),
    'rates', (select coalesce(jsonb_agg(to_jsonb(r) order by r.changed_on, r.id), '[]') from public.bank_rate_changes r where r.owner_id = who),
    'links', (select coalesce(jsonb_agg(to_jsonb(f) order by f.loan_id, f.bank_loan_id), '[]') from public.funding_links f where f.owner_id = who),
    'entries', (select coalesce(jsonb_agg(to_jsonb(e) - 'note' order by e.paid_on, e.created_at, e.id), '[]') from public.ledger_entries e where e.owner_id = who),
    'reversals', (select coalesce(jsonb_agg(jsonb_build_object('entry_id', v.entry_id, 'reason', '')), '[]') from public.ledger_reversals v where v.owner_id = who),
    'documents', '[]'::jsonb
  );
end $$;
revoke execute on function public.shared_book from public;
grant execute on function public.shared_book to anon, authenticated;
