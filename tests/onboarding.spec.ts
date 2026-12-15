import { test, expect, type Locator, type Page } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';
import { hasTestUser, logIn, missingTestUserMessage, testEmail, testPassword } from './helpers';

// Unlike every other test, these keep only the fake-AI cookie and drop the
// skip-onboarding cookie (playwright.config.ts), so the welcome dialog can
// open by itself.
test.use({
  storageState: {
    cookies: [
      {
        name: 'e2e-fake-ai',
        value: '1',
        domain: 'localhost',
        path: '/',
        expires: -1,
        httpOnly: false,
        secure: false,
        sameSite: 'Lax',
      },
    ],
    origins: [],
  },
});

/**
 * Approved exception (see CLAUDE.md, Pages section): clears the test user's
 * own "seen" flag in their Supabase Auth user metadata, so the dialog counts
 * as never seen. Signed in as the test user with the publishable key, so it
 * can only change that one account. The sign-out is local and does not end
 * the browser's session.
 */
async function resetOnboardingFlag() {
  const supabase = createClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: testEmail!,
    password: testPassword!,
  });
  if (signInError) throw new Error(`Onboarding reset sign-in failed: ${signInError.message}`);
  try {
    const { error } = await supabase.auth.updateUser({ data: { onboarding_seen_at: null } });
    if (error) throw new Error(`Onboarding reset failed: ${error.message}`);
  } finally {
    await supabase.auth.signOut({ scope: 'local' });
  }
}

/**
 * Clicks a button that closes the dialog and waits until the server has
 * saved "seen". The dialog closes at once, before the save is done, so a page
 * load right after could otherwise run before it.
 */
async function closeAndWaitForSave(page: Page, button: Locator) {
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.request().headers()['next-action'] !== undefined,
  );
  await button.click();
  expect((await saved).ok()).toBe(true);
}

test.describe('welcome dialog', () => {
  test.beforeEach(async ({ page }) => {
    test.skip(!hasTestUser, missingTestUserMessage);
    // Before logging in, so the new session's token has no "seen" flag either.
    await resetOnboardingFlag();
    await logIn(page);
  });

  test('opens once, walks through the steps, and reopens from How it works', async ({ page }) => {
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Your private recipe box' })).toBeVisible();
    await expect(dialog.getByText('Step 1 of 4')).toBeAttached();

    await dialog.getByRole('button', { name: 'Next' }).click();
    await expect(dialog.getByRole('heading', { name: 'Import from a photo or PDF' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Back' }).click();
    await expect(dialog.getByRole('heading', { name: 'Your private recipe box' })).toBeVisible();

    await dialog.getByRole('button', { name: 'Next' }).click();
    await dialog.getByRole('button', { name: 'Next' }).click();
    await expect(dialog.getByRole('heading', { name: 'Ask the chat' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Next' }).click();
    await expect(dialog.getByRole('heading', { name: 'Tags, search & favourites' })).toBeVisible();
    await expect(dialog.getByRole('button', { name: 'Next' })).toHaveCount(0);

    await closeAndWaitForSave(page, dialog.getByRole('button', { name: 'Get started' }));
    await expect(dialog).toHaveCount(0);

    // Seen is stored on the account: it stays closed after a reload and in
    // another section, even though the session's token still has the old copy.
    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your recipes', exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await page.goto('/chat');
    await expect(page.getByRole('heading', { name: 'Chat', exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);

    // Logging out and in again in the same tab (no full page load) keeps it
    // closed for the same account.
    await page.getByRole('button', { name: 'Logout' }).click();
    await expect(page).toHaveURL(/\/auth\/login$/);
    await logIn(page);
    await expect(page.getByRole('heading', { name: 'Your recipes', exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);

    // How it works opens it again at the first step; Escape closes it.
    await page.getByRole('button', { name: 'How it works' }).click();
    await expect(dialog.getByRole('heading', { name: 'Your private recipe box' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('Skip also marks it as seen', async ({ page }) => {
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    await closeAndWaitForSave(page, dialog.getByRole('button', { name: 'Skip' }));
    await expect(dialog).toHaveCount(0);

    await page.reload();
    await expect(page.getByRole('heading', { name: 'Your recipes', exact: true })).toBeVisible();
    await expect(dialog).toHaveCount(0);
  });
});
