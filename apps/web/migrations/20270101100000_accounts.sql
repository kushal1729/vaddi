-- Signing in with a phone number, and running the app: who may, what they see, and a record of what they did.

-- A number to sign in with, beside the email. Nothing is sent to it, so nobody has shown that it is theirs: it only helps to find
-- the account, and the password decides. Two accounts may have the same one, so saving a number never tells who else uses it.
create table public.sign_in_phones (
  owner_id text primary key default auth.uid() references auth."user"(id) on delete cascade,
  phone text not null check (phone ~ '^[1-9][0-9]{7,14}$'), -- with its country code, digits only
  created_at timestamptz not null default now()
);
alter table public.sign_in_phones enable row level security;
create policy own on public.sign_in_phones to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, update (phone), delete on public.sign_in_phones to authenticated;

-- Tries to sign in with a number, kept for 15 minutes as hashes, so that nobody can guess passwords by the thousand.
create table public.sign_in_tries (
  id bigint generated always as identity primary key,
  who bytea not null,
  tried_at timestamptz not null default now()
);
create index on public.sign_in_tries (who, tried_at);
alter table public.sign_in_tries enable row level security;
create function public.may_try(who text, most integer) returns boolean
language plpgsql security definer set search_path = '' as $$
declare hashed bytea := sha256(convert_to(may_try.who, 'UTF8'));
begin
  perform pg_advisory_xact_lock(hashtextextended(may_try.who, 0)); -- a hundred tries at the same moment are counted one by one
  delete from public.sign_in_tries t where t.who = hashed and t.tried_at < now() - interval '15 minutes';
  insert into public.sign_in_tries (who) values (hashed);
  return (select count(*) from public.sign_in_tries t where t.who = hashed) <= most;
end $$;
revoke execute on function public.may_try from public, anon, authenticated;

-- Admins run the app. They see accounts and counts, never anyone's loans, people or amounts.
create table public.admins (
  user_id text primary key references auth."user"(id) on delete cascade,
  added_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy self on public.admins for select to authenticated using ((select auth.uid()) = user_id);
grant select on public.admins to authenticated;
-- The first admin is made by whoever owns the database: select make_admin('name@example.com')
create function public.make_admin(email text) returns text
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.admins (user_id) select u.id from auth."user" u where u.email = lower(btrim(make_admin.email)) and u."emailVerified" on conflict do nothing;
  if not exists (select 1 from public.admins a join auth."user" u on u.id = a.user_id where u.email = lower(btrim(make_admin.email))) then
    raise exception 'There is no account with this email, or the email is not confirmed yet.';
  end if;
  return 'This account is an admin now.';
end $$;
revoke execute on function public.make_admin from public, anon, authenticated;

-- What admins did, and when. Nobody can change it, not even an admin.
create table public.admin_log (
  id bigint generated always as identity primary key,
  admin_id text references auth."user"(id) on delete set null,
  action text not null,
  about text not null, -- the id of the account or message
  created_at timestamptz not null default now()
);
create index on public.admin_log (admin_id);
create index on public.admin_log (about, id);
alter table public.admin_log enable row level security;

-- The days a person opened the app, for counting how many use it. One row for a day and kind of app, and nothing about what they did.
create table public.active_days (
  owner_id text not null references auth."user"(id) on delete cascade,
  day date not null, -- where they are
  app text not null check (app in ('web', 'android', 'iphone')),
  version text not null check (length(version) <= 20),
  language text not null check (language in ('en', 'te', 'hi')),
  primary key (owner_id, day, app)
);
create index on public.active_days (day);
alter table public.active_days enable row level security;
create function public.was_here(app text, version text, language text) returns void
language sql security definer set search_path = '' as $$
  insert into public.active_days (owner_id, day, app, version, language)
  values (auth.uid(), (now() at time zone coalesce((select n.time_zone from public.lender_profiles n where n.owner_id = auth.uid()), 'UTC'))::date, was_here.app, was_here.version, was_here.language)
  on conflict do nothing
$$;
revoke execute on function public.was_here from public, anon;
grant execute on function public.was_here to authenticated;

-- A request for Pro can be refused, and made again.
alter table public.pro_requests add column refused_at timestamptz, add check (num_nonnulls(approved_at, refused_at) <= 1);
revoke insert on public.pro_requests from authenticated;
create function public.request_pro() returns void
language sql security definer set search_path = '' as $$
  insert into public.pro_requests as r (owner_id) values (auth.uid())
  on conflict (owner_id) do update set requested_at = now(), refused_at = null where r.refused_at is not null
$$;
revoke execute on function public.request_pro from public, anon;
grant execute on function public.request_pro to authenticated;

alter table public.assistant_usage add column tokens integer check (tokens >= 0); -- what the AI service counted; null: it gave no answer
create index on public.assistant_usage (day);
alter table public.feedback add column handled_at timestamptz;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$ select exists (select 1 from public.admins where user_id = auth.uid()) $$;
-- Whether the caller may act on this account. An admin is made an ordinary user first, so no single tap locks one out.
create function public.may_manage(about text) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_admin() and exists (select 1 from auth."user" u where u.id = about) and not exists (select 1 from public.admins a where a.user_id = about)
$$;
create function public.admins_only() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'only for admins' using errcode = '42501';
  end if;
end $$;

-- Everything an admin can do to an account or a message, and the note of it. What concerns signing in is done by the web server
-- (api/admin) first, and written down here.
create function public.admin_act(action text, about text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform public.admins_only();
  if action not in ('deleted', 'message_done', 'message_open') and not exists (select 1 from auth."user" u where u.id = about) then
    raise exception 'no such account' using errcode = 'P0002';
  end if;
  case action
    when 'pro_given' then
      insert into public.pro_requests (owner_id, approved_at) values (about, now()) on conflict (owner_id) do update set approved_at = now(), refused_at = null;
    when 'pro_refused' then
      update public.pro_requests r set refused_at = now() where r.owner_id = about and r.approved_at is null;
    when 'pro_taken' then
      delete from public.pro_requests r where r.owner_id = about;
    when 'admin_added' then
      insert into public.admins (user_id) select u.id from auth."user" u where u.id = about and u."emailVerified";
      if not found then raise exception 'email is not confirmed' using errcode = '23514'; end if;
    when 'admin_removed' then
      if about = auth.uid() then raise exception 'not yourself' using errcode = '23514'; end if; -- so one is always left
      delete from public.admins a where a.user_id = about;
    when 'suspended' then
      if not public.may_manage(about) then raise exception 'not an admin' using errcode = '23514'; end if;
      delete from public.connections c where c.owner_id = about;
      delete from public.push_subscriptions p where p.owner_id = about;
    when 'let_back', 'signed_out', 'deleted' then null;
    when 'message_done' then update public.feedback f set handled_at = now() where f.id = about::uuid;
    when 'message_open' then update public.feedback f set handled_at = null where f.id = about::uuid;
  end case;
  insert into public.admin_log (admin_id, action, about) values (auth.uid(), action, about);
end $$;

-- shortcut: these count every row on each visit; keep daily totals once there are about a million entries.
create function public.admin_overview(zone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone zone)::date;
begin
  perform public.admins_only();
  return jsonb_build_object(
    'people', (select jsonb_build_object('total', count(*), 'unconfirmed', count(*) filter (where not u."emailVerified"), 'week', count(*) filter (where u."createdAt" > now() - interval '7 days'), 'month', count(*) filter (where u."createdAt" > now() - interval '30 days')) from auth."user" u),
    'active', (select jsonb_build_object('today', count(distinct a.owner_id) filter (where a.day >= today), 'week', count(distinct a.owner_id) filter (where a.day > today - 7), 'month', count(distinct a.owner_id)) from public.active_days a where a.day > today - 30),
    -- Of the people who joined 7 to 37 days ago: how many opened it in the past week.
    'kept', (select jsonb_build_object('of', count(*), 'back', count(*) filter (where exists (select 1 from public.active_days a where a.owner_id = u.id and a.day > today - 7))) from auth."user" u where u."createdAt" between now() - interval '37 days' and now() - interval '7 days'),
    'pro', (select jsonb_build_object('on', count(r.approved_at), 'waiting', count(*) filter (where r.approved_at is null and r.refused_at is null)) from public.pro_requests r),
    'messages', (select count(*) from public.feedback f where f.handled_at is null),
    'books', jsonb_build_object(
      'people', (select count(*) from public.borrowers), 'loans', (select count(*) from public.loans where deleted_at is null), 'bank_loans', (select count(*) from public.bank_loans where deleted_at is null),
      'entries', (select count(*) from public.ledger_entries), 'files', (select count(*) from public.documents), 'bytes', (select coalesce(sum(size_bytes), 0) from public.documents)),
    'features', jsonb_build_object(
      'assistant', (select count(distinct g.owner_id) from public.assistant_usage g where g.day > today - 30), 'own_key', (select count(*) from public.ai_keys),
      'connected', (select count(distinct c.owner_id) from public.connections c where c.expires_at > now()), 'alerts', (select count(distinct p.owner_id) from public.push_subscriptions p),
      'proofs', (select count(distinct d.owner_id) from public.documents d), 'photos', (select count(distinct p.owner_id) from public.photos p), 'phone', (select count(*) from public.sign_in_phones)),
    'versions', (select coalesce(jsonb_agg(x), '[]') from (select a.app, a.version, count(distinct a.owner_id) as people from public.active_days a where a.day > today - 7 and a.app <> 'web' group by a.app, a.version order by count(distinct a.owner_id) desc, a.app, a.version desc limit 12) x),
    'apps', (select coalesce(jsonb_object_agg(x.app, x.people), '{}') from (select a.app, count(distinct a.owner_id) as people from public.active_days a where a.day > today - 30 group by a.app) x),
    'languages', (select coalesce(jsonb_object_agg(x.language, x.people), '{}') from (select a.language, count(distinct a.owner_id) as people from public.active_days a where a.day > today - 30 group by a.language) x),
    'countries', (select coalesce(jsonb_agg(x), '[]') from (select n.country, count(*) as people from public.lender_profiles n group by n.country order by count(*) desc, n.country limit 8) x),
    'days', (
      with joined as (select (u."createdAt" at time zone zone)::date as day, count(*) as n from auth."user" u where u."createdAt" > now() - interval '31 days' group by 1),
        here as (select a.day, count(distinct a.owner_id) as n from public.active_days a where a.day > today - 30 group by 1),
        entries as (select (e.created_at at time zone zone)::date as day, count(*) as n from public.ledger_entries e where e.created_at > now() - interval '31 days' group by 1),
        asked as (select s.day, count(*) as n from public.assistant_usage s where s.day > today - 30 and s.kind <> 'voice' group by 1)
      select jsonb_agg(jsonb_build_object('day', d.day, 'joined', coalesce(j.n, 0), 'active', coalesce(h.n, 0), 'entries', coalesce(e.n, 0), 'questions', coalesce(a.n, 0)) order by d.day)
      from (select (today - g) as day from generate_series(0, 29) g) d
        left join joined j on j.day = d.day left join here h on h.day = d.day left join entries e on e.day = d.day left join asked a on a.day = d.day)
  );
end $$;

create function public.admin_users(find text, state text, page integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  wanted text := lower(btrim(find));
  digits text := regexp_replace(find, '\D', '', 'g');
begin
  perform public.admins_only();
  return (
    with everyone as (
      select u.id, u.name, u.email, u."emailVerified" as confirmed, u."createdAt" as joined, p.phone,
        case when r.approved_at is not null then 'on' when r.refused_at is not null then 'refused' when r.owner_id is not null then 'waiting' end as pro, r.requested_at,
        exists (select 1 from public.admins a where a.user_id = u.id) as admin,
        coalesce((select l.action = 'suspended' from public.admin_log l where l.about = u.id and l.action in ('suspended', 'let_back') order by l.id desc limit 1), false) as suspended
      from auth."user" u left join public.sign_in_phones p on p.owner_id = u.id left join public.pro_requests r on r.owner_id = u.id
    ), found as (
      select * from everyone e
      where (wanted = '' or strpos(lower(e.name), wanted) > 0 or strpos(lower(e.email), wanted) > 0 or (length(digits) >= 4 and strpos(e.phone, digits) > 0) or e.id = btrim(find))
        and case state when 'pro' then e.pro = 'on' when 'waiting' then e.pro = 'waiting' when 'suspended' then e.suspended when 'admins' then e.admin when 'unconfirmed' then not e.confirmed else true end
    ), shown as (select * from found f order by case when state = 'waiting' then f.requested_at end, f.joined desc, f.id limit 50 offset greatest(page, 0) * 50)
    select jsonb_build_object('total', (select count(*) from found), 'users', coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object(
      'seen', (select max(a.day) from public.active_days a where a.owner_id = s.id),
      'people', (select count(*) from public.borrowers b where b.owner_id = s.id),
      'loans', (select count(*) from public.loans l where l.owner_id = s.id),
      'bank_loans', (select count(*) from public.bank_loans b where b.owner_id = s.id),
      'entries', (select count(*) from public.ledger_entries e where e.owner_id = s.id),
      'files', (select count(*) from public.documents d where d.owner_id = s.id),
      'bytes', (select coalesce(sum(d.size_bytes), 0) from public.documents d where d.owner_id = s.id),
      'questions', (select count(*) from public.assistant_usage g where g.owner_id = s.id and g.kind <> 'voice'),
      'questions_month', (select count(*) from public.assistant_usage g where g.owner_id = s.id and g.kind <> 'voice' and g.day > current_date - 30)
    ) order by case when state = 'waiting' then s.requested_at end, s.joined desc, s.id), '[]')) from shown s
  );
end $$;

create function public.admin_ai() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare today date := (now() at time zone 'Asia/Kolkata')::date; -- the day the limits count in
begin
  perform public.admins_only();
  return jsonb_build_object(
    'days', (select jsonb_agg(jsonb_build_object('day', d.day, 'questions', coalesce(s.questions, 0), 'voice', coalesce(s.voice, 0), 'own', coalesce(s.own, 0), 'tokens', coalesce(s.tokens, 0), 'unanswered', coalesce(s.unanswered, 0)) order by d.day)
      from (select (today - g) as day from generate_series(0, 29) g) d left join (
        select g.day, count(*) filter (where g.kind = 'question') as questions, count(*) filter (where g.kind = 'voice') as voice, count(*) filter (where g.kind = 'own') as own,
          sum(g.tokens) filter (where g.kind <> 'own') as tokens, count(*) filter (where g.tokens is null) as unanswered
        from public.assistant_usage g where g.day > today - 30 group by g.day) s on s.day = d.day),
    'people', (select coalesce(jsonb_agg(x order by x.questions + x.voice + x.own desc, x.id), '[]') from (
      select u.id, u.name, u.email, count(*) filter (where g.kind = 'question') as questions, count(*) filter (where g.kind = 'voice') as voice, count(*) filter (where g.kind = 'own') as own,
        count(*) filter (where g.day = today) as today, coalesce(sum(g.tokens) filter (where g.kind <> 'own'), 0) as tokens, max(g.day) as last
      from public.assistant_usage g join auth."user" u on u.id = g.owner_id where g.day > today - 30 group by u.id, u.name, u.email order by count(*) desc, u.id limit 100) x)
  );
end $$;

create function public.admin_messages(handled boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admins_only();
  return (select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select f.id, f.kind, f.message, f.created_at, f.handled_at, u.name, u.email from public.feedback f join auth."user" u on u.id = f.owner_id
    where (f.handled_at is not null) = handled order by f.created_at desc limit 100) x);
end $$;

create function public.admin_history() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.admins_only();
  return (select coalesce(jsonb_agg(x order by x.id desc), '[]') from (
    select l.id, l.action, l.created_at, a.email as admin, u.email as about from public.admin_log l
      left join auth."user" a on a.id = l.admin_id left join auth."user" u on u.id = l.about
    order by l.id desc limit 200) x);
end $$;
revoke execute on function public.is_admin, public.may_manage, public.admins_only, public.admin_act, public.admin_overview, public.admin_users, public.admin_ai, public.admin_messages, public.admin_history from public, anon;
revoke execute on function public.admins_only from authenticated;
grant execute on function public.is_admin, public.may_manage, public.admin_act, public.admin_overview, public.admin_users, public.admin_ai, public.admin_messages, public.admin_history to authenticated;

-- The book also says what its owner signs in with and, to an admin, how much is waiting for one.
create or replace function public.my_book() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.book_of(auth.uid()) || jsonb_build_object(
    'agreed', public.agreed_by(auth.uid()), 'deleted', public.deleted_of(auth.uid()),
    'account', jsonb_build_object(
      'phone', (select p.phone from public.sign_in_phones p where p.owner_id = auth.uid()),
      'admin', case when public.is_admin() then (select count(*) from public.pro_requests r where r.approved_at is null and r.refused_at is null) + (select count(*) from public.feedback f where f.handled_at is null) end))
$$;

-- Once a day: what has served its time.
create function public.tidy_up() returns void
language sql security definer set search_path = '' as $$
  select public.erase_old_loans();
  delete from public.sign_in_tries where tried_at < now() - interval '15 minutes';
  delete from public.connections where expires_at < now() - interval '30 days';
  delete from public.active_days where day < current_date - 400;
  delete from public.assistant_usage where day < current_date - 400;
$$;
revoke execute on function public.tidy_up from public, anon, authenticated;
