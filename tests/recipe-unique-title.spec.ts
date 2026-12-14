import { test, expect, type Page } from '@playwright/test';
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
// it fails), so the test account is empty again at the end.
let createdTitles: string[] = [];

function titleTakenMessage(page: Page) {
  return page.getByRole('alert').filter({ hasText: 'You already have a recipe called' });
}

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

  test('unique title: a new recipe with a used title is refused, a similar title saves', async ({ page }) => {
    // Characters with a meaning in search patterns must be matched literally.
    const title = uniqueTitle("unique (Oma's) & *mix*. [v2]? 1+1");
    const similar = `Banana ${title}`;
    createdTitles.push(title, similar);

    await createRecipeViaUi(page, { title, ingredients: '2 eggs', instructions: 'Whisk the eggs.' });

    // Same title with other case, extra spaces and other text: refused.
    await page.getByRole('link', { name: 'New recipe' }).click();
    await expect(page).toHaveURL(/\/recipes\/new$/);
    await page.getByLabel('Title').fill(`  ${title.toUpperCase().replace(' ', '   ')}  `);
    await page.getByLabel('Ingredients').fill('3 eggs');
    await page.getByLabel('Instructions').fill('Something else.');
    await page.getByRole('button', { name: 'Save recipe' }).click();

    const message = titleTakenMessage(page);
    await expect(message).toContainText(title);
    await expect(message.getByRole('link', { name: 'open it in a new tab' })).toHaveAttribute(
      'href',
      /^\/recipes\/[0-9a-f-]{36}$/,
    );
    await expect(page.getByLabel('Title')).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByRole('button', { name: 'Save anyway' })).toHaveCount(0);
    await expect(page).toHaveURL(/\/recipes\/new$/);
    await expect(page.getByLabel('Ingredients')).toHaveValue('3 eggs');

    // A title that only contains the other one is different: it saves.
    await page.getByLabel('Title').fill(similar);
    await expect(message).toHaveCount(0);
    await page.getByRole('button', { name: 'Save recipe' }).click();
    await expect(page).toHaveURL(/\/recipes$/);
    await expect(recipeItem(page, title)).toHaveCount(1);
    await expect(recipeItem(page, similar)).toBeVisible();
  });

  test('unique title when editing: keeping the own title saves, taking another is refused', async ({ page }) => {
    const first = uniqueTitle('unique edit A');
    const second = uniqueTitle('unique edit B');
    createdTitles.push(first, second);

    await createRecipeViaUi(page, { title: first, ingredients: '1 apple', instructions: 'Slice it.' });
    await createRecipeViaUi(page, { title: second, ingredients: '1 pear', instructions: 'Peel it.' });

    // Editing only the text, keeping the own title, saves.
    await recipeItem(page, second).getByRole('link', { name: `Edit ${second}` }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}\/edit$/);
    // The edit form streams in: wait until it shows this recipe.
    await expect(page.getByLabel('Title')).toHaveValue(second);
    await page.getByLabel('Ingredients').fill('2 pears');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('article').getByText('2 pears')).toBeVisible();

    // Renaming it to the other recipe's title is refused; nothing changes.
    await page.goto('/recipes');
    await recipeItem(page, second).getByRole('link', { name: `Edit ${second}` }).click();
    await expect(page.getByLabel('Title')).toHaveValue(second);
    await page.getByLabel('Title').fill(first.toLowerCase());
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(titleTakenMessage(page)).toContainText(first);
    await expect(page).toHaveURL(/\/edit$/);

    await page.goto('/recipes');
    await expect(recipeItem(page, first)).toBeVisible();
    await expect(recipeItem(page, second)).toBeVisible();
  });
});
