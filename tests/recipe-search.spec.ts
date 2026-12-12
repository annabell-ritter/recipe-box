import { test, expect } from '@playwright/test';
import {
  createRecipeViaUi,
  deleteRecipesViaUi,
  hasTestUser,
  logIn,
  missingTestUserMessage,
  recipeItem,
  uniqueTitle,
} from './helpers';

// Every test creates its own recipes and deletes them afterwards (even when
// the test fails), so the test account is empty again at the end.
let createdTitles: string[] = [];

test('signed-out visitor searching /recipes is sent to login', async ({ page }) => {
  await page.goto('/recipes?q=lemon');

  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByRole('search')).toHaveCount(0);
});

test.describe('signed in', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!hasTestUser, missingTestUserMessage);
    createdTitles = [];
    await logIn(page);
  });

  test.afterEach(async ({ page }) => {
    if (hasTestUser && createdTitles.length > 0) {
      await deleteRecipesViaUi(page, createdTitles);
    }
  });

  test('search: filter by ingredient, no matches, ask the chat, clear', async ({ page }) => {
    const lemonTitle = uniqueTitle('search lemon');
    const pastaTitle = uniqueTitle('search pasta');
    createdTitles.push(lemonTitle, pastaTitle);

    await createRecipeViaUi(page, {
      title: lemonTitle,
      ingredients: '2 Meyer lemons\n100 g sugar',
      instructions: 'Squeeze the lemons.\nStir in the sugar.',
    });
    await createRecipeViaUi(page, {
      title: pastaTitle,
      ingredients: '200 g spaghetti\n1 clove garlic',
      instructions: 'Boil the pasta.\nFry the garlic in olive oil.',
    });

    const search = page.getByRole('textbox', { name: 'Search recipes' });

    // An ingredient (any case) finds only the matching recipe.
    await search.fill('meyer');
    await expect(page).toHaveURL(/\/recipes\?q=meyer$/);
    await expect(recipeItem(page, lemonTitle)).toBeVisible();
    await expect(recipeItem(page, pastaTitle)).toHaveCount(0);

    // A word from the instructions works too.
    await search.fill('olive oil');
    await expect(page).toHaveURL(/\/recipes\?q=olive%20oil$/);
    await expect(recipeItem(page, pastaTitle)).toBeVisible();
    await expect(recipeItem(page, lemonTitle)).toHaveCount(0);

    // Filter characters are matched as plain text, so they don't break the
    // search or match everything.
    await search.fill('%,()"');
    await expect(page.getByText('No recipes match')).toBeVisible();

    // No match: the empty state offers the chat, which opens a new
    // conversation with the term in the message box and sends nothing.
    await search.fill('cosy winter dinner');
    await expect(page.getByText('No recipes match “cosy winter dinner”')).toBeVisible();
    await page.getByRole('link', { name: 'Ask the chat' }).click();
    await expect(page).toHaveURL(/\/chat\?c=[0-9a-f-]{36}$/);
    await expect(page.getByLabel('Message')).toHaveValue('cosy winter dinner');
    await expect(page.getByLabel('Message')).toBeFocused();
    await expect(
      page.getByRole('log', { name: 'Conversation' }).getByRole('listitem'),
    ).toHaveCount(0);

    // Back on the list, clearing the box shows every recipe again.
    await page.goto('/recipes?q=meyer');
    await expect(search).toHaveValue('meyer');
    await expect(recipeItem(page, pastaTitle)).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(search).toHaveValue('');
    await expect(recipeItem(page, lemonTitle)).toBeVisible();
    await expect(recipeItem(page, pastaTitle)).toBeVisible();
  });
});
