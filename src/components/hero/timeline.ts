/**
 * Pure maths for the oven hero, shared by the React component and the Three.js scene (and unit
 * tested). Progress `p` runs 0..1 over the hero's scroll range (the sticky 250vh section).
 *
 *   0.00-0.25  the heading scrolls away, the door opens, the fire rises
 *   0.25-0.45  camera dives through the open door into the cavity
 *   0.45-0.74  flight down the fire tunnel past spiralling app cards (the spike's tunnel)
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
  /** Opacity of the tunnel caption ("Fresh apps, baked by people like you"). */
  caption: number;
  /** How far the poster frame has grown from the poster on the page to cover the stage. */
  frame: number;
};

export function heroPhases(p: number): HeroPhases {
  return {
    door: easeInOut(seg(p, 0.015, 0.22)),
    flame: smooth(seg(p, 0.06, 0.25)),
    dive: easeInOut(seg(p, 0.25, 0.45)),
    tunnel: seg(p, 0.45, 0.74),
    exit: smooth(seg(p, 0.64, 0.74)),
    text: 1 - smooth(seg(p, 0.01, 0.1)),
    // In early in the flight, out before the meringue fade would wash it out.
    caption: smooth(seg(p, 0.47, 0.52)) * (1 - smooth(seg(p, 0.61, 0.66))),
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

/**
 * An app for the tunnel's cards. `usage` is the already localised bottom line ("10+ uses"), or null
 * when the app has too few opens to show one. There are no ratings yet, so none is ever shown.
 */
export type HeroApp = { name: string; iconUrl: string | null; tagline: string; usage: string | null };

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

/** A card's canvas (the spike's cardTex): 512 x 320 px, white with 36 px corners. */
export const CARD = { w: 512, h: 320, inset: 8, radius: 36, pad: 36, icon: 96, iconRadius: 22, textGap: 24, textWidth: 430 };

export type CardText = { text: string; x: number; y: number };
export type CardLayout = {
  align: 'left' | 'right';
  icon: { x: number; y: number; size: number; radius: number };
  name: CardText;
  tagline: CardText[];
  usage: CardText | null;
};

/** Cuts `text` to fit `max` px with an ellipsis. */
function fit(text: string, max: number, measure: (s: string) => number) {
  if (measure(text) <= max) return text;
  const chars = [...text];
  while (chars.length && measure(chars.join('').trimEnd() + '…') > max) chars.pop();
  return chars.join('').trimEnd() + '…';
}

/**
 * Where a card's parts go, as in the spike: the icon square top-left, the name beside it, the
 * tagline wrapped below (two lines at most), and the usage line at the foot. Right to left mirrors
 * it: icon top-right, text aligned right. `measure*` give text widths in the fonts drawn with.
 */
export function cardLayout(
  app: HeroApp,
  dir: 'ltr' | 'rtl',
  measureName: (s: string) => number,
  measureTagline: (s: string) => number,
): CardLayout {
  const { w, pad, icon, textGap, textWidth } = CARD;
  const rtl = dir === 'rtl';
  const start = rtl ? w - pad : pad; // text edge for the tagline and usage line
  const nameEdge = rtl ? w - pad - icon - textGap : pad + icon + textGap;
  const nameMax = w - pad * 2 - icon - textGap;
  const lines: string[] = [];
  let line = '';
  for (const word of app.tagline.trim().split(/\s+/).filter(Boolean)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measureTagline(next) > textWidth) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  if (line) lines.push(line);
  const shown = lines.slice(0, 2);
  if (lines.length > 2) shown[1] = fit(`${shown[1]} ${lines.slice(2).join(' ')}`, textWidth, measureTagline);
  else if (shown.length) shown[shown.length - 1] = fit(shown[shown.length - 1], textWidth, measureTagline);
  return {
    align: rtl ? 'right' : 'left',
    icon: { x: rtl ? w - pad - icon : pad, y: pad, size: icon, radius: CARD.iconRadius },
    name: { text: fit(app.name.trim(), nameMax, measureName), x: nameEdge, y: 82 },
    tagline: shown.map((text, i) => ({ text, x: start, y: 190 + i * 36 })),
    usage: app.usage ? { text: app.usage, x: start, y: 284 } : null,
  };
}

/** The letter for an app without an icon, as AppIcon draws it. */
export const iconLetter = (name: string) => [...name.trim()][0]?.toUpperCase() ?? '';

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
