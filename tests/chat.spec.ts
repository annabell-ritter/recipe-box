import { test, expect, type Page } from '@playwright/test';
import { hasTestUser, logIn, missingTestUserMessage } from './helpers';
import {
  deleteExpiredTestMessages,
  newTestConversationId,
  tryDeletingRecentConversations,
  useFixedAiReplies,
} from './chat-helpers';

// The chat tests never call OpenRouter: the server answers with fixed test
// replies (see lib/ai-test-substitute.ts). Each test uses its own new
// conversations. Chat messages can only be deleted after 24 hours, so the
// cleanup removes the test user's messages from earlier runs.

function chat(page: Page) {
  const log = page.getByRole('log', { name: 'Conversation' });
  return {
    log,
    box: page.getByLabel('Message'),
    sendButton: page.getByRole('button', { name: 'Send' }),
    newButton: page.getByRole('button', { name: 'New conversation' }),
    messages: log.locator('li[data-role]'),
    aiMessages: log.locator('li[data-role="assistant"]'),
  };
}

/** Every message in the log, in screen order, as "role: text". */
async function transcript(page: Page) {
  return chat(page).messages.evaluateAll((items) =>
    items.map((li) => {
      const text = (li.textContent ?? '').replace(/^(You|AI): /, '').trim();
      return `${li.getAttribute('data-role')}: ${text}`;
    }),
  );
}

function conversationIdFromUrl(page: Page) {
  return new URL(page.url()).searchParams.get('c');
}

test('signed-out visitors are sent from /chat to the login page', async ({ page }) => {
  await page.goto('/chat');
  await expect(page).toHaveURL(/\/auth\/login$/);
});

test.describe('chat with fixed test replies', () => {

  test.beforeEach(async ({ page, context }) => {
    test.skip(!hasTestUser, missingTestUserMessage);
    await useFixedAiReplies(context);
    await logIn(page);
  });

  test.afterEach(async () => {
    if (!hasTestUser) return;
    // Messages can only be deleted after 24 hours, so this removes earlier
    // runs' messages; this run's are removed by a run at least a day later.
    const removed = await deleteExpiredTestMessages();
    test.info().annotations.push({ type: 'cleanup', description: `removed ${removed} old test messages` });
  });

  test('send, follow up, reload, and start a new conversation', async ({ page }) => {
    const conversationId = newTestConversationId();
    await page.goto(`/chat?c=${conversationId}`);
    const { box, sendButton, newButton, messages, aiMessages } = chat(page);
    await expect(messages).toHaveCount(0);

    // The heading says the assistant is AI, on every screen size.
    await expect(page.getByRole('main').getByText('Your AI cooking assistant.')).toBeVisible();

    // The chat says which AI model answers, right under the message box.
    await expect(box).toHaveAccessibleDescription(
      /^Answers by .+ via OpenRouter, using your saved recipes where they fit\./,
    );

    const first = 'What can I cook with leeks?';
    const followUp = 'Tell me more about that.';
    const firstReply = `Test reply 1 (received 1 message): ${first}`;
    // 3 messages = first question, first reply, follow-up: the browser sends
    // only the follow-up, so the server loaded the first two from Supabase.
    // That saved history is what gives the AI its memory.
    const followUpReply = `Test reply 2 (received 3 messages): ${followUp}`;

    await test.step('send a message and a reply appears', async () => {
      await box.fill(first);
      await sendButton.click();
      await expect(aiMessages).toHaveCount(1);
      await expect(aiMessages.first()).toHaveText(`AI: ${firstReply}`);
    });

    await test.step('send a follow-up and the conversation continues', async () => {
      await box.fill(followUp);
      await box.press('Enter');
      await expect(aiMessages).toHaveCount(2);
      expect(await transcript(page)).toEqual([
        `user: ${first}`,
        `assistant: ${firstReply}`,
        `user: ${followUp}`,
        `assistant: ${followUpReply}`,
      ]);
    });

    await test.step('after a reload the messages and replies are still there, in order', async () => {
      await page.reload();
      await expect(messages).toHaveCount(4);
      expect(await transcript(page)).toEqual([
        `user: ${first}`,
        `assistant: ${firstReply}`,
        `user: ${followUp}`,
        `assistant: ${followUpReply}`,
      ]);
    });

    await test.step('a new conversation is empty', async () => {
      await newButton.click();
      await expect(messages).toHaveCount(0);
      const newId = conversationIdFromUrl(page);
      expect(newId).toBeTruthy();
      expect(newId).not.toBe(conversationId);

      // It stays empty after a reload.
      await page.reload();
      await expect(chat(page).log).toBeVisible();
      await expect(messages).toHaveCount(0);
    });

    await test.step('recent messages cannot be deleted to reset the sending limit', async () => {
      // A user calling the API directly cannot delete messages from the last
      // 24 hours, so every question in the limit windows keeps counting.
      const result = await tryDeletingRecentConversations([conversationId]);
      expect(result).toEqual({ deleted: 0, remaining: 4 });
    });
  });
});
