-- Whoever added a key may count the questions asked with it. The app's own AI stays for Pro.
create policy own_key_insert on public.assistant_usage for insert to authenticated with check (
  (select auth.uid()) = owner_id and kind = 'own' and day = (now() at time zone 'Asia/Kolkata')::date
  and exists (select 1 from public.ai_keys k where k.owner_id = (select auth.uid()))
);
