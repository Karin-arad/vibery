import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';
import { adminClient } from '../tests/helpers/db';
import { createTestUser, deleteTestUser, signIn } from './session';

let user: { id: string; email: string; password: string };

test.beforeAll(async () => {
  user = await createTestUser('Avi Account');
});

test.afterAll(async () => {
  await deleteTestUser(user.id);
});

const banner = (page: Page) => page.getByRole('banner');

async function noSideScroll(page: Page, label: string) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, label).toBeLessThanOrEqual(0);
}

test('signed out, the header offers Sign in (en and he)', async ({ page }) => {
  await page.goto('/en');
  await expect(banner(page).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/en/sign-in?next=%2Fen%2Fme');
  await expect(banner(page).getByRole('group')).toHaveCount(0);
  await page.goto('/he');
  await expect(banner(page).getByRole('link', { name: 'התחברות' })).toBeVisible();
});

test('signed in, the account menu reaches My apps, and Sign out returns to the signed-out header', async ({ page, context, baseURL }) => {
  await signIn(context, user, baseURL!);
  await page.goto('/en/apps');
  await expect(banner(page).getByRole('link', { name: 'Sign in' })).toHaveCount(0);

  await banner(page).getByLabel('Your account').click();
  await banner(page).getByRole('link', { name: 'My apps' }).click();
  await expect(page).toHaveURL(/\/en\/me$/);

  await banner(page).getByLabel('Your account').click();
  await expect(banner(page).getByRole('button', { name: 'Sign out' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(banner(page).getByRole('button', { name: 'Sign out' })).toBeHidden();

  await banner(page).getByLabel('Your account').click();
  await banner(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/en$/);
  await expect(banner(page).getByRole('link', { name: 'Sign in' })).toBeVisible();
  await expect(banner(page).getByLabel('Your account')).toHaveCount(0);

  // The session is really gone, not just hidden.
  await page.goto('/en/me');
  await expect(page).toHaveURL(/\/en\/sign-in\?next=/);
});

test('Hebrew account menu labels and sign out', async ({ page, context, baseURL }) => {
  await signIn(context, user, baseURL!);
  await page.goto('/he');
  await banner(page).getByLabel('החשבון שלך').click();
  await expect(banner(page).getByRole('link', { name: 'האפליקציות שלי' })).toHaveAttribute('href', '/he/me');
  await banner(page).getByRole('button', { name: 'התנתקות' }).click();
  await expect(page).toHaveURL(/\/he$/);
  await expect(banner(page).getByRole('link', { name: 'התחברות' })).toBeVisible();
});

test('the edit page explains a translation that failed to save after publishing', async ({ page, context, baseURL }) => {
  const { data: app, error } = await adminClient()
    .from('apps')
    .insert({
      owner_id: user.id, slug: `notice-${randomUUID().slice(0, 6)}`, name: 'Notice App', tagline: 'Tagline',
      description: 'Description', category: 'writing', app_url: 'https://example.com', price_type: 'free', content_lang: 'en',
    })
    .select('id')
    .single();
  expect(error).toBeNull();
  await signIn(context, user, baseURL!);
  await page.goto(`/en/me/apps/${app!.id}/edit?notice=translationFailed`);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(/Your app is live, but its other-language version wasn't saved/);
  await page.goto(`/he/me/apps/${app!.id}/edit?notice=translationFailed`);
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(/האפליקציה באוויר/);
  await page.goto(`/en/me/apps/${app!.id}/edit`);
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(0);
});

test.describe('390px phones', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const locale of ['en', 'he']) {
    test(`header fits signed out and signed in, menu open, in ${locale}`, async ({ page, context, baseURL }) => {
      await page.goto(`/${locale}`);
      await noSideScroll(page, `${locale} signed out`);
      await signIn(context, user, baseURL!);
      await page.goto(`/${locale}`);
      await noSideScroll(page, `${locale} signed in`);
      await banner(page).locator('summary').click();
      await expect(banner(page).locator('details[open]')).toHaveCount(1);
      await noSideScroll(page, `${locale} menu open`);
      const box = await banner(page).getByRole('link', { name: locale === 'he' ? 'לאפות אפליקציה' : 'Bake an app' }).boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    });
  }
});
