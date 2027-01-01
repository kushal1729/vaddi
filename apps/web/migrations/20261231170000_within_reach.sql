-- Values that are fine for the database, but that no screen could work with. A single one would keep its owner out of the whole book.
-- "too far" and "too large" in the names are what the app looks for when it explains a refusal.
alter table public.loans
  add constraint "ends_on is too far" check (ends_on < '2200-01-01'),
  add constraint "note_until is too far" check (note_until between '1950-01-01' and '2199-12-31'),
  add constraint "principal is too large" check (principal_paise <= 10000000000000);
alter table public.bank_loans
  add constraint "first_due_on is too far" check (first_due_on < '2200-01-01'),
  add constraint "bank ends_on is too far" check (ends_on < '2200-01-01'),
  add constraint "bank principal is too large" check (principal_paise <= 10000000000000),
  add constraint "emi is too large" check (emi_paise <= 10000000000000);
alter table public.ledger_entries add constraint "amount is too large" check (amount_paise <= 10000000000000);
alter table public.rate_changes add constraint "changed_on is too far" check (changed_on between '1950-01-01' and '2199-12-31');
alter table public.follow_ups add constraint "promised_on is too far" check (promised_on between '1950-01-01' and '2199-12-31');
alter table public.lender_profiles add constraint "licence_until is too far" check (licence_until between '1950-01-01' and '2199-12-31');

-- The app checks where a connected app is sent back to. This holds even for a request made without the app.
alter table public.connections add constraint redirect_is_web check (redirect_uri ~* '^(https://|http://(localhost|127\.0\.0\.1|\[::1\])([:/?]|$))');

-- Whether a text names a person. A short name such as "om" is also part of many words, so in Latin letters it must stand as a word,
-- with or without what people add to it: "ravi", "Ravi's", "raviki", "Ravi garu". Other scripts join more to a name, so there any place counts.
create function public.mentions(said text, person text) returns boolean language sql immutable set search_path = '' as $$
  select case when octet_length(person) = length(person)
    then lower(said) ~ ('(^|[^a-z0-9])' || regexp_replace(person, '([^a-z0-9 ])', '\\\1', 'g') || '(ki|ku|ko|ni|nu|tho|se|ne|ji|garu|gari|gariki|garini)?([^a-z0-9]|$)')
    else position(person in lower(said)) > 0 end
$$;
revoke execute on function public.mentions from public;

create or replace function public.erase_person(who uuid, shown_as text) returns void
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
  delete from public.assistant_chats c where c.owner_id = me and (public.mentions(c.title, old) or exists (
    select 1 from public.assistant_answers a where a.chat_id = c.id and public.mentions(a.question || ' ' || a.answer || ' ' || a.steps::text, old)));
  delete from public.feedback f where f.owner_id = me and public.mentions(f.message, old);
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
