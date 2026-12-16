'use client';

import { useSyncExternalStore } from 'react';
import { decideHeroMode } from './timeline';

export type HeroMode = 'pending' | 'scene' | 'poster';

let webglSupport: boolean | undefined;
function hasWebGL() {
  if (webglSupport === undefined) {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      webglSupport = !!gl;
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      webglSupport = false;
    }
  }
  return webglSupport;
}

// A scene that failed at runtime (context lost, asset failed) stays on the poster for this page view.
let failed = false;
const listeners = new Set<() => void>();
export function markHeroSceneFailed() {
  failed = true;
  listeners.forEach((l) => l());
}

const reducedQuery = '(prefers-reduced-motion: reduce)';
const coarseQuery = '(pointer: coarse)';

function snapshot(): HeroMode {
  if (failed) return 'poster';
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return decideHeroMode({
    reducedMotion: matchMedia(reducedQuery).matches,
    saveData: !!connection?.saveData,
    webgl: hasWebGL(),
    cores: navigator.hardwareConcurrency,
    coarsePointer: matchMedia(coarseQuery).matches,
  });
}

function subscribe(onChange: () => void) {
  const mqs = [matchMedia(reducedQuery), matchMedia(coarseQuery)];
  mqs.forEach((m) => m.addEventListener('change', onChange));
  listeners.add(onChange);
  return () => {
    mqs.forEach((m) => m.removeEventListener('change', onChange));
    listeners.delete(onChange);
  };
}

/**
 * 'scene' for the 3D oven, 'poster' for the still (reduced motion, data saving, no WebGL, a weak
 * touch device, or a scene that failed). 'pending' on the server and during hydration.
 */
export function useHeroMode(): HeroMode {
  return useSyncExternalStore(subscribe, snapshot, () => 'pending');
}
