-- Let the chat know which found recipes are the user's favourites.
--
-- match_recipes also returns is_favourite, so the chat can tell the model
-- ("Favourite: yes"). Which recipes are found does not change: the
-- favourite flag is not part of the embedding and does not affect ranking,
-- so tapping the heart never needs a new embedding.

-- The return type changes, which "create or replace" cannot do, so the
-- function is dropped and created again. Everything else is unchanged from
-- 20261212210105_add_tags_to_chat_recipe_search.sql: SECURITY INVOKER (RLS
-- applies), an explicit user_id filter, and at most 10 results.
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
