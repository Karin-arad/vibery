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
  BoxGeometry,
  CanvasTexture,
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
  ember: '#F5A04A', // the fire's warm light (a light colour, never a surface)
};

// Geometry contract with build_oven.py (glTF axes: Y up, +Z towards the viewer).
const CAVITY_Y = OVEN.cavity.y; // centre height of the cavity opening
const BACK_Z = OVEN.cavity.back;
const OVEN_CENTRE = OVEN.oven.y + OVEN.oven.h / 2; // the oven's centre in the poster frame (0..1, top down)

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
  /** Scroll state: progress 0..1, pixels scrolled into the section, and the poster's frame on the stage. */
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
  float fbm(vec2 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++){ v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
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
      ${NOISE}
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
  // Dive path: down over the open door and its handle, between the two racks, to the back wall.
  const doorEnd = OVEN.cavity.front + 0.66 * Math.sin(OVEN.doorOpen);
  const dive = [
    camStart.clone(),
    new Vector3(0, 0.72, doorEnd + 0.9),
    new Vector3(0, 0.4, doorEnd - 0.1),
    new Vector3(0, CAVITY_Y - 0.02, 0.2),
    new Vector3(0, CAVITY_Y, G.start),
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
    const travel = smooth(seg(p, 0.45, 1)) * 0.92 + seg(p, 0.45, 1) * 0.08;
    if (p < 0.45) {
      catmull(dive, d, camera.position);
      camera.quaternion.slerpQuaternions(qStart, qForward, easeInOut(seg(d, 0.05, 0.8)));
      camera.near = 0.01;
    } else {
      camera.position.set(0, CAVITY_Y, lerp(G.start, TUNNEL_END + 0.5, travel));
      camera.near = 0.03;
      camera.quaternion.copy(qForward);
    }
    camera.fov = lerp(posterFov, 62, smooth(seg(d, 0.2, 1)));
    camera.aspect = posterAspect;
    // Fit the poster frame to the poster on the page, then grow it to cover the stage.
    const r = ovenFrame(state.slot, stage, state.scrolled, ph.frame, OVEN_CENTRE);
    camera.setViewOffset(r.w, r.h, -r.x, -r.y, stage.w, stage.h);
    camera.updateProjectionMatrix();

    // What is visible: the oven until we pass its back wall, the tunnel once we are inside.
    // The gallery is wider than the oven, so it only shows once the oven front fills the view.
    tunnel.visible = d > 0.5;
    oven.visible = interior.visible = camera.position.z > BACK_Z - 0.3;
    floor.visible = oven.visible && floorMat.uniforms.uFade.value > 0.001;
    const backFade = smooth(seg(d, 0.52, 0.8));
    backMat.opacity = 1 - backFade;
    back.visible = backFade < 0.999;
    cardMat.uniforms.uExit.value = ph.exit;
    wallMat.uniforms.uExit.value = ph.exit;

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
