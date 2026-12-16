import { test, type Page } from '@playwright/test';
import path from 'node:path';

// Oven hero review screenshots, not assertions: 1440 and 390, en and he, through the scroll timeline,
// plus reduced motion. Run with SCREENS_DIR=<dir> npx playwright test hero-screens
const dir = process.env.SCREENS_DIR;
test.skip(!dir, 'set SCREENS_DIR to capture screenshots');
test.use({ deviceScaleFactor: 1 });

const stops = (process.env.HERO_STOPS ?? '0,0.2,0.5,0.8,1').split(',').map(Number);
const sizes = [
  { name: '1440', width: 1440, height: 900 },
  { name: '390', width: 390, height: 844 },
];

async function scrollToProgress(page: Page, p: number) {
  await page.evaluate((p) => {
    const section = document.querySelector<HTMLElement>('[data-hero-mode]')!;
    const stage = section.querySelector<HTMLElement>('.oven-hero__stage');
    const top = section.getBoundingClientRect().top + window.scrollY - 69;
    const range = section.offsetHeight - (stage?.offsetHeight ?? 0);
    window.scrollTo({ top: top + p * range, behavior: 'instant' });
  }, p);
  await page.waitForTimeout(1200); // the scene eases towards the scroll position
}

for (const size of sizes) {
  for (const locale of ['en', 'he']) {
    test(`hero ${locale} ${size.name}`, async ({ browser }) => {
      // A desktop-class device: fine pointer, so the 390 run shows the scene rather than the poster.
      const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
      const page = await context.newPage();
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);
      await page.locator('[data-hero-ready]').waitFor({ timeout: 30_000 });
      for (const p of stops) {
        await scrollToProgress(page, p);
        await page.screenshot({ path: path.join(dir!, `hero-${locale}-${size.name}-${String(Math.round(p * 100)).padStart(3, '0')}.png`) });
      }
      await context.close();
    });
  }
  test(`hero reduced motion ${size.name}`, async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    for (const locale of ['en', 'he']) {
      await page.goto(`/${locale}`);
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: path.join(dir!, `hero-${locale}-${size.name}-reduced.png`) });
    }
    await context.close();
  });
}
