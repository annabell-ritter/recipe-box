-- Favourite recipes: a heart on each recipe, and a Favourites page that
-- lists only the hearted ones.
--
-- A column on recipes, not a separate table: recipes are private, so the
-- flag already belongs to one user (and the project adds no extra tables).

alter table public.recipes
  add column is_favourite boolean not null default false;

-- Signed-in users may set the flag on their own recipes (the existing RLS
-- update policy still applies). Insert stays limited to the three text
-- fields, so a new recipe always starts as not a favourite.
grant update (is_favourite) on table public.recipes to authenticated;

-- The Favourites page: one user's favourites, newest first.
create index recipes_user_favourites_idx
  on public.recipes (user_id, created_at desc)
  where is_favourite;
