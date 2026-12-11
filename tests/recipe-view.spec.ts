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

  test('view: open a recipe from the list, read it and close it', async ({ page }) => {
    const title = uniqueTitle('view');
    createdTitles.push(title);

    await createRecipeViaUi(page, {
      title,
      ingredients: '200 g flour\n2 eggs',
      instructions: 'Mix everything.\nBake until golden.',
    });

    await recipeItem(page, title).getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    const viewUrl = page.url();

    // Next.js keeps the list page in the DOM (hidden) after navigating, so
    // look only inside the reading view.
    const view = page.getByRole('article');
    await expect(view.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(view.getByRole('heading', { name: 'Ingredients' })).toBeVisible();
    await expect(view.getByText('200 g flour')).toBeVisible();
    await expect(view.getByText('Bake until golden.')).toBeVisible();
    // Reading only: no form fields.
    await expect(view.getByRole('textbox')).toHaveCount(0);

    // Close with the X button.
    await page.getByRole('link', { name: 'Close recipe' }).click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(recipeItem(page, title)).toBeVisible();

    // Close with Escape.
    await page.goto(viewUrl);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    // The heading is server-rendered, so it can appear before the page's
    // JavaScript listens for Escape: retry the key press until it does.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(page).toHaveURL(/\/recipes$/, { timeout: 1000 });
    }).toPass();

    // The edit button in the view opens the edit page.
    await page.goto(viewUrl);
    await page.getByRole('link', { name: `Edit ${title}` }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}\/edit$/);
    await expect(page.getByLabel('Title')).toHaveValue(title);
  });

  test('view: an unknown or malformed id shows "Recipe not found"', async ({ page }) => {
    await page.goto('/recipes/00000000-0000-0000-0000-000000000000');
    await expect(page.getByRole('heading', { name: 'Recipe not found' })).toBeVisible();

    await page.goto('/recipes/not-a-recipe-id');
    await expect(page.getByRole('heading', { name: 'Recipe not found' })).toBeVisible();
  });
});

test('view: a signed-out visitor is sent to login', async ({ page }) => {
  await page.goto('/recipes/00000000-0000-0000-0000-000000000000');
  await expect(page).toHaveURL(/\/auth\/login/);
});
