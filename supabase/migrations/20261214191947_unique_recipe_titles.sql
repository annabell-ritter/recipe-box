-- Each of a user's recipes must have its own title. "Same title" ignores
-- upper/lower case and differences that are only whitespace, so "Pancakes",
-- "pancakes " and "Pan  cakes" are the same, while "Banana Pancakes" or
-- "Pancake" are different. Two users may of course use the same title.
--
-- This replaces the rule from 20261214190626_block_exact_duplicate_recipes.sql
-- (same title, ingredients and instructions): a unique title already rules
-- out exact copies, so that index and its fingerprint function are removed.
--
-- lib/recipes.ts checks this before saving and shows a message; this index is
-- the rule itself, so it also holds for direct API calls and for two saves
-- arriving at the same moment. lib/recipes.ts normalises titles the same way
-- (normalisedTitle): keep both in step.

drop index public.recipes_no_exact_duplicates;
drop function public.recipe_fingerprint(text, text, text);

-- Until now only the app limited titles. The database now enforces the same
-- limits (lib/recipes.ts: TITLE_MAX_LENGTH), which also keeps every title
-- short enough to be indexed directly.
alter table public.recipes
  add constraint recipes_title_length check (
    btrim(title) <> '' and char_length(title) <= 200
  );

-- Fails (and the whole migration is rolled back) if a user already has two
-- recipes with the same title; rename one of them first.
create unique index recipes_unique_title_per_user
  on public.recipes (user_id, lower(btrim(regexp_replace(title, '\s+', ' ', 'g'))));
