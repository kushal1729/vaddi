-- Questions asked with a person's own key count too, so that one account cannot keep the servers busy all day.
alter table public.assistant_usage
  drop constraint assistant_usage_kind_check,
  drop constraint assistant_usage_n_check;
alter table public.assistant_usage
  add constraint assistant_usage_kind_check check (kind in ('question', 'voice', 'own')),
  add constraint assistant_usage_n_check check (n between 1 and case kind when 'own' then 200 else 40 end);
