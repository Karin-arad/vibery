import { test, expect } from '@playwright/test';

test('protected page redirects to sign-in', async ({ page }) => {
  await page.goto('/en/me');
  await expect(page).toHaveURL(/\/en\/sign-in\?next=%2Fen%2Fme$/);
});

test('sign-in page shows Google button in en', async ({ page }) => {
  await page.goto('/en/sign-in');
  await expect(page.getByRole('button', { name: 'Continue with Google' })).toBeVisible();
});

test('sign-in page shows Google button in he, rtl', async ({ page }) => {
  await page.goto('/he/sign-in');
  await expect(page.locator('html[lang="he"][dir="rtl"]')).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'המשיכו עם Google' })).toBeVisible();
});

test('sign-in page shows a translated error for error=auth', async ({ page }) => {
  await page.goto('/en/sign-in?error=auth');
  await expect(page.locator('main p[role="alert"]')).toHaveText('Sign-in failed. Please try again.');
  await page.goto('/he/sign-in?error=auth');
  await expect(page.locator('main p[role="alert"]')).toHaveText('ההתחברות נכשלה. נסו שוב.');
});
