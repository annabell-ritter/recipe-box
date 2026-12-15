# Reflection: code review of the chat feature

Branch `feature/chat-page` (PR #6), reviewed on 2026-11-03 by the
`ai-code-reviewer` agent in two rounds. This file lists the findings and
what was changed for each.

## Round 1: review of the chat feature

### The lint exception for tests was not documented
- **Finding:** the rule "query `chat_messages` only in `lib/chats.ts`" was
  switched off for `tests/chat-helpers.ts` without being mentioned in
  CLAUDE.md.
- **Fix:** CLAUDE.md now documents this one exception: the test helper may
  delete the test user's own test conversations and check they are gone. The
  comment in `eslint.config.mjs` explains why the tests cannot use
  `lib/chats.ts`.

### The recipe pages changed without mention
- **Finding:** moving the recipe pages into the shared signed-in layout
  added Recipes and Chat links to the top bar and hid the user's email on
  small screens.
- **Fix:** both changes were kept on purpose and listed in the PR
  description. `tests/recipe-list.spec.ts` now checks that the Chat link
  opens the chat page.

### The server used the conversation history sent by the browser
- **Finding:** the AI's history came from the request, so it could differ
  from what was saved.
- **Fix:** the browser now sends only the new question. The server loads the
  conversation's saved messages from Supabase through `lib/chats.ts`.

### No limit on how often a user can send
- **Finding:** a single account could send unlimited requests, each with a
  long history, and run up OpenRouter costs.
- **Fix:** per-user sending limits (20 questions per 10 minutes, 200 per 24
  hours) and a cap of 20 earlier messages sent to the model. A monthly
  spending limit on the OpenRouter API key is the hard cap on cost.

### Chat text could end up in server logs
- **Finding:** database errors were logged in full, and Postgres errors can
  quote the rejected row, i.e. the user's chat text.
- **Fix:** `lib/chats.ts` now logs only the failed action and the Postgres
  error code. Message lengths are checked before saving, so the database's
  length check is normally not reached.

## Round 2: review of the Round 1 fixes

### The AI forgot a reply that could not be saved
- **Finding:** with history loaded from the database, a reply that failed to
  save stayed on screen but was unknown to the AI on the next message. The
  notice understated this.
- **Fix:** the notice now says the AI will not remember that reply in this
  conversation and that it will be missing after a reload.

### The history cap was invisible
- **Finding:** the AI sees only the last 20 messages, while the page shows
  many more, and nothing told the user.
- **Fix:** once a conversation has more than 20 messages, the page says the
  AI only remembers the last 20 and suggests a new conversation for a new
  topic.

### An expired session showed the wrong error
- **Finding:** if the session ended mid-send, the user saw "Your chat could
  not be loaded" instead of being asked to log in again.
- **Fix:** the server action now returns "Your session has ended. Please log
  in again." in that case.

### Users could set a message's timestamp
- **Finding:** signed-in users could choose `created_at` when adding chat
  messages, and the sending limit counts by that timestamp.
- **Fix:** a new migration
  (`20261103215320_restrict_chat_messages_insert_columns.sql`) lets signed-in
  users fill in only `conversation_id`, `role` and `content`. `id`, `user_id`
  and `created_at` always come from the database. Verified against the live
  database: an insert with a chosen timestamp is rejected.

### Comments and descriptions claimed more than the code does
- **Finding:** comments described the history check and the sending limit as
  stronger guarantees than they are, and the PR description stated the limit
  as firm.
- **Fix:** comments now say the history comes from the saved history, not
  the request, and that the sending limit slows heavy use but is not a hard
  cap. The PR description says the same.

### Outdated comments
- **Finding:** comments in `lib/ai.ts` and `lib/ai-test-substitute.ts` still
  said the whole conversation is sent to the model.
- **Fix:** both now describe the recent saved history plus the new question.

### The message length limit was defined twice
- **Finding:** the 4,000-character limit existed separately in the chat page
  and the server action.
- **Fix:** it now lives once in `lib/chat-limits.ts`, together with the
  20-message history limit, and both sides import it.

### "Try again tomorrow" was inaccurate
- **Finding:** the daily limit is a rolling 24 hours, not a calendar day.
- **Fix:** the message now says "the chat limit for the last 24 hours".

---

# Reflection: code review of the redesign

Branch `design` (PR #7), reviewed on 2026-11-05 by the `ai-code-reviewer`
agent. This section lists the findings that were fixed and what was changed
for each.

### The delete button no longer said when it was busy
- **Finding:** "Delete" / "Deleting..." became an icon with a spinner, but
  the screen-reader label stayed "Delete <title>" during a delete.
- **Fix:** the label now changes to "Deleting <title>" while the delete runs
  (`components/delete-recipe-button.tsx`).

### The chat heading jumped while loading
- **Finding:** the chat's loading placeholder repeated the heading but left
  out the "Your cooking assistant." subtitle, so the title row shifted when
  the chat appeared on tablet and desktop.
- **Fix:** the placeholder now includes the subtitle (`app/chat/page.tsx`).

### Unused option on the logo component
- **Finding:** `Wordmark` accepted a `className` option that nothing used.
- **Fix:** removed (`components/wordmark.tsx`).

---

# Reflection: code review of the recipe import

Branch `feature/recipe-import` (PR #9), reviewed on 2026-12-08 by the
`ai-code-reviewer` agent before the first commit. This section lists the
findings that were fixed and what was changed for each.

### The tests used up the real import limit
- **Finding:** the 10-imports-per-hour counter ran before the fake test AI
  was checked, so every test run counted against the shared test user. After
  about five runs in an hour, the import tests would start failing.
- **Fix:** imports made with the fake test AI on the local dev server no
  longer count towards the limit (`app/recipes/actions.ts`).

### A cut-off answer was reported as "no recipe found"
- **Finding:** `gpt-5-mini` spends part of its output allowance on reasoning,
  and 4,000 tokens was too few for a long recipe. A cut-off answer failed to
  parse and showed "We couldn't find a recipe in this file", with nothing in
  the server log.
- **Fix:** the allowance is now 16,000 tokens with reasoning effort set to
  low. A cut-off or malformed answer raises its own error, shows "The recipe
  could not be read right now" and is logged. "No recipe found" is shown
  only when the model says the file holds no recipe (`lib/ai.ts`).

### Transparent PNGs turned black
- **Finding:** photos are converted to JPEG in the browser, and JPEG has no
  transparency, so dark text on a transparent background became unreadable.
  If the browser could not draw the image, a blank JPEG was sent.
- **Fix:** the image is drawn on a white background first. If drawing fails,
  the original file is sent instead (`components/recipe-import.tsx`).

### Failed AI calls used up the limit
- **Finding:** an import was counted before the model was called, so
  OpenRouter errors and timeouts also counted. A user retrying during an
  outage could lock themselves out for an hour.
- **Fix:** only imports that got an answer from the model are counted.

### The docs made the limit sound firm and the file sound unshared
- **Finding:** AGENTS.md described the limit as 10 imports per hour, although
  it is counted in the memory of one server instance and resets on restart.
  "Never stored" did not say that the file is sent to OpenRouter.
- **Fix:** AGENTS.md, CLAUDE.md and the code comment now call it a soft limit
  per server instance, and say the file is sent to OpenRouter and the model
  provider to be read but never stored by the app or in Supabase.

### Messages were written in several places
- **Finding:** "Please use a file under 4 MB" and "Please choose a photo or
  PDF of a recipe." were typed separately in the page and the server action,
  and not derived from the size limit.
- **Fix:** both messages and the size in MB now live once in
  `lib/import-limits.ts`, and both sides import them.

### Leftover code
- **Finding:** the import action had an unused first parameter, and the
  review form had a `key` and counter that did nothing.
- **Fix:** both removed.

### Text was cut by a different length rule than the save check
- **Finding:** the AI's text was cut by counting characters one way, while
  the save check counts them another way. Text with emoji could pass the cut
  but fail on saving.
- **Fix:** the cut now uses the same counting as the save check.

---

# Reflection: security scan after the recipe import

Branch `fix/security-scan-findings` (PR #10), after a `/security-scan` on
2026-12-08 that ran the Supabase, Next.js and Vercel scanners. None of the
findings were in the recipe import code. This section lists the findings that
were fixed and what was changed for each.

### A database function existed only in the live database
- **Finding:** `public.rls_auto_enable()` and the event trigger `ensure_rls`
  had been created by the dashboard's automatic-RLS option, so they were in
  no migration file. The function is `SECURITY DEFINER` in the exposed
  `public` schema, and `anon` and `authenticated` could execute it (flagged
  twice by `supabase db advisors`).
- **Fix:** a new migration
  (`20261208141429_secure_rls_auto_enable_and_limit_recipe_updates.sql`)
  records the function and the trigger, copied unchanged from the live
  database, and removes execute permission from `public`, `anon` and
  `authenticated`. The trigger still turns on RLS for new tables. Verified
  against the live database, and the advisor no longer reports it.

### Signed-in users could update every column of a recipe
- **Finding:** the update permission on `recipes` covered all columns,
  including `id`, `user_id` and `created_at`. The update policy already
  stopped a recipe being moved to another user, but the other columns were
  open.
- **Fix:** the same migration lets signed-in users update only `title`,
  `ingredients` and `instructions`, as was already done for inserts on
  `chat_messages`. Verified against the live database: `title` can be
  updated, `user_id` cannot. The edit-recipe test still passes.

### The server Supabase client was not marked server-only
- **Finding:** `lib/supabase/server.ts` had no `server-only` marker. It
  already used a server-only import, so nothing leaked, but the marker gives
  a clear build error if a Client Component ever imports it.
- **Fix:** the file now starts with `import "server-only";`.

### The confirmation link's type was not checked
- **Finding:** `app/auth/confirm/route.ts` passed the `type` value from the
  URL to Supabase without checking it.
- **Fix:** only `signup` and `email` are accepted. Anything else goes to the
  "link invalid" error page. A new test in `tests/auth-error-page.spec.ts`
  covers this.

---

# Reflection: security scan after the RAG chat

Branch `feature/chat-rag` (PR #15), after a `/security-scan` on 2026-12-09
that ran the Supabase, Next.js and Vercel scanners. This section lists the
findings that were fixed and what was changed for each.

### Signed-in users could insert every column of a recipe
- **Finding:** the insert permission on `recipes` covered all columns, so a
  direct API call could pick its own `id`, backdate `created_at` or store a
  made-up `embedding` on the user's own recipes. Updates were already limited
  to the text fields, but inserts were not.
- **Fix:** a new migration
  (`20261209193212_limit_recipe_insert_columns.sql`) lets signed-in users
  insert only `title`, `ingredients` and `instructions`. The id, owner and
  creation date come from the database, and the embedding is written by a
  separate update. Verified against the live database: an insert that sets
  `created_at` is rejected with "permission denied". The recipe and chat
  tests still pass.

### Deleting chat history reset the sending limit
- **Finding:** the chat limits (20 questions per 10 minutes, 200 per day)
  count the user's saved questions, but users could delete their own recent
  messages through the API. Doing so reset the limits and allowed unlimited
  paid AI calls. Other users' data was never reachable.
- **Fix:** a new migration
  (`20261209193738_delete_chat_messages_after_24_hours.sql`) allows deleting
  chat messages only once they are older than 24 hours, so every question
  inside the limit windows keeps counting. Users cannot backdate a message,
  because inserts on `chat_messages` were already limited to
  `conversation_id`, `role` and `content`. The app itself never deletes chat
  messages, so users notice no change.
  - The limit is skipped only in local test mode (dev server plus test
    cookie), so the Playwright tests are not blocked. It always applies in
    production.
  - The test cleanup now removes the test user's messages older than about a
    day, and it signs out only its own session, not the browser's.
  - A new test step checks that deleting a fresh conversation through the API
    removes nothing.
  - The test exception in `CLAUDE.md` and the matching lint comment were
    updated.

---

# Reflection: security scan after the recipe photos

Branch `feature/recipe-photos` (PR #17), after a `/security-scan` on
2026-12-11 that ran the Supabase, Next.js and Vercel scanners. This section
lists the findings that were fixed and what was changed for each.

### Users could write any text into a recipe's photo list
- **Finding:** signed-in users may update `recipes.photo_paths`, so a direct
  API call could store any text there, including paths in another user's
  Storage folder. The app then signed those paths to show them and removed
  them when the recipe was deleted. The Storage policies stopped this from
  reaching other users' files, but that was the only layer of protection.
- **Fix:**
  - A new migration (`20261211140457_check_recipe_photo_paths.sql`) adds a
    check on `recipes`: every entry must be exactly
    `{the row's user_id}/{the row's id}/{uuid}.jpg`, and empty entries are
    rejected. It uses only the row's own columns, so it needs no helper
    function and no new permission.
  - `lib/recipes.ts` also keeps only paths in the recipe's own folder, in
    that format, before it signs or removes any file.
  - Verified against the live database as the test user, writing directly
    through the API: paths in another user's folder, in another recipe's
    folder, with a wrong file name, mixed good and bad paths, and empty
    entries were all refused; a correct path was accepted. The full test
    suite still passes.

### Removing a photo refreshed the page cache even when it failed
- **Finding:** `removeRecipePhotoAction` called `revalidatePath` with the
  recipe id from the request even when the removal was refused (invalid,
  missing or someone else's recipe). It was harmless, but it let a signed-in
  user trigger cache refreshes for any path string.
- **Fix:** the cache is now refreshed only after a photo was actually
  removed. Otherwise the action returns its error straight away.

### The import still worked for a while after logging out
- **Finding:** `importRecipeAction` checked sign-in with `getClaims()`,
  which only checks the login token locally. A token from a session that
  was logged out kept working until it expired (up to an hour), so a stolen
  token could still trigger paid AI imports in that time, within the import
  limit. Recipes and chat were not affected, because their data handlers
  also check with `getUser()`.
- **Fix:**
  - A new helper, `getVerifiedUser()` in `lib/auth.ts`, asks Supabase Auth
    whether the session is still valid (`getUser()`).
  - The import uses it, so a logged-out session is rejected straight away.
  - The photo upload uses it too. It processes the photo on the server
    before its data handler checks the user again, so an old token could
    otherwise use server time.
  - The import and photo tests still pass.

---

# Reflection: code review of the favourite recipes

Branch `feature/recipe-favourites` (PR #19), reviewed on 2026-12-11 with
`/code-review`. The app code had no findings. This section lists the one
finding in the tests and what was changed.

### The favourites tests could fail at random
- **Finding:** the heart fills on screen as soon as it is tapped
  (optimistic update), before the server action has saved the change. The
  tests checked only that filled heart and then loaded the next page with
  `page.goto()`. That page load could arrive before the save was done, or
  cancel it, so `/favourites` could still show the old state. The tests
  passed locally only because the dev server saved quickly enough.
- **Fix:**
  - A helper in `tests/recipe-favourites.spec.ts`, `toggleHeart()`, clicks
    the heart and waits for the server action's response (a POST with the
    `next-action` header) and checks that it succeeded.
  - All four heart clicks in the tests use it.
  - The favourites tests passed three runs in a row, and the full suite
    (29 tests) passes.
  - CLAUDE.md and AGENTS.md now say how to test optimistic controls.

---

# Reflection: security scan after the recipe tags

Branch `feature/recipe-tags` (PR #21), after a `/security-scan` on
2026-12-12 that ran the Supabase, Next.js and Vercel scanners. Nothing
Critical or High was found. This section lists the three findings that
were fixed and what was changed for each.

### The chat checked only the login token before paid AI calls
- **Finding:** `sendChatMessage` first called `getOptionalUser()`, which only
  checks the login token locally (`getClaims()`). It was safe in practice,
  because the data handler calls `getUser()` before any paid embedding or
  model call, but the protection depended on the order of those calls, which
  a later change could break. (Next.js scanner, Low.)
- **Fix:**
  - The action now starts with `getVerifiedUser()` (`getUser()`), so a
    logged-out session is rejected before anything else runs. This matches
    the CLAUDE.md rule and the import and photo upload actions.
  - The chat, import and login tests still pass.

### The import limit was checked after the photo was processed
- **Finding:** `importRecipeAction` read the upload and re-encoded the photo
  (CPU work) before it checked the per-user import limit, so a signed-in
  user over the limit could still make the server do that work. (Next.js
  scanner, Low.)
- **Fix:**
  - The limit is now checked right after the user check, before the file is
    read. Test runs (fake AI) still do not count towards it.
  - Side effect: a user over the limit who uploads an unsupported file now
    sees the limit message instead of the file-type error.
  - The import tests still pass.

### Metadata links pointed to an address behind the Vercel login
- **Finding:** `app/layout.tsx` built `metadataBase` (the base for absolute
  links in the page metadata, such as social-preview images) from
  `VERCEL_URL`. In production that is the deployment's own address, which
  is behind Deployment Protection, so outside visitors following such a
  link saw a Vercel login page. It also revealed the deployment address.
  Not a security hole. (Vercel scanner, Low.)
- **Fix:**
  - Production now uses `VERCEL_PROJECT_PRODUCTION_URL`, the app's public
    address. Previews keep their own deployment address, and local
    development still uses `http://localhost:3000`.
  - The login and security-header tests still pass. The effect only shows
    on a Vercel production deployment.

---

# Reflection: code review of the onboarding dialog

Branch `feature/onboarding` (PR #30), reviewed on 2026-12-15 with
`/code-review` after the PR was opened. This section lists the one finding
and what was changed.

### A second account in the same tab never got its welcome dialog
- **Finding:** to stop the dialog from reopening on the next page before the
  "seen" save had reached the server, the browser remembered "closed in this
  tab" until the next full page load. Login and logout do not reload the
  page (both use `router.push`), so that memory survived them. If one person
  closed the dialog, logged out, and another person logged in in the same
  tab, the second account never saw its dialog until a reload, even though
  it was still marked as not seen. Nothing was saved wrongly. (Important.)
- **Fix:**
  - The header now passes the signed-in user's id to the dialog, and the
    browser remembers *which user* closed it. The dialog stays closed only
    for that user, so another account in the same tab gets its own dialog
    straight away.
  - The onboarding test now logs out and in again in the same tab and checks
    the dialog stays closed for the same account. The case of two different
    accounts cannot be tested automatically, because the tests have only one
    test user.
  - Lint, the type check, and the onboarding and login tests pass.

---

# Reflection: security scan after the onboarding dialog

Branch `fix/security-scan-2`, after a `/security-scan` on 2026-12-15 that
ran the Supabase, Next.js and Vercel scanners. Nothing Critical or High was
found. This section lists the three findings that were fixed and what was
changed for each, then the findings that were reviewed and deliberately left
as they are, with the reasons.

### Direct Storage uploads skipped the 5-photo limit
- **Finding:** the 5-photo limit only applied to `recipes.photo_paths`. A
  signed-in user could call the Storage API directly with the publishable
  key and upload any number of files into their own `{user_id}/{recipe_id}/`
  folder, so one account could fill up storage. These uploads also skip the
  server's re-encoding, which was already known (see CLAUDE.md). (Medium.)
- **Fix:**
  - The upload policy on `storage.objects` now also refuses an upload once
    the recipe's folder already holds 5 files (subfolders included).
  - The first migration (`20261215121639`) counted the files with a
    subquery on `storage.objects` inside that table's own policy. Postgres
    rejects that as "infinite recursion detected in policy", so every photo
    upload failed, in the live app too, for a few minutes until the
    follow-up was pushed. The photo tests caught it straight away.
  - The follow-up migration (`20261215122218`) moves the count into
    `private.recipe_photo_file_count()`. It is security invoker, so RLS still
    applies and a user only counts their own files, and it lives in a
    `private` schema the Data API does not expose. Before pushing it, the
    migration and six uploads were tried in a transaction that was rolled
    back: uploads 1 to 5 passed and the 6th was refused.
  - Two uploads sent at exactly the same moment can still both pass, so a
    folder can briefly hold a little over 5 files. The limit is per recipe,
    not per account. Direct uploads still keep their photo metadata.
  - All photo tests and the full test suite pass, and no test recipes or
    orphan photo files were left behind.
- **Lesson:** a policy must never query its own table. Put such a check in a
  function, and try a new Storage or RLS policy in a rolled-back
  transaction before pushing it to the shared project.

### New tables gave anon and authenticated rights by default
- **Finding:** Supabase's default privileges gave `anon` and
  `authenticated` TRUNCATE, REFERENCES, TRIGGER and MAINTAIN on every table
  the `postgres` role creates in `public`. The Data API cannot use these
  rights and the existing tables never had them, so there was no current
  impact, but RLS does not apply to TRUNCATE. (Medium, closer to Low in
  practice.)
- **Fix:**
  - A migration (`20261215123819`) revokes these default rights for future
    tables. `recipes` and `chat_messages` are unchanged, and `service_role`
    keeps its defaults.
  - It was tried first in a rolled-back transaction: a table created before
    the change got the four rights, one created after got none.
  - Every new table migration should still start with `revoke all ... from
    anon, authenticated` and grant only what the app needs.
  - The full test suite passes.

### The onboarding action did not check the user itself
- **Finding:** `markOnboardingSeenAction` was the only exported Server
  Action without its own user check. It relied on Supabase Auth rejecting
  `updateUser()` for a signed-out caller. Nothing could go wrong today, but
  a later change could have added work before the user was checked. (Low.)
- **Fix:**
  - The action now calls `getVerifiedUser()` (`getUser()`, so a token from a
    logged-out session does not pass) and returns `{ ok: false }` when
    nobody is signed in. It does not redirect: the dialog is only being
    closed, and it opens again on the next visit if the save fails.
  - Lint, the type check and the onboarding tests pass. No test covers a
    signed-out call: the dialog only appears for a signed-in user, and
    calling the action's internal Next.js endpoint from a test would be
    fragile.

### Accepted: `process.env` is read outside the data layer
- **Finding:** the Next.js data-security guide recommends reading
  environment variables only in the server-only data layer. Two places read
  them elsewhere: `app/layout.tsx` (`VERCEL_ENV`,
  `VERCEL_PROJECT_PRODUCTION_URL`, `VERCEL_URL`, to build the base address
  for the page metadata) and `app/chat/actions.ts` (`NODE_ENV`, so the
  recipe-search debug log only runs on `npm run dev`). (Low.)
- **Why it stays:**
  - None of these values is secret: they are the app's public address and
    whether it runs in development or production.
  - The rule exists to keep secrets in one place, and the only secret,
    `OPENROUTER_API_KEY`, is already read only in `lib/ai.ts` (server-only).
  - Checking `NODE_ENV` this way is normal in Next.js, and
    `lib/onboarding.ts` and `lib/ai-test-substitute.ts` do the same.
  - Moving the reads into a config helper would add a file and a layer of
    indirection without making the app safer.
- **Revisit if:** a new secret is ever read outside `lib/`; it belongs in a
  server-only module like `lib/ai.ts`.

### Accepted: the user's own id is passed to the onboarding dialog
- **Finding:** `components/signed-in-shell.tsx` passes the signed-in user's
  id to the welcome dialog (`components/onboarding.tsx`), a Client
  Component, so the id is sent to the browser. The guide recommends sending
  Client Components as little data as possible. (Low.)
- **Why it stays:**
  - It is only the signed-in user's own id, which is already in the session
    token in their own cookies, so the browser learns nothing new.
  - A user id grants no access: every data operation checks the session on
    the server, and RLS checks ownership in the database.
  - The dialog only keeps it in memory to remember who closed it in this
    tab. That fixed a real bug (see "A second account in the same tab never
    got its welcome dialog" above). Replacing it with another value would
    add code and risk bringing that bug back.
- **Revisit if:** the dialog ever needs more than the user's own id, or the
  id is used for anything other than this check.

### Accepted: the Content-Security-Policy allows inline scripts
- **Finding:** the CSP in `next.config.ts` allows
  `script-src 'self' 'unsafe-inline'`, so if an XSS bug ever let someone put
  HTML into a page, the CSP would not stop an inline script from running.
  The rest of the policy is strict (no `*` sources, `object-src 'none'`,
  `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`).
  (Medium.)
- **Why it stays:**
  - Next.js itself writes inline scripts into every page (to hand the page
    data to React), and `next-themes` writes one to set dark or light mode
    before the page appears. Removing `'unsafe-inline'` without a
    replacement would break the pages.
  - The strict replacement is a nonce per request, set in `proxy.ts`. It
    requires every page to render per request, which means turning off
    `cacheComponents` and losing prerendered pages such as `/auth/login`.
    Hashes do not work for Next.js's per-page scripts, and the experimental
    `experimental.sri` only covers script files, not inline scripts.
  - The Next.js guide (`node_modules/next/dist/docs/app/guides/content-security-policy.md`,
    "Without Nonces") lists this policy as the supported option for apps
    that do not need nonces.
  - The main XSS protections are in place: React escapes all text, the code
    has no `dangerouslySetInnerHTML`, links in AI replies are rebuilt from a
    fixed list, and URL parameters are checked before use. Server checks and
    RLS keep any damage to the signed-in user's own data.
- **Revisit if:** the app starts rendering HTML from users or the AI, adds
  third-party scripts, or starts holding more sensitive data. Then roll out
  a nonce CSP as `Content-Security-Policy-Report-Only` first, check every
  page for reported violations, and only then enforce it.
