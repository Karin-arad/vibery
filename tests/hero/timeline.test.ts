import { describe, expect, it } from 'vitest';
import { BRAND_TILES, decideHeroMode, heroPhases, ovenFrame, scrollProgress, tunnelTiles } from '@/components/hero/timeline';

const env = { reducedMotion: false, saveData: false, webgl: true, cores: 8, coarsePointer: false };

describe('heroPhases', () => {
  it('starts closed with the text showing and ends on the meringue exit', () => {
    const start = heroPhases(0);
    expect(start).toMatchObject({ door: 0, flame: 0, dive: 0, tunnel: 0, exit: 0, text: 1, frame: 0 });
    const end = heroPhases(1);
    expect(end).toMatchObject({ door: 1, flame: 1, dive: 1, tunnel: 1, exit: 1, text: 0, frame: 1 });
  });

  it('follows the plan: door and flames by 25%, dive by 45%, tunnel by 72%', () => {
    expect(heroPhases(0.25).door).toBe(1);
    expect(heroPhases(0.25).flame).toBe(1);
    expect(heroPhases(0.25).dive).toBe(0);
    expect(heroPhases(0.45).dive).toBe(1);
    expect(heroPhases(0.45).tunnel).toBe(0);
    expect(heroPhases(0.72).tunnel).toBe(1);
    expect(heroPhases(0.63).exit).toBe(0);
    expect(heroPhases(0.74).exit).toBe(1);
  });

  it('is a pure function of progress, so scrolling back reverses every phase', () => {
    expect(heroPhases(0.1)).toEqual(heroPhases(0.1));
    expect(heroPhases(0.1).door).toBeLessThan(heroPhases(0.2).door);
  });
});

describe('scrollProgress', () => {
  it('maps the sticky scroll range to 0..1 and clamps outside it', () => {
    expect(scrollProgress(0, 2500, 1000)).toBe(0);
    expect(scrollProgress(750, 2500, 1000)).toBe(0.5);
    expect(scrollProgress(5000, 2500, 1000)).toBe(1);
    expect(scrollProgress(-20, 2500, 1000)).toBe(0);
    expect(scrollProgress(100, 800, 1000)).toBe(0);
  });
});

describe('ovenFrame', () => {
  const stage = { w: 1440, h: 830 };
  it('sits on the poster slot at the start', () => {
    const slot = { x: 900, y: 180, w: 440, h: 460 };
    expect(ovenFrame(slot, stage, 0, 0)).toEqual(slot);
  });
  it('rises with the page on phones until centred, then holds', () => {
    const phone = { w: 390, h: 775 };
    const slot = { x: 55, y: 600, w: 280, h: 293 };
    const centreY = (775 - 293) / 2;
    expect(ovenFrame(slot, phone, 100, 0).y).toBe(500);
    expect(ovenFrame(slot, phone, 400, 0).y).toBe(centreY);
  });
  it('holds the oven in the frame, not the frame itself, at the middle of the stage', () => {
    const slot = { x: 180, y: 170, w: 1080, h: 827 };
    const y = ovenFrame(slot, stage, 1000, 0, 0.4).y;
    expect(y + 0.4 * slot.h).toBeCloseTo(stage.h / 2);
    // An oven already above the middle does not move down.
    expect(ovenFrame({ ...slot, y: -200 }, stage, 0, 0, 0.4).y).toBe(-200);
  });
  it('ends as a centred rect that covers the stage', () => {
    const slot = { x: 900, y: 180, w: 440, h: 460 };
    const r = ovenFrame(slot, stage, 0, 1);
    expect(r.w).toBeGreaterThanOrEqual(stage.w);
    expect(r.h).toBeGreaterThanOrEqual(stage.h);
    expect(r.x + r.w / 2).toBeCloseTo(stage.w / 2);
    expect(r.y + r.h / 2).toBeCloseTo(stage.h / 2);
  });
});

describe('tunnelTiles', () => {
  it('uses brand tiles when the store is empty', () => {
    expect(tunnelTiles([])).toEqual(BRAND_TILES.map((color) => ({ kind: 'brand', color })));
  });
  it('repeats one app to four tiles', () => {
    const tiles = tunnelTiles([{ name: 'Poet', iconUrl: 'https://x/poet.png' }]);
    expect(tiles).toHaveLength(4);
    expect(new Set(tiles.map((t) => (t.kind === 'icon' ? t.url : '')))).toEqual(new Set(['https://x/poet.png']));
  });
  it('keeps up to 12 distinct apps and gives letter tiles to apps without an icon', () => {
    const apps = Array.from({ length: 20 }, (_, i) => ({ name: `App ${i}`, iconUrl: i % 5 === 0 ? null : `https://x/${i}.png` }));
    const tiles = tunnelTiles([...apps, ...apps]);
    expect(tiles).toHaveLength(12);
    expect(tiles[0]).toEqual({ kind: 'letter', name: 'App 0' });
    expect(tiles[1]).toEqual({ kind: 'icon', url: 'https://x/1.png', name: 'App 1' });
  });
});

describe('decideHeroMode', () => {
  it('shows the scene on a capable device', () => expect(decideHeroMode(env)).toBe('scene'));
  it('shows the poster for reduced motion, data saving or no WebGL', () => {
    expect(decideHeroMode({ ...env, reducedMotion: true })).toBe('poster');
    expect(decideHeroMode({ ...env, saveData: true })).toBe('poster');
    expect(decideHeroMode({ ...env, webgl: false })).toBe('poster');
  });
  it('shows the poster on a touch device with 4 cores or fewer', () => {
    expect(decideHeroMode({ ...env, coarsePointer: true, cores: 4 })).toBe('poster');
    expect(decideHeroMode({ ...env, coarsePointer: true, cores: 8 })).toBe('scene');
    expect(decideHeroMode({ ...env, coarsePointer: false, cores: 4 })).toBe('scene');
  });
});
