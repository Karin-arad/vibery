/**
 * Pure maths for the oven hero, shared by the React component and the Three.js scene (and unit
 * tested). Progress `p` runs 0..1 over the hero's scroll range (the sticky 250vh section).
 *
 *   0.00-0.25  the heading scrolls away, the door opens, the fire rises
 *   0.25-0.45  camera dives through the open door into the cavity
 *   0.45-0.72  tunnel of app tiles streams past
 *   0.64-0.74  exit fades to the meringue ground, then the shelf rises over it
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
  /** Fade to the meringue ground. */
  exit: number;
  /** Opacity of the HTML heading over the scene. */
  text: number;
  /** How far the poster frame has grown from the poster on the page to cover the stage. */
  frame: number;
};

export function heroPhases(p: number): HeroPhases {
  return {
    door: easeInOut(seg(p, 0.015, 0.22)),
    flame: smooth(seg(p, 0.06, 0.25)),
    dive: easeInOut(seg(p, 0.25, 0.45)),
    tunnel: seg(p, 0.45, 0.72),
    exit: smooth(seg(p, 0.64, 0.74)),
    text: 1 - smooth(seg(p, 0.01, 0.1)),
    frame: easeInOut(seg(p, 0.24, 0.44)),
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

export type HeroApp = { name: string; iconUrl: string | null };
export type TunnelTile = { kind: 'icon'; url: string; name: string } | { kind: 'letter'; name: string } | { kind: 'brand'; color: string };

/** Brand tiles for an empty store: DESIGN.md colours only. */
export const BRAND_TILES = ['#6D3FC4', '#F5E663', '#F9D7DF', '#E8DCCB', '#EDE6FA', '#5A31A8'];
export const MAX_TILES = 12;
const MIN_TILES = 4;

/** Tiles for the tunnel: up to 12 real apps, repeated to at least 4; brand tiles when there are none. */
export function tunnelTiles(apps: HeroApp[]): TunnelTile[] {
  const seen = new Set<string>();
  const real: TunnelTile[] = [];
  for (const a of apps) {
    const key = a.iconUrl ?? `name:${a.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    real.push(a.iconUrl ? { kind: 'icon', url: a.iconUrl, name: a.name } : { kind: 'letter', name: a.name });
    if (real.length === MAX_TILES) break;
  }
  if (real.length === 0) return BRAND_TILES.map((color) => ({ kind: 'brand', color }));
  const out = [...real];
  while (out.length < MIN_TILES) out.push(real[out.length % real.length]);
  return out;
}

export type HeroModeEnv = {
  reducedMotion: boolean;
  saveData: boolean;
  webgl: boolean;
  cores: number | undefined;
  coarsePointer: boolean;
};

/** 3D scene or the still poster (reduced motion, data saving, no WebGL, or a weak touch device). */
export function decideHeroMode(env: HeroModeEnv): 'scene' | 'poster' {
  if (env.reducedMotion || env.saveData || !env.webgl) return 'poster';
  if (env.coarsePointer && (env.cores ?? 0) <= 4) return 'poster';
  return 'scene';
}
