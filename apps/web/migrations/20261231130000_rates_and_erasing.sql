-- The date checks run as the signed-in user, who must be allowed to ask for the day.
grant execute on function public.latest_day() to authenticated;

-- The rate can change on money lent too.
alter table public.bank_rate_changes rename to rate_changes;
alter table public.rate_changes
  alter column bank_loan_id drop not null,
  add column loan_id uuid,
  add unique (loan_id, changed_on),
  add check (num_nonnulls(loan_id, bank_loan_id) = 1),
  add foreign key (loan_id, owner_id) references public.loans (id, owner_id) on delete cascade;

create or replace function public.book_of(who text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'borrowers', (select coalesce(jsonb_agg(to_jsonb(b) order by b.name, b.id), '[]') from public.borrowers b where b.owner_id = who),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'borrower_id', p.borrower_id)), '[]') from public.photos p where p.owner_id = who),
    'loans', (select coalesce(jsonb_agg(to_jsonb(l) order by l.start_date desc, l.number desc), '[]') from public.loans l where l.owner_id = who),
    'bankLoans', (select coalesce(jsonb_agg(to_jsonb(k) order by k.start_date desc, k.id), '[]') from public.bank_loans k where k.owner_id = who),
    'rates', (select coalesce(jsonb_agg(to_jsonb(r) order by r.changed_on, r.id), '[]') from public.rate_changes r where r.owner_id = who),
    'links', (select coalesce(jsonb_agg(to_jsonb(f) order by f.loan_id, f.bank_loan_id), '[]') from public.funding_links f where f.owner_id = who),
    'entries', (select coalesce(jsonb_agg(to_jsonb(e) order by e.paid_on, e.created_at, e.id), '[]') from public.ledger_entries e where e.owner_id = who),
    'reversals', (select coalesce(jsonb_agg(jsonb_build_object('entry_id', v.entry_id, 'reason', v.reason)), '[]') from public.ledger_reversals v where v.owner_id = who),
    'closings', (select coalesce(jsonb_agg(to_jsonb(c)), '[]') from public.closings c where c.owner_id = who),
    'followUps', (select coalesce(jsonb_agg(to_jsonb(u) order by u.created_at desc, u.id), '[]') from public.follow_ups u where u.owner_id = who),
    'documents', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'loan_id', d.loan_id, 'bank_loan_id', d.bank_loan_id, 'kind', d.kind, 'file_name', d.file_name, 'mime_type', d.mime_type, 'size_bytes', d.size_bytes, 'created_at', d.created_at) order by d.created_at, d.id), '[]') from public.documents d where d.owner_id = who),
    'lender', (select to_jsonb(n) from public.lender_profiles n where n.owner_id = who)
  )
$$;

-- Erasing a person: everything that says who they were goes. Amounts and dates stay, so the lender's own books still add up.
create function public.erase_person(who uuid, shown_as text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  me text := auth.uid();
  old text;
begin
  select b.name into old from public.borrowers b where b.id = who and b.owner_id = me for update;
  if old is null then
    raise exception 'no such person' using errcode = 'P0002';
  end if;
  -- Answers from the assistant can hold the name too.
  delete from public.assistant_chats c where c.owner_id = me and (position(old in lower(c.title)) > 0 or exists (
    select 1 from public.assistant_answers a where a.chat_id = c.id and position(old in lower(a.question || ' ' || a.answer || ' ' || a.steps::text)) > 0));
  delete from public.feedback f where f.owner_id = me and position(old in lower(f.message)) > 0;
  delete from public.photos p where p.borrower_id = who and p.owner_id = me;
  delete from public.documents d using public.loans l where l.id = d.loan_id and l.borrower_id = who and l.owner_id = me;
  delete from public.follow_ups f using public.loans l where l.id = f.loan_id and l.borrower_id = who and l.owner_id = me;
  update public.ledger_reversals v set reason = '-' from public.ledger_entries e, public.loans l
    where e.id = v.entry_id and l.id = e.loan_id and l.borrower_id = who and l.owner_id = me;
  update public.ledger_entries e set note = null from public.loans l where l.id = e.loan_id and e.note is not null and l.borrower_id = who and l.owner_id = me;
  update public.closings c set note = null from public.loans l where l.id = c.loan_id and l.borrower_id = who and l.owner_id = me;
  update public.loans l set notes = null, pledged = null, guarantor = null where l.borrower_id = who and l.owner_id = me;
  update public.borrowers b set name = shown_as, phone = null, place = null, language = null, notes = null where b.id = who and b.owner_id = me;
end $$;
revoke execute on function public.erase_person from public, anon;
grant execute on function public.erase_person to authenticated;
