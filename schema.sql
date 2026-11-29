-- MistFell starter backend for Supabase (PostgreSQL)
-- Run this file in Supabase Dashboard -> SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  display_name text,
  role text not null default 'Public'
    check (role in ('Admin','Public','Universities & Colleges','Government','Researchers','Scientists')),
  created_at timestamptz not null default now()
);

create table if not exists public.access_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  requested_role text not null
    check (requested_role in ('Universities & Colleges','Government','Researchers','Scientists')),
  institution text,
  message text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  unique (user_id, requested_role)
);

create table if not exists public.herbs (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  common_name text not null,
  scientific_name text not null,
  family text,
  origin text,
  plant_parts text,
  traditional_context text,
  key_compounds text[],
  body_research text,
  mechanisms text,
  evidence_level text,
  research_limitations text,
  safety_notes text,
  references jsonb not null default '[]'::jsonb,
  published boolean not null default true,
  created_at timestamptz not null default now()
);

-- Create a profile automatically. The role is always Public; never trust a
-- role supplied by the browser during registration.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, email, display_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    'Public'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create or replace function public.is_mistfell_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'Admin'
  );
$$;

alter table public.profiles enable row level security;
alter table public.access_requests enable row level security;
alter table public.herbs enable row level security;

-- A user can read only their own profile. Admin can read/manage all profiles.
drop policy if exists "read own profile or admin" on public.profiles;
create policy "read own profile or admin" on public.profiles
for select to authenticated
using (id = auth.uid() or public.is_mistfell_admin());

drop policy if exists "admin updates profiles" on public.profiles;
create policy "admin updates profiles" on public.profiles
for update to authenticated
using (public.is_mistfell_admin())
with check (public.is_mistfell_admin());

-- Users can create/read their own access requests. Admin can review all.
drop policy if exists "create own access request" on public.access_requests;
create policy "create own access request" on public.access_requests
for insert to authenticated
with check (user_id = auth.uid());

drop policy if exists "read own access request or admin" on public.access_requests;
create policy "read own access request or admin" on public.access_requests
for select to authenticated
using (user_id = auth.uid() or public.is_mistfell_admin());

drop policy if exists "admin manages access requests" on public.access_requests;
create policy "admin manages access requests" on public.access_requests
for update to authenticated
using (public.is_mistfell_admin())
with check (public.is_mistfell_admin());

-- Published herb records are readable by visitors and signed-in users.
drop policy if exists "read published herbs" on public.herbs;
create policy "read published herbs" on public.herbs
for select
using (published = true or public.is_mistfell_admin());

drop policy if exists "admin inserts herbs" on public.herbs;
create policy "admin inserts herbs" on public.herbs
for insert to authenticated
with check (public.is_mistfell_admin());

drop policy if exists "admin updates herbs" on public.herbs;
create policy "admin updates herbs" on public.herbs
for update to authenticated
using (public.is_mistfell_admin())
with check (public.is_mistfell_admin());

drop policy if exists "admin deletes herbs" on public.herbs;
create policy "admin deletes herbs" on public.herbs
for delete to authenticated
using (public.is_mistfell_admin());

grant usage on schema public to anon, authenticated;
grant select on public.herbs to anon, authenticated;
grant select, update on public.profiles to authenticated;
grant select, insert, update on public.access_requests to authenticated;
grant insert, update, delete on public.herbs to authenticated;
