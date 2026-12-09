-- Chat messages can only be deleted once they are older than 24 hours.
--
-- The chat's sending limits (20 questions per 10 minutes, 200 per 24 hours,
-- see app/chat/actions.ts) count the user's saved questions. Until now a
-- signed-in user could delete their own recent questions through the Data
-- API and so reset the limits, getting unlimited paid AI calls. Messages
-- from the last 24 hours now stay, so every question inside the limit
-- windows is always counted.
--
-- The app itself never deletes chat messages. Only the Playwright cleanup
-- (tests/chat-helpers.ts) does, and it now removes the test user's messages
-- once they are older than a day. Deleting a user's account still removes
-- all of their messages at once (on delete cascade, not subject to RLS).

drop policy "Users can delete their own chat messages" on public.chat_messages;

create policy "Users can delete their own chat messages after 24 hours"
  on public.chat_messages
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and created_at < now() - interval '24 hours'
  );
