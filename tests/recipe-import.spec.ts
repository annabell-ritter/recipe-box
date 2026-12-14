import path from 'node:path';
import { test, expect, type Page } from '@playwright/test';
import {
  deleteRecipesViaUi,
  hasTestUser,
  logIn,
  missingTestUserMessage,
  recipeItem,
  uniqueTitle,
} from './helpers';
import { useFixedAiReplies } from './chat-helpers';

// The import tests never call OpenRouter: the server returns a fixed recipe
// instead of reading the file (see lib/ai-test-substitute.ts). The uploaded
// file is never stored, so the only thing to clean up is the saved recipe.

const fixture = (name: string) => path.join(__dirname, 'fixtures', name);

// Must match testSubstituteExtraction() in lib/ai-test-substitute.ts.
const FAKE_TITLE = 'Test import: Apfelkuchen';

async function importFile(page: Page, file: string | Parameters<Page['setInputFiles']>[1]) {
  await page.goto('/recipes');
  await page.getByRole('link', { name: 'Import photo/PDF' }).click();
  await expect(page).toHaveURL(/\/recipes\/import$/);
  await page.getByLabel('Photo or PDF of a recipe').setInputFiles(file);
  await page.getByRole('button', { name: 'Read recipe' }).click();
}

test('signed-out visitors are sent from /recipes/import to the login page', async ({ page }) => {
  await page.goto('/recipes/import');
  await expect(page).toHaveURL(/\/auth\/login$/);
});

test.describe('recipe import with a fixed test result', () => {
  let createdTitles: string[] = [];

  test.beforeEach(async ({ page, context }) => {
    test.skip(!hasTestUser, missingTestUserMessage);
    createdTitles = [];
    await useFixedAiReplies(context);
    await logIn(page);
  });

  test.afterEach(async ({ page }) => {
    if (!hasTestUser || createdTitles.length === 0) return;
    await deleteRecipesViaUi(page, createdTitles);
  });

  test('the upload step says the file is read by AI before anything is sent', async ({ page }) => {
    await page.goto('/recipes/import');
    await expect(page.getByLabel('Photo or PDF of a recipe')).toHaveAccessibleDescription(
      /read by .+, an AI model, via OpenRouter\. AI can make mistakes/,
    );
  });

  test('import a photo, review the result, and save it', async ({ page }) => {
    await importFile(page, fixture('recipe.png'));

    await expect(page.getByLabel('Title')).toHaveValue(FAKE_TITLE);
    await expect(page.getByLabel('Ingredients')).toHaveValue(/200 g Mehl/);
    await expect(page.getByLabel('Instructions')).toHaveValue(/1\. Äpfel schneiden\./);

    // The user reviews and corrects the result before saving.
    const title = uniqueTitle('import');
    createdTitles.push(title);
    await page.getByLabel('Title').fill(title);
    await page.getByRole('button', { name: 'Save recipe' }).click();

    await expect(page).toHaveURL(/\/recipes$/);
    await expect(recipeItem(page, title)).toBeVisible();
  });

  test('shows that the AI is reading while the import runs', async ({ page }) => {
    // Holds the import's server action until the progress has been checked;
    // the fixed test result would otherwise arrive too fast to see it.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route('**/recipes/import', async (route) => {
      if (route.request().headers()['next-action']) await held;
      await route.fallback();
    });

    await importFile(page, fixture('recipe.pdf'));
    const status = page.getByRole('status').filter({ hasText: 'AI is reading your recipe…' });
    await expect(status).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reading your recipe…' })).toBeDisabled();

    release();
    await expect(page.getByLabel('Title')).toHaveValue(FAKE_TITLE);
    await expect(status).toHaveCount(0);
  });

  test('import a PDF fills in the form', async ({ page }) => {
    await importFile(page, fixture('recipe.pdf'));
    await expect(page.getByLabel('Title')).toHaveValue(FAKE_TITLE);

    // "Try another file" goes back to the upload step without saving.
    await page.getByRole('button', { name: 'Try another file' }).click();
    await expect(page.getByLabel('Photo or PDF of a recipe')).toBeVisible();
  });

  test('a photo the server cannot decode is rejected before it reaches the model', async ({ page }) => {
    // Starts like a JPEG, so it passes the type check, but is not a real image.
    // Only the server-side metadata removal decodes it, so this error shows
    // that step runs for every import photo.
    await importFile(page, {
      name: 'broken.jpg',
      mimeType: 'application/octet-stream',
      buffer: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 0x41)]),
    });
    await expect(page.getByRole('alert').filter({ hasText: /photo could not be read/ })).toBeVisible();
    await expect(page.getByLabel('Title')).toHaveCount(0);
  });

  test('an unsupported file shows an error', async ({ page }) => {
    await importFile(page, {
      name: 'notes.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Just some notes, not a recipe file.'),
    });
    await expect(page.getByRole('alert').filter({ hasText: /file type is not supported/ })).toBeVisible();
    await expect(page.getByLabel('Title')).toHaveCount(0);
  });
});
