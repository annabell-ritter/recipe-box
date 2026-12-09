import { test, expect } from '@playwright/test';
import {
  createRecipeViaUi,
  deleteRecipesViaUi,
  hasTestUser,
  logIn,
  missingTestUserMessage,
  uniqueTitle,
} from './helpers';
import {
  deleteExpiredTestMessages,
  newTestConversationId,
  useFixedAiReplies,
} from './chat-helpers';

// The chat finds the user's own matching recipes (RAG) and passes them to the
// model. No live calls: embeddings and replies come from the test stand-in
// (lib/ai-test-substitute.ts), whose reply lists the titles of the recipes it
// received as "[recipes: ...]". Its made-up embeddings count shared words, so
// a question that repeats the recipe's unusual title matches that recipe.
// The chat searches the new question together with the user's previous two.

test.describe('chat answers from the user\'s own recipes', () => {
  let recipeTitles: string[] = [];

  test.beforeEach(async ({ page, context }) => {
    test.skip(!hasTestUser, missingTestUserMessage);
    recipeTitles = [];
    await useFixedAiReplies(context);
    await logIn(page);
  });

  test.afterEach(async ({ page }) => {
    if (!hasTestUser) return;
    await deleteRecipesViaUi(page, recipeTitles);
    // Chat messages can only be deleted after 24 hours: this removes earlier
    // runs' messages; this run's go in a run at least a day later.
    await deleteExpiredTestMessages();
  });

  test('a matching recipe is passed to the chat, also for a follow-up without recipe words', async ({ page }) => {
    const title = uniqueTitle('RAG Quarkstrudel');
    recipeTitles.push(title);
    await createRecipeViaUi(page, {
      title,
      ingredients: 'Quark',
      instructions: 'Backen.',
    });

    const conversationId = newTestConversationId();
    await page.goto(`/chat?c=${conversationId}`);

    const log = page.getByRole('log', { name: 'Conversation' });
    const aiMessages = log.locator('li[data-role="assistant"]');
    const box = page.getByLabel('Message');
    const sendButton = page.getByRole('button', { name: 'Send' });

    async function ask(question: string, replyCount: number) {
      await box.fill(question);
      await sendButton.click();
      await expect(aiMessages).toHaveCount(replyCount);
      return aiMessages.nth(replyCount - 1);
    }

    // A general question shares no words with the recipe: nothing is passed.
    const general = await ask('How long should eggs boil?', 1);
    await expect(general).toContainText('How long should eggs boil?');
    await expect(general).not.toContainText('[recipes:');

    // A question about the recipe: the search finds it.
    const matching = await ask(`What do I need for ${title}?`, 2);
    await expect(matching).toContainText(`[recipes: ${title}]`);

    // A follow-up with no recipe words still gets the recipe, because the
    // earlier questions are searched together with it.
    const followUp = await ask('And the steps?', 3);
    await expect(followUp).toContainText(`[recipes: ${title}]`);
  });
});
