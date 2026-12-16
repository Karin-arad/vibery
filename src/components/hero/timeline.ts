/**
 * Pure maths for the oven hero, shared by the React component and the Three.js scene (and unit
 * tested). Progress `p` runs 0..1 over the hero's scroll range (the sticky 250vh section).
 *
 *   0.00-0.24  the heading scrolls away, the door opens, the fire rises
 *   0.24-0.42  camera dives through the open door into the cavity; inside, the cavity's lining
 *              dissolves into the tunnel's fire walls, so the camera flies into the oven's flames
 *   0.40-1.00  flight down the fire tunnel past spiralling shelf cards (the spike's tunnel)
 *   0.82-1.00  the exit glows up ahead while the first shelf rises over the stage (CSS) and lands
 *              where the stage lets go, so the last frame of the flight is the first of the shelf
 */

export const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
/** 0 before a, 1 after b, linear between. */
export const seg = (p: number, a: number, b: number) => clamp((p - a) / (b - a));
export const smooth = (t: number) => t * t * (3 - 2 * t);
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export type HeroPhases = {
  /** Door opening, 0 closed .. 1 fully open. */
  door: number;
  /** Flame height, 0 out .. 1 full. */
  flame: number;
  /** Camera move from the poster pose into the cavity. */
  dive: number;
  /** Camera travel along the tunnel. */
  tunnel: number;
  /** The exit glowing up ahead (the walls stay fire: the shelf rises over them). */
  exit: number;
  /** Inside the cavity: its lining and back wall dissolve into the tunnel's fire walls. */
  reveal: number;
  /** Opacity of the HTML heading over the scene. */
  text: number;
  /** Opacity of the tunnel caption ("Fresh apps, baked by people like you"). */
  caption: number;
  /** How far the poster frame has grown from the poster on the page to cover the stage. */
  frame: number;
};

export function heroPhases(p: number): HeroPhases {
  return {
    door: easeInOut(seg(p, 0.015, 0.2)),
    flame: smooth(seg(p, 0.05, 0.22)),
    dive: easeInOut(seg(p, 0.24, 0.42)),
    tunnel: seg(p, 0.4, 1),
    exit: smooth(seg(p, 0.82, 1)),
    reveal: smooth(seg(p, 0.32, 0.4)),
    text: 1 - smooth(seg(p, 0.01, 0.1)),
    // In early in the flight, out well before the shelf starts rising over the stage (~0.65).
    caption: smooth(seg(p, 0.44, 0.48)) * (1 - smooth(seg(p, 0.56, 0.6))),
    frame: easeInOut(seg(p, 0.23, 0.41)),
  };
}

/** Scroll progress of a sticky section: 0 when its top meets the stage top, 1 when its end does. */
export function scrollProgress(scrolled: number, sectionHeight: number, stageHeight: number) {
  const range = sectionHeight - stageHeight;
  return range > 0 ? clamp(scrolled / range) : 0;
}

export type Rect = { x: number; y: number; w: number; h: number };

/**
 * Where the poster's frame sits on the stage for a given scroll offset. It starts on the poster
 * under the heading and rises with the page until the oven in it (at `ovenCentre`, 0..1 down the
 * frame) reaches the middle of the stage, then holds; during the dive it grows to a centred rect
 * that covers the stage.
 */
export function ovenFrame(slot: Rect, stage: { w: number; h: number }, scrolled: number, frame: number, ovenCentre = 0.5): Rect {
  const centreY = stage.h / 2 - ovenCentre * slot.h;
  const y = Math.max(slot.y - scrolled, Math.min(slot.y, centreY));
  const start = { x: slot.x, y, w: slot.w, h: slot.h };
  const aspect = slot.w / slot.h;
  const cw = Math.max(stage.w, stage.h * aspect);
  const ch = cw / aspect;
  const cover = { x: (stage.w - cw) / 2, y: (stage.h - ch) / 2, w: cw, h: ch };
  return {
    x: lerp(start.x, cover.x, frame),
    y: lerp(start.y, cover.y, frame),
    w: lerp(start.w, cover.w, frame),
    h: lerp(start.h, cover.h, frame),
  };
}

/**
 * An app for the tunnel's cards, drawn as the shelf's own card. `meta` is the already localised
 * meta row (usage when there is one, category, price), `bakedBy` the "Baked by ..." line and
 * `fresh` whether it carries the lemon Fresh badge. There are no ratings yet, so none is shown.
 */
export type HeroApp = {
  name: string;
  iconUrl: string | null;
  tagline: string;
  fresh?: boolean;
  meta?: string[];
  bakedBy?: string;
  /** The listing's own language: the card is laid out in its direction, as on the shelf. */
  dir?: 'ltr' | 'rtl';
};

export const MAX_TUNNEL_APPS = 12;
export const TUNNEL_SLOTS = 24;

/** Up to 12 distinct real apps for the tunnel, in the order given (fresh first, then popular). */
export function tunnelApps(apps: HeroApp[]): HeroApp[] {
  const seen = new Set<string>();
  const out: HeroApp[] = [];
  for (const a of apps) {
    const key = `${a.name}\u0000${a.iconUrl ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(a);
    if (out.length === MAX_TUNNEL_APPS) break;
  }
  return out;
}

/**
 * Which app each of the tunnel's card slots shows: the apps in turn, repeated to fill the slots, so
 * two neighbouring slots never show the same app (unless there is only one). Empty without apps.
 */
export function tunnelSlots(count: number, slots = TUNNEL_SLOTS): number[] {
  if (count <= 0) return [];
  return Array.from({ length: slots }, (_, i) => i % count);
}

/**
 * A tunnel card's canvas: the shelf card (AppCard) at 1.8x, 512 x 360 px: white, a 2 px latte
 * hairline, 29 px corners (16 css px), the 100 px icon top-start with the name and the lemon Fresh
 * badge beside it, the tagline in two lines, the meta row and "Baked by" at the foot.
 */
export const CARD = { w: 512, h: 360, radius: 29, border: 2, pad: 32, icon: 100, iconRadius: 22, textGap: 20, textWidth: 448 };

export type CardFont = 'name' | 'badge' | 'tagline' | 'meta' | 'baked';
export type CardText = { text: string; x: number; y: number };
export type CardLayout = {
  align: 'left' | 'right';
  icon: { x: number; y: number; size: number; radius: number };
  name: CardText;
  badge: { text: string; x: number; y: number; w: number; h: number } | null;
  tagline: CardText[];
  /** The meta row's parts in reading order, the last (the price) in chocolate. */
  meta: CardText[];
  baked: CardText | null;
};

/** Cuts `text` to fit `max` px with an ellipsis. */
function fit(text: string, max: number, measure: (s: string) => number) {
  if (measure(text) <= max) return text;
  const chars = [...text];
  while (chars.length && measure(chars.join('').trimEnd() + '…') > max) chars.pop();
  return chars.join('').trimEnd() + '…';
}

/**
 * Where a card's parts go, as AppCard lays them out: the icon at the start, the name beside it with
 * the Fresh badge under the name, the tagline wrapped below (two lines at most), the meta row and
 * the "Baked by" line at the foot. Right to left mirrors it. `measure` gives text widths in the
 * font drawn for each part. x is the text's start edge (left in LTR, right in RTL).
 */
export function cardLayout(
  app: HeroApp,
  dir: 'ltr' | 'rtl',
  measure: (font: CardFont, s: string) => number,
  freshLabel = 'Fresh',
): CardLayout {
  const { w, pad, icon, textGap, textWidth } = CARD;
  const rtl = dir === 'rtl';
  const at = (x: number) => (rtl ? w - x : x); // a distance from the start edge -> canvas x
  const nameStart = pad + icon + textGap;
  const nameMax = w - pad - nameStart;
  const lines: string[] = [];
  let line = '';
  const mt = (s: string) => measure('tagline', s);
  for (const word of app.tagline.trim().split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && mt(next) > textWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  if (lines.length > 2) shown[1] = fit(`${shown[1]} ${lines.slice(2).join(' ')}`, textWidth, mt);
  else if (shown.length) shown[shown.length - 1] = fit(shown[shown.length - 1], textWidth, mt);

  const badgeW = Math.ceil(measure('badge', freshLabel)) + 24;
  const meta: CardText[] = [];
  let x = pad;
  for (const part of app.meta ?? []) {
    const pw = measure('meta', part);
    if (x + pw > w - pad) break;
    meta.push({ text: part, x: at(x), y: 284 });
    x += pw + 20;
  }
  const name = fit(app.name.trim(), nameMax, (s) => measure('name', s));
  return {
    align: rtl ? 'right' : 'left',
    icon: { x: rtl ? w - pad - icon : pad, y: pad, size: icon, radius: CARD.iconRadius },
    name: { text: name, x: at(nameStart), y: app.fresh ? pad + 40 : pad + 62 },
    badge: app.fresh ? { text: freshLabel, x: rtl ? w - nameStart - badgeW : nameStart, y: pad + 56, w: badgeW, h: 34 } : null,
    tagline: shown.map((text, i) => ({ text, x: at(pad), y: 196 + i * 36 })),
    meta,
    baked: app.bakedBy ? { text: fit(app.bakedBy, w - pad * 2, (s) => measure('baked', s)), x: at(pad), y: 326 } : null,
  };
}

/** The letter for an app without an icon, as AppIcon draws it. */
export const iconLetter = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '';

export type HeroModeEnv = {
  reducedMotion: boolean;
  saveData: boolean;
  webgl: boolean;
  /** navigator.hardwareConcurrency (undefined where the browser hides it). */
  cores: number | undefined;
  /** navigator.deviceMemory in GB (Chromium only; undefined elsewhere, e.g. Safari). */
  memory: number | undefined;
};

/**
 * 3D scene or the still poster. The poster is only for reduced motion, data saving, no WebGL, or a
 * genuinely weak device: fewer than 4 cores, or under 4 GB of memory. Capable phones get the full
 * scene (with fewer shader octaves and a lower pixel ratio, scene.ts). Unknown values count as
 * capable, so Safari (which reports neither memory nor, sometimes, cores) gets the scene.
 */
export function decideHeroMode(env: HeroModeEnv): 'scene' | 'poster' {
  if (env.reducedMotion || env.saveData || !env.webgl) return 'poster';
  if (env.cores !== undefined && env.cores < 4) return 'poster';
  if (env.memory !== undefined && env.memory < 4) return 'poster';
  return 'scene';
}

/** Quality for the device: phones (coarse pointer) draw fewer fbm octaves at a lower pixel ratio. */
export function sceneQuality(coarsePointer: boolean) {
  return coarsePointer ? { octaves: 3, maxDpr: 1.25 } : { octaves: 5, maxDpr: 2 };
}
