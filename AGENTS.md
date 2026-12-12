<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Recipe Box

## What the app does

Recipe Box is a small web app where each signed-in user keeps their own
private recipe collection. Users sign up and log in with email and password
(Supabase Auth), then create, edit and delete recipes with a title,
ingredients, instructions and up to 5 photos. Every user sees only their own recipes; nothing
is shared between accounts.

Built with Next.js (App Router), Supabase (Auth and Postgres with Row Level
Security), Tailwind CSS with shadcn/ui, and Playwright for tests. Deployed on
Vercel.

## What the AI feature is for

The `/chat` page is an AI cooking assistant. Users ask questions about
cooking, recipes or ingredients (for example what to cook with what they
have, substitutions, or techniques) and can follow up on earlier answers.

- **It knows the user's own recipes (RAG).** Before each answer, the server
  searches the user's saved recipes by meaning and passes the closest matches
  to the model. The search uses the new question together with the user's
  previous two questions, so follow-ups like "and the steps?" still find the
  recipe. Saved ingredients and steps are copied exactly; tips only appear in
  a separate section. When no recipe fits, the chat answers from general
  cooking knowledge.
- **Models, all through OpenRouter on the server only** (`app/chat/actions.ts`
  → `lib/ai.ts`; the API key never reaches the browser):
  - GPT-5 mini (OpenAI) writes the answers (`AI_MODEL`).
  - `openai/text-embedding-3-small` turns recipes and questions into
    embeddings for the search (`EMBEDDING_MODEL`).
  - A line under the message box tells users which model answers and that
    their saved recipes are used.
- **Conversations are saved per user** in the `chat_messages` table, so they
  are still there after a reload; "New conversation" starts a fresh one. The
  AI receives the last 20 saved messages of the conversation plus the new
  question.
- **Sending is limited per user** to 20 questions per 10 minutes and 200 per
  day, to keep costs under control. Messages can only be deleted once they
  are older than 24 hours, so the limits cannot be reset by deleting history.
  The OpenRouter spending limit on the API key is the hard cap on cost.

## Recipe reading view

Clicking a recipe card in the list opens `/recipes/[id]`, a read-only view
with the title, photos, ingredients and instructions (line breaks kept). The
X button or the Escape key closes it and returns to the list; the pencil
opens the edit page. Saving changes on the edit page also lands here, so new
photos are shown right away. It loads the recipe with `getRecipe()` from
`lib/recipes.ts`, so a missing or someone else's recipe shows the same
"Recipe not found" page.

## Favourites

A heart on each recipe card (before the pencil) and in the reading view marks
a recipe as a favourite. It fills at once and falls back if saving fails.
The `/favourites` page (heart in the main nav, after Chat) lists only those
recipes, newest first. It is for reading only: its cards show just the
heart (no edit or delete), and a recipe opened from there shows the heart and
the X but no pen. Unhearting removes a recipe from Favourites, never from the
recipe list. A recipe opened from Favourites closes back to Favourites
(`?from=favourites`; only that value is accepted). The flag is the `recipes.is_favourite` column, set
through `setRecipeFavourite()` in `lib/recipes.ts`; it does not change the
recipe's embedding.

## Recipe search

A search box above the recipe list (`/recipes?q=<term>`) shows only the
recipes whose title, ingredients or instructions contain the term
(case-insensitive keyword search, no AI). It searches on the server through
`listRecipes({ search })` in `lib/recipes.ts`, which escapes the term so typed
characters match as plain text (`*` matches any one character, because
PostgREST cannot escape it). The term lives in the URL, so back, reload and
bookmarks keep it. When nothing matches, "Ask the chat" opens
`/chat?ask=<term>`: a new, empty conversation with the term in the message
box. It is never sent automatically, so a link alone causes no AI call.

## Recipe tags

Recipes can carry tags from a fixed list (Vegan, Vegetarian, Meat, Fish &
Seafood, High-Protein, Sweet, Low-Carb), defined in `lib/recipe-tags.ts` and
enforced by a check constraint on the `recipes.tags` column (text[]). Adding a
tag means changing both, the constraint in a new migration. Tags are ticked
as chips in the recipe form (new, edit and import review) and shown as badges
on the recipe cards and in the reading view, where each badge opens the list
filtered by it. A row of chips under the search box (`/recipes?tag=<tag>`,
repeatable) filters the list on the server through `listRecipes({ tags })`:
a recipe must have every selected tag. The filter works together with
`?q=`, and unknown tags are dropped before the query. The search box also
finds tags: a term that is part of a tag's English or German name (for
example "veg", "Fleisch", "eiweiß") matches recipes with that tag, even if
their text never mentions it (`tagsMatchingSearch()` in `lib/recipe-tags.ts`).
The search matches any such tag; the chips require all selected tags.

The chat knows the tags too: a recipe's embedding includes its tag names in
English and German (`tagEmbeddingText()`), so "etwas vegetarisch" finds
tagged recipes, and each recipe passed to the model has a `Tags:` line. Asked
for all recipes with a tag, the chat names the ones it sees (at most 4) and
points to `/recipes?tag=<tag>`. In AI replies only that exact path with known
tags becomes a link (`components/chat.tsx`); everything else stays plain
text. Changing the tag names in the embedding text means tagged recipes must
be embedded again (set their embedding to null).

## Recipe import

The `/recipes/import` page reads a recipe from a photo or PDF (German or
English) with the same AI model as the chat (`AI_MODEL`), on the server only
(`app/recipes/actions.ts` → `lib/ai.ts`). The result opens in the normal
recipe form, so the user checks and corrects it before saving. The file is
never stored by the app or in Supabase; it is only sent to OpenRouter and the
model provider to be read. Photos are shrunk in the browser first and then
re-encoded on the server with sharp (`lib/photo-processing.ts`), so no photo
metadata reaches the model. PDFs are sent as uploaded, metadata included.
Uploads are limited to 4 MB. A soft limit of about 10 imports per user per hour is
counted in server memory, so it resets when a server instance restarts.

## Recipe photos

On the edit page (`components/recipe-photos.tsx`), a recipe can get up to 5
photos, shown below the instructions. Each photo is uploaded on its own
(`uploadRecipePhotoAction`), re-encoded on the server with sharp
(`lib/photo-processing.ts`) so no metadata such as the GPS location is kept,
and stored in the private Storage bucket `recipe-photos` at
`{user_id}/{recipe_id}/{photo id}.jpg`. `recipes.photo_paths` lists them. Only
`lib/recipes.ts` uses the bucket (lint rule). Photos are shown through signed
URLs that last one hour. The database only accepts photo paths in the
recipe's own folder (check on `recipes.photo_paths`), and `lib/recipes.ts`
ignores any other path before it signs or removes a file. This is separate
from the import: import files are still never stored.

## Where things are

- `lib/recipes.ts` and `lib/chats.ts`: the only places that query the
  `recipes` and `chat_messages` tables (server-only; a lint rule enforces it).
  `lib/recipes.ts` also stores the recipe embeddings, runs the recipe
  search (`match_recipes`) and is the only place that uses the
  `recipe-photos` Storage bucket.
- `lib/photo-processing.ts`: removes photo metadata on the server (sharp).
- `lib/photo-limits.ts`, `lib/prepare-image.ts`, `lib/file-type.ts`: photo
  limits, browser-side image shrinking, and file type detection from the
  first bytes.
- `lib/ai.ts`: all AI model calls (chat answers, recipe import, embeddings)
  and the model names (server-only).
- `lib/ai-test-substitute.ts`: the fake AI answers and embeddings the tests
  use, so no test makes a paid call (local dev server only).
- `lib/auth.ts` and `proxy.ts`: server-side sign-in checks and redirects.
  `getVerifiedUser()` asks Supabase whether the session is still valid; the
  import and photo upload use it. `getOptionalUser()` and `requireUser()`
  only check the token locally.
- `supabase/migrations/`: database schema and RLS policies.
- `tests/`: Playwright end-to-end tests. Controls that update the screen
  before the server has saved (such as the favourite heart) need the test to
  wait for the server action's response before loading another page; see
  `toggleHeart()` in `tests/recipe-favourites.spec.ts`.

See `README.md` for setup and how the app works, and `CLAUDE.md` for the
project rules (auth, data access, security and workflow).

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
