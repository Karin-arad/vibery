import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { adminClient } from '../tests/helpers/db';
import { TINY_PNG } from '../tests/helpers/png';
import { createTestUser, deleteTestUser, signIn } from './session';

test.describe.configure({ mode: 'serial' });

const run = randomUUID().slice(0, 6);
const heName = `מחברת חלומות ${run}`;
const enName = `Dream Journal ${run}`;
const png = (name: string) => ({ name, mimeType: 'image/png', buffer: TINY_PNG });
let user: { id: string; email: string; password: string };
let slug: string;

test.beforeAll(async () => {
  user = await createTestUser('Dana Maker');
});

test.afterAll(async () => {
  await deleteTestUser(user.id);
});

test.beforeEach(async ({ context, baseURL }) => {
  await signIn(context, user, baseURL!);
});

async function storedFiles() {
  const { data } = await adminClient().storage.from('app-media').list(user.id, { limit: 100 });
  return (data ?? []).map((f) => f.name);
}

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test('the Bake an app button leads to the submit form', async ({ page }) => {
  await page.goto('/en');
  await page.getByRole('banner').getByRole('link', { name: 'Bake an app' }).click();
  await expect(page).toHaveURL(/\/en\/me\/apps\/new$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Bake an app' })).toBeVisible();
});

test('the form shows field errors inline in the current locale and publishes nothing', async ({ page }) => {
  await page.goto('/en/me/apps/new');
  await page.getByLabel('Link to your app').fill('http://example.com/dreams');
  await page.getByRole('button', { name: 'Publish now' }).click();

  const name = page.getByLabel('App name', { exact: true });
  await expect(name).toHaveAttribute('aria-invalid', 'true');
  await expect(name).toBeFocused();
  await expect(page.getByText('Use an address that starts with https:// so browsers can open it safely.')).toBeVisible();
  await expect(page.getByLabel('Link to your app')).toHaveAccessibleDescription(/starts with https:\/\//);
  await expect(page.getByText('Choose a category.')).toBeVisible();
  await expect(page.getByText('Upload an icon.')).toBeVisible();
  await expect(page.getByText('Add at least one screenshot.')).toBeVisible();
  await expect(page.getByRole('main').getByRole('alert')).toHaveText('A few fields need a fix before this can go live.');

  await page.goto('/he/me/apps/new');
  await page.getByLabel('קישור לאפליקציה').fill('http://example.com/dreams');
  await page.getByRole('button', { name: 'לפרסם עכשיו' }).click();
  await expect(page.getByText('השתמשו בכתובת שמתחילה ב-\u2066https://\u2069 כדי שדפדפנים יוכלו לפתוח אותה בבטחה.', { exact: true })).toBeVisible();
  await expect(page.getByText('בחרו קטגוריה.')).toBeVisible();
  await expect(page.getByText('העלו אייקון.')).toBeVisible();
  await expect(page.getByLabel('שם האפליקציה', { exact: true })).toHaveAttribute('aria-invalid', 'true');

  const { count } = await adminClient().from('apps').select('id', { count: 'exact', head: true }).eq('owner_id', user.id);
  expect(count).toBe(0);
});

test('a signed-in user fills the form in Hebrew, sees a preview, publishes and lands on the app page', async ({ page }) => {
  await page.goto('/he/me/apps/new');
  await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  await page.getByLabel('שם האפליקציה', { exact: true }).fill(heName);
  await page.getByLabel('קישור לאפליקציה').fill('https://example.com/dreams');
  await page.getByLabel('משפט קצר', { exact: true }).fill('כותבים את החלומות של הלילה לפני שהם נעלמים');
  await page.getByLabel('תיאור', { exact: true }).fill('יומן קטן ליד המיטה. כותבים, מתייגים, וחוזרים לחלומות כשבא לכם.');
  await page.getByLabel('קטגוריה').selectOption('writing');
  await page.getByLabel('תגיות').fill('חלומות, יומן');

  await page.locator('#f-icon').setInputFiles(png('icon.png'));
  await expect(page.getByRole('img', { name: 'אייקון', exact: true })).toBeVisible();
  await page.locator('#f-screenshots').setInputFiles([png('one.png'), png('two.png')]);
  await expect(page.getByRole('img', { name: /^צילום מסך \d$/ })).toHaveCount(2);
  await page.getByText('חינם עם תוספות בתשלום', { exact: true }).click();
  await expect(page.getByRole('radio', { name: 'חינם עם תוספות בתשלום' })).toBeChecked();
  await page.locator('#f-price_text').fill('₪10 לחודש');

  // The shelf card on the side updates as you type.
  await expect(page.getByRole('complementary').getByText(heName)).toBeVisible();

  await page.getByRole('button', { name: 'תצוגה מקדימה' }).click();
  const preview = page.getByRole('region', { name: 'תצוגה מקדימה' });
  await expect(preview.getByText(heName)).toBeVisible();
  await expect(preview.getByText('כותבים את החלומות של הלילה לפני שהם נעלמים')).toBeVisible();
  await expect(preview.getByRole('img', { name: /צילום מסך/ })).toHaveCount(2);

  await page.getByRole('button', { name: 'לפרסם עכשיו' }).click();
  await page.waitForURL(/\/he\/apps\/[a-z0-9-]+$/);
  slug = page.url().split('/').pop()!;
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heName);
  await expect(page.getByRole('img', { name: /צילום מסך/ })).toHaveCount(2);
  await expect(page.getByTestId('price')).toHaveText('חינם עם תוספות');

  const { data } = await adminClient().from('apps').select('status, content_lang, tags, price_type, price_text').eq('slug', slug).single();
  expect(data).toEqual({ status: 'published', content_lang: 'he', tags: ['חלומות', 'יומן'], price_type: 'freemium', price_text: '₪10 לחודש' });
});

test('my area lists the app; editing adds the English version and keeps the slug', async ({ page }) => {
  await page.goto('/en/me');
  const row = page.locator(`tr[data-app-row="${slug}"]`);
  await expect(row.getByText(heName)).toBeVisible();
  await expect(row.getByText('Published', { exact: true })).toBeVisible();
  await expect(row.getByText('Fewer than 10')).toBeVisible();

  await row.getByRole('link', { name: `Edit ${heName}` }).click();
  await expect(page).toHaveURL(/\/en\/me\/apps\/[0-9a-f-]+\/edit$/);
  await expect(page.getByLabel('App name', { exact: true })).toHaveValue(heName);
  await page.getByText('Add the other language').click();
  await page.getByLabel('App name in English').fill(enName);
  await page.getByLabel('Short line in English').fill('Write down last night’s dreams before they fade');
  await page.getByRole('button', { name: 'Save changes' }).click();

  await page.waitForURL(`**/en/apps/${slug}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(enName);
  await page.goto(`/he/apps/${slug}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(heName);
});

test('unpublishing hides the app, publishing brings it back, deleting removes it and its images', async ({ page, browser }) => {
  await page.goto('/en/me');
  const row = page.locator(`tr[data-app-row="${slug}"]`);
  await row.getByRole('button', { name: 'Unpublish', exact: true }).click();
  await expect(row.getByText('Unpublished', { exact: true })).toBeVisible();

  const anon = await browser.newContext();
  const visitor = await anon.newPage();
  expect((await visitor.goto(`/en/apps/${slug}`))!.status()).toBe(404);

  await row.getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(row.getByText('Published', { exact: true })).toBeVisible();
  expect((await visitor.goto(`/en/apps/${slug}`))!.status()).toBe(200);
  await anon.close();

  expect(await storedFiles()).toHaveLength(3);
  await row.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(row.getByText(/Delete .* for good\?/)).toBeVisible();
  await row.getByRole('button', { name: 'Yes, delete' }).click();
  await expect(page.locator(`tr[data-app-row="${slug}"]`)).toHaveCount(0);
  await expect(page.getByText('Nothing in the oven yet')).toBeVisible();
  expect(await storedFiles()).toHaveLength(0);
});

test('profile: validates links in Hebrew, saves, and shows on the builder page', async ({ page }) => {
  await page.goto('/he/me/profile');
  await page.getByLabel('שם', { exact: true }).fill('דנה האופה');
  await page.getByLabel('קצת עליכם').fill('אופה אפליקציות קטנות לכותבים.');
  await page.getByLabel('קישור 1').fill('http://dana.example');
  await page.getByRole('button', { name: 'שמירת הפרופיל' }).click();
  await expect(page.getByText(/^השתמשו בכתובת שמתחילה ב-\u2066https:\/\/\u2069/)).toBeVisible();
  await page.getByLabel('קישור 1').fill('https://dana.example');
  await page.getByRole('button', { name: 'שמירת הפרופיל' }).click();
  await expect(page.getByRole('status')).toHaveText('נשמר.');

  await page.goto(`/he/builders/${user.id}`);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('דנה האופה');
  await expect(page.getByRole('link', { name: 'dana.example' })).toHaveAttribute('rel', /ugc nofollow/);
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const locale of ['en', 'he']) {
    test(`no horizontal scroll on my area and the form in ${locale}`, async ({ page }) => {
      for (const p of ['/me', '/me/apps/new', '/me/profile']) {
        await page.goto(`/${locale}${p}`);
        await noSideScroll(page);
      }
    });
  }
});

// Design review screenshots, not assertions: SCREENS_DIR=<dir> npm run e2e -- submit
const dir = process.env.SCREENS_DIR;
test.describe('screens', () => {
  test.skip(!dir, 'set SCREENS_DIR to capture screenshots');
  for (const size of [{ name: 'desktop', width: 1440, height: 900 }, { name: 'phone', width: 390, height: 844 }]) {
    test.describe(size.name, () => {
      test.use({ viewport: { width: size.width, height: size.height } });
      for (const locale of ['en', 'he'] as const) {
        test(`${locale}`, async ({ page }) => {
          const shot = async (name: string) => {
            await page.evaluate(() => document.fonts.ready);
            await page.screenshot({ path: path.join(dir!, `${name}-${locale}-${size.name}.png`), fullPage: true });
          };
          await page.goto(`/${locale}/me`);
          await shot('me-empty');
          await page.goto(`/${locale}/me/apps/new`);
          await shot('new');
          await page.getByLabel(locale === 'he' ? 'קישור לאפליקציה' : 'Link to your app').fill('http://example.com');
          await page.getByRole('button', { name: locale === 'he' ? 'לפרסם עכשיו' : 'Publish now' }).click();
          await expect(page.getByRole('main').getByRole('alert')).toBeVisible();
          await shot('new-errors');

          // A real listing for the edit page and my area.
          const { data: app } = await adminClient()
            .from('apps')
            .insert({
              owner_id: user.id, slug: `screens-${locale}-${size.name}-${run}`, name: locale === 'he' ? heName : enName,
              tagline: locale === 'he' ? 'כותבים את החלומות של הלילה' : 'Write down last night’s dreams', description: 'A small journal by the bed.',
              category: 'writing', app_url: 'https://example.com/dreams', price_type: 'free', content_lang: locale,
              icon_path: `${user.id}/screens-icon.png`,
            })
            .select('id')
            .single();
          await adminClient().storage.from('app-media').upload(`${user.id}/screens-icon.png`, TINY_PNG, { contentType: 'image/png', upsert: true });
          await adminClient().from('app_screenshots').insert({ app_id: app!.id, path: `${user.id}/screens-icon.png`, position: 0 });
          await page.goto(`/${locale}/me`);
          await shot('me');
          await page.goto(`/${locale}/me/apps/${app!.id}/edit`);
          await shot('edit');
          await page.goto(`/${locale}/me/profile`);
          await shot('profile');
          await adminClient().from('apps').delete().eq('id', app!.id);
        });
      }
    });
  }
});
