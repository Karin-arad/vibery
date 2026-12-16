/**
 * The oven hero's Three.js scene. Loaded with a dynamic import (home page only, after first paint).
 *
 * The Blender asset (public/hero/oven.glb, built by assets-src/oven/build_oven.py) brings the oven,
 * its door on the bottom hinge and the PosterCamera the posters were rendered from. The build also
 * writes oven.generated.ts: the poster frame, the cavity and the flame layout, so the live fire and
 * the poster's fire stand in the same places. Everything that moves is driven by one number, the
 * scroll progress, so scrolling back reverses the door, fire and camera exactly.
 *
 * Both renderers use the same tone curve (Blender's Khronos PBR Neutral view, three.js
 * NeutralToneMapping), so the canvas takes over from the closed poster without a colour shift.
 */
import {
  AdditiveBlending,
  BackSide,
  CircleGeometry,
  CylinderGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Fog,
  Group,
  HemisphereLight,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Quaternion,
  Scene,
  ShaderMaterial,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  WebGLRenderer,
  type Camera,
} from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { OVEN } from './oven.generated';
import { CARD, cardLayout, clamp, easeInOut, heroPhases, iconLetter, lerp, ovenFrame, sceneQuality, seg, smooth, tunnelSlots, type CardFont, type HeroApp, type Rect } from './timeline';

const C = {
  chocolate: '#2A1712',
  cocoa: '#6B4A45',
  plum: '#6D3FC4',
  lemon: '#F5E663',
  macaron: '#F9D7DF',
  meringue: '#FAF5EC',
  latte: '#E8DCCB',
  sugar: '#FFFFFF',
  ember: '#F5A04A', // the fire's warm light (a light colour, never a surface)
};

// Geometry contract with build_oven.py (glTF axes: Y up, +Z towards the viewer).
const CAVITY_Y = OVEN.cavity.y; // centre height of the cavity opening
const BACK_Z = OVEN.cavity.back;
const OVEN_CENTRE = OVEN.oven.y + OVEN.oven.h / 2; // the oven's centre in the poster frame (0..1, top down)

// The tunnel, copied from the spike at the oven's 0.4 scale: an open cylinder walled with flowing
// fire in the oven's own colours, shelf cards spiralling round its axis on the golden angle, a
// glowing exit disc at the end. Its mouth is inside the cavity, just behind the open door, so the
// cavity's lining dissolves into its fire walls as the camera flies in.
const S = 0.4;
const T = {
  radius: 1.5 * S,
  length: 34 * S,
  start: OVEN.cavity.front - 0.04,
  cardW: 0.8 * S,
  cardH: (0.8 * S * CARD.h) / CARD.w,
  first: 1.5 * S, // first card, behind the mouth
  step: 1.25 * S, // card spacing down the axis
  ring: 0.72, // cards sit at 72% of the radius
};
const TUNNEL_END = T.start - T.length;
const FLIGHT_END = TUNNEL_END + 5 * S; // the camera stops short of the exit disc, as in the spike
const TUNNEL_DARK = '#2A1712'; // chocolate: the gaps between the flames, and the far dark

export type OvenSceneOptions = {
  canvas: HTMLCanvasElement;
  /** Up to 12 distinct real apps for the tunnel's cards (tunnelApps). */
  apps: HeroApp[];
  /** Card layout for apps without their own direction: right to left in Hebrew. */
  dir?: 'ltr' | 'rtl';
  /** The Fresh badge's label ("טרי"). */
  freshLabel?: string;
  /** Called once the first frame matching the poster is on the canvas. */
  onReady: () => void;
  /** WebGL context lost or failed to start: the component falls back to the poster. */
  onFail: () => void;
  /** Font stacks for the card text and the letter tiles (CSS font-family values). */
  fonts?: { text: string; heading: string };
  coarsePointer?: boolean;
  /** Called each time an app's real icon is drawn onto its card. */
  onIcon?: () => void;
};

export type OvenScene = {
  /** Scroll state: progress 0..1, pixels scrolled into the section, and the poster's frame on the stage. */
  update(state: { progress: number; scrolled: number; slot: Rect; stage: { w: number; h: number } }): void;
  setActive(active: boolean): void;
  dispose(): void;
};

// ------------------------------------------------------------------ shaders

const noise = (octaves = 5) => /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < ${octaves}; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

/**
 * One tall tongue of fire (the spike's flameFS): fbm licks shaped into a flame, tinted plum -> pink
 * -> lemon -> cream by heat, added over the cavity. The poster's Cycles flames use the same formula.
 */
function flameMaterial(seed: number) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
    uniforms: { uTime: { value: OVEN.flameTime }, uAmt: { value: 0 }, uSeed: { value: seed }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying float vNear;
      void main(){
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNear = smoothstep(0.06, 0.5, -mv.z); // soften as the camera flies through
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uAmt, uSeed, uFade;
      varying vec2 vUv; varying float vNear;
      ${noise()}
      void main(){
        vec2 uv = vUv;
        float t = uTime * 1.6 + uSeed * 10.0;
        float q = fbm(vec2(uv.x * 3.0 + uSeed, uv.y * 2.5 - t));
        float shape = pow(max(1.0 - abs(uv.x - 0.5) * 2.0, 0.0), 0.8);
        float f = shape * (1.0 - uv.y) * 1.6 + (q - 0.5) * 1.1 - uv.y * 0.35;
        f *= uAmt;
        float a = smoothstep(0.25, 0.75, f) * smoothstep(0.0, 0.08, uv.y) * mix(0.15, 1.0, vNear) * uFade;
        vec3 plum = vec3(0.427, 0.247, 0.769), pink = vec3(0.976, 0.62, 0.78), lemon = vec3(0.96, 0.9, 0.39), cream = vec3(1.0, 0.973, 0.91);
        vec3 c = mix(plum, pink, smoothstep(0.3, 0.6, f));
        c = mix(c, lemon, smoothstep(0.6, 0.85, f));
        c = mix(c, cream, smoothstep(0.9, 1.1, f));
        gl_FragColor = vec4(c * 1.05, a); // additive: src * alpha + dst
      }`,
  });
}

/** The floor under the oven: the baked closed and open floors (ellipse, shadow, spill), crossfaded. */
function floorMaterial(closed: Texture, open: Texture) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uClosed: { value: closed }, uOpen: { value: open }, uMix: { value: 0 }, uFade: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uClosed, uOpen; uniform float uMix, uFade; varying vec2 vUv;
      void main(){
        vec4 c = mix(texture2D(uClosed, vUv), texture2D(uOpen, vUv), uMix);
        gl_FragColor = vec4(c.rgb, c.a * uFade);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/**
 * The tunnel wall (the spike's): flowing fbm fire on the inside of the cylinder, mirrored round the
 * circumference and streaming down the length, in the oven's own fire: chocolate in the gaps, then
 * ember orange, the flames' pink, blush and lemon highlights, with plum only as a thin accent at
 * the flame edges. `uReveal` fades it in as the cavity dissolves; `uExit` warms it near the exit.
 * Phones get fewer octaves.
 */
function wallMaterial(octaves: number) {
  return new ShaderMaterial({
    side: BackSide,
    toneMapped: false,
    transparent: true,
    uniforms: { uTime: { value: 0 }, uExit: { value: 0 }, uReveal: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uExit, uReveal; varying vec2 vUv;
      ${noise(octaves)}
      void main(){
        vec2 p = vec2(abs(vUv.x - 0.5) * 16.0, vUv.y * 40.0 + uTime * 3.0);
        float f = fbm(p + fbm(p * 0.7));
        vec3 choc = vec3(0.165, 0.09, 0.071), plum = vec3(0.427, 0.247, 0.769);
        vec3 emberDeep = vec3(0.62, 0.18, 0.07), ember = vec3(0.96, 0.45, 0.13);
        vec3 pink = vec3(0.976, 0.53, 0.66), blush = vec3(0.976, 0.843, 0.875), lemon = vec3(0.96, 0.902, 0.388);
        vec3 c = mix(choc, emberDeep, smoothstep(0.33, 0.43, f));
        // A thin plum seam where the dark turns to flame.
        c = mix(c, plum, 0.3 * smoothstep(0.37, 0.41, f) * (1.0 - smoothstep(0.41, 0.45, f)));
        c = mix(c, ember, smoothstep(0.43, 0.52, f));
        c = mix(c, pink, smoothstep(0.54, 0.6, f));
        c = mix(c, blush, smoothstep(0.6, 0.66, f));
        c = mix(c, lemon, smoothstep(0.64, 0.74, f));
        c = mix(c, mix(ember, lemon, f), uExit * 0.25);
        // Written as display colours, like the flames (and the spike): no tone map, no conversion.
        gl_FragColor = vec4(c, uReveal);
      }`,
  });
}

// ------------------------------------------------------------------ helpers

/**
 * One shelf card on a canvas, as AppCard draws it: white, latte hairline, 16 px corners, the app's
 * real icon, name, the lemon Fresh badge where it applies, tagline, meta row and "Baked by". It is
 * drawn at once with the letter tile and drawn again when the icon has loaded.
 */
function appCard(app: HeroApp, dir: 'ltr' | 'rtl', fonts: { text: string; heading: string }, freshLabel: string, onIcon: () => void) {
  const canvas = document.createElement('canvas');
  canvas.width = CARD.w;
  canvas.height = CARD.h;
  const g = canvas.getContext('2d')!;
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  const font: Record<CardFont, string> = {
    name: `600 38px ${fonts.heading}`,
    badge: `600 22px ${fonts.text}`,
    tagline: `400 26px ${fonts.text}`,
    meta: `400 23px ${fonts.text}`,
    baked: `400 23px ${fonts.text}`,
  };
  const measure = (f: CardFont, s: string) => ((g.font = font[f]), g.measureText(s).width);
  const layout = cardLayout(app, dir, measure, freshLabel);
  let image: HTMLImageElement | null = null;

  const draw = () => {
    g.clearRect(0, 0, CARD.w, CARD.h);
    g.direction = dir;
    g.textBaseline = 'alphabetic';
    const b = CARD.border;
    g.fillStyle = C.latte;
    g.beginPath();
    g.roundRect(0, 0, CARD.w, CARD.h, CARD.radius);
    g.fill();
    g.fillStyle = C.sugar;
    g.beginPath();
    g.roundRect(b, b, CARD.w - b * 2, CARD.h - b * 2, CARD.radius - b);
    g.fill();
    const { x, y, size, radius } = layout.icon;
    g.save();
    g.beginPath();
    g.roundRect(x, y, size, size, radius);
    g.clip();
    if (image) {
      // Cover-fit into the rounded square, on white for icons with transparency.
      const s = Math.max(size / image.naturalWidth, size / image.naturalHeight);
      const w = image.naturalWidth * s;
      const h = image.naturalHeight * s;
      g.fillStyle = C.sugar;
      g.fillRect(x, y, size, size);
      g.drawImage(image, x + (size - w) / 2, y + (size - h) / 2, w, h);
    } else {
      // The letter tile, as AppIcon draws it for apps without an icon.
      g.fillStyle = '#EDE6FA';
      g.fillRect(x, y, size, size);
      g.fillStyle = C.chocolate;
      g.font = `800 52px ${fonts.heading}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(iconLetter(app.name), x + size / 2, y + size / 2 + 3);
      g.textBaseline = 'alphabetic';
    }
    g.restore();
    // A hairline latte edge round the icon, as in the store.
    g.strokeStyle = C.latte;
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(x + 1, y + 1, size - 2, size - 2, radius);
    g.stroke();
    g.textAlign = layout.align;
    g.fillStyle = C.chocolate;
    g.font = font.name;
    g.fillText(layout.name.text, layout.name.x, layout.name.y);
    if (layout.badge) {
      const bd = layout.badge;
      g.fillStyle = C.lemon;
      g.beginPath();
      g.roundRect(bd.x, bd.y, bd.w, bd.h, bd.h / 2);
      g.fill();
      g.fillStyle = C.chocolate;
      g.font = font.badge;
      g.textAlign = 'center';
      g.fillText(bd.text, bd.x + bd.w / 2, bd.y + bd.h / 2 + 8);
      g.textAlign = layout.align;
    }
    g.fillStyle = C.cocoa;
    g.font = font.tagline;
    for (const l of layout.tagline) g.fillText(l.text, l.x, l.y);
    g.font = font.meta;
    layout.meta.forEach((m, i) => {
      // The price (last) is in chocolate and semibold, as on the shelf.
      const last = i === layout.meta.length - 1 && layout.meta.length > 1;
      g.fillStyle = last ? C.chocolate : C.cocoa;
      g.font = last ? `600 23px ${fonts.text}` : font.meta;
      g.fillText(m.text, m.x, m.y);
    });
    if (layout.baked) {
      g.fillStyle = C.cocoa;
      g.font = font.baked;
      g.fillText(layout.baked.text, layout.baked.x, layout.baked.y);
    }
    tex.needsUpdate = true;
  };
  draw();

  let cancelled = false;
  if (app.iconUrl) {
    const img = new Image();
    img.crossOrigin = 'anonymous'; // Supabase storage serves CORS headers; required for WebGL textures
    img.decoding = 'async';
    img.onload = () => {
      if (cancelled || !img.naturalWidth) return;
      image = img;
      draw();
      onIcon();
    };
    img.src = app.iconUrl;
  }
  return {
    tex,
    dispose() {
      cancelled = true;
      tex.dispose();
    },
  };
}

/** The glowing exit disc: white-hot through meringue and lemon to a fading ember rim. */
function exitTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  gr.addColorStop(0, C.sugar);
  gr.addColorStop(0.45, C.meringue);
  gr.addColorStop(0.7, 'rgba(245,230,99,.85)');
  gr.addColorStop(0.88, 'rgba(245,115,33,.45)');
  gr.addColorStop(1, 'rgba(245,115,33,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}
/** A small deterministic random for the cards' spin, so every visit (and screenshot) is the same. */
const rand = (i: number) => {
  const x = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
};

/** A dark studio for reflections: the same softboxes as the Blender scene, nothing else. */
function studioEnvironment(renderer: WebGLRenderer) {
  const env = new Scene();
  env.background = new Color('#1C0F0B');
  const box = (w: number, h: number, color: string, intensity: number, pos: [number, number, number]) => {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(color).multiplyScalar(intensity), side: DoubleSide }));
    m.position.set(...pos);
    m.lookAt(0, 0.4, 0);
    env.add(m);
  };
  box(2.4, 1.2, '#FFF4E6', 3.2, [-1.1, 3.1, 1.9]); // key
  box(0.35, 2.2, '#FFF4E6', 3.5, [-1.25, 1.0, 3.0]); // strip left
  box(0.35, 2.2, C.meringue, 1.0, [1.35, 1.0, 2.9]); // strip right
  box(1.6, 1.6, C.macaron, 1.2, [0.9, 2.3, -1.9]); // rim
  box(8, 8, C.cocoa, 1.5, [0, -0.4, 1.5]); // the floor in front, seen in the enamel
  const pmrem = new PMREMGenerator(renderer);
  const rt = pmrem.fromScene(env, 0.02);
  env.traverse((o) => {
    if (o instanceof Mesh) {
      o.geometry.dispose();
      (o.material as Material).dispose();
    }
  });
  pmrem.dispose();
  return rt;
}


// ------------------------------------------------------------------ the scene

export async function createOvenScene(opts: OvenSceneOptions): Promise<OvenScene> {
  const { canvas } = opts;
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    opts.onFail();
    return { update() {}, setActive() {}, dispose() {} };
  }
  const quality = sceneQuality(!!opts.coarsePointer);
  const maxDpr = quality.maxDpr;
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NeutralToneMapping; // the posters use Blender's Khronos PBR Neutral view
  renderer.toneMappingExposure = 1;
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const envRT = studioEnvironment(renderer);
  scene.environment = envRT.texture;

  // Lights matched to the Blender studio (Blender (x, y, z) -> three (x, z, -y)).
  const key = new DirectionalLight('#FFF4E6', 3.6);
  key.position.set(-1.1, 3.1, 1.9);
  const fill = new DirectionalLight(C.meringue, 0.55);
  fill.position.set(2.4, 1.8, 2.2);
  const rim = new DirectionalLight(C.macaron, 1.1);
  rim.position.set(0.9, 2.3, -1.9);
  // Cycles also lights the front with bounce from the floor and the room; a soft frontal fill stands in.
  const front = new DirectionalLight('#FFF4E6', 1.1);
  front.position.set(0, 0.6, 4);
  scene.add(key, fill, rim, front, new HemisphereLight(C.meringue, C.cocoa, 0.3));
  // The fire's light on the open door (the cavity has its own copies below).
  const ember = new PointLight(C.ember, 0, 2.2, 2);
  ember.position.set(0, 0.2, 0.02);
  scene.add(ember);

  // ---- oven
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  let gltf;
  try {
    gltf = await loader.loadAsync('/hero/oven.glb');
  } catch {
    renderer.dispose();
    envRT.dispose();
    opts.onFail();
    return { update() {}, setActive() {}, dispose() {} };
  }
  const oven = gltf.scene;
  scene.add(oven);
  const door = oven.getObjectByName('OvenDoor')!;
  const back = oven.getObjectByName('CavityBack') as Mesh;
  const glass = oven.getObjectByName('DoorGlass') as Mesh;
  const posterCam = gltf.cameras[0] as PerspectiveCamera;

  oven.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = o.material as MeshStandardMaterial;
    if (m.name === 'Enamel') {
      m.envMapIntensity = 3;
      // Cycles' bounce light leaves the enamel a touch less saturated than direct light alone; this
      // keeps the canvas on the poster's chocolate when it takes over.
      m.color.set('#2E1D18');
    }
    if (m.name === 'Trim' || m.name === 'Knob') m.envMapIntensity = 1.1;
    if (m.name === 'Handle') m.color.multiplyScalar(0.85); // the frontal fill would push the lemon past the poster's
    if (m.name === 'Rack') m.envMapIntensity = 0.12;
    if (m.name === 'EnamelInner' || m.name === 'DoorInner') m.envMapIntensity = 0.25;
  });
  glass.material = new MeshPhysicalMaterial({
    color: '#9C7FC6',
    emissive: C.plum,
    emissiveIntensity: 0.08,
    roughness: 0.08,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    envMapIntensity: 1.2,
  });
  glass.renderOrder = 2;
  const backMat = (back.material as MeshStandardMaterial).clone();
  backMat.transparent = true;
  backMat.depthWrite = false; // as it fades, the gallery behind must still pass the depth test
  back.material = backMat;

  // The cavity lining and racks live in their own scene lit only by the fire: three.js has no
  // shadows here, and the studio key must not reach inside the oven. It is drawn first; the
  // exterior, glass and flames then depth-test and blend over it.
  const interior = new Scene();
  interior.environment = envRT.texture;
  const inside: Object3D[] = [];
  oven.traverse((o) => {
    if (o instanceof Mesh && ['EnamelInner', 'Rack'].includes((o.material as Material).name)) inside.push(o);
  });
  for (const o of inside) interior.attach(o);
  // The lining fades as the camera enters, so the cavity dissolves into the tunnel's fire walls.
  const liningMats: MeshStandardMaterial[] = [];
  for (const o of inside) {
    const mesh = o as Mesh;
    const m = (mesh.material as MeshStandardMaterial).clone();
    m.transparent = true;
    mesh.material = m;
    liningMats.push(m);
  }
  const interiorFill = new HemisphereLight(C.macaron, C.chocolate, 0);
  interior.add(interiorFill);
  const emberIn = new PointLight(C.ember, 0, 1.6, 1.5);
  emberIn.position.set(0, 0.2, 0.02);
  const plumIn = new PointLight(C.plum, 0, 1.4, 1);
  plumIn.position.set(0, 0.48, -0.12);
  const pilotIn = new PointLight(C.plum, 0, 1.0, 2);
  pilotIn.position.set(0, CAVITY_Y, -0.02);
  interior.add(emberIn, plumIn, pilotIn);
  renderer.autoClear = false;

  // The fire: the spike's tall shader tongues, standing on the cavity floor where the poster's stand.
  const flames = new Group();
  const flameMats: ShaderMaterial[] = [];
  for (const f of OVEN.flames) {
    const geo = new PlaneGeometry(f.w, f.h).translate(0, f.h / 2, 0);
    const mat = flameMaterial(f.seed);
    const mesh = new Mesh(geo, mat);
    mesh.position.set(f.x, OVEN.cavity.floor + 0.002, f.z);
    mesh.renderOrder = 3;
    flames.add(mesh);
    flameMats.push(mat);
  }
  flames.visible = false;
  scene.add(flames);

  // The floor: the baked latte ellipse and contact shadow (and the ember spill once open), unlit.
  const texLoader = new TextureLoader();
  const [floorClosed, floorOpen] = await Promise.all([
    texLoader.loadAsync('/hero/oven-floor-closed.webp'),
    texLoader.loadAsync('/hero/oven-floor-open.webp'),
  ]).catch(() => [new Texture(), new Texture()]);
  for (const t of [floorClosed, floorOpen]) {
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
  }
  const floorMat = floorMaterial(floorClosed, floorOpen);
  const floor = new Mesh(new PlaneGeometry(OVEN.floor.size, OVEN.floor.size).rotateX(-Math.PI / 2), floorMat);
  floor.position.y = 0.0008;
  floor.renderOrder = -1;
  scene.add(floor);

  // ---- tunnel
  const fonts = opts.fonts ?? { text: getComputedStyle(document.body).fontFamily, heading: getComputedStyle(document.body).fontFamily };
  const dir = opts.dir ?? 'ltr';
  const tunnel = new Group();
  tunnel.visible = false;
  tunnel.position.set(0, CAVITY_Y, T.start);
  scene.add(tunnel);
  const wallMat = wallMaterial(quality.octaves);
  const tube = new Mesh(new CylinderGeometry(T.radius, T.radius, T.length, 48, 1, true), wallMat);
  tube.rotation.x = Math.PI / 2;
  tube.position.z = -T.length / 2;
  tunnel.add(tube);

  const cardTextures = opts.apps.map((a) => appCard(a, a.dir ?? dir, fonts, opts.freshLabel ?? 'Fresh', () => opts.onIcon?.()));
  const cardMats = cardTextures.map(
    (c) => new MeshBasicMaterial({ map: c.tex, transparent: true, side: DoubleSide, toneMapped: false, depthWrite: false }),
  );
  const cardGeo = new PlaneGeometry(T.cardW, T.cardH);
  const cards: { mesh: Mesh; base: Quaternion; spin: number }[] = [];
  const zAxis = new Vector3(0, 0, 1);
  tunnelSlots(opts.apps.length).forEach((app, idx) => {
    const mesh = new Mesh(cardGeo, cardMats[app]);
    const ang = idx * 2.399; // the golden angle
    const z = -T.first - idx * T.step;
    const r = T.radius * T.ring;
    mesh.position.set(Math.cos(ang) * r, Math.sin(ang) * r, z);
    // Facing back up the tunnel, towards the camera coming down it (set before parenting: local coords).
    mesh.lookAt(0, 0, z + 2.5 * S);
    tunnel.add(mesh);
    cards.push({ mesh, base: mesh.quaternion.clone(), spin: (rand(idx) - 0.5) * 0.6 });
  });
  const spinQ = new Quaternion();
  const exitTex = exitTexture();
  const exitDisc = new Mesh(
    new CircleGeometry(T.radius * 1.15, 48),
    new MeshBasicMaterial({ map: exitTex, transparent: true, fog: false, toneMapped: false, depthWrite: false }),
  );
  exitDisc.position.z = -T.length + 0.05 * S;
  tunnel.add(exitDisc);
  const tunnelFog = new Fog(TUNNEL_DARK, 14 * S, 30 * S);
  const roll = new Quaternion();

  // ---- camera
  const camera = new PerspectiveCamera(posterCam.fov, posterCam.aspect, 0.01, 40);
  posterCam.updateWorldMatrix(true, false);
  const camStart = new Vector3();
  const qStart = new Quaternion();
  posterCam.matrixWorld.decompose(camStart, qStart, new Vector3());
  const qForward = new Quaternion(); // looking straight down -Z, level
  const posterFov = posterCam.fov;
  const posterAspect = posterCam.aspect;
  camera.aspect = posterAspect;
  // Dive path: down over the open door and its handle, between the two racks, into the fire.
  const doorEnd = OVEN.cavity.front + 0.66 * Math.sin(OVEN.doorOpen);
  const dive = [
    camStart.clone(),
    new Vector3(0, 0.72, doorEnd + 0.9),
    new Vector3(0, 0.4, doorEnd - 0.1),
    new Vector3(0, CAVITY_Y - 0.02, 0.2),
    new Vector3(0, CAVITY_Y, BACK_Z),
  ];
  const catmull = (pts: Vector3[], t: number, out: Vector3) => {
    const n = pts.length - 1;
    const f = clamp(t) * n;
    const i = Math.min(Math.floor(f), n - 1);
    const u = f - i;
    const p0 = pts[Math.max(i - 1, 0)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(i + 2, n)];
    const u2 = u * u, u3 = u2 * u;
    for (const ax of ['x', 'y', 'z'] as const) {
      out[ax] = 0.5 * (2 * p1[ax] + (-p0[ax] + p2[ax]) * u + (2 * p0[ax] - 5 * p1[ax] + 4 * p2[ax] - p3[ax]) * u2 + (-p0[ax] + 3 * p1[ax] - 3 * p2[ax] + p3[ax]) * u3);
    }
    return out;
  };

  // ---- state and loop
  let state = { progress: 0, scrolled: 0, slot: { x: 0, y: 0, w: 1, h: 1 } as Rect, stage: { w: 1, h: 1 } };
  let shown = 0; // damped progress actually drawn
  let active = false;
  let raf = 0;
  let last = performance.now();
  let time = OVEN.flameTime;
  let spinTime = 0; // the cards turn only while the tunnel is on screen, as in the spike
  let readySent = false;
  let disposed = false;
  let slowFrames = 0;
  const size = { w: 0, h: 0 };

  function resize(w: number, h: number) {
    if (w === size.w && h === size.h) return;
    size.w = w;
    size.h = h;
    renderer.setSize(w, h, false);
  }

  function draw() {
    const p = shown;
    const ph = heroPhases(p);
    const { stage } = state;
    resize(Math.max(1, Math.round(stage.w)), Math.max(1, Math.round(stage.h)));

    // Door and fire.
    door.rotation.x = ph.door * OVEN.doorOpen;
    const fire = ph.flame;
    flames.visible = fire > 0.001;
    // Quieter as the camera flies in through the flames.
    const fade = 1 - 0.6 * smooth(seg(ph.dive, 0.45, 0.8));
    flames.children.forEach((m, k) => {
      const u = flameMats[k].uniforms;
      u.uTime.value = time;
      u.uAmt.value = fire * (0.9 + 0.1 * Math.sin(time * 3 + k));
      u.uFade.value = fade;
      m.scale.y = 0.45 + 0.55 * fire;
    });
    const flick = 0.92 + 0.08 * Math.sin(time * 9.0) * Math.sin(time * 5.3);
    emberIn.intensity = 2.6 * fire * flick;
    plumIn.intensity = 0.45 * fire * flick;
    pilotIn.intensity = 0.06 * (1 - ph.door);
    // Closed, the cavity is dark behind the glass (as in the poster); the room's light reaches in as the door opens.
    interior.environmentIntensity = ph.door;
    interiorFill.intensity = 0.1 * ph.door;
    ember.intensity = 1.6 * fire * flick;
    // The room dims a little as the fire takes over, so the oven reads as dark chocolate round the glow.
    front.intensity = 1.1 * (1 - 0.6 * fire);
    floorMat.uniforms.uMix.value = ph.door;
    floorMat.uniforms.uFade.value = 1 - smooth(seg(ph.dive, 0.2, 0.6));

    // Camera: poster pose -> dive -> tunnel.
    const d = ph.dive;
    // The flight: eases off the dive, then streams down the tunnel at the spike's pace.
    const fly = ph.tunnel;
    const travel = smooth(fly) * 0.35 + fly * 0.65;
    if (p < 0.42) {
      catmull(dive, d, camera.position);
      camera.quaternion.slerpQuaternions(qStart, qForward, easeInOut(seg(d, 0.05, 0.8)));
      camera.near = 0.01;
    } else {
      camera.position.set(0, CAVITY_Y, lerp(BACK_Z, FLIGHT_END, travel));
      camera.near = 0.03;
      // The spike's roll: a slow sway plus a steady turn as the camera flies on.
      roll.setFromAxisAngle(zAxis, Math.sin(time * 0.5) * 0.04 * smooth(seg(fly, 0, 0.1)) + fly * 0.6);
      camera.quaternion.copy(qForward).multiply(roll);
    }
    camera.fov = lerp(posterFov, 62, smooth(seg(d, 0.2, 1)));
    camera.aspect = posterAspect;
    // Fit the poster frame to the poster on the page, then grow it to cover the stage.
    const r = ovenFrame(state.slot, stage, state.scrolled, ph.frame, OVEN_CENTRE);
    camera.setViewOffset(r.w, r.h, -r.x, -r.y, stage.w, stage.h);
    camera.updateProjectionMatrix();

    // What is visible: the oven until we pass its back wall, the tunnel once the oven front fills
    // the view (the tunnel is wider than the oven). Inside the cavity the lining and back wall
    // dissolve while the tunnel's fire walls come up round the camera: it flies into the flames.
    tunnel.visible = d > 0.5;
    oven.visible = camera.position.z > BACK_Z - 0.3;
    const lining = 1 - ph.reveal;
    for (const m of liningMats) m.opacity = lining;
    interior.visible = oven.visible && lining > 0.001;
    floor.visible = oven.visible && floorMat.uniforms.uFade.value > 0.001;
    backMat.opacity = lining;
    back.visible = lining > 0.001;
    wallMat.uniforms.uReveal.value = ph.reveal;
    wallMat.uniforms.uExit.value = ph.exit;
    wallMat.uniforms.uTime.value = time;
    if (tunnel.visible) {
      for (const c of cards) c.mesh.quaternion.copy(c.base).multiply(spinQ.setFromAxisAngle(zAxis, c.spin * spinTime));
    }
    // Inside, the dark of the tunnel: far cards sink into it, and nothing of the page shows through.
    const deep = tunnel.visible && !oven.visible;
    scene.fog = deep ? tunnelFog : null;
    // While the cavity dissolves, the chocolate dark comes up behind the fire walls (never the page).
    renderer.setClearColor(TUNNEL_DARK, tunnel.visible ? Math.max(ph.reveal, deep ? 1 : 0) : 0);

    renderer.clear();
    if (interior.visible) renderer.render(interior, camera as Camera);
    renderer.render(scene, camera as Camera);
    if (!readySent) {
      readySent = true;
      opts.onReady();
    }
  }

  function loop(now: number) {
    raf = 0;
    if (!active || disposed) return;
    const dt = Math.min((now - last) / 1000, 0.1);
    last = now;
    time += dt;
    if (tunnel.visible) spinTime += dt;
    const target = state.progress;
    const k = 1 - Math.exp(-dt * 9);
    shown += (target - shown) * k;
    if (Math.abs(target - shown) < 0.0004) shown = target;
    draw();
    // Drop to 1x pixels if the device struggles (sustained frames over ~28 ms).
    if (dt > 0.028) slowFrames++;
    else slowFrames = Math.max(0, slowFrames - 1);
    if (slowFrames > 40 && dpr > 1) {
      dpr = 1;
      renderer.setPixelRatio(1);
      size.w = size.h = 0;
      slowFrames = 0;
    }
    const animating =
      shown !== target ||
      (heroPhases(shown).flame > 0.001 && camera.position.z > BACK_Z - 0.3) ||
      tunnel.visible; // the fire keeps flowing while the tunnel is on screen (paused offscreen)
    if (animating) raf = requestAnimationFrame(loop);
  }

  function kick() {
    if (!active || disposed || raf) return;
    last = performance.now();
    raf = requestAnimationFrame(loop);
  }

  const onLost = (e: Event) => {
    e.preventDefault();
    api.dispose();
    opts.onFail();
  };
  canvas.addEventListener('webglcontextlost', onLost);

  const api: OvenScene = {
    update(next) {
      state = next;
      kick();
    },
    setActive(on) {
      active = on;
      if (on) kick();
      else if (raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      canvas.removeEventListener('webglcontextlost', onLost);
      const seen = new Set<object>();
      const all: Object3D[] = [];
      scene.traverse((o) => all.push(o));
      interior.traverse((o) => all.push(o));
      all.forEach((o: Object3D) => {
        const mesh = o as Mesh;
        if (mesh.geometry && !seen.has(mesh.geometry)) {
          seen.add(mesh.geometry);
          mesh.geometry.dispose();
        }
        const mats = mesh.material ? (Array.isArray(mesh.material) ? mesh.material : [mesh.material]) : [];
        for (const m of mats) {
          if (seen.has(m)) continue;
          seen.add(m);
          for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
          m.dispose();
        }
      });
      cardTextures.forEach((c) => c.dispose());
      exitTex.dispose();
      floorClosed.dispose();
      floorOpen.dispose();
      envRT.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };

  // First frame at the poster pose, so the canvas can replace the poster without a jump.
  active = true;
  draw();
  active = false;
  return api;
}
