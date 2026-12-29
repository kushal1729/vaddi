-- What the owner agreed to, and when. The newest row for a topic is the answer; taking it back adds a row.
create table public.consents (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  topic text not null check (topic in ('terms', 'ai')),
  version text not null check (length(version) <= 20),
  given boolean not null,
  created_at timestamptz not null default now()
);
create index on public.consents (owner_id, topic, id);
alter table public.consents enable row level security;
create policy own on public.consents to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert (topic, version, given) on public.consents to authenticated;

-- Messages to the people who run the app: a problem, a privacy request, or an AI answer that should not have been given.
create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  kind text not null check (kind in ('problem', 'privacy', 'idea', 'ai_answer')),
  message text not null check (length(message) between 1 and 12000),
  created_at timestamptz not null default now()
);
create index on public.feedback (owner_id);
alter table public.feedback enable row level security;
create policy own on public.feedback to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert (id, kind, message) on public.feedback to authenticated;

-- Browsers that may be sent alerts. Only real push services: the server sends requests to these addresses.
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null references auth."user"(id) on delete cascade,
  endpoint text not null unique check (length(endpoint) <= 1000 and endpoint ~ '^https://(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)/'),
  p256dh text not null check (length(p256dh) <= 200),
  auth text not null check (length(auth) <= 100),
  language text not null check (language in ('en', 'te', 'hi')),
  created_at timestamptz not null default now()
);
create index on public.push_subscriptions (owner_id);
alter table public.push_subscriptions enable row level security;
create policy own on public.push_subscriptions to authenticated using ((select auth.uid()) = owner_id);
grant select, delete on public.push_subscriptions to authenticated;
-- A browser belongs to whoever turned alerts on there last, so the person before never gets the next one's alerts.
create function public.save_push(endpoint text, p256dh text, auth text, language text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.push_subscriptions s where s.endpoint = save_push.endpoint;
  insert into public.push_subscriptions (owner_id, endpoint, p256dh, auth, language)
  values (auth.uid(), save_push.endpoint, save_push.p256dh, save_push.auth, save_push.language);
end $$;
revoke execute on function public.save_push from public, anon;
grant execute on function public.save_push to authenticated;

-- One row per owner per day, so running the daily job twice still sends one alert.
create table public.alert_days (
  owner_id text not null references auth."user"(id) on delete cascade,
  day date not null,
  primary key (owner_id, day)
);
alter table public.alert_days enable row level security;

-- A file must be what it says it is.
alter table public.documents add check (
  case mime_type
    when 'image/jpeg' then substr(content, 1, 3) = '\xffd8ff'
    when 'image/png' then substr(content, 1, 8) = '\x89504e470d0a1a0a'
    when 'image/webp' then substr(content, 1, 4) = '\x52494646' and substr(content, 9, 4) = '\x57454250'
    else substr(content, 1, 5) = '\x255044462d'
  end) not valid;

-- Far more than one person needs, and little enough that one account cannot fill the database.
create function public.check_limit() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  used bigint;
begin
  execute format('select count(*) from public.%I where owner_id in (select owner_id from added)', tg_table_name) into used;
  if used > tg_argv[0]::bigint then
    raise exception 'limit reached' using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function public.check_limit() from public;
create function public.check_storage() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if (select sum(size_bytes) from public.documents where owner_id in (select owner_id from added)) > tg_argv[0]::bigint then
    raise exception 'limit reached' using errcode = '23514';
  end if;
  return null;
end $$;
revoke all on function public.check_storage() from public;
do $$
declare
  t text;
  most int;
begin
  for t, most in select * from (values
    ('borrowers', 2000), ('loans', 5000), ('bank_loans', 500), ('bank_rate_changes', 2000), ('funding_links', 5000), ('ledger_entries', 60000),
    ('ledger_reversals', 10000), ('closings', 5500), ('follow_ups', 20000), ('documents', 500), ('photos', 2001), ('assistant_chats', 2000),
    ('assistant_answers', 10000), ('consents', 200), ('feedback', 200), ('connections', 50), ('push_subscriptions', 20)) as limits
  loop
    execute format('create trigger check_limit after insert on public.%I referencing new table as added for each statement execute function public.check_limit(%s)', t, most);
  end loop;
end $$;
create trigger check_storage after insert on public.documents referencing new table as added for each statement execute function public.check_storage(262144000); -- 250 MB

-- Allowing a second app no longer throws away the first one's code while that app is still redeeming it.
create or replace function public.allow_connection(app text, client_id text, redirect_uri text, challenge text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  code text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  delete from public.connections c where c.owner_id = auth.uid() and c.expires_at < now();
  insert into public.connections (owner_id, app, client_id, redirect_uri, challenge, secret_hash, expires_at)
  values (auth.uid(), app, client_id, redirect_uri, challenge, sha256(convert_to(code, 'UTF8')), now() + interval '5 minutes');
  return code;
end $$;
