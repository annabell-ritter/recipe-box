-- At most 5 files in each recipe's photo folder in Storage.
--
-- The app keeps a recipe to 5 photos (lib/recipes.ts and the check
-- recipes_photo_paths_max_5), but that limit is on recipes.photo_paths. A
-- signed-in user can also call the Storage API directly with the publishable
-- key and upload into their own {user_id}/{recipe_id}/ folder, which skipped
-- the limit: one account could keep uploading and fill up storage.
--
-- The upload policy now also counts the files already in that recipe's folder
-- (subfolders included) and refuses the upload once there are 5. The count
-- does not see the file being uploaded, so "< 5" allows the 5th file.
-- The subquery reads storage.objects through the select policy, which only
-- shows the user's own folder, so it counts only their own files.
-- Two uploads sent at exactly the same moment can both pass, so the folder
-- can briefly end up a little over 5; after that, every further upload is
-- refused.
--
-- The folder parts are already checked to be the user's id and the id of one
-- of their recipes (both uuids), so they contain no LIKE wildcards. A prefix
-- LIKE can use the (bucket_id, name) index, because name uses the C collation.
-- `objects.name` is the file being uploaded; `o.name` the files already there.
--
-- This does not strip metadata from direct uploads: only the server's
-- re-encoding does that (see CLAUDE.md before sharing photos with anyone).

drop policy "Users can upload photos to their own recipes" on storage.objects;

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
    and (
      select count(*)
      from storage.objects o
      where o.bucket_id = 'recipe-photos'
        and o.name like (storage.foldername(objects.name))[1] || '/'
          || (storage.foldername(objects.name))[2] || '/%'
    ) < 5
  );
