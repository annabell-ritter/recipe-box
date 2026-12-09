-- Signed-in users may only set a new recipe's title, ingredients and
-- instructions. id, user_id and created_at come from the database defaults,
-- and the embedding is written afterwards by a separate update (see the
-- update grant in 20261209152929_add_recipe_embeddings.sql). Before this,
-- a direct API call could pick its own id, backdate created_at or store a
-- made-up embedding on the user's own recipes. This matches the column
-- limits already on recipe updates and on chat_messages inserts.
-- Select, update and delete privileges, and all RLS policies, are unchanged.

revoke insert on table public.recipes from authenticated;
grant insert (title, ingredients, instructions) on table public.recipes to authenticated;
