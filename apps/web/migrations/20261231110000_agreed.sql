-- The book also says what its owner has agreed to, so the app can ask before it is used and before anything goes to an AI service.
create function public.agreed_by(who text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_object_agg(topic, version), '{}') from (
    select distinct on (c.topic) c.topic, c.version, c.given from public.consents c where c.owner_id = who order by c.topic, c.id desc
  ) latest where given
$$;
revoke execute on function public.agreed_by from public, anon, authenticated;
create or replace function public.my_book() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.book_of(auth.uid()) || jsonb_build_object('agreed', public.agreed_by(auth.uid()))
$$;
