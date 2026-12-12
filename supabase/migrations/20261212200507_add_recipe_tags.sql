-- Recipe tags (Vegan, Vegetarian, ...) and a tag filter on the recipe list.
--
-- A column on recipes, not a separate table: recipes are private, so a tag
-- only ever belongs to one user's recipe (and the project adds no extra
-- tables). The existing owner-scoped RLS policies on recipes cover it.
--
-- Tags come from a fixed list. The same list is in lib/recipe-tags.ts; keep
-- both in step (adding a tag means a new migration that replaces the check).

alter table public.recipes
  add column tags text[] not null default '{}';

-- Signed-in users can write tags through the API, so the database itself
-- only accepts known tags, no NULL entries and at most 7 entries.
-- (lib/recipes.ts also removes duplicates; a check constraint cannot.)
alter table public.recipes
  add constraint recipes_tags_known check (
    array_position(tags, null) is null
    and cardinality(tags) <= 7
    and tags <@ array[
      'vegan',
      'vegetarian',
      'meat',
      'fish-seafood',
      'high-protein',
      'sweet',
      'low-carb'
    ]::text[]
  );

-- Signed-in users may set tags on a new recipe and change them later (the
-- existing RLS insert and update policies still apply). Insert stays limited
-- to the text fields plus tags.
revoke insert on table public.recipes from authenticated;
grant insert (title, ingredients, instructions, tags) on table public.recipes to authenticated;
grant update (tags) on table public.recipes to authenticated;

-- The tag filter: recipes that contain all chosen tags (tags @> '{...}').
create index recipes_tags_idx on public.recipes using gin (tags);
