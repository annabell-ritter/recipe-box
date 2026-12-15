import path from 'node:path';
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

// Each test creates its own recipe and deletes it afterwards. Deleting a
// recipe also removes its photos from Supabase Storage.

const fixture = (name: string) => path.join(__dirname, 'fixtures', name);

// A small JPEG with EXIF camera details and a GPS location.
const PHOTO_WITH_GPS = fixture('photo-with-gps.jpg');

let createdTitles: string[] = [];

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

async function openEditPageOfNewRecipe(page: Page, label: string) {
  const title = uniqueTitle(label);
  createdTitles.push(title);
  await createRecipeViaUi(page, {
    title,
    ingredients: '1 photo',
    instructions: 'Take a picture.',
  });
  await recipeItem(page, title).getByRole('link', { name: `Edit ${title}` }).click();
  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]+\/edit$/);
}

async function uploadPhoto(page: Page) {
  await page.getByLabel('Add photo').setInputFiles(PHOTO_WITH_GPS);
}

const photoList = (page: Page) => page.getByRole('list', { name: 'Recipe photos' });

test('add a photo, save changes and see it in the reading view', async ({ page }) => {
  await openEditPageOfNewRecipe(page, 'photo-save');

  await uploadPhoto(page);
  await expect(page.getByRole('img', { name: 'Recipe photo 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Save changes' }).click();

  await expect(page).toHaveURL(/\/recipes\/[0-9a-f-]{36}$/);
  const view = page.getByRole('article');
  await expect(view.getByRole('list', { name: 'Photos' })).toBeVisible();
  await expect(view.getByRole('img', { name: 'Photo 1' })).toBeVisible();
});

test('the new recipe form says to save first before adding photos', async ({ page }) => {
  await page.goto('/recipes/new');
  await expect(page.getByText('Save the recipe first to add photos.')).toBeVisible();
});

test('upload a photo below the instructions; it is stored without metadata, then remove it', async ({
  page,
}) => {
  await openEditPageOfNewRecipe(page, 'photo');

  await uploadPhoto(page);
  const photo = page.getByRole('img', { name: 'Recipe photo 1' });
  await expect(photo).toBeVisible();
  await expect(page.getByText('1 of 5')).toBeVisible();

  // The photo section sits below the instructions box.
  const instructionsBox = await page.getByLabel('Instructions').boundingBox();
  const photoBox = await photo.boundingBox();
  expect(photoBox!.y).toBeGreaterThan(instructionsBox!.y + instructionsBox!.height);

  // The stored file has no EXIF block, camera details or GPS data left.
  const src = await photo.getAttribute('src');
  expect(src).toContain('/storage/v1/object/sign/recipe-photos/');
  const stored = await page.request.get(src!);
  expect(stored.ok()).toBe(true);
  const bytes = await stored.body();
  expect(bytes.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
  expect(bytes.includes(Buffer.from('Exif'))).toBe(false);
  expect(bytes.includes(Buffer.from('TestCam'))).toBe(false);
  expect(bytes.includes(Buffer.from('GPS'))).toBe(false);

  const dialog = page.getByRole('alertdialog', { name: 'Remove photo?' });
  await page.getByRole('button', { name: 'Remove photo 1' }).click();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(photoList(page).getByRole('listitem')).toHaveCount(1);

  await page.getByRole('button', { name: 'Remove photo 1' }).click();
  await dialog.getByRole('button', { name: 'Remove' }).click();
  await expect(dialog).toHaveCount(0);
  await expect(photoList(page)).toHaveCount(0);
  await expect(page.getByText('0 of 5')).toBeVisible();
});

test('a recipe can have at most 5 photos', async ({ page }) => {
  await openEditPageOfNewRecipe(page, 'photo limit');

  for (let i = 1; i <= 5; i++) {
    await uploadPhoto(page);
    await expect(photoList(page).getByRole('listitem')).toHaveCount(i);
  }

  await expect(page.getByText('5 of 5')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add photo' })).toHaveCount(0);
  await expect(page.getByText('This recipe has the maximum of 5 photos.')).toBeVisible();
});
