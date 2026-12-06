-- Marginalia sync schema
-- Run this once in the Supabase SQL editor.
-- It is safe to run again: policies and triggers are replaced.

create table if not exists public.books (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null default '',
  author text not null default '',
  color text not null default '',
  emoji text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.notes (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  book_id text,
  title text not null default '',
  body text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create table if not exists public.cards (
  id text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  note_id text not null,
  book_id text,
  kind text not null default 'takeaway' check (kind in ('takeaway', 'highlight')),
  text text not null,
  ease double precision not null default 2.5,
  interval_days double precision not null default 0,
  reps integer not null default 0,
  lapses integer not null default 0,
  due_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists books_user_updated on public.books (user_id, updated_at);
create index if not exists notes_user_updated on public.notes (user_id, updated_at);
create index if not exists cards_user_updated on public.cards (user_id, updated_at);

-- The signed-in person is always the owner, even if a request tries to set another id.
create or replace function public.marginalia_set_user_id()
returns trigger
language plpgsql
as $$
begin
  new.user_id := auth.uid();
  return new;
end;
$$;

drop trigger if exists books_set_user_id on public.books;
create trigger books_set_user_id before insert or update on public.books
for each row execute function public.marginalia_set_user_id();

drop trigger if exists notes_set_user_id on public.notes;
create trigger notes_set_user_id before insert or update on public.notes
for each row execute function public.marginalia_set_user_id();

drop trigger if exists cards_set_user_id on public.cards;
create trigger cards_set_user_id before insert or update on public.cards
for each row execute function public.marginalia_set_user_id();

alter table public.books enable row level security;
alter table public.notes enable row level security;
alter table public.cards enable row level security;

drop policy if exists "own books" on public.books;
create policy "own books" on public.books
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "own notes" on public.notes;
create policy "own notes" on public.notes
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

drop policy if exists "own cards" on public.cards;
create policy "own cards" on public.cards
for all
using (auth.uid() = user_id)
with check (auth.uid() = user_id);

revoke all on public.books from anon;
revoke all on public.notes from anon;
revoke all on public.cards from anon;

grant select, insert, update, delete on public.books to authenticated;
grant select, insert, update, delete on public.notes to authenticated;
grant select, insert, update, delete on public.cards to authenticated;
