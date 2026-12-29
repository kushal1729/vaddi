-- Questions asked of the assistant, and its answers. A question and its answer are one row, so neither is kept alone.
create table public.assistant_chats (
  id uuid primary key default gen_random_uuid(),
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  title text not null check (length(title) between 1 and 500),
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);
create table public.assistant_answers (
  id bigint generated always as identity primary key,
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  chat_id uuid not null,
  question text not null check (length(question) between 1 and 500),
  answer text not null check (length(answer) between 1 and 10000),
  steps jsonb not null default '[]',  -- the tools it used, with what it asked them
  checked boolean not null,           -- every figure in the answer came from the book or a tool
  created_at timestamptz not null default now(),
  foreign key (chat_id, owner_id) references public.assistant_chats (id, owner_id) on delete cascade
);
create index on public.assistant_chats (owner_id, created_at);
create index on public.assistant_answers (owner_id);
create index on public.assistant_answers (chat_id, id);

-- One row per use, numbered from 1 each day. The check is the daily limit; no one can update or delete a row to get more.
create table public.assistant_usage (
  owner_id text not null default auth.uid() references auth."user"(id) on delete cascade,
  day date not null default (now() at time zone 'Asia/Kolkata')::date,
  kind text not null check (kind in ('question', 'voice')),
  n integer not null check (n between 1 and 40),
  primary key (owner_id, day, kind, n)
);

alter table public.assistant_chats enable row level security;
alter table public.assistant_answers enable row level security;
alter table public.assistant_usage enable row level security;
create policy own on public.assistant_chats to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.assistant_answers to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
create policy own on public.assistant_usage to authenticated using ((select auth.uid()) = owner_id) with check ((select auth.uid()) = owner_id);
grant select, insert, delete on public.assistant_chats to authenticated;
grant select, insert on public.assistant_answers to authenticated;
grant select, insert on public.assistant_usage to authenticated;
