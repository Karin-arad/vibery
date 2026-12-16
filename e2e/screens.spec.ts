import { test } from '@playwright/test';
import path from 'node:path';
import { fixtures } from './fixtures';

// Design review screenshots, not assertions. Run with SCREENS_DIR=<dir> npm run e2e -- screens
const dir = process.env.SCREENS_DIR;
test.skip(!dir, 'set SCREENS_DIR to capture screenshots');

const sizes = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
];

for (const size of sizes) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });
    for (const locale of ['en', 'he']) {
      test(`${locale} pages`, async ({ page }) => {
        const f = fixtures();
        const pages = {
          home: '',
          browse: '/apps?category=writing',
          app: `/apps/${f.apps.poet.slug}`,
          'app-hebrew-only': `/apps/${f.apps.hebrew.slug}`,
          'app-paid': `/apps/${f.apps.pantry.slug}`,
          builder: `/builders/${f.builderId}`,
        };
        for (const [name, p] of Object.entries(pages)) {
          await page.goto(`/${locale}${p}`);
          await page.evaluate(() => document.fonts.ready);
          await page.screenshot({ path: path.join(dir!, `${name}-${locale}-${size.name}.png`), fullPage: true });
        }
      });
    }
  });
}
