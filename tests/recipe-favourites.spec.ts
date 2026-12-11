import { test, expect, type Locator, type Page } from '@playwright/test';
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

/**
 * Clicks a heart and waits until the server has saved the change. The heart
 * fills at once on screen (optimistic), before the save is done, so a page
 * load right after the click could otherwise run before the save or cut it off.
 */
async function toggleHeart(page: Page, heart: Locator) {
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.request().headers()['next-action'] !== undefined,
  );
  await heart.click();
  expect((await saved).ok()).toBe(true);
}

test('signed-out visitor opening /favourites is sent to login', async ({ page }) => {
  await page.goto('/favourites');

  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(page.getByRole('heading', { name: 'Favourites' })).toHaveCount(0);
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

  test('favourites: heart a recipe, find it on Favourites, unheart it', async ({ page }) => {
    const title = uniqueTitle('favourite');
    createdTitles.push(title);

    await createRecipeViaUi(page, {
      title,
      ingredients: '1 lemon\n100 g sugar',
      instructions: 'Squeeze the lemon.\nStir in the sugar.',
    });

    // Heart it on the recipe list.
    const addHeart = recipeItem(page, title).getByRole('button', {
      name: `Add ${title} to favourites`,
    });
    await expect(addHeart).toHaveAttribute('aria-pressed', 'false');
    await toggleHeart(page, addHeart);
    const removeHeart = recipeItem(page, title).getByRole('button', {
      name: `Remove ${title} from favourites`,
    });
    await expect(removeHeart).toHaveAttribute('aria-pressed', 'true');

    // It is listed on the Favourites page (reached from the main nav).
    await page.getByRole('link', { name: 'Favourites' }).click();
    await expect(page).toHaveURL(/\/favourites$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Favourites' })).toBeVisible();
    await expect(recipeItem(page, title)).toBeVisible();
    // Favourites is for reading only: no edit or delete on the card.
    await expect(recipeItem(page, title).getByRole('link', { name: `Edit ${title}` })).toHaveCount(0);
    await expect(recipeItem(page, title).getByRole('button', { name: `Delete ${title}` })).toHaveCount(0);

    // Open it from Favourites: the heart is filled in the reading view too.
    await recipeItem(page, title).getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}\?from=favourites$/);
    const view = page.getByRole('article');
    await expect(view.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(
      view.getByRole('button', { name: `Remove ${title} from favourites` }),
    ).toHaveAttribute('aria-pressed', 'true');
    // Reading only: no pen.
    await expect(view.getByRole('link', { name: `Edit ${title}` })).toHaveCount(0);

    // Closing returns to Favourites, not the full list.
    await page.getByRole('link', { name: 'Close recipe' }).click();
    await expect(page).toHaveURL(/\/favourites$/);

    // Unheart it in the reading view; it leaves Favourites but stays a recipe.
    await recipeItem(page, title).getByRole('link', { name: title, exact: true }).click();
    const viewHeart = page
      .getByRole('article')
      .getByRole('button', { name: `Remove ${title} from favourites` });
    await toggleHeart(page, viewHeart);
    await expect(
      page.getByRole('article').getByRole('button', { name: `Add ${title} to favourites` }),
    ).toHaveAttribute('aria-pressed', 'false');

    await page.goto('/favourites');
    await expect(page.getByRole('heading', { level: 1, name: 'Favourites' })).toBeVisible();
    await expect(
      page.getByRole('list', { name: 'Recipes' }).or(page.getByText('No favourites yet')),
    ).toBeVisible();
    await expect(recipeItem(page, title)).toHaveCount(0);

    // Opened from the recipe list, the reading view still has the pen.
    await page.goto('/recipes');
    await expect(recipeItem(page, title)).toBeVisible();
    await recipeItem(page, title).getByRole('link', { name: title, exact: true }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('article').getByRole('link', { name: `Edit ${title}` })).toBeVisible();
  });

  test('favourites: unhearting on the Favourites page removes only the favourite', async ({ page }) => {
    const title = uniqueTitle('unfavourite');
    createdTitles.push(title);

    await createRecipeViaUi(page, {
      title,
      ingredients: '2 apples',
      instructions: 'Slice the apples.',
    });
    await toggleHeart(
      page,
      recipeItem(page, title).getByRole('button', { name: `Add ${title} to favourites` }),
    );
    await expect(
      recipeItem(page, title).getByRole('button', { name: `Remove ${title} from favourites` }),
    ).toHaveAttribute('aria-pressed', 'true');

    await page.goto('/favourites');
    await toggleHeart(
      page,
      recipeItem(page, title).getByRole('button', { name: `Remove ${title} from favourites` }),
    );
    await expect(recipeItem(page, title)).toHaveCount(0);

    // Still in the recipe list, just not a favourite any more.
    await page.goto('/recipes');
    await expect(
      recipeItem(page, title).getByRole('button', { name: `Add ${title} to favourites` }),
    ).toHaveAttribute('aria-pressed', 'false');
  });
});
