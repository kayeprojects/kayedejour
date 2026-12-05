-- Harden RLS and fix image uploads for the `uploads` storage bucket.
-- Idempotent: safe to run more than once.

-- 1. Notes columns the app relies on
alter table notes add column if not exists images jsonb default '[]'::jsonb;
alter table notes add column if not exists updated_at timestamp with time zone default timezone('utc'::text, now());

-- 2. Make sure RLS is on
alter table profiles enable row level security;
alter table folders enable row level security;
alter table notes enable row level security;

-- 3. UPDATE policies get an explicit WITH CHECK so a row cannot be handed to another user
drop policy if exists "Users can update own profile." on profiles;
create policy "Users can update own profile." on profiles for update using ( auth.uid() = id ) with check ( auth.uid() = id );

drop policy if exists "Users can update their own folders." on folders;
create policy "Users can update their own folders." on folders for update using ( auth.uid() = user_id ) with check ( auth.uid() = user_id );

drop policy if exists "Users can update their own notes." on notes;
create policy "Users can update their own notes." on notes for update using ( auth.uid() = user_id ) with check ( auth.uid() = user_id );

-- 4. Storage bucket for journal images (10 MB cap, images only)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('uploads', 'uploads', true, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 5. Storage policies: each user may only write inside their own `<user_id>/` folder
drop policy if exists "Allow authenticated uploads" on storage.objects;
drop policy if exists "Users can upload own journal images" on storage.objects;
drop policy if exists "Journal images are readable" on storage.objects;
drop policy if exists "Users can update own journal images" on storage.objects;
drop policy if exists "Users can delete own journal images" on storage.objects;

create policy "Users can upload own journal images" on storage.objects for insert to authenticated
  with check ( bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text );

create policy "Journal images are readable" on storage.objects for select to public
  using ( bucket_id = 'uploads' );

create policy "Users can update own journal images" on storage.objects for update to authenticated
  using ( bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text )
  with check ( bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text );

create policy "Users can delete own journal images" on storage.objects for delete to authenticated
  using ( bucket_id = 'uploads' and (storage.foldername(name))[1] = auth.uid()::text );
