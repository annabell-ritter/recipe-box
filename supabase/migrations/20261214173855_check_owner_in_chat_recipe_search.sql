-- Let the app double-check who owns each recipe the chat's search finds.
--
-- match_recipes also returns user_id, so lib/recipes.ts can drop any recipe
-- that is not the signed-in user's. Today that never happens (SECURITY
-- INVOKER, so RLS applies, plus the explicit user_id filter below); the app
-- check is a second line of defence in case a later change to this function
-- weakens either of them.

-- The return type changes, which "create or replace" cannot do, so the
-- function is dropped and created again in this migration's transaction.
-- Everything else is unchanged from
-- 20261214144601_add_favourite_to_chat_recipe_search.sql: SECURITY INVOKER
-- (RLS applies), an explicit user_id filter, and at most 10 results.
-- The extra column is backwards compatible: code that does not read it
-- ignores it.
drop function public.match_recipes(extensions.vector, integer, double precision);

create function public.match_recipes(
  query_embedding extensions.vector(1536),
  match_count integer,
  min_similarity double precision
)
returns table (
  id uuid,
  user_id uuid,
  title text,
  ingredients text,
  instructions text,
  tags text[],
  is_favourite boolean,
  similarity double precision
)
language sql
stable
security invoker
set search_path = ''
as $$
  select
    r.id,
    r.user_id,
    r.title,
    r.ingredients,
    r.instructions,
    r.tags,
    r.is_favourite,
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
