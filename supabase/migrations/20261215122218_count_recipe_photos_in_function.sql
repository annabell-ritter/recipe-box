-- Fix for 20261215121639_limit_recipe_photo_uploads_per_recipe.sql.
--
-- That migration counted the files in a recipe's photo folder with a subquery
-- on storage.objects inside the upload policy of storage.objects itself.
-- Postgres refuses a policy that reads its own table ("infinite recursion
-- detected in policy for relation objects"), so every photo upload failed.
--
-- The count now lives in a small function. Postgres does not look inside a
-- function when it checks policies for recursion, and the function runs its
-- query separately, with the normal select policy of storage.objects.
--
-- The function is SECURITY INVOKER (the default), so RLS still applies inside
-- it: a user can only ever count files in their own folder, and it gives no
-- one extra access. It is plpgsql so Postgres never inlines it back into the
-- policy. It lives in a schema that the Data API does not expose, so it can't
-- be called over the API; signed-in users only get what the policy needs.
--
-- Two uploads sent at exactly the same moment can still both pass, so a
-- folder can briefly hold a little over 5 files; after that every further
-- upload is refused.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Number of files in the recipe-photos bucket under {folder}/ (subfolders
-- included). The folder is always {user_id}/{recipe_id}, both already checked
-- by the policy to be uuids, so it contains no LIKE wildcards.
create function private.recipe_photo_file_count(folder text)
returns bigint
language plpgsql
stable
set search_path = ''
as $$
begin
  return (
    select count(*)
    from storage.objects o
    where o.bucket_id = 'recipe-photos'
      and o.name like folder || '/%'
  );
end;
$$;

revoke all on function private.recipe_photo_file_count(text) from public, anon;
grant execute on function private.recipe_photo_file_count(text) to authenticated;

drop policy "Users can upload photos to their own recipes" on storage.objects;

-- The same checks as before, plus: at most 5 files in the recipe's folder.
-- The count does not include the file being uploaded, so "< 5" allows the 5th.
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
    and private.recipe_photo_file_count(
      (storage.foldername(name))[1] || '/' || (storage.foldername(name))[2]
    ) < 5
  );
