-- Recipe search by meaning for the chat (RAG).
--
-- Each recipe gets an embedding: 1,536 numbers from the embedding model
-- (openai/text-embedding-3-small) that describe what the recipe is about.
-- The chat embeds the user's question the same way and asks match_recipes
-- for the closest of the user's own recipes.

-- 1. pgvector, installed in the extensions schema (not the exposed public one).
create extension if not exists vector with schema extensions;

-- 2. The embedding column. Nullable: a recipe without an embedding yet is
-- simply skipped by the search until the app fills it in.
alter table public.recipes
  add column embedding extensions.vector(1536);

-- Updates were limited to title, ingredients and instructions. The app also
-- needs to write the embedding (and clear it when the recipe text changes).
-- RLS still limits this to the user's own rows.
grant update (embedding) on table public.recipes to authenticated;

-- 3. Search function. SECURITY INVOKER: it runs as the calling user, so the
-- existing owner-only RLS policies on recipes apply. The explicit user_id
-- filter is a second layer on top of RLS.
create or replace function public.match_recipes(
  query_embedding extensions.vector(1536),
  match_count integer,
  min_similarity double precision
)
returns table (
  id uuid,
  title text,
  ingredients text,
  instructions text,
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

-- No vector index yet: a personal recipe box is small enough that a full
-- scan of one user's recipes is fast. Add an HNSW index in a later migration
-- if collections grow large.
