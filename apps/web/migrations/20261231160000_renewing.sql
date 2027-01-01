-- A bank loan can be renewed, and its label corrected. The amounts stay fixed: a wrong one is deleted and written again.
grant update (bank_name, kind, ends_on) on public.bank_loans to authenticated;
