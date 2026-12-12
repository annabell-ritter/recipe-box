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
// the test fails), so the test account is empty again at the end.
let createdTitles: string[] = [];

function tagFilter(page: Page) {
  return page.getByRole('navigation', { name: 'Filter by tag' });
}

test('signed-out visitor filtering /recipes by tag is sent to login', async ({ page }) => {
  await page.goto('/recipes?tag=vegan');

  await expect(page).toHaveURL(/\/auth\/login$/);
  await expect(tagFilter(page)).toHaveCount(0);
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

  test('tags: set in the form, shown on cards, filter, search, edit', async ({ page }) => {
    const veganTitle = uniqueTitle('tags lentil');
    const meatTitle = uniqueTitle('tags goulash');
    createdTitles.push(veganTitle, meatTitle);

    await createRecipeViaUi(page, {
      title: veganTitle,
      ingredients: '200 g red lentils\n1 tin coconut milk',
      instructions: 'Simmer the lentils in the coconut milk.',
      tags: ['Vegan', 'High-Protein'],
    });
    await createRecipeViaUi(page, {
      title: meatTitle,
      ingredients: '500 g beef\n2 onions',
      instructions: 'Brown the beef.\nStew with the onions.',
      tags: ['Meat'],
    });

    // The tags show as badges on the cards.
    const veganTags = recipeItem(page, veganTitle).getByRole('list', { name: 'Tags' });
    await expect(veganTags.getByRole('listitem')).toHaveText(['Vegan', 'High-Protein']);

    // One tag: only recipes with it.
    await tagFilter(page).getByRole('link', { name: 'Vegan' }).click();
    await expect(page).toHaveURL(/\/recipes\?tag=vegan$/);
    await expect(tagFilter(page).getByRole('link', { name: 'Vegan' })).toHaveAttribute(
      'aria-current',
      'true',
    );
    await expect(recipeItem(page, veganTitle)).toBeVisible();
    await expect(recipeItem(page, meatTitle)).toHaveCount(0);

    // Two tags: recipes need both.
    await tagFilter(page).getByRole('link', { name: 'High-Protein' }).click();
    await expect(page).toHaveURL(/\/recipes\?tag=vegan&tag=high-protein$/);
    await expect(recipeItem(page, veganTitle)).toBeVisible();

    // The search keeps the tag filter, and the filter keeps the search.
    const search = page.getByRole('textbox', { name: 'Search recipes' });
    await search.fill('coconut');
    await expect(page).toHaveURL(/\/recipes\?q=coconut&tag=vegan&tag=high-protein$/);
    await expect(recipeItem(page, veganTitle)).toBeVisible();
    await search.fill('onions');
    await expect(page.getByText('No recipes match “onions”')).toBeVisible();
    await tagFilter(page).getByRole('link', { name: 'All' }).click();
    await expect(page).toHaveURL(/\/recipes\?q=onions$/);
    await expect(recipeItem(page, meatTitle)).toBeVisible();
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page).toHaveURL(/\/recipes$/);

    // The search also finds tags by their English or German name, even when
    // the recipe's text never mentions the word.
    await search.fill('vegan');
    await expect(page).toHaveURL(/\/recipes\?q=vegan$/);
    await expect(recipeItem(page, veganTitle)).toBeVisible();
    await expect(recipeItem(page, meatTitle)).toHaveCount(0);
    await search.fill('Fleisch');
    await expect(page).toHaveURL(/\/recipes\?q=Fleisch$/);
    await expect(recipeItem(page, meatTitle)).toBeVisible();
    await expect(recipeItem(page, veganTitle)).toHaveCount(0);
    await search.fill('eiweiß');
    await expect(recipeItem(page, veganTitle)).toBeVisible();
    await expect(recipeItem(page, meatTitle)).toHaveCount(0);
    await page.getByRole('button', { name: 'Clear search' }).click();
    await expect(page).toHaveURL(/\/recipes$/);

    // Unknown tags in the URL are ignored: everything is shown.
    await page.goto('/recipes?tag=not-a-tag');
    await expect(recipeItem(page, veganTitle)).toBeVisible();
    await expect(recipeItem(page, meatTitle)).toBeVisible();
    await expect(tagFilter(page).getByRole('link', { name: 'All' })).toHaveAttribute(
      'aria-current',
      'true',
    );

    // In the reading view a tag opens the list filtered by it.
    await recipeItem(page, veganTitle).getByRole('link', { name: veganTitle, exact: true }).click();
    await page.getByRole('list', { name: 'Tags' }).getByRole('link', { name: 'Vegan' }).click();
    await expect(page).toHaveURL(/\/recipes\?tag=vegan$/);
    await expect(recipeItem(page, veganTitle)).toBeVisible();

    // Editing: the saved tag is ticked; unticking it takes the recipe out
    // of that filter.
    await page.goto('/recipes');
    await recipeItem(page, meatTitle).getByRole('link', { name: `Edit ${meatTitle}` }).click();
    const meat = page.getByRole('checkbox', { name: 'Meat', exact: true });
    await expect(meat).toBeChecked();
    await meat.uncheck();
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
    await expect(page.getByRole('list', { name: 'Tags' })).toHaveCount(0);

    await page.goto('/recipes?tag=meat');
    await expect(
      page.getByRole('list', { name: 'Recipes' }).or(page.getByText('No recipes tagged Meat')),
    ).toBeVisible();
    await expect(recipeItem(page, meatTitle)).toHaveCount(0);
  });
});
