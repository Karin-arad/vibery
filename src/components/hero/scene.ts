/**
 * The oven hero's Three.js scene. Loaded with a dynamic import (home page only, after first paint).
 *
 * The Blender asset (public/hero/oven.glb, built by assets-src/oven/build_oven.py) brings the oven,
 * its door on the bottom hinge, two merged flame meshes and the PosterCamera the posters were
 * rendered from. Everything that moves is driven by one number, the scroll progress, so scrolling
 * back reverses the door, flames and camera exactly.
 */
import {
  AdditiveBlending,
  BackSide,
  CanvasTexture,
  BoxGeometry,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoToneMapping,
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
import { clamp, easeInOut, heroPhases, lerp, MAX_TILES, ovenFrame, seg, smooth, type Rect, type TunnelTile } from './timeline';

const C = {
  chocolate: '#2A1712',
  cocoa: '#6B4A45',
  plum: '#6D3FC4',
  lemon: '#F5E663',
  macaron: '#F9D7DF',
  meringue: '#FAF5EC',
  latte: '#E8DCCB',
  sugar: '#FFFFFF',
};

// Geometry contract with build_oven.py (glTF axes: Y up, +Z towards the viewer).
const CAVITY_Y = 0.37; // centre height of the cavity opening
const BACK_Z = -0.255;
const SHADOW_SIZE = 2.4;
const WINDOW = { y: 0.33, hw: 0.27, hh: 0.167 }; // door window, relative to the hinge

// The tunnel: the cavity continues into a long chocolate gallery, its two walls hung with app
// cards on brass rails, ending in a meringue doorway (the shop).
const G = { halfW: 0.6, halfH: 0.46, start: -0.27, first: -0.95, gap: 0.5, columns: 30, rows: [-0.17, 0.17], card: 0.3 };
const TUNNEL_END = G.first - G.columns * G.gap - 0.6;

export type OvenSceneOptions = {
  canvas: HTMLCanvasElement;
  tiles: TunnelTile[];
  /** Called once the first frame matching the poster is on the canvas. */
  onReady: () => void;
  /** WebGL context lost or failed to start: the component falls back to the poster. */
  onFail: () => void;
  /** Font family for letter tiles (apps without an icon). */
  fontFamily?: string;
  coarsePointer?: boolean;
};

export type OvenScene = {
  /** Scroll state: progress 0..1, pixels scrolled into the section, and the poster slot on the stage. */
  update(state: { progress: number; scrolled: number; slot: Rect; stage: { w: number; h: number } }): void;
  setActive(active: boolean): void;
  dispose(): void;
};

// ------------------------------------------------------------------ shaders

const NOISE = /* glsl */ `
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p){
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

/** Gas flames: the Blender shells, swayed and flickered by noise, tinted plum -> macaron -> lemon by height. */
function flameMaterial(core: boolean) {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uRise: { value: 0 },
      uFade: { value: 1 },
      uPlum: { value: new Color(C.plum) },
      uPink: { value: new Color(C.macaron) },
      uLemon: { value: new Color(C.lemon) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 color;
      uniform float uTime, uRise;
      varying float vH, vId, vFacing, vNear;
      ${NOISE}
      void main(){
        vH = color.r; vId = color.g;
        vec3 p = position;
        float id = vId * 14.0;
        // Each flame rises in turn from the centre outwards, then flickers.
        float delay = abs(vId - 0.5) * 0.5;
        float rise = smoothstep(delay, delay + 0.5, uRise);
        float flick = 0.9 + 0.18 * noise(vec2(uTime * 2.6 + id * 7.1, id));
        p.y *= max(rise * flick, 0.0001);
        float sway = (noise(vec2(uTime * 1.7 + id * 3.3, 4.0)) - 0.5) * 0.012;
        p.x += sway * vH * vH * rise;
        p.z += (noise(vec2(uTime * 1.3 + id * 5.1, 9.0)) - 0.5) * 0.006 * vH * vH;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vec3 n = normalize(normalMatrix * normal);
        vFacing = abs(dot(n, normalize(-mv.xyz)));
        vNear = smoothstep(0.08, 0.55, length(mv.xyz)); // soften as the camera flies over them
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uRise, uFade;
      uniform vec3 uPlum, uPink, uLemon;
      varying float vH, vId, vFacing, vNear;
      ${NOISE}
      void main(){
        float h = vH;
        vec3 c = ${
          core
            ? 'mix(uPink, uLemon, smoothstep(0.0, 0.35, h))'
            : 'mix(uPlum, uPink, smoothstep(0.16, 0.45, h)); c = mix(c, uLemon, smoothstep(0.45, 0.8, h))'
        };
        float body = pow(vFacing, ${core ? '1.4' : '1.2'});
        float shimmer = 0.75 + 0.5 * fbm(vec2(vId * 9.0, h * 3.0 - uTime * 2.2));
        float a = body * shimmer * smoothstep(1.0, 0.82, h) * smoothstep(0.0, 0.05, uRise) * mix(0.12, 1.0, vNear) * uFade;
        gl_FragColor = vec4(c * a * ${core ? '1.1' : '1.15'}, a);
      }`,
  });
}

/** The pilot glow behind the closed glass. */
function glowMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    uniforms: { uColor: { value: new Color(C.plum) }, uStrength: { value: 1 } },
    vertexShader: /* glsl */ `
      varying vec2 vQ;
      void main(){ vQ = (position.xy - vec2(0.0, ${WINDOW.y.toFixed(3)})) / vec2(${WINDOW.hw.toFixed(3)}, ${WINDOW.hh.toFixed(3)});
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uStrength; varying vec2 vQ;
      void main(){ float r = length(vQ); float a = pow(max(1.0 - r, 0.0), 1.8) * uStrength;
        gl_FragColor = vec4(uColor * a, a); }`,
  });
}

/**
 * App cards on the gallery walls: a sugar card (16px-radius look) holding the app's icon as a
 * 22%-rounded square, like the store's cards, lit near the camera and fading into the dark.
 */
function cardMaterial(atlas: Texture, cols: number, rows: number) {
  return new ShaderMaterial({
    transparent: true,
    uniforms: {
      uAtlas: { value: atlas },
      uGrid: { value: [cols, rows] },
      uExit: { value: 0 },
      uEnd: { value: TUNNEL_END },
      uMeringue: { value: new Color(C.meringue) },
      uDark: { value: new Color('#170B08') },
      uSugar: { value: new Color(C.sugar) },
      uLatte: { value: new Color(C.latte) },
    },
    vertexShader: /* glsl */ `
      attribute float aCell;
      varying vec2 vUv; varying float vCell, vDepth, vWorldZ;
      void main(){
        vUv = uv; vCell = aCell;
        vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vWorldZ = w.z;
        vec4 mv = viewMatrix * w;
        vDepth = -mv.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas; uniform vec2 uGrid; uniform float uExit, uEnd;
      uniform vec3 uMeringue, uDark, uSugar, uLatte;
      varying vec2 vUv; varying float vCell, vDepth, vWorldZ;
      float rbox(vec2 p, vec2 b, float r){ vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
      void main(){
        vec2 p = vUv - 0.5;
        float card = rbox(p, vec2(0.5), 0.12);
        float aa = fwidth(card) * 1.2;
        float alpha = 1.0 - smoothstep(-aa, aa, card);
        if (alpha < 0.01) discard;
        float icon = rbox(p, vec2(0.34), 0.34 * 2.0 * 0.22);
        float iaa = fwidth(icon) * 1.2;
        float inIcon = 1.0 - smoothstep(-iaa, iaa, icon);
        float id = floor(vCell + 0.5); // varyings are not exact integers
        vec2 cell = vec2(mod(id, uGrid.x), floor(id / uGrid.x));
        vec2 iuv = clamp(p / 0.68 + 0.5, 0.0, 1.0);
        vec2 uv = (cell + vec2(iuv.x, 1.0 - iuv.y)) / uGrid;
        uv.y = 1.0 - uv.y;
        vec3 ic = texture2D(uAtlas, uv).rgb;
        // A hairline latte border round the card and the icon, as in the store.
        vec3 c = mix(uSugar, uLatte, smoothstep(-0.02, -0.006, card));
        c = mix(c, ic, inIcon);
        c = mix(c, uLatte, inIcon * smoothstep(-0.012, 0.0, icon) * 0.8);
        float light = smoothstep(8.0, 1.0, vDepth);
        c = mix(uDark, c, light);
        float toEnd = vWorldZ - uEnd;
        c = mix(c, mix(c, uMeringue, 0.35), smoothstep(3.0, 0.0, toEnd));
        c = mix(c, uMeringue, uExit * 0.6);
        gl_FragColor = vec4(c, alpha);
      }`,
  });
}

/** Gallery walls: chocolate enamel with brass rails under each row of cards, warming towards the doorway. */
function wallMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    polygonOffset: true,
    polygonOffsetFactor: 2,
    polygonOffsetUnits: 2,
    uniforms: {
      uEnd: { value: TUNNEL_END },
      uExit: { value: 0 },
      uBase: { value: new Color('#2E1A15') },
      uFloor: { value: new Color('#1E100C') },
      uBrass: { value: new Color('#E6D23A') },
      uSeam: { value: new Color(C.cocoa) },
      uWarm: { value: new Color(C.macaron) },
      uMeringue: { value: new Color(C.meringue) },
      uPlum: { value: new Color(C.plum) },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld, vNormalW; varying float vDepth;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * w; vDepth = -mv.z; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: /* glsl */ `
      uniform float uEnd, uExit;
      uniform vec3 uBase, uFloor, uBrass, uSeam, uWarm, uMeringue, uPlum;
      varying vec3 vWorld, vNormalW; varying float vDepth;
      void main(){
        float y = vWorld.y - ${CAVITY_Y.toFixed(3)};
        bool side = abs(vNormalW.x) > 0.5;
        vec3 c = side ? uBase : uFloor;
        float px = 0.0015 + vDepth * 0.0009;
        if (side) {
          // Brass rails just under each row of cards.
          float r1 = abs(y - (${(G.rows[0] - G.card / 2 - 0.02).toFixed(3)}));
          float r2 = abs(y - (${(G.rows[1] - G.card / 2 - 0.02).toFixed(3)}));
          float rail = 1.0 - smoothstep(0.004, 0.004 + px, min(r1, r2));
          c = mix(c, uBrass * 0.75, rail);
        } else {
          // Fine seams on the floor and ceiling, running down the gallery.
          float seam = abs(fract(vWorld.x / 0.2 + 0.5) - 0.5) * 0.2;
          c = mix(c, uSeam, (1.0 - smoothstep(0.0, px, seam)) * 0.25);
        }
        c *= mix(0.3, 1.0, smoothstep(10.0, 0.6, vDepth));
        float toEnd = vWorld.z - uEnd;
        c = mix(c, uWarm * 0.6, smoothstep(5.0, 0.0, toEnd) * 0.45);
        c = mix(c, uMeringue, smoothstep(1.4, 0.0, toEnd) * 0.8);
        // A plum memory of the flames at the entrance.
        c += uPlum * 0.1 * smoothstep(2.0, 0.0, ${G.start.toFixed(3)} - vWorld.z);
        c = mix(c, uMeringue, uExit * 0.5);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

// ------------------------------------------------------------------ helpers

async function drawAtlas(tiles: TunnelTile[], fontFamily: string) {
  const n = Math.min(tiles.length, MAX_TILES);
  const cols = 4;
  const rows = Math.ceil(n / cols);
  const cell = 256;
  const canvas = document.createElement('canvas');
  canvas.width = cols * cell;
  canvas.height = rows * cell;
  const g = canvas.getContext('2d')!;
  const load = (url: string) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous'; // Supabase storage serves CORS headers; required for WebGL textures
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = url;
    });
  const images = await Promise.all(tiles.slice(0, n).map((t) => (t.kind === 'icon' ? load(t.url) : Promise.resolve(null))));
  tiles.slice(0, n).forEach((t, i) => {
    const x = (i % cols) * cell;
    const y = Math.floor(i / cols) * cell;
    const img = images[i];
    if (img) {
      // Cover-fit into the square cell.
      const s = Math.max(cell / img.naturalWidth, cell / img.naturalHeight);
      const w = img.naturalWidth * s;
      const h = img.naturalHeight * s;
      g.fillStyle = C.sugar;
      g.fillRect(x, y, cell, cell);
      g.drawImage(img, x + (cell - w) / 2, y + (cell - h) / 2, w, h);
      return;
    }
    if (t.kind === 'brand') {
      g.fillStyle = t.color;
      g.fillRect(x, y, cell, cell);
      return;
    }
    // Letter tile, as AppIcon draws it for apps without an icon.
    g.fillStyle = '#EDE6FA';
    g.fillRect(x, y, cell, cell);
    g.fillStyle = C.chocolate;
    g.font = `800 ${cell * 0.46}px ${fontFamily}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText([...t.name.trim()][0]?.toUpperCase() ?? '', x + cell / 2, y + cell / 2 + cell * 0.03);
  });
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearMipmapLinearFilter;
  tex.magFilter = LinearFilter;
  tex.anisotropy = 4;
  return { tex, cols, rows, count: n };
}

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
  const maxDpr = opts.coarsePointer ? 1.5 : 2;
  let dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  renderer.setPixelRatio(dpr);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = NoToneMapping; // the posters use Blender's Standard view transform
  renderer.setClearColor(0x000000, 0);

  const scene = new Scene();
  const envRT = studioEnvironment(renderer);
  scene.environment = envRT.texture;

  // Lights matched to the Blender studio (Blender (x, y, z) -> three (x, z, -y)).
  const key = new DirectionalLight('#FFF4E6', 3.8);
  key.position.set(-1.1, 3.1, 1.9);
  const fill = new DirectionalLight(C.meringue, 0.45);
  fill.position.set(2.4, 1.8, 2.2);
  const rim = new DirectionalLight(C.macaron, 1.1);
  rim.position.set(0.9, 2.3, -1.9);
  scene.add(key, fill, rim, new HemisphereLight(C.meringue, C.cocoa, 0.25));
  const pilot = new PointLight(C.plum, 0, 1.2, 2);
  pilot.position.set(0, 0.3, -0.02);
  const flamePink = new PointLight(C.macaron, 0, 1.4, 2);
  flamePink.position.set(0, 0.3, -0.1);
  const flamePlum = new PointLight(C.plum, 0, 1.4, 2);
  flamePlum.position.set(0, 0.3, -0.06);
  const flameLemon = new PointLight(C.lemon, 0, 1.0, 2);
  flameLemon.position.set(0, 0.26, -0.16);
  scene.add(pilot, flamePink, flamePlum, flameLemon);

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
  const glow = oven.getObjectByName('DoorGlow') as Mesh;
  const flamesOuter = oven.getObjectByName('FlamesOuter') as Mesh;
  const flamesCore = oven.getObjectByName('FlamesCore') as Mesh;
  const posterCam = gltf.cameras[0] as PerspectiveCamera;

  oven.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const m = o.material as MeshStandardMaterial;
    if (m.name === 'Enamel' || m.name === 'Trim') m.envMapIntensity = 1.35;
    if (m.name === 'Brass') m.envMapIntensity = 1.7;
    if (m.name === 'Rack') m.envMapIntensity = 0.7;
    if (m.name === 'EnamelInner') m.envMapIntensity = 0.35;
  });
  glass.material = new MeshPhysicalMaterial({
    color: '#2A1838',
    roughness: 0.04,
    metalness: 0,
    transparent: true,
    opacity: 0.74,
    depthWrite: false,
    envMapIntensity: 1.4,
    clearcoat: 1,
  });
  glass.renderOrder = 2;
  const glowMat = glowMaterial();
  glow.material = glowMat;
  glow.renderOrder = 1;
  const outerMat = flameMaterial(false);
  const coreMat = flameMaterial(true);
  flamesOuter.material = outerMat;
  flamesCore.material = coreMat;
  flamesOuter.renderOrder = flamesCore.renderOrder = 3;
  const backMat = (back.material as MeshStandardMaterial).clone();
  backMat.transparent = true;
  backMat.depthWrite = false; // as it fades, the gallery behind must still pass the depth test
  back.material = backMat;

  // The cavity lining and rack live in their own scene lit only by the pilot and flame lights:
  // three.js has no shadows here, and the studio key must not reach inside the oven. It is drawn
  // first; the exterior, glass and flames then depth-test and blend over it.
  const interior = new Scene();
  interior.environment = envRT.texture;
  const inside: Object3D[] = [];
  oven.traverse((o) => {
    if (o instanceof Mesh && ['EnamelInner', 'Rack'].includes((o.material as Material).name)) inside.push(o);
  });
  for (const o of inside) interior.attach(o);
  interior.add(new HemisphereLight(C.macaron, C.chocolate, 0.12));
  const pilotIn = pilot.clone();
  const pinkIn = flamePink.clone();
  const plumIn = flamePlum.clone();
  const lemonIn = flameLemon.clone();
  interior.add(pilotIn, pinkIn, plumIn, lemonIn);
  renderer.autoClear = false;

  // Baked contact shadows (from the Blender studio), closed and open door.
  const texLoader = new TextureLoader();
  const [shadowClosed, shadowOpen] = await Promise.all([
    texLoader.loadAsync('/hero/oven-shadow-closed.webp'),
    texLoader.loadAsync('/hero/oven-shadow-open.webp'),
  ]).catch(() => [new Texture(), new Texture()]);
  const shadowGeo = new PlaneGeometry(SHADOW_SIZE, SHADOW_SIZE).rotateX(-Math.PI / 2);
  const shadowA = new Mesh(shadowGeo, new MeshBasicMaterial({ color: C.chocolate, alphaMap: shadowClosed, transparent: true, depthWrite: false, opacity: 0.5 }));
  const shadowB = new Mesh(shadowGeo, new MeshBasicMaterial({ color: C.chocolate, alphaMap: shadowOpen, transparent: true, depthWrite: false, opacity: 0 }));
  shadowA.position.y = shadowB.position.y = 0.0005;
  shadowA.renderOrder = shadowB.renderOrder = -1;
  oven.add(shadowA, shadowB);

  // ---- tunnel
  const style = getComputedStyle(document.body);
  const atlas = await drawAtlas(opts.tiles, opts.fontFamily ?? style.fontFamily);
  const tunnel = new Group();
  tunnel.visible = false;
  scene.add(tunnel);
  const wallMat = wallMaterial();
  const wallLen = G.start - TUNNEL_END;
  const wall = new Mesh(new BoxGeometry(G.halfW * 2, G.halfH * 2, wallLen), wallMat);
  wall.position.set(0, CAVITY_Y, G.start - wallLen / 2);
  tunnel.add(wall);

  const cardGeo = new PlaneGeometry(G.card, G.card);
  const cardMat = cardMaterial(atlas.tex, atlas.cols, atlas.rows);
  const count = G.columns * G.rows.length * 2;
  const cardsMesh = new InstancedMesh(cardGeo, cardMat, count);
  const cells = new Float32Array(count);
  const m4 = new Matrix4();
  const up = new Vector3(0, 1, 0);
  const inward = new Vector3();
  const along = new Vector3();
  let i = 0;
  for (let k = 0; k < G.columns; k++) {
    for (const side of [-1, 1]) {
      for (let r = 0; r < G.rows.length; r++) {
        inward.set(-side, 0, 0); // faces the aisle
        along.crossVectors(up, inward);
        // Right-hand rows sit half a step on, so the two walls interleave.
        const z = G.first - k * G.gap - (side > 0 ? G.gap / 2 : 0);
        m4.makeBasis(along, up, inward).setPosition(side * (G.halfW - 0.02), CAVITY_Y + G.rows[r], z);
        cardsMesh.setMatrixAt(i, m4);
        // Neighbours differ even when only a few apps repeat.
        cells[i] = (k * 4 + r * 2 + (side > 0 ? 1 : 0)) % atlas.count;
        i++;
      }
    }
  }
  cardGeo.setAttribute('aCell', new InstancedBufferAttribute(cells, 1));
  cardsMesh.frustumCulled = false;
  tunnel.add(cardsMesh);
  // The doorway at the end: meringue light, the shop beyond.
  const doorway = new Mesh(new PlaneGeometry(G.halfW * 2, G.halfH * 2), new MeshBasicMaterial({ color: C.meringue, toneMapped: false }));
  doorway.position.set(0, CAVITY_Y, TUNNEL_END + 0.001);
  tunnel.add(doorway);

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
  // Dive path: over the open door, between the flames and the rack, to the back of the cavity.
  const dive = [camStart.clone(), new Vector3(0, 0.82, 1.55), new Vector3(0, 0.42, 0.62), new Vector3(0, 0.38, 0.2), new Vector3(0, CAVITY_Y, G.start)];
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
  let time = 0;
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

    // Door and flames.
    door.rotation.x = ph.door * 1.535; // 88 degrees, like the poster
    const flameOn = ph.flame;
    outerMat.uniforms.uTime.value = coreMat.uniforms.uTime.value = time;
    outerMat.uniforms.uRise.value = coreMat.uniforms.uRise.value = flameOn;
    // Quieter as the camera flies in over the burner.
    outerMat.uniforms.uFade.value = coreMat.uniforms.uFade.value = 1 - 0.7 * smooth(seg(ph.dive, 0.3, 0.6));
    flamesOuter.visible = flamesCore.visible = flameOn > 0.001;
    glowMat.uniforms.uStrength.value = 1.7 * (1 - smooth(seg(ph.door, 0, 0.5)));
    pilot.intensity = 0.1 * (1 - ph.door);
    const flick = 0.9 + 0.1 * Math.sin(time * 9.0) * Math.sin(time * 5.3);
    flamePink.intensity = 0.22 * flameOn * flick;
    flamePlum.intensity = 0.3 * flameOn * flick;
    flameLemon.intensity = 0.1 * flameOn * flick;
    shadowA.material.opacity = 0.5 * (1 - ph.door);
    shadowB.material.opacity = 0.42 * ph.door;

    // Camera: poster pose -> dive -> tunnel.
    const d = ph.dive;
    const travel = smooth(seg(p, 0.45, 1)) * 0.92 + seg(p, 0.45, 1) * 0.08;
    if (p < 0.45) {
      catmull(dive, d, camera.position);
      camera.quaternion.slerpQuaternions(qStart, qForward, easeInOut(seg(d, 0.1, 0.85)));
      camera.near = 0.01;
    } else {
      camera.position.set(0, CAVITY_Y, lerp(G.start, TUNNEL_END + 0.5, travel));
      camera.near = 0.03;
      camera.quaternion.copy(qForward);
    }
    camera.fov = lerp(posterFov, 62, smooth(seg(d, 0.2, 1)));
    camera.aspect = posterAspect;
    // Fit the poster frame to the slot beside the text, then grow it to cover the stage.
    const r = ovenFrame(state.slot, stage, state.scrolled, ph.frame);
    camera.setViewOffset(r.w, r.h, -r.x, -r.y, stage.w, stage.h);
    camera.updateProjectionMatrix();

    // What is visible: the oven until we pass its back wall, the tunnel once we are inside.
    // The gallery is wider than the oven, so it only shows once the oven front fills the view.
    tunnel.visible = d > 0.5;
    oven.visible = interior.visible = camera.position.z > BACK_Z - 0.3;
    const backFade = smooth(seg(d, 0.52, 0.8));
    backMat.opacity = 1 - backFade;
    back.visible = backFade < 0.999;
    cardMat.uniforms.uExit.value = ph.exit;
    wallMat.uniforms.uExit.value = ph.exit;

    pilotIn.intensity = pilot.intensity * 2.2;
    pinkIn.intensity = flamePink.intensity * 1.1;
    plumIn.intensity = flamePlum.intensity * 1.6;
    lemonIn.intensity = flameLemon.intensity * 0.6;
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
    const animating = shown !== target || (heroPhases(shown).flame > 0.001 && camera.position.z > BACK_Z - 0.3);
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
      atlas.tex.dispose();
      shadowClosed.dispose();
      shadowOpen.dispose();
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
