# Recipe Box

Recipe Box is a private, digital home for your own recipes. Recipes usually
end up scattered across cookbooks, handwritten notes, screenshots and PDFs,
which makes them hard to find when you want to cook, and general AI chatbots
know nothing about the dishes you actually make. Recipe Box solves this by
keeping all of a person's recipes in one place, only visible to them. You
sign up with your email, then add recipes by typing them in or by uploading a
photo or PDF that AI reads and turns into a recipe for you to check. You can
add photos, tags and favourites, and search your collection by keyword. A
built-in AI cooking assistant answers questions from your own saved recipes
first and from general cooking knowledge otherwise, and you can type or speak
your questions.

**Screenshots:** [Recipes page](assets/recipes-page-v1.png) ·
[AI chat page](assets/ai-chat-page-v1.png)

<p>
  <a href="assets/recipes-page-v1.png"><img src="assets/recipes-page-v1.png" alt="Recipe list with search box, tag filter chips and recipe cards with tags and favourite hearts" height="320"></a>
  <a href="assets/ai-chat-page-v1.png"><img src="assets/ai-chat-page-v1.png" alt="AI chat listing the user's own pasta recipes and answering with a saved recipe" height="320"></a>
</p>

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [How it works](#how-it-works)
  - [Pages](#pages)
  - [Authentication](#authentication)
  - [Data access](#data-access)
  - [Security headers](#security-headers)
  - [Tags, search and favourites](#tags-search-and-favourites)
  - [Recipe photos](#recipe-photos)
  - [Recipe import](#recipe-import)
  - [AI chat](#ai-chat)
  - [Welcome dialog](#welcome-dialog)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
  - [Requirements](#requirements)
  - [1. Install](#1-install)
  - [2. Environment variables](#2-environment-variables)
  - [3. Set up the database](#3-set-up-the-database)
  - [4. Run the app](#4-run-the-app)
- [Database](#database)
- [Testing](#testing)
- [Scripts](#scripts)
- [Deployment](#deployment)
- [Development workflow](#development-workflow)
- [Design](#design)
- [Credits](#credits)

## Features

- **Accounts:** sign up with email and password, confirm the email, log in
  and log out (Supabase Auth).
- **Recipes:** create, edit and delete recipes with a title, ingredients and
  instructions. The list shows each recipe with a short ingredient preview;
  clicking one opens a read-only view. Each recipe title can only be used
  once per account (upper/lower case and spaces are ignored). Deleting a
  recipe or photo is confirmed in a dialog first.
- **Tags:** mark recipes with tags from a fixed list (Vegan, Vegetarian, Meat,
  Fish & Seafood, High-Protein, Sweet, Low-Carb) and filter the recipe list
  by one or more tags.
- **Search:** find recipes by a word in the title, ingredients, instructions
  or tag name (English or German, e.g. "vegetarisch"). When nothing matches,
  "Ask the chat" opens the chat with the word filled in.
- **Favourites:** tap the heart to mark a recipe as a favourite; all
  favourites are on their own page.
- **Recipe import:** read a recipe from a photo or PDF with AI and check it
  before saving.
- **Recipe photos:** add up to 5 photos to a recipe on its edit page. They
  are shown below the instructions. Location, camera details and all other
  photo metadata are removed before a photo is stored.
- **AI cooking chat:** ask questions about cooking, recipes or ingredients.
  The chat answers from your own recipes where they fit, and otherwise from
  general cooking knowledge. Conversations are saved, follow-up questions
  work, and "New conversation" starts a fresh one.
- **Voice input:** speak a question instead of typing it. The text appears in
  the message box to check before sending; recordings are never stored.
- **Welcome dialog:** a "How it works" dialog explains the app in four
  steps. It opens by itself once per account and any time later through the
  (?) button in the header.
- **Private by design:** signed-out visitors cannot open any recipe or chat
  page, not even through a direct URL, and the database only ever returns a
  user's own rows.
- **Design:** soft sage theme with light and dark mode (follows the system
  setting), works on phone, tablet and desktop.

## Tech stack

| Part | Used for |
| --- | --- |
| [Next.js](https://nextjs.org) (App Router) | Pages, server actions, server-side rendering |
| [Supabase](https://supabase.com) | Authentication, Postgres database with Row Level Security, pgvector for the chat's recipe search, and Storage for recipe photos |
| [OpenRouter](https://openrouter.ai) | AI model calls for the chat, recipe import and voice input (models set in `lib/ai.ts`) |
| [Tailwind CSS](https://tailwindcss.com) + [shadcn/ui](https://ui.shadcn.com) | Styling and base UI components |
| [Playwright](https://playwright.dev) | End-to-end tests |
| [Vercel](https://vercel.com) | Hosting and deployments |

## How it works

### Pages

| Route | Access | What it does |
| --- | --- | --- |
| `/` | everyone | Redirects: signed in → `/recipes`, signed out → `/auth/login` |
| `/auth/login`, `/auth/sign-up` | signed out | Log in or create an account |
| `/auth/sign-up-success`, `/auth/error` | everyone | Confirmation hint and error messages |
| `/auth/confirm` | everyone | Handles the link in the confirmation email |
| `/recipes` | signed in | List of your recipes, with search (`?q=`) and tag filter (`?tag=`, repeatable; a recipe must have every selected tag) |
| `/recipes/[id]` | signed in | Read-only view of one recipe |
| `/recipes/import` | signed in | Read a recipe from a photo or PDF with AI |
| `/recipes/new`, `/recipes/[id]/edit` | signed in | Create or edit a recipe (photos can be added once it is saved) |
| `/favourites` | signed in | The recipes marked with the heart |
| `/chat` | signed in | AI cooking assistant (`/chat?c=<id>` opens a saved conversation, `/chat?ask=<text>` fills in the message box of a new one without sending it) |

### Authentication

- Sign-in uses Supabase Auth (email and password) only. The app never stores
  passwords or handles sessions itself.
- `proxy.ts` runs on every request. It refreshes the Supabase session cookie
  and redirects signed-out visitors away from protected pages.
- Protected pages also check the signed-in user on the server
  (`components/signed-in-shell.tsx` → `lib/auth.ts`), so protection does not
  depend on the proxy alone.

### Data access

All database access goes through two central, server-only data handlers:

- `lib/recipes.ts` for the `recipes` table
- `lib/chats.ts` for the `chat_messages` table

Each function verifies the signed-in user before it touches the database.
Pages and components never query Supabase for this data directly, and an
ESLint rule (`eslint.config.mjs`) rejects queries to these tables anywhere
else. The same rule keeps the `recipe-photos` Storage bucket inside
`lib/recipes.ts`.

On top of that, every table has **Row Level Security**: policies only allow a
user to read and change rows where `user_id` is their own id. Even a bug in
the app code could not return another user's data.

### Security headers

Every page is sent with a Content-Security-Policy and other security headers
(`next.config.ts`): no framing, no content-type sniffing, a strict referrer
policy, and the microphone allowed only on the app's own pages. The CSP
allows inline scripts (`'unsafe-inline'`, see [`REFLECTION.md`](REFLECTION.md)),
so the app never renders raw HTML: recipes, imports and AI replies are always
shown as plain text. `tests/security-headers.spec.ts` checks the headers.

### Tags, search and favourites

- Tags come from a fixed list in `lib/recipe-tags.ts`. A check constraint in
  the database accepts only these values, so adding a tag means changing the
  list and the constraint (in a new migration) together.
- The keyword search runs on the server (`listRecipes()` in `lib/recipes.ts`)
  and uses no AI. It also finds recipes whose tag has an English or German
  name containing the search term. Unknown tags in the URL are ignored.
- Favourites are a flag on the recipe (`is_favourite`). The heart updates
  right away and saves in the background.

### Recipe photos

- Photos are added and removed on the edit page, one at a time, right away
  (not with the Save button). Each recipe can have at most 5 photos.
- The browser first shrinks each photo to at most 2000 px and re-encodes it as
  JPEG. On the server, `lib/photo-processing.ts` decodes it and writes a new
  JPEG with the `sharp` library, which keeps no metadata (EXIF, GPS location,
  camera details, XMP, ICC). The server step always runs, so a request that
  skips the browser cannot store metadata either.
- Photos are stored in the private Supabase Storage bucket `recipe-photos` at
  `{user_id}/{recipe_id}/{photo id}.jpg`. The recipe row lists them in
  `photo_paths`, and the database only accepts paths in the recipe's own
  folder. Storage policies only let a user read, upload and delete files in
  their own folder, and only upload into a recipe they own.
- The limit of 5 photos is enforced three times: in the app
  (`lib/photo-limits.ts`), by a check constraint on `photo_paths`, and by the
  Storage upload policy, which refuses a sixth file in a recipe's folder even
  for direct Storage API calls. Changing the limit means changing all three.
- The page shows photos through signed URLs that expire after one hour; the
  bucket is never public.
- Deleting a recipe also deletes its photos.
- Known limit: the app uploads photos with the signed-in user's own session,
  so a user who calls the Supabase Storage API directly (bypassing the app)
  could store a photo that still has metadata. Only that user can ever see
  it. If photos are ever shared with other users, uploads must move to a
  server-only path so this cannot happen.

### Recipe import

- `/recipes/import` reads a recipe from a photo or PDF with the AI model, on
  the server. The result opens in the recipe form to check before saving.
- The file is never stored. It only exists in server memory for that one
  request and is sent to OpenRouter and the model provider to be read.
- Photos are shrunk and re-encoded in the browser, and then again on the
  server (`lib/photo-processing.ts`), so no metadata such as the GPS location
  is sent to the model.
- PDFs are sent as they were uploaded. Their metadata (for example author,
  software and dates) and any photos inside them are not cleaned.

### AI chat

- The browser sends only the new question to a server action
  (`app/chat/actions.ts`).
- The server loads the conversation's saved messages from Supabase, sends the
  most recent ones plus the question to OpenRouter (`lib/ai.ts`), and saves
  both question and reply.
- All model calls happen on the server. The OpenRouter API key never reaches
  the browser. The model is set in `lib/ai.ts` (currently GPT-5 mini) and
  named in a line under the message box.
- **Answers from your own recipes (RAG):** every recipe gets an embedding
  (`openai/text-embedding-3-small`, built from title, tag names, ingredients
  and instructions) when it is saved; older recipes without one are filled in
  before each answer. The question is embedded too, and the database function
  `match_recipes` (pgvector, runs with the user's own rights so RLS applies)
  returns up to 4 of the user's most similar recipes. The model gets these
  whole, with their tags and whether they are favourites, and copies saved
  ingredients and steps exactly. If none fit, it answers from general cooking
  knowledge.
- The only links the chat makes clickable are to a tag filter
  (`/recipes?tag=…`, for "all my vegan recipes") and to `/favourites` (only
  when the user asks for their favourites). Links come from a fixed list,
  never from the model's text.
- Chat messages cannot be edited, and they can only be deleted once they are
  older than 24 hours (RLS policy), so deleting history cannot reset the
  sending limits. The app itself never deletes chat messages.
- Limits protect against heavy use: questions up to 4,000 characters, the AI
  remembers the last 20 messages of a conversation, and each account can send
  about 20 questions per 10 minutes and 200 per 24 hours. A spending limit on
  the OpenRouter API key is the hard cap on cost.
- Voice input: the microphone button records up to 60 seconds in the browser.
  The server transcribes it with Whisper (`openai/whisper-large-v3-turbo`) on
  DeepInfra only, with zero data retention and no fallback provider, and the
  text goes into the message box. It is never sent automatically, and the
  recording is never stored. Your OpenRouter workspace must allow DeepInfra
  for this model; if DeepInfra is unavailable, voice input is switched off
  with a message and typing still works.

### Welcome dialog

- The "How it works" dialog (`components/onboarding.tsx`) opens by itself
  the first time an account signs in, and later through the (?) button.
- Whether it was seen is stored in the user's own Supabase Auth user metadata
  (`onboarding_seen_at`, handled in `lib/onboarding.ts`), not in a table.
  Users can edit their own metadata, so this flag only decides whether the
  dialog opens and never affects access.

## Project structure

```
app/                  Pages and routes (App Router)
  auth/               Login, sign-up, confirmation and error pages
  recipes/            Recipe list, reading view, create/edit and import
                      pages, server actions
  favourites/         Favourite recipes page
  chat/               Chat page and its server actions
  actions/            Shared server actions (welcome dialog)
components/           UI components (forms, chat, header, dialogs, icons)
  ui/                 Base components from shadcn/ui
lib/
  recipes.ts          Central data handler for recipes and photos (server-only)
  chats.ts            Central data handler for chat messages (server-only)
  auth.ts             Server-side sign-in checks
  ai.ts               OpenRouter calls and model choice (server-only)
  ai-test-substitute.ts  Fixed AI replies for tests (dev server only)
  recipe-tags.ts      The fixed tag list and tag search names
  onboarding.ts       Whether the welcome dialog was seen
  photo-processing.ts Server-side photo re-encoding (removes metadata)
  *-limits.ts         Limits for chat, voice, import and photos
  supabase/           Supabase clients for browser, server and proxy
supabase/migrations/  Database schema, RLS policies and grants
tests/                Playwright end-to-end tests
proxy.ts              Session refresh and redirects on every request
```

## Getting started

### Requirements

- Node.js 22 or newer
- A Supabase project
- An OpenRouter API key, used for all AI features: the chat, its recipe
  search (embeddings), recipe import and voice input. For voice input, your
  OpenRouter workspace must allow the DeepInfra provider. Set a spending
  limit on the key, because it is the hard cap on cost.

### 1. Install

```bash
npm install
```

### 2. Environment variables

Create a `.env.local` file in the project root. It is git-ignored and must
never be committed.

```bash
# Supabase (project settings → API)
NEXT_PUBLIC_SUPABASE_URL=your-project-url
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key

# OpenRouter (server-only, never add a NEXT_PUBLIC_ prefix)
OPENROUTER_API_KEY=your-openrouter-key

# Confirmed test user for the Playwright tests
E2E_TEST_EMAIL=test-user-email
E2E_TEST_PASSWORD=test-user-password
```

The app only needs the Supabase project URL and the **publishable** key.
Security comes from authentication and Row Level Security. Do not add a
Supabase secret or service role key.

The test user is a normal account: sign up once in the app with these
details and confirm the email before running the tests.

### 3. Set up the database

The schema lives in migration files and is applied with the Supabase CLI
(included as a dev dependency):

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

This creates the `recipes` and `chat_messages` tables with their RLS
policies, the private `recipe-photos` Storage bucket and its policies, the
`match_recipes` search function (pgvector) and the helper functions in the
`private` schema.

### 4. Run the app

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Local development and
the deployed app use the same Supabase project, so data created locally also
appears on the deployed app.

## Database

| Table | Columns |
| --- | --- |
| `recipes` | `id`, `user_id`, `title`, `ingredients`, `instructions`, `created_at`, `embedding`, `photo_paths`, `is_favourite`, `tags` |
| `chat_messages` | `id`, `user_id`, `conversation_id`, `role`, `content`, `created_at` |

- Ingredients and instructions are plain text. Titles are 1–200 characters,
  and each user's titles are unique, ignoring upper/lower case and spaces
  (unique index `recipes_unique_title_per_user`); the app shows "You already
  have a recipe called …" before saving a duplicate.
- `embedding` (pgvector, 1536 numbers) is written by the app for the chat's
  recipe search (see [AI chat](#ai-chat)).
- `photo_paths` lists up to 5 photo files in the private Storage bucket
  `recipe-photos` (see [Recipe photos](#recipe-photos)).
- `is_favourite` (default false) marks favourites; `tags` (default empty)
  holds tags from the fixed list.
- A conversation is the set of `chat_messages` rows that share a
  `conversation_id`; there is no separate conversations table.
- `id`, `user_id` and `created_at` are filled in by the database by default
  (`user_id` from the signed-in user). For `chat_messages`, users can only
  set `conversation_id`, `role` and `content`; the other columns always come
  from the database.
- On `recipes`, users can only set `title`, `ingredients`, `instructions`
  and `tags` when creating a recipe.
- RLS lets users read, create and delete only their own rows. Recipes can
  also be updated; chat messages cannot be edited and can only be deleted
  once they are older than 24 hours.
- New tables give signed-out and signed-in users no rights by default; each
  table migration grants only the columns and commands the app needs.
- Every schema change is a new file in `supabase/migrations/`. The schema is
  never changed only in the Supabase dashboard.

## Testing

```bash
npm run test:e2e
```

- Playwright starts the dev server automatically if it is not already running
  on `localhost:3000`.
- Tests log in with the confirmed test user from `E2E_TEST_EMAIL` and
  `E2E_TEST_PASSWORD`. They never sign up new users or read emails, and they
  are skipped if these variables are missing.
- Each test deletes the recipes and conversations it created, so the test
  account is empty again afterwards. Tests run one at a time because they
  share this account.
- Chat and voice input tests never call OpenRouter. Voice tests use Chromium's
  fake microphone. On the local dev server only, a test cookie switches the
  model calls to fixed test replies and transcripts
  (`lib/ai-test-substitute.ts`); this never works in a production build.
- Another dev-server-only cookie keeps the welcome dialog from opening by
  itself. Only `tests/onboarding.spec.ts` drops it and resets the test
  user's own `onboarding_seen_at` to test the dialog.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server on `localhost:3000` |
| `npm run build` | Create a production build |
| `npm run start` | Run the production build |
| `npm run lint` | Run ESLint (includes the data-access rules) |
| `npm run test:e2e` | Run the Playwright tests |

## Deployment

The app is deployed on Vercel and connected to the GitHub repository:

- Every pull request gets a preview deployment.
- Merging into `main` deploys to production.

Set the same environment variables in the Vercel project settings
(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
`OPENROUTER_API_KEY`). Keep `OPENROUTER_API_KEY` server-only. In Supabase
Auth, add the Vercel URL to the allowed redirect URLs so confirmation emails
link back to the deployed app.

## Development workflow

- One feature branch per build step, merged into `main` through a pull
  request.
- A Playwright happy-path test is added after each feature.
- Changes are reviewed with the `ai-code-reviewer` agent; findings and fixes
  are recorded in [`REFLECTION.md`](REFLECTION.md).
- `/security-scan` runs the Supabase, Next.js and Vercel security scanners
  (`.claude/agents/`) and merges their findings into one report.
- Project rules for Claude Code are in [`CLAUDE.md`](CLAUDE.md).

## Design

A calm, minimal look with one muted green accent, plenty of white space and
soft cards.

**Colors** (soft sage theme, defined as tokens in `app/globals.css`):

| Role | Light mode | Dark mode |
| --- | --- | --- |
| Background | `#F8F9F6` near-white | `#131614` near-black green |
| Cards | `#FFFFFF` white | `#1A1E1B` |
| Text | `#1F2321` deep green-grey | `#EAEDE9` |
| Accent (buttons, links, your chat messages) | `#4F7256` sage green | `#9BC0A0` light sage |
| Soft tint (active nav link, AI chat messages, icon circles) | `#EBF1E9` pale sage | `#29322B` |
| Borders | `#E3E6E0` | `#303632` |
| Delete actions | red | red |

Dark mode follows the system setting.

**Fonts:**
- **Cal Sans** for page titles and the "Recipe Box" logo
- **Geist** for all other text

Both are free Google Fonts, loaded with `next/font` in `app/layout.tsx` and
served by the app itself.

**Icons and details:**
- Icons from [Lucide](https://lucide.dev), plus a hand-drawn cooking pot
  icon.
- Icons next to the page titles (cooking pot, sparkles, heart, notebook) animate
  once when a page opens and again on hover. They stay still when "Reduce
  motion" is turned on.
- Rounded corners (`0.75rem`), soft shadows on cards and buttons.
- Responsive layout for phone, tablet and desktop. On phones, the main
  buttons stay to the right of the page title.

## Credits

- Fonts: [Geist](https://vercel.com/font) and
  [Cal Sans](https://fonts.google.com/specimen/Cal+Sans), both under the SIL
  Open Font License.
- Icons: [Lucide](https://lucide.dev) (ISC license).
