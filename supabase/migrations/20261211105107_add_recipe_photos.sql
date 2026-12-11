-- Recipe photos: up to 5 per recipe, stored in a private Storage bucket.
--
-- The photos themselves live in the bucket "recipe-photos" at
--   {user_id}/{recipe_id}/{random uuid}.jpg
-- and the recipe row lists their paths in photo_paths. No extra table.
-- Every photo is re-encoded on the server before upload (lib/photo-processing.ts),
-- which removes its metadata (EXIF, GPS location, camera details).

-- 1. The list of photo paths on each recipe, at most 5.
alter table public.recipes
  add column photo_paths text[] not null default '{}';

alter table public.recipes
  add constraint recipes_photo_paths_max_5 check (cardinality(photo_paths) <= 5);

-- Signed-in users may change photo_paths on their own recipes (the existing
-- RLS update policy still applies). Insert stays limited to the three text
-- fields, so a new recipe always starts without photos.
grant update (photo_paths) on table public.recipes to authenticated;

-- 2. The private bucket. Only JPEG is accepted, because the server stores
-- every photo as a re-encoded JPEG. 4 MB matches the upload limit.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-photos', 'recipe-photos', false, 4194304, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 3. Storage policies. RLS is already on for storage.objects. Each user can
-- only read, add and remove files inside their own folder (the first folder
-- is their user id). There is no update policy: photos are never overwritten,
-- only removed and uploaded again.
create policy "Users can view their own recipe photos"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

-- Uploads must also go into the folder of a recipe the user owns.
create policy "Users can upload photos to their own recipes"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'recipe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1 from public.recipes r
      where r.id::text = (storage.foldername(name))[2]
        and r.user_id = (select auth.uid())
    )
  );

create policy "Users can delete their own recipe photos"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
