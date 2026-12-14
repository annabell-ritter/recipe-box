import { test, expect } from '@playwright/test';
import {
  createRecipeViaUi,
  deleteRecipesViaUi,
  hasTestUser,
  logIn,
  missingTestUserMessage,
  recipeItem,
  toggleHeart,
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

  test('tags: a tag name finds the recipe, the model sees its tags, tag links are clickable', async ({ page }) => {
    // Neither recipe's text mentions "low carb" or "kohlenhydratarm"; only
    // the tag does.
    const taggedTitle = uniqueTitle('RAG Zucchinipuffer');
    const otherTitle = uniqueTitle('RAG Pfannkuchen');
    recipeTitles.push(taggedTitle, otherTitle);
    await createRecipeViaUi(page, {
      title: taggedTitle,
      ingredients: 'Zucchini',
      instructions: 'Braten.',
      tags: ['Low-Carb'],
    });
    await createRecipeViaUi(page, {
      title: otherTitle,
      ingredients: 'Mehl',
      instructions: 'Braten.',
    });

    await page.goto(`/chat?c=${newTestConversationId()}`);
    const aiMessages = page
      .getByRole('log', { name: 'Conversation' })
      .locator('li[data-role="assistant"]');
    const box = page.getByLabel('Message');

    // The German tag name finds the tagged recipe (and only that one), and
    // its tags are passed along with it.
    await box.fill('Etwas kohlenhydratarm, low carb bitte?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(aiMessages).toHaveCount(1);
    await expect(aiMessages.first()).toContainText(`[recipes: ${taggedTitle} (Low-Carb)]`);
    await expect(aiMessages.first()).not.toContainText(otherTitle);

    // A tag list path in a reply becomes a link; one with an unknown tag
    // stays text. (The test reply repeats the question.)
    await box.fill('See /recipes?tag=low-carb and /recipes?tag=made-up');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(aiMessages).toHaveCount(2);
    const reply = aiMessages.nth(1);
    await expect(reply.getByRole('link')).toHaveCount(1);
    await reply.getByRole('link', { name: '/recipes?tag=low-carb' }).click();
    await expect(page).toHaveURL(/\/recipes\?tag=low-carb$/);
    await expect(
      page.getByRole('listitem').filter({
        has: page.getByRole('heading', { name: taggedTitle, exact: true }),
      }),
    ).toBeVisible();
  });

  test('favourites: the model is told which found recipes are favourites, /favourites is clickable', async ({ page }) => {
    const favouriteTitle = uniqueTitle('RAG Kaiserschmarrn');
    const otherTitle = uniqueTitle('RAG Kaiserschmarrn');
    recipeTitles.push(favouriteTitle, otherTitle);
    await createRecipeViaUi(page, {
      title: favouriteTitle,
      ingredients: 'Rosinen',
      instructions: 'Zerrupfen.',
    });
    await createRecipeViaUi(page, {
      title: otherTitle,
      ingredients: 'Rosinen',
      instructions: 'Zerrupfen.',
    });
    // Both recipes are on the list page after saving: mark one as a favourite.
    await toggleHeart(
      page,
      recipeItem(page, favouriteTitle).getByRole('button', {
        name: `Add ${favouriteTitle} to favourites`,
      }),
    );

    await page.goto(`/chat?c=${newTestConversationId()}`);
    const aiMessages = page
      .getByRole('log', { name: 'Conversation' })
      .locator('li[data-role="assistant"]');
    const box = page.getByLabel('Message');

    // Both recipes are found; only the favourite is marked as one.
    await box.fill('Kaiserschmarrn mit Rosinen zerrupfen?');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(aiMessages).toHaveCount(1);
    await expect(aiMessages.first()).toContainText(`${favouriteTitle} (favourite)`);
    await expect(aiMessages.first()).toContainText(otherTitle);
    await expect(aiMessages.first()).not.toContainText(`${otherTitle} (favourite)`);

    // /favourites in a reply becomes a link; the same path inside another
    // address stays text. (The test reply repeats the question.)
    await box.fill('See /favourites but not https://example.com/favourites');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(aiMessages).toHaveCount(2);
    const reply = aiMessages.nth(1);
    await expect(reply.getByRole('link')).toHaveCount(1);
    await reply.getByRole('link', { name: '/favourites' }).click();
    await expect(page).toHaveURL(/\/favourites$/);
    await expect(recipeItem(page, favouriteTitle)).toBeVisible();
  });

  test('a long recipe reaches the model whole, never cut off', async ({ page }) => {
    // About 18,000 characters, well over the chat's 12,000-character recipe
    // budget. The test reply marks a recipe "(incomplete)" if its text did
    // not arrive in full.
    const title = uniqueTitle('RAG Langer Mohnstrudel');
    recipeTitles.push(title);
    await createRecipeViaUi(page, {
      title,
      ingredients: 'Quark\n'.repeat(1_500),
      instructions: 'Rühren.\n'.repeat(1_125),
    });

    await page.goto(`/chat?c=${newTestConversationId()}`);
    const aiMessages = page
      .getByRole('log', { name: 'Conversation' })
      .locator('li[data-role="assistant"]');
    await page.getByLabel('Message').fill(`${title} Quark`);
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(aiMessages).toHaveCount(1);
    await expect(aiMessages.first()).toContainText(title);
    await expect(aiMessages.first()).not.toContainText(`${title} (incomplete)`);
  });

  test('a reply the model had to stop early says it was cut off', async ({ page }) => {
    // The test stand-in flags a reply as cut off when the question contains
    // this marker (TEST_CUT_OFF_MARKER in lib/ai-test-substitute.ts).
    await page.goto(`/chat?c=${newTestConversationId()}`);
    const aiMessages = page
      .getByRole('log', { name: 'Conversation' })
      .locator('li[data-role="assistant"]');
    const box = page.getByLabel('Message');

    await box.fill('A very long answer please [test: cut off]');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(aiMessages).toHaveCount(1);
    await expect(aiMessages.first()).toContainText('This answer was cut off');

    // A normal reply gets no note.
    await box.fill('A short answer please');
    await page.getByRole('button', { name: 'Send' }).click();
    await expect(aiMessages).toHaveCount(2);
    await expect(aiMessages.nth(1)).not.toContainText('This answer was cut off');
  });
});
