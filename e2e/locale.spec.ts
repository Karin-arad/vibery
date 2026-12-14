import { test, expect } from '@playwright/test';

test('he page is rtl', async ({ page }) => {
  await page.goto('/he');
  await expect(page.locator('html[lang="he"][dir="rtl"]')).toHaveCount(1);
});

test('en page is ltr', async ({ page }) => {
  await page.goto('/en');
  await expect(page.locator('html[lang="en"][dir="ltr"]')).toHaveCount(1);
});

test.describe('root redirects by Accept-Language', () => {
  test.describe('he-IL', () => {
    test.use({ extraHTTPHeaders: { 'Accept-Language': 'he-IL' }, locale: 'he-IL' });
    test('goes to /he', async ({ page }) => {
      await page.goto('/');
      expect(page.url()).toMatch(/\/he$/);
    });
  });
  test.describe('fr-FR', () => {
    test.use({ extraHTTPHeaders: { 'Accept-Language': 'fr-FR' }, locale: 'fr-FR' });
    test('goes to /en', async ({ page }) => {
      await page.goto('/');
      expect(page.url()).toMatch(/\/en$/);
    });
  });
});

test('the language switch keeps the query string', async ({ page }) => {
  await page.goto('/en/apps?category=writing&sort=new');
  await page.getByRole('link', { name: 'עברית (Hebrew)' }).click();
  await expect(page).toHaveURL(/\/he\/apps\?category=writing&sort=new$/);
});

test.describe('before hydration', () => {
  test.use({ javaScriptEnabled: false });

  test('the server-rendered language switch already keeps the query string', async ({ page }) => {
    await page.goto('/en/apps?category=writing&sort=new');
    await expect(page.getByRole('link', { name: 'עברית (Hebrew)' })).toHaveAttribute(
      'href',
      '/he/apps?category=writing&sort=new',
    );
  });
});
