import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { fixtures } from './fixtures';

// axe-core on the home page, the browse page and an app page, in both languages: no serious or
// critical violations. The hero's scene is decorative (aria-hidden), so it is scanned too.
const f = fixtures();
const pages = { home: '', browse: '/apps', app: `/apps/${f.apps.poet.slug}` };

for (const locale of ['en', 'he']) {
  for (const [name, path] of Object.entries(pages)) {
    test(`axe: ${name} (${locale}) has no serious or critical violations`, async ({ page }) => {
      await page.goto(`/${locale}${path}`);
      await page.evaluate(() => document.fonts.ready);
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
      const bad = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
      expect(bad.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
    });
  }
}

test('"Skip to content" is the first tab stop and moves focus to the page', async ({ page }) => {
  await page.goto('/he');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'דלגו לתוכן' });
  await expect(skip).toBeFocused();
  await expect(skip).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.locator('#content')).toBeFocused();
});

test('the 404 is a real page: status 404, an h1 in the site voice and a way back to the shelf', async ({ page }) => {
  for (const [locale, title, back] of [
    ['he', 'לא נאפה כאן כלום', 'חזרה למדף'],
    ['en', "Nothing's baking here", 'Back to the shelf'],
  ]) {
    const res = await page.goto(`/${locale}/no-such-page`);
    expect(res!.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole('link', { name: back })).toHaveAttribute('href', `/${locale}#shelf`);
  }
});

test('pages carry an og:image, and sign-in a description and canonical', async ({ page }) => {
  for (const path of ['/he', '/en/apps', `/he/apps/${f.apps.poet.slug}`]) {
    await page.goto(path);
    await expect(page.locator('meta[property="og:image"]').first()).toHaveAttribute('content', /opengraph-image/);
  }
  await page.goto('/en/sign-in');
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /.{50,}/);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute('href', /\/en\/sign-in$/);
});
