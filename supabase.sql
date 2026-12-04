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

-- =====================================================================
-- BLINDAJE (anti-spam / anti-graciosos)
-- =====================================================================

-- 1) El anon solo puede leer e insertar. Nada de update/delete/truncate.
revoke all on public.participants from anon, authenticated;
grant select, insert on public.participants to anon, authenticated;
-- Y solo puede rellenar estas columnas (id y created_at los pone el servidor)
revoke insert on public.participants from anon, authenticated;
grant insert (full_name, quote, photo_url) on public.participants to anon, authenticated;

-- 2) Las fotos solo pueden venir de NUESTRO bucket (nada de enlazar imagenes externas / pixeles de rastreo)
alter table public.participants drop constraint if exists participants_photo_origin;
alter table public.participants add constraint participants_photo_origin check (
  photo_url is null or photo_url ~ '^https://lfmpecsaseabladfpltv\.supabase\.co/storage/v1/object/public/photos/[0-9]{13}-[a-z0-9]{8}\.jpg$'
);

-- 3) Nada de textos con saltos de linea ni caracteres de control
alter table public.participants drop constraint if exists participants_clean_text;
alter table public.participants add constraint participants_clean_text check (
  full_name !~ '[[:cntrl:]]' and quote !~ '[[:cntrl:]]'
);

-- 4) Un nombre = una carta (sin duplicados, ignorando mayusculas y espacios)
create unique index if not exists participants_unique_name on public.participants (lower(btrim(full_name)));

-- 5) Limitador: max 5 altas por minuto y 60 en total
create or replace function public.participants_rate_limit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if (select count(*) from public.participants where created_at > now() - interval '1 minute') >= 5 then
    raise exception 'Demasiadas inscripciones seguidas, espera un minuto' using errcode = 'P0001';
  end if;
  if (select count(*) from public.participants) >= 60 then
    raise exception 'Lista completa' using errcode = 'P0001';
  end if;
  new.id := gen_random_uuid();
  new.created_at := now();
  return new;
end $$;
drop trigger if exists participants_rate_limit on public.participants;
create trigger participants_rate_limit before insert on public.participants
  for each row execute function public.participants_rate_limit();

-- 6) Subida de fotos: solo JPG con nombre generado por la web, y con limitador
create or replace function public.photos_quota_ok() returns boolean
language sql stable security definer set search_path = storage, public as $$
  select (select count(*) from storage.objects where bucket_id = 'photos' and created_at > now() - interval '1 minute') < 8
     and (select count(*) from storage.objects where bucket_id = 'photos') < 120
$$;
revoke all on function public.photos_quota_ok() from public;
grant execute on function public.photos_quota_ok() to anon, authenticated;

drop policy if exists "photos_upload" on storage.objects;
create policy "photos_upload" on storage.objects
  for insert to anon, authenticated with check (
    bucket_id = 'photos'
    and name ~ '^[0-9]{13}-[a-z0-9]{8}\.jpg$'
    and public.photos_quota_ok()
  );
update storage.buckets set file_size_limit = 1048576, allowed_mime_types = array['image/jpeg'] where id = 'photos';

-- =====================================================================
-- DESAPUNTARSE: solo quien creo la carta (tiene la llave secreta en su movil)
-- =====================================================================
alter table public.participants add column if not exists delete_token_hash text
  check (delete_token_hash is null or delete_token_hash ~ '^[0-9a-f]{64}$');

-- El publico ya no puede leer la tabla entera: solo las columnas visibles (el hash queda oculto)
revoke select on public.participants from anon, authenticated;
grant select (id, created_at, full_name, quote, photo_url) on public.participants to anon, authenticated;
grant insert (full_name, quote, photo_url, delete_token_hash) on public.participants to anon, authenticated;

create or replace function public.delete_participant(p_id uuid, p_token text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare v_photo text;
begin
  if p_token is null or char_length(p_token) <> 64 then return false; end if;
  delete from public.participants
   where id = p_id
     and delete_token_hash is not null
     and delete_token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
  returning photo_url into v_photo;
  if not found then return false; end if;
  if v_photo is not null then
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.objects
     where bucket_id = 'photos'
       and name = regexp_replace(v_photo, '^.*/photos/', '');
  end if;
  return true;
end $$;
revoke all on function public.delete_participant(uuid, text) from public;
grant execute on function public.delete_participant(uuid, text) to anon, authenticated;

-- Realtime: que el borrado llegue a todos con el id
alter table public.participants replica identity default;
