-- Only well-formed photo paths may be stored in recipes.photo_paths.
--
-- Signed-in users may update photo_paths on their own recipes (see
-- 20261211105107_add_recipe_photos.sql), so a direct API call could store any
-- text there, including paths in another user's Storage folder. The Storage
-- policies already stop such paths from being read or deleted, but the app
-- should not rely on that one layer. This check makes the database reject
-- every entry that is not exactly
--   {this row's user_id}/{this row's id}/{uuid}.jpg
-- A check constraint cannot use a subquery, but it can use the row's own
-- columns, so no helper function (and no new privilege) is needed.
-- array_to_string skips NULL entries, so those are rejected separately.

alter table public.recipes
  add constraint recipes_photo_paths_own_folder check (
    array_position(photo_paths, null) is null
    and (
      cardinality(photo_paths) = 0
      or array_to_string(photo_paths, ',') ~ (
        '^' || user_id::text || '/' || id::text
          || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg'
        || '(,' || user_id::text || '/' || id::text
          || '/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg)*$'
      )
    )
  );
