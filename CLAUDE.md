# Recipe Box

A small web app where each signed-in user keeps their own private recipes (title, ingredients, instructions). Built with Next.js and Supabase (auth + database), deployed on Vercel.

## Tech stack
- Next.js
- Supabase (Auth and Postgres with Row Level Security; pgvector for the chat's recipe search)
- OpenRouter (AI models, called server-side only)
- Playwright
- Vercel

## Running the app
- Locally: `http://localhost:3000` (start with `npm run dev`).
- After deploying, the app also runs on Vercel.
- Both environments use the same Supabase project, so test data created locally also appears on the deployed app.
- Playwright tests run against `http://localhost:3000`.

## Ground rules
- Authentication comes first. No data feature is built before sign-up, log-in, and log-out work.
- Authentication uses Supabase Auth (email and password) only. Do not build custom auth, store passwords, or handle sessions manually. The signed-in user's id from Supabase Auth is what RLS policies and the data handler rely on.
- Server actions that call a paid AI model or process an upload before a data handler checks the user must check the session with `getVerifiedUser()` (`getUser()`), not only the token (`getClaims()`).
- Email confirmation stays ON in Supabase Auth. Never turn it off or change any Supabase Auth settings. Automated tests must not sign up new users, read emails or make paid AI calls (`playwright.config.ts` sets the fake-AI cookie for every test, see `lib/ai-test-substitute.ts`). They log in with a confirmed test user whose credentials come from E2E_TEST_EMAIL and E2E_TEST_PASSWORD in `.env.local` (git-ignored), never hardcoded in committed files or printed in output.
- A signed-out visitor must not reach any protected page or data, including via direct URLs.
- All data access goes through one central data handler: `lib/recipes.ts` (server-only). Pages and components never call Supabase for recipe data directly. The handler checks the signed-in user on every operation. A lint rule rejects queries to the recipes table, and calls to its search function `match_recipes`, anywhere else.
- Every table has Row Level Security enabled and at least one owner-scoped policy (based on the signed-in user's id).
- New tables in `public` give `anon` and `authenticated` no rights by default (migration `20261215123819`); keep it that way. Every new table migration still starts with `revoke all ... from anon, authenticated` and then grants only the columns and commands the app needs.
- A policy must never query its own table (Postgres rejects it as "infinite recursion"). Put such a lookup in a function in the `private` schema, which the Data API does not expose and which only holds helper functions for policies (security invoker, `set search_path = ''`, execute revoked from `public` and `anon`). Try every new or changed RLS or Storage policy in a transaction that is rolled back before pushing it, because local and deployed app share one database.
- All schema changes are migration files. Never change the schema only in the dashboard.
- Use the Supabase CLI for all Supabase work (linking the project, creating and applying migrations). Never use the Supabase MCP server.
- The app uses only the Supabase project URL and the publishable key, for sign-in and per-user data access. Security comes from authentication and RLS.
- Do not use or add a Supabase secret or service role key. If one ever seems necessary, stop and ask first.
- `.env.local` must be git-ignored and never appear in repository history.
- Never render raw HTML: no `dangerouslySetInnerHTML`, and no HTML from users, recipes, imports or AI replies. Show such text as plain text (React escapes it), and build links only from fixed lists, as the chat does. The Content-Security-Policy in `next.config.ts` allows inline scripts (`'unsafe-inline'`, see REFLECTION.md), so it would not stop an injected script. Do not add third-party scripts without asking. If either ever becomes necessary, switch to a nonce CSP first, rolled out as `Content-Security-Policy-Report-Only` before it is enforced.

## AI model calls
- All model calls must happen server-side only. Never call the OpenRouter API from browser code.
- OPENROUTER_API_KEY lives in `.env.local` and must never be exposed to the browser (no NEXT_PUBLIC_ prefix, no passing it to client components).
- All model calls go through `lib/ai.ts` (server-only), where the models are chosen:
  - `AI_MODEL` answers in the chat and reads recipe imports. `AI_MODEL_LABEL` is the name shown under the chat box: update it together with `AI_MODEL`.
  - `EMBEDDING_MODEL` turns recipes and chat questions into embeddings for the recipe search. Changing it means every recipe must be embedded again (set `recipes.embedding` to null; the chat's backfill fills them in).
  - `TRANSCRIPTION_MODEL` (`openai/whisper-large-v3-turbo`) turns chat voice messages into text. It is routed to DeepInfra only (`TRANSCRIPTION_PROVIDER`), with zero data retention required and fallbacks off: if DeepInfra is unavailable, voice input stops working. Never add another provider without asking. `TRANSCRIPTION_LABEL` is shown under the chat box: update it together with the model or provider.

## Data
- Two tables:
  - `recipes` (`id`, `user_id`, `title`, `ingredients`, `instructions`, `created_at`, `embedding`, `photo_paths`, `is_favourite`, `tags`). `embedding` (pgvector, 1536 numbers, from title, tag names, ingredients and instructions) is written by `lib/recipes.ts` when a recipe is saved, and filled in for older recipes before each chat answer. Signed-in users may only insert the three text fields and `tags`. `is_favourite` (boolean, default false) marks the user's favourite recipes. `tags` (text[], default empty) holds tags from a fixed list (`lib/recipe-tags.ts`); a check constraint accepts only those values, so adding a tag means updating both the list and the constraint in a new migration. Each user's recipe titles are unique, ignoring case and whitespace differences (unique index `recipes_unique_title_per_user`; titles are also limited to 1–200 characters by a check constraint). `lib/recipes.ts` checks this before saving and shows "You already have a recipe called …"; its `normalisedTitle()` must stay in step with the index expression.
  - `chat_messages` (`id`, `user_id`, `conversation_id`, `role`, `content`, `created_at`) for saved chat history. A conversation is the set of rows sharing a `conversation_id`; there is no conversations table.
- Recipe photos (at most 5 per recipe, listed in `recipes.photo_paths`, text[]) are stored in the private Storage bucket `recipe-photos` at `{user_id}/{recipe_id}/{id}.jpg`, used only from `lib/recipes.ts` (lint rule). Every photo is re-encoded on the server (`lib/photo-processing.ts`) so no metadata is stored. The database only accepts photo paths in the recipe's own folder (`{user_id}/{recipe_id}/{uuid}.jpg`); keep that check.
  - The Storage upload policy also refuses an upload once the recipe's folder holds 5 files (counted by `private.recipe_photo_file_count()`), so direct Storage API calls cannot go past the limit either; keep that check. The limit of 5 lives in three places that must change together: `PHOTO_MAX_PER_RECIPE` in `lib/photo-limits.ts`, the check constraint `recipes_photo_paths_max_5`, and the upload policy on `storage.objects` (both in a new migration). The welcome dialog's text mentions the limit too.
- Photos are only visible to their owner. Do not share photos with other users or make them public without first moving uploads to a server-only path, so a direct Storage API call cannot store a photo with metadata. Ask first, because that may require a Supabase secret key.
- The chat finds matching recipes with the database function `match_recipes` (security invoker, so RLS applies; signed-in users only), called only from `lib/recipes.ts`.
- Ingredients and instructions are plain text fields. Do not add extra tables (no ingredients, tags, collections, or conversations tables).
- `chat_messages` is accessed only through its own central data handler, `lib/chats.ts` (server-only), with the same rules as `lib/recipes.ts`. A lint rule rejects queries to it anywhere else.
  - Chat messages can only be deleted once they are older than 24 hours (RLS policy), so users cannot reset the chat sending limits by deleting their history. The app itself never deletes chat messages.
  - One exception: `tests/chat-helpers.ts` may query `chat_messages` directly, only to delete the test user's own test messages older than 24 hours and confirm they are gone, and to check that recent messages cannot be deleted. It signs in as the E2E test user, so RLS still applies. No other file gets this exception.

## Pages
- Public: login/sign-up.
- Protected: recipe list, recipe reading view (`/recipes/[id]`, read-only, opened by clicking a recipe in the list), recipe form (create/edit), recipe import (`/recipes/import`), chat (`/chat`), favourites (`/favourites`, the recipes marked with the heart).
- Tag filter: a row of tag chips under the search box on the recipe list (`/recipes?tag=<tag>`, repeatable; a recipe must have every selected tag), combinable with `?q=`. Unknown tags are dropped before the query. Tags are set with chips in the recipe form.
- Recipe search: a keyword search box on the recipe list (`/recipes?q=`), searching title, ingredients and instructions on the server through `listRecipes()` in `lib/recipes.ts` (no AI). It also finds recipes whose tag has an English or German name containing the term (`tagsMatchingSearch()` in `lib/recipe-tags.ts`, e.g. "vegetarisch" → Vegetarian). When nothing matches, "Ask the chat" opens `/chat?ask=<term>`, which only fills in the message box of a new conversation and never sends it automatically.
- Chat voice input: a microphone button next to the chat's message box. The browser records (at most 60 seconds), skips silent recordings, and sends the recording to a server action that checks the session with `getVerifiedUser()`, applies its own soft per-user limit and transcribes it through `lib/ai.ts`. The text only fills the message box and is never sent automatically. Recordings are never stored (not in Supabase Storage, not in the database); they exist only in server memory for that one request and are sent to OpenRouter and DeepInfra to be transcribed. The browser keeps a failed recording only so the user can retry.
- Chat: an AI cooking assistant with saved conversations. It answers from the user's own recipes when they fit (RAG), copying saved ingredients and steps exactly, and otherwise from general cooking knowledge. Recipe embeddings include the tag names (English and German), the model sees each recipe's tags, and for "all my <tag> recipes" it points to `/recipes?tag=<tag>`. The model is also told which found recipes are favourites (mention only: favourites do not affect which recipes are found and are not part of the embedding), and only when the user asks for their favourites (English or German) it points to `/favourites`. These two are the only kinds of link made clickable in AI replies. A line under the message box says which model answers.
- Recipe import: the user uploads a photo or PDF (German or English), the AI reads it server-side, and the result opens in the recipe form for review before saving. Uploaded files are never stored by the app (import files are never put in Supabase Storage; only recipe photos use it); they exist only in server memory for that one request and are sent to OpenRouter and the model provider to be read. Photos are re-encoded on the server (`lib/photo-processing.ts`) before they are sent to the model, so no photo metadata (such as the GPS location) leaves the app. PDFs are sent as uploaded.
- Welcome dialog ("How it works"): a (?) button in the signed-in header opens a 4-step dialog explaining the app (`components/onboarding.tsx`). Its step texts describe other features (photo limit, import and voice recordings not being stored): when one of those changes, update the dialog text too. It also opens by itself once per account. Whether it was seen is stored in the user's own Supabase Auth user metadata (`onboarding_seen_at`, read and written only in `lib/onboarding.ts`), not in a table. Users can edit their own metadata, so this flag must only decide whether the dialog opens, never access or security. Because the sign-in token holds an older copy of the metadata, `shouldShowOnboarding()` asks Supabase (`getUser()`) before opening the dialog when the token says "not seen". `playwright.config.ts` sets the `e2e-skip-onboarding` cookie (honoured only on `npm run dev`) so the dialog never opens by itself in tests. One exception: `tests/onboarding.spec.ts` drops that cookie and clears the test user's own `onboarding_seen_at` (signed in as the E2E test user with the publishable key); no other file gets this exception.
- The home route redirects based on sign-in status: signed-out visitors go to login, signed-in users go to their recipe list.

## Workflow
- One feature branch per build step, merged into `main` before the next one starts. Never merge a branch without being asked.
- Add a Playwright happy-path test after each feature.
- When a test clicks a control that updates the screen before the server action finishes (optimistic UI, like the favourite heart), it must wait for the server action's response before navigating, or the save can be lost (see `toggleHeart()` in `tests/helpers.ts`).
- Deploy to Vercel after the first working feature, then check the deployed app in an incognito window as a brand-new, signed-out visitor.
- Finish with a full `/security-scan`, fix critical and high findings, then rescan in a fresh Claude Code session.
- Commit messages must be descriptive. Never "updates" or "fix stuff".
- Releases are tagged by hand on `main` with semantic versioning (`vX.Y.Z`): bump the version in a branch with `npm version X.Y.Z --no-git-tag-version` (updates `package.json` and `package-lock.json`), merge it, then tag that merge commit with an annotated tag and push the tag. Not every merge or deploy is a release. Never create or push a tag without being asked.
