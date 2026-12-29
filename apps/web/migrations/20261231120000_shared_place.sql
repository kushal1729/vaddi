-- A connected app is told the lender's country and time zone, so amounts and "today" are right. Nothing else about the lender.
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
    'photos', '[]'::jsonb, 'followUps', '[]'::jsonb, 'documents', '[]'::jsonb, 'agreed', '{}'::jsonb,
    'lender', case when book->'lender' = 'null' then null else jsonb_build_object('country', book->'lender'->'country', 'time_zone', book->'lender'->'time_zone') end
  );
end $$;
