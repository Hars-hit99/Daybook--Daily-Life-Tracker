-- Daybook — Supabase schema
-- Run this once in your Supabase project: SQL Editor → New query → paste → Run.

-- 1) Each person's display name + avatar
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  emoji text not null default '🦊',
  created_at timestamptz default now()
);

-- 2) A generic key/value table that holds each user's to-dos, habits, habit
--    check-ins, gym log, nutrition, journal, and settings as JSON — one row
--    per (user, key). This keeps the schema simple and mirrors exactly how
--    the app already models its data.
create table if not exists user_data (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,
  value jsonb not null,
  updated_at timestamptz default now(),
  primary key (user_id, key)
);

-- 3) Row Level Security — this is what makes every account private.
--    Without these policies, RLS blocks all access by default once enabled.
alter table profiles enable row level security;
alter table user_data enable row level security;

create policy "Individuals can view their own profile" on profiles
  for select using (auth.uid() = id);
create policy "Individuals can create their own profile" on profiles
  for insert with check (auth.uid() = id);
create policy "Individuals can update their own profile" on profiles
  for update using (auth.uid() = id);

create policy "Individuals can view their own data" on user_data
  for select using (auth.uid() = user_id);
create policy "Individuals can insert their own data" on user_data
  for insert with check (auth.uid() = user_id);
create policy "Individuals can update their own data" on user_data
  for update using (auth.uid() = user_id);
create policy "Individuals can delete their own data" on user_data
  for delete using (auth.uid() = user_id);
