import { test, expect, type Page } from '@playwright/test';
import { fixtures } from './fixtures';

const f = fixtures();
const { poet, pantry, ink, remix, hebrew, draft } = f.apps;

const card = (page: Page, locale: string, slug: string) => page.locator(`a[data-app-card][href="/${locale}/apps/${slug}"]`);

test.describe('home', () => {
  test('shows the fresh and popular shelves and categories in both locales', async ({ page }) => {
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1, name: 'Vibery' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Fresh out of the oven' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'What everyone is eating this month' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Writing', exact: true }).first()).toHaveAttribute('href', '/en/apps?category=writing');
    await expect(card(page, 'en', poet.slug).first()).toBeVisible();

    await page.goto('/he');
    await expect(page.getByRole('heading', { name: 'טרי מהתנור' })).toBeVisible();
    await expect(card(page, 'he', poet.slug).first()).toContainText('משורר כיס');
  });
});

test.describe('browse', () => {
  test('filters by category and price, and keeps filters in the URL', async ({ page }) => {
    await page.goto('/en/apps?category=writing&price=free');
    await expect(card(page, 'en', poet.slug)).toBeVisible();
    await expect(card(page, 'en', hebrew.slug)).toBeVisible();
    await expect(card(page, 'en', ink.slug)).toHaveCount(0);
    await expect(card(page, 'en', remix.slug)).toHaveCount(0);
    await expect(card(page, 'en', draft.slug)).toHaveCount(0);
    const shown = await page
      .locator('a[data-app-card]')
      .evaluateAll((els) => els.map((e) => `${(e as HTMLElement).dataset.category}/${(e as HTMLElement).dataset.price}`));
    expect(new Set(shown)).toEqual(new Set(['writing/free']));

    await page.getByRole('link', { name: 'In English' }).click();
    await expect(page).toHaveURL(/[?&]lang=en/);
    expect(page.url()).toMatch(/[?&]category=writing/);
    expect(page.url()).toMatch(/[?&]price=free/);
    await expect(card(page, 'en', poet.slug)).toBeVisible();
    await expect(card(page, 'en', hebrew.slug)).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'In English' })).toHaveAttribute('aria-current', 'true');
  });

  test('search keeps the other filters', async ({ page }) => {
    await page.goto('/en/apps?category=writing');
    await page.getByRole('searchbox', { name: 'Search web apps' }).last().fill('poet');
    await page.getByRole('searchbox', { name: 'Search web apps' }).last().press('Enter');
    await expect(page).toHaveURL(/[?&]q=poet/);
    expect(page.url()).toMatch(/[?&]category=writing/);
    await expect(card(page, 'en', poet.slug)).toBeVisible();
  });
});

test.describe('app page', () => {
  test('shows name, tagline, screenshots, price, usage, Open via /go and the builder', async ({ page }) => {
    await page.goto(`/en/apps/${poet.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'Pocket Poet' })).toBeVisible();
    await expect(page.getByText('Write a poem with AI, one line at a time').first()).toBeVisible();
    await expect(page.getByRole('img', { name: /Pocket Poet screenshot/ })).toHaveCount(3);
    await expect(page.getByTestId('price')).toHaveText('Free');
    await expect(page.getByTestId('usage')).toHaveText('10+');
    const open = page.getByRole('link', { name: 'Open Pocket Poet' });
    await expect(open).toHaveAttribute('href', `/go/${poet.slug}`);
    await expect(page.getByRole('link', { name: `Baked by ${f.builderName}`, exact: true })).toHaveAttribute('href', `/en/builders/${f.builderId}`);
  });

  test('hides usage below 10 and links paid apps out to the maker', async ({ page }) => {
    await page.goto(`/en/apps/${pantry.slug}`);
    await expect(page.getByTestId('price')).toHaveText('$4');
    await expect(page.getByTestId('usage')).toHaveCount(0);
    const pay = page.getByRole('link', { name: 'Pay the maker' });
    await expect(pay).toHaveAttribute('href', 'https://example.com/pay/pixel-pantry');
    await expect(pay).toHaveAttribute('rel', /noopener/);
    await expect(pay).toHaveAttribute('rel', /\bugc\b.*\bnofollow\b|\bnofollow\b.*\bugc\b/);
  });

  test('a Hebrew-only listing on /en reads with dir="auto"', async ({ page }) => {
    await page.goto(`/en/apps/${hebrew.slug}`);
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    await expect(page.getByText(hebrew.description)).toHaveAttribute('dir', 'auto');
    await expect(page.getByRole('heading', { level: 1 })).toHaveAttribute('dir', 'auto');
  });

  test('PWA apps show browser-specific install steps; others show none', async ({ page }) => {
    await page.goto(`/en/apps/${poet.slug}`);
    await page.getByText('How to install it').click();
    await expect(page.getByText(/Add to Home Screen/)).toBeVisible();
    await expect(page.getByText(/Install app/)).toBeVisible();
    await expect(page.getByText(/address bar/)).toBeVisible();

    await page.goto(`/en/apps/${pantry.slug}`);
    await expect(page.getByText('How to install')).toHaveCount(0);
  });

  test('an unpublished app is a 404', async ({ page }) => {
    const res = await page.goto(`/en/apps/${draft.slug}`);
    expect(res!.status()).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  });

  test('has hreflang alternates, SoftwareApplication JSON-LD and an og:image that renders', async ({ page, request }) => {
    await page.goto(`/en/apps/${poet.slug}`);
    await expect(page.locator('link[rel="alternate"][hreflang="he"]')).toHaveAttribute('href', new RegExp(`/he/apps/${poet.slug}$`));
    const ld = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!);
    expect(ld['@type']).toBe('SoftwareApplication');
    expect(ld.offers.price).toBe('0');
    const og = await page.locator('meta[property="og:image"]').getAttribute('content');
    expect(og).toBeTruthy();
    const img = await request.get(og!);
    expect(img.status()).toBe(200);
    expect(img.headers()['content-type']).toContain('image/png');
  });

  test('the he page uses the translation', async ({ page }) => {
    await page.goto(`/he/apps/${poet.slug}`);
    await expect(page.getByRole('heading', { level: 1, name: 'משורר כיס' })).toBeVisible();
    await expect(page.getByRole('link', { name: 'פתחו את משורר כיס' })).toHaveAttribute('href', `/go/${poet.slug}`);
  });
});

test('builder page shows the profile and their published apps', async ({ page }) => {
  await page.goto(`/en/builders/${f.builderId}`);
  await expect(page.getByRole('heading', { level: 1, name: f.builderName })).toBeVisible();
  await expect(page.getByText(f.builderBio)).toBeVisible();
  const link = page.getByRole('main').getByRole('link', { name: /example\.com/ });
  await expect(link).toHaveAttribute('href', 'https://example.com/karin');
  await expect(link).toHaveAttribute('rel', /\bugc\b.*\bnofollow\b/);
  await expect(card(page, 'en', poet.slug)).toBeVisible();
  await expect(card(page, 'en', draft.slug)).toHaveCount(0);
});

test('/go/<slug> redirects 302 straight to the app URL', async ({ request }) => {
  const res = await request.get(`/go/${poet.slug}`, { maxRedirects: 0 });
  expect(res.status()).toBe(302);
  expect(res.headers()['location']).toBe(poet.appUrl);
});

test('sitemap lists every published app in both locales and omits unpublished', async ({ request }) => {
  const xml = await (await request.get('/sitemap.xml')).text();
  for (const app of [poet, pantry, ink, remix, hebrew]) {
    expect(xml).toContain(`/en/apps/${app.slug}</loc>`);
    expect(xml).toContain(`/he/apps/${app.slug}</loc>`);
  }
  expect(xml).not.toContain(draft.slug);
  expect(xml).toMatch(/\/en\/apps<\/loc>/);
});

test.describe('390px phones', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const locale of ['en', 'he']) {
    test(`no horizontal scroll in ${locale}`, async ({ page }) => {
      const paths = ['', '/apps', '/apps?category=writing', `/apps/${poet.slug}`, `/apps/${hebrew.slug}`, `/builders/${f.builderId}`, '/sign-in'];
      for (const p of paths) {
        await page.goto(`/${locale}${p}`);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${locale}${p}`).toBeLessThanOrEqual(0);
      }
    });
  }
});
