import { test, expect } from '@playwright/test';
import { hasTestUser, logIn, missingTestUserMessage } from './helpers';

// A session that ends somewhere else (logging out on another device ends all
// of the user's sessions) leaves a token in this browser's cookie that the
// proxy still accepts until it expires, while the pages ask Supabase Auth and
// reject it. This used to make the proxy and the page redirect each other in
// an endless loop between /recipes and /auth/login.

test.skip(!hasTestUser, missingTestUserMessage);

test('a session ended on another device lands on login without a redirect loop', async ({
  browser,
  context,
  baseURL,
}) => {
  const devicePage = await context.newPage();
  await logIn(devicePage);

  // A second browser with a copy of the same session, like another device
  // whose cookies still hold the token.
  const otherBrowser = await browser.newContext({
    storageState: await context.storageState(),
    baseURL,
  });
  const otherPage = await otherBrowser.newPage();
  await otherPage.goto('/recipes');
  await expect(otherPage.getByRole('heading', { name: 'Your recipes' })).toBeVisible();

  // Log out on the first device: Supabase ends every session of the user.
  await devicePage.getByRole('button', { name: 'Logout' }).click();
  await expect(devicePage).toHaveURL(/\/auth\/login$/);

  const recipeListLoads: string[] = [];
  otherPage.on('request', (request) => {
    if (new URL(request.url()).pathname === '/recipes') recipeListLoads.push(request.url());
  });

  await otherPage.goto('/recipes');
  await expect(otherPage).toHaveURL(/\/auth\/login$/);
  await expect(otherPage.getByRole('button', { name: 'Login' })).toBeVisible();

  // In the loop the page reloaded /recipes dozens of times a second. Give it
  // time to show up, then expect only the one load from goto().
  await otherPage.waitForTimeout(2000);
  expect(recipeListLoads.length).toBeLessThanOrEqual(1);
  await expect(otherPage).toHaveURL(/\/auth\/login$/);

  await otherBrowser.close();
});

test('the signout route keeps a valid session signed in', async ({ page }) => {
  await logIn(page);

  await page.goto('/auth/signout');

  await expect(page).toHaveURL(/\/recipes$/);
  await expect(page.getByRole('heading', { name: 'Your recipes' })).toBeVisible();
});
