import { describe, expect, it } from 'vitest';
import { CARD, cardLayout, decideHeroMode, heroPhases, ovenFrame, sceneQuality, scrollProgress, tunnelApps, tunnelSlots, type CardFont, type HeroApp } from '@/components/hero/timeline';

const env = { reducedMotion: false, saveData: false, webgl: true, cores: 8, memory: 8 };

describe('heroPhases', () => {
  it('starts closed with the text showing and ends at the glowing exit', () => {
    const start = heroPhases(0);
    expect(start).toMatchObject({ door: 0, flame: 0, dive: 0, tunnel: 0, exit: 0, reveal: 0, text: 1, frame: 0, caption: 0 });
    const end = heroPhases(1);
    expect(end).toMatchObject({ door: 1, flame: 1, dive: 1, tunnel: 1, exit: 1, reveal: 1, text: 0, frame: 1, caption: 0 });
  });

  it('follows the plan: door by 20%, flames by 22%, dive by 42%, the flight to the end', () => {
    expect(heroPhases(0.2).door).toBe(1);
    expect(heroPhases(0.22).flame).toBe(1);
    expect(heroPhases(0.24).dive).toBe(0);
    expect(heroPhases(0.42).dive).toBe(1);
    expect(heroPhases(0.4).tunnel).toBe(0);
    expect(heroPhases(0.7).tunnel).toBeCloseTo(0.5);
    expect(heroPhases(0.82).exit).toBe(0);
  });

  it('dissolves the cavity into the fire walls while the camera is inside the oven', () => {
    expect(heroPhases(0.32).reveal).toBe(0);
    expect(heroPhases(0.36).reveal).toBeCloseTo(0.5);
    expect(heroPhases(0.4).reveal).toBe(1);
  });

  it('shows the tunnel caption mid-flight and drops it before the shelf rises (~65%)', () => {
    expect(heroPhases(0.43).caption).toBe(0);
    expect(heroPhases(0.52).caption).toBe(1);
    expect(heroPhases(0.6).caption).toBe(0);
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

const app = (i: number, over: Partial<HeroApp> = {}): HeroApp => ({
  name: `App ${i}`,
  iconUrl: `https://x/${i}.png`,
  tagline: `Tagline ${i}`,
  ...over,
});

describe('tunnelApps', () => {
  it('keeps up to 12 distinct apps in order', () => {
    const apps = Array.from({ length: 20 }, (_, i) => app(i));
    const out = tunnelApps([...apps, ...apps]);
    expect(out).toHaveLength(12);
    expect(out.map((a) => a.name)).toEqual(apps.slice(0, 12).map((a) => a.name));
  });
  it('drops an app listed twice (fresh and popular)', () => {
    expect(tunnelApps([app(1), app(2), app(1)])).toEqual([app(1), app(2)]);
  });
});

describe('tunnelSlots', () => {
  it('fills 24 slots from up to 12 apps, never the same app twice in a row', () => {
    for (const n of [2, 3, 5, 7, 12]) {
      const slots = tunnelSlots(n);
      expect(slots).toHaveLength(24);
      expect(new Set(slots).size).toBe(n);
      slots.forEach((s, i) => i > 0 && expect(s).not.toBe(slots[i - 1]));
    }
  });
  it('has no cards for an empty store, and one app fills every slot', () => {
    expect(tunnelSlots(0)).toEqual([]);
    expect(new Set(tunnelSlots(1))).toEqual(new Set([0]));
  });
});

describe('cardLayout', () => {
  // A monospace stand-in for canvas measureText: 13 px a character.
  const mono = (_f: CardFont, s: string) => [...s].length * 13;
  const narrow = (_f: CardFont, s: string) => [...s].length * 10;
  const poet = app(0, {
    name: 'Pocket Poet',
    tagline: 'Write a poem with AI, one line at a time',
    fresh: true,
    meta: ['10+ uses', 'Writing', 'Free'],
    bakedBy: 'Baked by Karin',
  });

  it('lays a card out as the shelf card: icon at the start, name and Fresh badge beside it, then tagline, meta and baker', () => {
    const l = cardLayout(poet, 'ltr', narrow, 'Fresh');
    expect(l.align).toBe('left');
    expect(l.icon).toEqual({ x: 32, y: 32, size: 100, radius: 22 });
    expect(l.name).toEqual({ text: 'Pocket Poet', x: 152, y: 72 });
    expect(l.badge).toEqual({ text: 'Fresh', x: 152, y: 88, w: 74, h: 34 });
    expect(l.tagline).toEqual([{ text: 'Write a poem with AI, one line at a time', x: 32, y: 196 }]);
    expect(l.meta.map((m) => m.text)).toEqual(['10+ uses', 'Writing', 'Free']);
    expect(l.meta[0].x).toBe(32);
    expect(l.baked).toEqual({ text: 'Baked by Karin', x: 32, y: 326 });
  });

  it('centres the name on the icon without a badge, and leaves out lines it has no data for', () => {
    const l = cardLayout(app(3), 'ltr', narrow);
    expect(l.badge).toBeNull();
    expect(l.name.y).toBe(94);
    expect(l.meta).toEqual([]);
    expect(l.baked).toBeNull();
  });

  it('mirrors the card right to left: icon at the right, badge under the name, text aligned right', () => {
    const l = cardLayout({ ...poet, name: 'משורר כיס', meta: ['+10 שימושים', 'חינם'] }, 'rtl', mono, 'טרי');
    expect(l.align).toBe('right');
    expect(l.icon.x + l.icon.size).toBe(CARD.w - 32);
    expect(l.name.x).toBe(CARD.w - 152);
    expect(l.badge!.x + l.badge!.w).toBe(CARD.w - 152);
    expect(l.tagline[0].x).toBe(CARD.w - 32);
    expect(l.meta[0]).toEqual({ text: '+10 שימושים', x: CARD.w - 32, y: 284 });
  });

  it('wraps the tagline to two lines at most', () => {
    const long = app(1, { tagline: 'Paste any recipe and get it scaled up or down, converted to grams and translated to your language' });
    const l = cardLayout(long, 'ltr', mono);
    expect(l.tagline).toHaveLength(2);
    l.tagline.forEach((t) => expect(mono('tagline', t.text)).toBeLessThanOrEqual(CARD.textWidth));
    expect(l.tagline[1].text.endsWith('…')).toBe(true);
  });

  it('cuts a long name to fit beside the icon', () => {
    const l = cardLayout(app(2, { name: 'The Extremely Long Name Of A Small App' }), 'ltr', mono);
    expect(mono('name', l.name.text)).toBeLessThanOrEqual(CARD.w - 32 * 2 - 100 - 20);
    expect(l.name.text.endsWith('…')).toBe(true);
  });
});

describe('decideHeroMode', () => {
  it('shows the scene on a capable device, phones included', () => {
    expect(decideHeroMode(env)).toBe('scene');
    expect(decideHeroMode({ ...env, cores: 4, memory: 4 })).toBe('scene');
  });
  it('shows the poster for reduced motion, data saving or no WebGL', () => {
    expect(decideHeroMode({ ...env, reducedMotion: true })).toBe('poster');
    expect(decideHeroMode({ ...env, saveData: true })).toBe('poster');
    expect(decideHeroMode({ ...env, webgl: false })).toBe('poster');
  });
  it('shows the poster only on a genuinely weak device: under 4 cores or under 4 GB', () => {
    expect(decideHeroMode({ ...env, cores: 2 })).toBe('poster');
    expect(decideHeroMode({ ...env, memory: 2 })).toBe('poster');
    expect(decideHeroMode({ ...env, cores: undefined, memory: undefined })).toBe('scene');
  });
});

describe('sceneQuality', () => {
  it('draws fewer octaves at a lower pixel ratio on phones', () => {
    expect(sceneQuality(true)).toEqual({ octaves: 3, maxDpr: 1.25 });
    expect(sceneQuality(false)).toEqual({ octaves: 5, maxDpr: 2 });
  });
});
