import { test, expect } from '@playwright/test';
import { OVEN } from '../src/components/hero/oven.generated';

test.describe('oven hero', () => {
  test('the skip link moves focus to the shelf', async ({ page }) => {
    await page.goto('/en');
    const skip = page.getByRole('link', { name: 'Skip to the shelf' });
    await expect(skip).toBeVisible();
    await skip.focus();
    await page.keyboard.press('Enter');
    const shelf = page.locator('#shelf');
    await expect(shelf).toBeFocused();
    await expect(page.getByRole('heading', { name: 'Fresh out of the oven' })).toBeInViewport();
  });

  test('the skip link is in Hebrew on the Hebrew home page', async ({ page }) => {
    await page.goto('/he');
    await page.getByRole('link', { name: 'דלגו למדף' }).click();
    await expect(page.locator('#shelf')).toBeFocused();
  });

  test('the scene is decorative, the text and search stay real HTML, and the hero is at most 250vh', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/en');
    await expect(page.getByRole('heading', { level: 1, name: 'Vibery' })).toBeVisible();
    await expect(page.getByRole('searchbox').last()).toBeVisible();
    const hero = page.locator('[data-hero-mode]');
    await expect(hero).toHaveAttribute('data-hero-mode', 'scene');
    await expect(page.locator('canvas')).toHaveCount(1);
    await expect(page.locator('.oven-hero__layer')).toHaveAttribute('aria-hidden', 'true');
    const height = await hero.evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBeLessThanOrEqual(900 * 2.5 + 1);
    // The oven is the hero of the first screen: big and centred under the heading.
    const frame = (await hero.locator('picture img').boundingBox())!;
    const ovenWidth = frame.width * OVEN.oven.w;
    expect(ovenWidth).toBeGreaterThanOrEqual(440);
    expect(ovenWidth).toBeLessThanOrEqual(560);
    expect(Math.abs(frame.x + frame.width / 2 - 720)).toBeLessThan(2);
  });

  test('the tunnel cards draw the apps\' real icons, and the caption is translated', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/he');
    const hero = page.locator('[data-hero-mode]');
    await page.locator('[data-hero-ready]').waitFor({ timeout: 30_000 });
    // Each loaded icon is drawn onto its card (the fixtures upload icons to local storage, cross-origin).
    await expect.poll(async () => Number(await hero.getAttribute('data-hero-icons')), { timeout: 15_000 }).toBeGreaterThan(0);
    await expect(hero.locator('.oven-hero__caption')).toHaveText('אפליקציות טריות, שנאפו על ידי אנשים כמוך');
  });
});

test.describe('oven hero with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('shows the poster of the open oven, no canvas, and the intro and shelf right below', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/en');
    await expect(page.locator('[data-hero-mode]')).toHaveAttribute('data-hero-mode', 'poster');
    const poster = page.locator('[data-hero-mode] picture img');
    await expect(poster).toBeVisible();
    await expect.poll(() => poster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    expect(await poster.evaluate((img: HTMLImageElement) => img.currentSrc)).toContain('/hero/oven-poster');
    await expect(page.locator('canvas')).toHaveCount(0);
    // The same centred first screen as the scene (name, tagline, oven), then no scroll-driven stage:
    // the intro with the search, and the shelf straight after it.
    const hero = await page.locator('[data-hero-mode]').boundingBox();
    expect(hero!.height).toBeLessThanOrEqual(900);
    const search = await page.getByRole('searchbox').last().boundingBox();
    expect(search!.y).toBeLessThan(hero!.y + hero!.height + 400);
    const shelf = await page.getByRole('heading', { name: 'Fresh out of the oven' }).boundingBox();
    expect(shelf!.y).toBeLessThan(search!.y + 300);
  });

  test('keeps the whole oven above the fold on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/en');
    const poster = page.locator('[data-hero-mode] picture img');
    await expect(poster).toBeVisible();
    const box = await poster.boundingBox();
    // The oven fills most of the frame's width; the frame's lower edge is soft floor, inside the fold.
    expect(box!.y + box!.height).toBeLessThanOrEqual(844);
    expect(box!.width * 0.52).toBeGreaterThan(300);
  });
});
