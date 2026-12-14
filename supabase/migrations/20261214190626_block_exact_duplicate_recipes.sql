-- A user cannot have two recipes with the same title, ingredients and
-- instructions. "Same" ignores upper/lower case and differences that are only
-- whitespace (extra spaces, tabs, line breaks), so a stray space cannot slip a
-- copy through. Recipes that only share a title are still allowed (the app
-- warns about those, see lib/recipes.ts).
--
-- lib/recipes.ts checks this before saving and shows a message; this index is
-- the rule itself, so it also holds for direct API calls and for two saves
-- arriving at the same moment. lib/recipes.ts normalises text the same way
-- (normalisedRecipeText): keep both in step.

-- The three fields can each be up to 10,000 characters, too long for a btree
-- index entry, so the index stores a fixed-length fingerprint: one md5 per
-- normalised field (md5 here only detects equal text; it is not a security
-- measure). Pure and IMMUTABLE, as an index expression must be.
-- It stays executable by signed-in users: Postgres checks EXECUTE on index
-- functions when a row is inserted or updated. It reveals nothing (it only
-- hashes the text it is given).
create function public.recipe_fingerprint(title text, ingredients text, instructions text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select md5(lower(btrim(regexp_replace(title, '\s+', ' ', 'g'))))
      || md5(lower(btrim(regexp_replace(ingredients, '\s+', ' ', 'g'))))
      || md5(lower(btrim(regexp_replace(instructions, '\s+', ' ', 'g'))));
$$;

revoke execute on function public.recipe_fingerprint(text, text, text) from public, anon;
grant execute on function public.recipe_fingerprint(text, text, text) to authenticated;

-- Per user: two different users may of course have the same recipe.
-- Fails (and the whole migration is rolled back) if a user already has exact
-- duplicates; remove those first.
create unique index recipes_no_exact_duplicates
  on public.recipes (user_id, public.recipe_fingerprint(title, ingredients, instructions));
