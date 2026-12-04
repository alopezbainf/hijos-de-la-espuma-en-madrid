-- Escapada Madrid · Hivernacle 30E
-- Tabla de participantes + bucket de fotos. Idempotente.

create table if not exists public.participants (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  full_name text not null check (char_length(btrim(full_name)) between 2 and 60),
  quote text not null check (char_length(btrim(quote)) between 2 and 140),
  photo_url text check (photo_url is null or (char_length(photo_url) <= 400 and photo_url like 'https://%'))
);

alter table public.participants enable row level security;

drop policy if exists "participants_read" on public.participants;
create policy "participants_read" on public.participants
  for select to anon, authenticated using (true);

drop policy if exists "participants_insert" on public.participants;
create policy "participants_insert" on public.participants
  for insert to anon, authenticated with check (true);

grant select, insert on public.participants to anon, authenticated;

-- Realtime: las cartas nuevas aparecen sin recargar
do $$ begin
  alter publication supabase_realtime add table public.participants;
exception when duplicate_object then null; end $$;

-- Bucket público de fotos (máx 2 MB, solo imágenes)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', true, 2097152, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = true,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "photos_upload" on storage.objects;
create policy "photos_upload" on storage.objects
  for insert to anon, authenticated with check (bucket_id = 'photos');
