'use client';

import { useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react';
import { OVEN } from './oven.generated';
import { heroPhases, scrollProgress, tunnelTiles, type HeroApp, type Rect } from './timeline';
import { markHeroSceneFailed, useHeroMode } from './useHeroMode';
import type { OvenScene } from './scene';

const POSTER_OPEN = { src: '/hero/oven-poster.webp', srcSet: '/hero/oven-poster.webp 1x, /hero/oven-poster@2x.webp 2x' };
const POSTER_CLOSED = { src: '/hero/oven-closed.webp', srcSet: '/hero/oven-closed.webp 1x, /hero/oven-closed@2x.webp 2x' };

const skipPill =
  'pointer-events-auto inline-flex min-h-11 items-center gap-2 rounded-pill border border-latte bg-sugar px-5 text-[15px] font-semibold text-chocolate no-underline hover:bg-plum-tint hover:text-chocolate';
const skipInline = 'inline-flex min-h-11 items-center text-[15px] font-semibold';

// The poster frame, and where the oven sits in it, for the CSS that sizes the poster (globals.css).
const posterVars = {
  '--poster-aspect': OVEN.poster.width / OVEN.poster.height,
  '--poster-fill': OVEN.poster.fill,
  '--oven-w': OVEN.oven.w,
} as CSSProperties;

/**
 * The signature oven hero (DESIGN.md › Oven Hero). The first screen is the name and tagline
 * (server-rendered HTML passed as children) over a big centred oven; the rest of the intro follows
 * the hero on the page. The 3D scene is decorative (`aria-hidden`) and loads after first paint.
 * Without the scene (reduced motion, data saving, no WebGL, weak touch device) the same centred
 * composition shows a still of the open oven, and the intro and shelf follow directly.
 */
export function OvenHero({
  children,
  apps,
  skipLabel,
  shelfId,
}: {
  children: ReactNode;
  apps: HeroApp[];
  skipLabel: string;
  shelfId: string;
}) {
  const mode = useHeroMode();
  const scene = mode !== 'poster';
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const posterRef = useRef<HTMLImageElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const exitRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const tiles = useMemo(() => tunnelTiles(apps), [apps]);

  useEffect(() => {
    if (mode !== 'scene') return;
    const section = sectionRef.current!;
    const stage = stageRef.current!;
    const canvas = canvasRef.current!;
    const text = textRef.current;
    const poster = posterRef.current!;
    let instance: OvenScene | null = null;
    let cancelled = false;
    let visible = true;
    let isReady = false;

    const measure = () => {
      const sr = section.getBoundingClientRect();
      const st = stage.getBoundingClientRect();
      const sl = poster.getBoundingClientRect();
      const stageTop = parseFloat(getComputedStyle(stage).top) || 0;
      const scrolled = Math.max(0, stageTop - sr.top);
      const progress = scrollProgress(scrolled, sr.height, st.height);
      // The poster's frame on the stage before any scrolling (scroll-invariant: both rects move together).
      const rect: Rect = { x: sl.left - st.left, y: sl.top - sr.top, w: sl.width, h: sl.height };
      return { progress, scrolled: Math.min(scrolled, sr.height - st.height), slot: rect, stage: { w: st.width, h: st.height } };
    };

    const apply = () => {
      const m = measure();
      const ph = heroPhases(m.progress);
      if (text) {
        text.style.opacity = String(ph.text);
        text.style.pointerEvents = ph.text < 0.05 ? 'none' : '';
      }
      if (exitRef.current) exitRef.current.style.opacity = String(ph.exit);
      // The Cycles still stays on top until the visitor scrolls; then the live scene takes over.
      const showPoster = !isReady || m.progress < 0.004;
      poster.style.opacity = showPoster ? '1' : '0';
      // The canvas appears at once under the fading poster, and hides only once the poster is back.
      canvas.style.transition = showPoster ? 'opacity 0s linear 200ms' : 'none';
      canvas.style.opacity = showPoster ? '0' : '1';
      instance?.update(m);
    };

    let frame = 0;
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(() => ((frame = 0), apply()));
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    const ro = new ResizeObserver(onScroll);
    ro.observe(stage);
    apply();

    const setActive = () => instance?.setActive(visible && !document.hidden);
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      setActive();
    });
    io.observe(section);
    document.addEventListener('visibilitychange', setActive);

    // Load Three.js and the model only after the page has painted and settled.
    const start = () => {
      if (cancelled) return;
      import('./scene')
        .then(({ createOvenScene }) =>
          createOvenScene({
            canvas,
            tiles,
            coarsePointer: matchMedia('(pointer: coarse)').matches,
            onReady: () => {
              isReady = true;
              setReady(true);
              apply();
            },
            onFail: () => markHeroSceneFailed(),
          }),
        )
        .then((s) => {
          if (cancelled) return s.dispose();
          instance = s;
          setActive();
          apply();
        })
        .catch(() => markHeroSceneFailed());
    };
    const hasIdle = typeof window.requestIdleCallback === 'function';
    const idle = (cb: () => void) => (hasIdle ? window.requestIdleCallback(cb, { timeout: 1500 }) : window.setTimeout(cb, 300));
    let idleId = 0;
    const onLoad = () => (idleId = idle(start) as number);
    if (document.readyState === 'complete') onLoad();
    else window.addEventListener('load', onLoad, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      window.removeEventListener('load', onLoad);
      document.removeEventListener('visibilitychange', setActive);
      if (hasIdle) window.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
      if (frame) cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      instance?.dispose();
      instance = null;
      if (text) text.style.opacity = text.style.pointerEvents = '';
      poster.style.opacity = '';
    };
  }, [mode, tiles]);

  const skip = (e: MouseEvent<HTMLAnchorElement>) => {
    const target = document.getElementById(shelfId);
    if (!target) return;
    e.preventDefault();
    target.scrollIntoView({ behavior: 'instant', block: 'start' });
    target.focus({ preventScroll: true });
    history.replaceState(null, '', `#${shelfId}`);
  };

  const poster = mode === 'poster' ? POSTER_OPEN : POSTER_CLOSED;

  return (
    <section
      ref={sectionRef}
      data-hero-mode={mode}
      data-hero-ready={ready ? '' : undefined}
      className={`oven-hero relative ${scene ? 'oven-hero--scene' : ''}`}
    >
      {scene && (
        <div aria-hidden="true" className="oven-hero__layer pointer-events-none absolute inset-0">
          <div ref={stageRef} className="oven-hero__stage sticky overflow-hidden">
            {mode === 'scene' && (
              <canvas ref={canvasRef} className="block size-full opacity-0" />
            )}
            <div ref={exitRef} className="absolute inset-0 bg-meringue opacity-0" />
          </div>
        </div>
      )}

      <div className="oven-hero__first relative flex flex-col">
        <div ref={textRef} className="shell relative z-[1] flex flex-col items-center gap-2 pt-6 text-center md:gap-3 md:pt-8">
          {children}
          <a href={`#${shelfId}`} onClick={skip} className={`${skipInline} ${scene ? 'oven-hero__skip-inline' : ''}`}>
            {skipLabel}
          </a>
        </div>
        <div className="oven-hero__slot relative min-h-0 flex-1" style={posterVars}>
          <picture>
            <source media="(prefers-reduced-motion: reduce)" type="image/webp" srcSet={POSTER_OPEN.srcSet} />
            {/* Decorative: the h1 and tagline above carry the meaning. */}
            <img
              ref={posterRef}
              src={poster.src}
              srcSet={poster.srcSet}
              alt=""
              width={OVEN.poster.width}
              height={OVEN.poster.height}
              fetchPriority="high"
              decoding="async"
              className="oven-hero__poster absolute transition-opacity duration-200"
            />
          </picture>
        </div>
      </div>

      {scene && (
        <div className="oven-hero__skip-layer pointer-events-none absolute inset-0 z-10">
          <div className="oven-hero__skip shell sticky flex">
            <a href={`#${shelfId}`} onClick={skip} className={skipPill}>
              {skipLabel}
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M12 5v14M19 12l-7 7-7-7" />
              </svg>
            </a>
          </div>
        </div>
      )}
    </section>
  );
}
