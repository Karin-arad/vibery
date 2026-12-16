// Responsive posters for the oven hero: AVIF and WebP at phone and desktop widths, from the Blender
// masters in assets-src/oven/renders (written by build_oven.py). Run: node assets-src/oven/posters.mjs
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', '..', 'public', 'hero');
export const WIDTHS = [720, 1080, 1440, 2160];

for (const name of ['oven-poster', 'oven-closed']) {
  const master = path.join(here, 'renders', `${name}@2x.webp`);
  for (const w of WIDTHS) {
    const img = () => sharp(master).resize({ width: w });
    const a = await img().avif({ quality: 58, effort: 6 }).toFile(path.join(out, `${name}-${w}.avif`));
    const b = await img().webp({ quality: 82, effort: 6, alphaQuality: 90 }).toFile(path.join(out, `${name}-${w}.webp`));
    console.log(`${name}-${w}`, a.size, b.size);
  }
}
