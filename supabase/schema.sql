-- RentDiary — Supabase Online Database & Private Aadhaar Storage Setup
-- Run this once in Supabase Dashboard -> SQL Editor -> New Query -> Run

-- 1. Rent diary cloud backup table (one private row per logged-in user)
create table if not exists public.rentdiary_backups (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.rentdiary_backups enable row level security;

drop policy if exists "Users read own rent diary" on public.rentdiary_backups;
create policy "Users read own rent diary"
  on public.rentdiary_backups for select
  using (auth.uid() = user_id);

drop policy if exists "Users insert own rent diary" on public.rentdiary_backups;
create policy "Users insert own rent diary"
  on public.rentdiary_backups for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users update own rent diary" on public.rentdiary_backups;
create policy "Users update own rent diary"
  on public.rentdiary_backups for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users delete own rent diary" on public.rentdiary_backups;
create policy "Users delete own rent diary"
  on public.rentdiary_backups for delete
  using (auth.uid() = user_id);

-- 2. Private storage bucket for Aadhaar Front & Back files (max 5 MB per file)
insert into storage.buckets (id, name, public, file_size_limit)
values ('rentdiary-docs', 'rentdiary-docs', false, 5242880)
on conflict (id) do update set public = false;

drop policy if exists "Users read own Aadhaar files" on storage.objects;
create policy "Users read own Aadhaar files"
  on storage.objects for select
  using (bucket_id = 'rentdiary-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users upload own Aadhaar files" on storage.objects;
create policy "Users upload own Aadhaar files"
  on storage.objects for insert
  with check (bucket_id = 'rentdiary-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users update own Aadhaar files" on storage.objects;
create policy "Users update own Aadhaar files"
  on storage.objects for update
  using (bucket_id = 'rentdiary-docs' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'rentdiary-docs' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Users delete own Aadhaar files" on storage.objects;
create policy "Users delete own Aadhaar files"
  on storage.objects for delete
  using (bucket_id = 'rentdiary-docs' and (storage.foldername(name))[1] = auth.uid()::text);
