-- Let the chat know about recipe tags.
--
-- 1. match_recipes also returns each recipe's tags, so the chat can show
--    them to the model ("Tags: Vegan, High-Protein").
-- 2. A recipe's embedding now also includes its tag names (English and
--    German, see lib/recipes.ts and lib/recipe-tags.ts), so a question like
--    "something vegetarisch" finds tagged recipes. Recipes that already have
--    tags get their embedding cleared here; the chat's backfill embeds them
--    again (with their tags) before its next answer. Recipes without tags
--    keep their embedding: their embedded text has not changed.

-- The return type changes, which "create or replace" cannot do, so the
-- function is dropped and created again. Everything else is unchanged from
-- 20261209152929_add_recipe_embeddings.sql: SECURITY INVOKER (RLS applies),
-- an explicit user_id filter, and at most 10 results.
drop function public.match_recipes(extensions.vector, integer, double precision);

create function public.match_recipes(
  query_embedding extensions.vector(1536),
  match_count integer,
  min_similarity double precision
)
returns table (
  id uuid,
  title text,
  ingredients text,
  instructions text,
  tags text[],
  similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    r.id,
    r.title,
    r.ingredients,
    r.instructions,
    r.tags,
    1 - (r.embedding operator(extensions.<=>) query_embedding) as similarity
  from public.recipes r
  where r.user_id = (select auth.uid())
    and r.embedding is not null
    and 1 - (r.embedding operator(extensions.<=>) query_embedding) >= min_similarity
  order by r.embedding operator(extensions.<=>) query_embedding
  limit least(greatest(match_count, 0), 10);
$$;

-- Only signed-in users may call it. Signed-out visitors (anon) may not.
revoke execute on function public.match_recipes(extensions.vector, integer, double precision)
  from public, anon;
grant execute on function public.match_recipes(extensions.vector, integer, double precision)
  to authenticated;

-- Re-embed tagged recipes (see 2. above).
update public.recipes
  set embedding = null
  where cardinality(tags) > 0;
