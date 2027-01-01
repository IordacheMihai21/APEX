import * as THREE from "three";
import { Reflector } from "three/examples/jsm/objects/Reflector.js";
import { type CarLook, type Sample, SOFT_RED, buildCarF1, carDetail } from "./carF1";
import type { Area, CarModel, CarParts } from "./garage";
import { type RackItem, buildRack } from "./garageRack";

/**
 * The garage at night: the car on a polished dark floor that mirrors it, under five long lamps that come on one after
 * another, as the start lights do. Behind it a wall of light in the car's paint with its number, tyre sets down the
 * sides, the red pit-lane line in front and the dark lane beyond. No team's marks copied. What can be picked stands on a rack
 * in front of the camera (garageRack.ts) and flies to the car.
 *
 * It opens on the whole room, seen from the pit lane through the door; the car is pressed to go up to it, and what
 * stands in the room leads to its own choices (`ROOM`). The camera goes round the car (drag, wheel, pinch, arrow keys) and moves to what is being worked on (`look`).
 * The car's frame: metres, the nose along -z, the ground at y = 0.
 */
export type GarageView = "room" | "car" | "paint" | "frontWing" | "rearWing" | "wheels" | "halo" | "engine" | "number";
/** the places on the car that can be pressed */
export const SPOTS = ["number", "frontWing", "wheels", "paint", "halo", "engine", "rearWing"] as const;
export type Spot = (typeof SPOTS)[number];
/** the things in the room that can be pressed from the door */
export const ROOM_SPOTS = ["tyres", "wall", "wings"] as const;
export type RoomSpot = (typeof ROOM_SPOTS)[number];

/** what the camera looks at, from where (az: round the car, 0 behind it, pi in front; el: up), and how much it holds (m) */
const VIEWS: Record<GarageView, { at: [number, number, number]; az: number; el: number; wide: number; high: number }> = {
  room: { at: [0.1, 1.3, 1.6], az: Math.PI + 0.24, el: 0.09, wide: 14.6, high: 5 },
  car: { at: [0, 0.5, 0], az: Math.PI + 0.6, el: 0.085, wide: 5.7, high: 2.6 },
  paint: { at: [0, 0.45, 0.1], az: Math.PI / 2 + 0.2, el: 0.12, wide: 6.9, high: 2.4 },
  frontWing: { at: [0, 0.3, -2.2], az: Math.PI - 0.55, el: 0.26, wide: 3.5, high: 2 },
  rearWing: { at: [0, 0.65, 2], az: 0.62, el: 0.2, wide: 3.3, high: 2.1 },
  wheels: { at: [0.5, 0.36, -1.4], az: Math.PI / 2 + 0.42, el: 0.13, wide: 2.9, high: 1.7 },
  halo: { at: [0, 0.75, -0.2], az: Math.PI - 0.75, el: 0.36, wide: 2.9, high: 1.8 },
  engine: { at: [0, 0.55, 1.1], az: 0.85, el: 0.18, wide: 4.6, high: 2.3 },
  number: { at: [0, 0.45, -1.5], az: Math.PI - 0.22, el: 0.46, wide: 3.4, high: 2.5 },
};
/** where each spot sits and which way it faces (null: seen from anywhere); x is on the side the camera is on, z from the axles (0 front, 1 rear) */
const PLACES: Record<Spot, { at: [number, number, number]; faces: [number, number, number] | null }> = {
  number: { at: [0, 0.6, -0.02], faces: [0, 0.8, -0.6] },
  frontWing: { at: [0.62, 0.24, -0.26], faces: [0.3, 0.5, -0.8] },
  wheels: { at: [0.95, 0.36, 0], faces: [1, 0, 0] },
  paint: { at: [0.68, 0.5, 0.58], faces: [0.95, 0.3, 0] },
  halo: { at: [0, 0.86, 0.36], faces: null },
  engine: { at: [0, 0.85, 0.82], faces: null },
  rearWing: { at: [0.3, 0.95, 1.17], faces: null },
};

/** where the things in the room are, from the floor's middle */
const ROOM: Record<RoomSpot, [number, number, number]> = { tyres: [7, 1.75, 2.75], wall: [1.1, 2.85, 8.9], wings: [-6.1, 0.32, 8.6] };

/** what a paint sample is thrown at (as PLACES), for each colour of the car */
export type Coloured = "paint" | "paint2" | "ink" | Area;
const AIM: Record<Coloured, [number, number, number]> = {
  paint: [0.66, 0.5, 0.55], paint2: [0.62, 0.28, 0.62], ink: [0.66, 0.5, 0.55], accent: [0.66, 0.38, 0.6], wings: [0.5, 0.25, -0.3], halo: [0.2, 0.85, 0.36], helmet: [0, 0.8, 0.42], visor: [0, 0.78, 0.38],
};

const NIGHT = "#08090b";
/** the lamps: five long tubes along the car, metres from its centreline */
const LAMPS = [-4.4, -2.2, 0, 2.2, 4.4];
const LAMP_Y = 2.85;
const LAMP_LONG = 13;
const LAMP_Z = 2;
const HALF_W = 8.5;
const BACK = 9;
const FRONT = -5.2;

/** the floor: near-black resin with the bay painted on it, mirroring what stands on it, more so at a low angle */
const FLOOR = {
  name: "garage-floor",
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    uMarks: { value: null },
    uTint: { value: new THREE.Color() },
    uLevel: { value: 0 },
    uAimed: { value: 0 },
  },
  vertexShader: /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vMirror;
varying vec3 vAt;
void main() {
  vMirror = textureMatrix * vec4(position, 1.0);
  vec4 w = modelMatrix * vec4(position, 1.0);
  vAt = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`,
  fragmentShader: /* glsl */ `
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform sampler2D uMarks;
uniform vec3 uTint;
uniform float uLevel;
uniform float uAimed;
varying vec4 vMirror;
varying vec3 vAt;
float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
float grain(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
// (a glint one pixel wide would come back as a cluster of dots)
vec3 mirrored(vec2 at) { return min(texture2D(tDiffuse, at).rgb, vec3(1.2)); }
void main() {
  vec2 uv = vMirror.xy / vMirror.w;
  // resin isn't a mirror: a little soft, and softer in the patches the roller left
  float worn = grain(vAt.xz * 1.7) * 0.6 + grain(vAt.xz * 9.0) * 0.4;
  float r = 0.0022 + 0.0006 * worn;
  vec3 seen = mirrored(uv) * 0.24;
  seen += (mirrored(uv + vec2(r, 0.0)) + mirrored(uv - vec2(r, 0.0))) * 0.13;
  seen += (mirrored(uv + vec2(0.0, 2.2 * r)) + mirrored(uv - vec2(0.0, 2.2 * r))) * 0.13;
  seen += (mirrored(uv + r * vec2(0.8, 1.6)) + mirrored(uv - r * vec2(0.8, 1.6))) * 0.12;
  // the lamps themselves would burn lines across the floor
  seen = min(seen, vec3(0.75));
  vec3 eye = normalize(cameraPosition - vAt);
  float fresnel = 0.12 + 0.62 * pow(1.0 - max(eye.y, 0.0), 3.0);
  float pool = uLevel * exp(-(vAt.x * vAt.x / 26.0 + vAt.z * vAt.z / 34.0));
  vec3 base = color * (0.3 + 1.5 * pool) * (0.9 + 0.2 * worn);
  // the bay's paint: x and z of the car, 5 by 10 metres
  vec2 m = vec2(vAt.x / 5.0 + 0.5, 0.5 - vAt.z / 10.0);
  if (m.x > 0.0 && m.x < 1.0 && m.y > 0.0 && m.y < 1.0) {
    vec4 mark = texture2D(uMarks, m);
    base = mix(base, (mark.r > mark.b + 0.3 ? uTint * (1.0 + 2.2 * uAimed) : mark.rgb) * (0.04 + (0.42 + 0.5 * uAimed) * pool), mark.a * (0.86 + 0.14 * worn));
  }
  vec3 c = base + seen * fresnel * (0.75 + 0.35 * worn);
  gl_FragColor = vec4(mix(c, ${glsl(NIGHT)}, smoothstep(8.0, 17.0, length(vAt.xz))), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
};
function glsl(hex: string) {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(5)}, ${c.g.toFixed(5)}, ${c.b.toFixed(5)})`;
}

type Car = ReturnType<typeof buildCarF1>;
export interface GarageLook extends CarLook {
  model: CarModel;
  parts: CarParts;
}

export function buildGarage(canvas: HTMLCanvasElement, on: { spot(s: Spot | RoomSpot): void; enter(): void; ready(up: boolean): void }) {
  const full = carDetail() === "full";
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  let ratio = Math.min(devicePixelRatio, 2);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false; // nothing that casts one moves: drawn again when a part changes
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(NIGHT);
  const fog = (scene.fog = new THREE.Fog(NIGHT, 11, 27));

  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => {
    disposables.push(x);
    return x;
  };
  const drawing = (w: number, h: number) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const tex = keep(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return { g: c.getContext("2d")!, tex };
  };
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, into: THREE.Object3D = scene) => {
    const o = new THREE.Mesh(keep(g), m);
    o.position.set(x, y, z);
    into.add(o);
    return o;
  };
  const plain = (color: string, roughness: number) => keep(new THREE.MeshStandardMaterial({ color, roughness, envMapIntensity: 0.35 }));

  // ---- what the lacquer mirrors
  {
    const studio = new THREE.Scene();
    const glow = (k: number, w: number, h: number, x: number, y: number, z: number, look: [number, number, number]) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k * 1.03), side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(...look);
      studio.add(m);
    };
    studio.add(new THREE.Mesh(new THREE.SphereGeometry(30, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.17, 0.174, 0.185), side: THREE.BackSide })));
    // as a car is lit for its photograph: one broad soft box overhead, brighter down its middle, and a tall one along
    // either side, fading towards its edges, so that the light rolls off the bodywork instead of drawing lines on it. (The
    // lamps in the room are narrower: their own reflection would be pinstripes)
    for (const [k, w] of [[2.2, 5.2], [3.2, 3.4], [4.2, 1.8]] as const) glow(k, w, LAMP_LONG + w * 0.4, 0, LAMP_Y + 2.2 - w * 0.02, LAMP_Z, [0, 0, LAMP_Z + 0.0001]);
    for (const s of [-1, 1]) {
      for (const [k, h, near] of [[0.75, 3, 0], [1.7, 1.7, 0.05], [3.4, 0.7, 0.1]] as const) glow(k, 8 + h, h, s * (HALF_W - near), 2.1, -0.3, [0, 1.2, -0.3]);
      glow(0.8, 8, 0.7, s * (HALF_W - 0.6), 0.35, 0, [0, 0.4, 0]);
      glow(2.2, 0.7, 3, s * 5.5, 1.9, BACK - 0.5, [0, 0.8, 0]);
    }
    glow(0.9, 7, 2.6, 0, 1.9, FRONT, [0, 0.6, 0]);
    glow(0.9, 9, 2.4, 0, 1.9, BACK, [0, 1.9, 0]);
    // the floor, dark
    glow(0.09, 30, 30, 0, -0.6, 0, [0, 0, 0.0001]);
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = keep(pmrem.fromScene(studio, 0.012));
    pmrem.dispose();
    studio.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    });
    scene.environment = env.texture;
  }
  const key = new THREE.DirectionalLight("#fff4e6", 0);
  key.position.set(-2.4, 8, -2.6);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(full ? 2048 : 1024);
  key.shadow.radius = 5;
  key.shadow.normalBias = 0.025;
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 2, far: 14 });
  /** the wall's light on the back of the car, in its paint */
  const rim = new THREE.DirectionalLight("#ffffff", 0);
  rim.position.set(0.5, 2, 6);
  const fill = new THREE.HemisphereLight("#dfe5ee", "#4a4f58", 0);
  /** runs along the car when it is repainted */
  const sweep = new THREE.PointLight("#ffffff", 0, 6, 1.6);
  scene.add(key, rim, fill, sweep);

  // ---- the lamps
  const lamps = LAMPS.map((x) => {
    const m = keep(new THREE.MeshBasicMaterial({ color: "#000000", fog: false }));
    mesh(new THREE.BoxGeometry(0.14, 0.05, LAMP_LONG), m, x, LAMP_Y, LAMP_Z);
    return m;
  });
  const metal = plain("#1b1e23", 0.5);
  for (const x of LAMPS) mesh(new THREE.BoxGeometry(0.24, 0.1, LAMP_LONG + 0.2), metal, x, LAMP_Y + 0.07, LAMP_Z);

  // ---- the walls: seen from inside only, so the camera can stand behind them
  const panel = plain("#15181d", 0.62);
  // light running down them from the top, strongest where the lamps hang
  const wash = drawing(4, 256);
  {
    const run = wash.g.createLinearGradient(0, 0, 0, 256);
    for (const [y, c] of [[0, "#000"], [0.3, "#1c1f24"], [0.42, "#5c636d"], [0.62, "#262a30"], [1, "#0c0d0f"]] as const) run.addColorStop(y, c);
    wash.g.fillStyle = run;
    wash.g.fillRect(0, 0, 4, 256);
  }
  panel.emissive.set("#ffffff");
  panel.emissiveMap = wash.tex;
  const wall = (w: number, x: number, z: number, ry: number) => {
    const o = mesh(new THREE.PlaneGeometry(w, 5), panel, x, 2.5, z);
    o.rotation.y = ry;
  };
  wall(2 * HALF_W, 0, BACK, Math.PI);
  wall(BACK - FRONT, HALF_W, (BACK + FRONT) / 2, -Math.PI / 2);
  wall(BACK - FRONT, -HALF_W, (BACK + FRONT) / 2, Math.PI / 2);
  /** what stands along each side wall: out of the way when the camera is on that side, past it */
  const sides = [-1, 1].map((s) => {
    const o = new THREE.Group();
    scene.add(o);
    return { s, o };
  });
  // the joints between the wall's panels
  {
    const joint = keep(new THREE.MeshBasicMaterial({ color: "#050607" }));
    const post = keep(new THREE.BoxGeometry(0.02, 5, 0.025));
    for (const { s, o } of sides) {
      const j = keep(new THREE.InstancedMesh(post, joint, 9));
      for (let i = 0; i < 9; i++) j.setMatrixAt(i, new THREE.Matrix4().makeTranslation(s * (HALF_W - 0.01), 2.5, FRONT + 1.6 * i));
      o.add(j);
    }
  }

  // ---- the wall of light behind the car: its number and the name, in its paint
  const board = drawing(2048, 512);
  const boardMat = keep(new THREE.MeshBasicMaterial({ map: board.tex, color: "#000000", fog: false }));
  mesh(new THREE.PlaneGeometry(9.2, 2.3), boardMat, 1.1, 1.42, BACK - 0.06).rotation.y = Math.PI;

  // ---- the floor, its bay and the pit-lane line
  const marks = drawing(1024, 2048);
  {
    const g = marks.g;
    // (pure red stands for the car's paint)
    const outline = (inset: number, width: number, colour: string) => {
      g.beginPath();
      g.moveTo(150 + inset, 1900 - inset);
      g.lineTo(874 - inset, 1900 - inset);
      g.lineTo(874 - inset, 420 + inset * 0.5);
      g.lineTo(512, 120 + inset * 1.5);
      g.lineTo(150 + inset, 420 + inset * 0.5);
      g.closePath();
      g.lineWidth = width;
      g.strokeStyle = colour;
      g.stroke();
    };
    outline(0, 26, "#e9e9e4");
    outline(36, 10, "#ff0000");
    // where the wheels stop
    g.fillStyle = "#e9e9e4";
    for (const x of [205, 709]) g.fillRect(x, 602, 110, 9);
  }
  const floor = new Reflector(keep(new THREE.PlaneGeometry(36, 36)), {
    color: "#2b2e33",
    multisample: full ? 4 : 2,
    clipBias: 0.002,
    shader: FLOOR,
  });
  floor.rotation.x = -Math.PI / 2;
  const ground = (floor.material as THREE.ShaderMaterial).uniforms;
  ground.uMarks.value = marks.tex;
  scene.add(floor);
  const lane = drawing(2048, 64);
  lane.g.fillStyle = "#c4141b";
  lane.g.fillRect(0, 0, 2048, 64);
  lane.g.fillStyle = "#f2f2ee";
  lane.g.font = "italic 900 44px 'Archivo Variable', Archivo, Arial, sans-serif";
  lane.g.textAlign = "center";
  lane.g.textBaseline = "middle";
  for (const x of [512, 1536]) lane.g.fillText("PIT LANE", x, 35);
  const laneMat = keep(new THREE.MeshBasicMaterial({ map: lane.tex, color: "#000000" }));
  const laneMesh = mesh(new THREE.PlaneGeometry(2 * HALF_W, 0.3), laneMat, 0, 0.004, FRONT);
  laneMesh.rotation.set(-Math.PI / 2, 0, Math.PI);

  // ---- the tyre sets down both sides, in their blankets, and the benches behind them
  const paintMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.5, envMapIntensity: 0.4 }));
  {
    const rubber = plain("#121316", 0.82);
    const blanket = plain("#23272d", 0.9);
    const at: THREE.Vector3[] = [];
    for (const z of [-2.2, -1.35, 1.9, 2.75, 3.6]) for (let k = 0; k < 4; k++) at.push(new THREE.Vector3(7.35, 0.18 + k * 0.37, z));
    const stack = (g: THREE.BufferGeometry, m: THREE.Material) => {
      keep(g);
      for (const { s, o } of sides) {
        const j = keep(new THREE.InstancedMesh(g, m, at.length));
        at.forEach((p, i) => j.setMatrixAt(i, new THREE.Matrix4().makeTranslation(s * p.x, p.y, p.z)));
        o.add(j);
      }
    };
    const profile = [[0.23, -0.17], [0.31, -0.18], [0.35, -0.15], [0.36, -0.1], [0.36, 0.1], [0.35, 0.15], [0.31, 0.18], [0.23, 0.17]].map(([x, y]) => new THREE.Vector2(x, y));
    stack(new THREE.LatheGeometry(profile, 36), rubber);
    stack(new THREE.CylinderGeometry(0.372, 0.372, 0.25, 36, 1, true), blanket);
    stack(new THREE.CylinderGeometry(0.375, 0.375, 0.045, 36, 1, true), paintMat);
    const cabinet = plain("#1d2127", 0.4);
    const steel = plain("#8d939b", 0.35);
    for (const { s, o } of sides) {
      mesh(new THREE.BoxGeometry(0.8, 0.92, 2.2), cabinet, s * 7.9, 0.5, 0.25, o);
      mesh(new THREE.BoxGeometry(0.86, 0.04, 2.26), steel, s * 7.88, 0.98, 0.25, o);
      for (let k = 0; k < 4; k++) mesh(new THREE.BoxGeometry(0.02, 0.025, 1.9), steel, s * 7.49, 0.3 + k * 0.17, 0.25, o);
    }
  }
  // a strip in the paint along the foot of the walls
  const strip = keep(new THREE.MeshBasicMaterial({ color: "#000000" }));
  for (const { s, o } of sides) mesh(new THREE.BoxGeometry(0.03, 0.04, BACK - FRONT), strip, s * (HALF_W - 0.02), 0.06, (BACK + FRONT) / 2, o);

  // ---- the door the room is seen through, and the beams the lamps hang from
  {
    const beam = plain("#22262c", 0.5);
    mesh(new THREE.BoxGeometry(2 * HALF_W + 1.2, 0.5, 0.3), beam, 0, 3.75, FRONT);
    for (const s of [-1, 1]) mesh(new THREE.BoxGeometry(0.45, 4, 0.3), beam, s * (HALF_W + 0.2), 2, FRONT);
    const across = keep(new THREE.InstancedMesh(keep(new THREE.BoxGeometry(2 * HALF_W, 0.16, 0.12)), beam, 7));
    for (let i = 0; i < 7; i++) across.setMatrixAt(i, new THREE.Matrix4().makeTranslation(0, 3.25, -3.6 + 2 * i));
    scene.add(across);
  }
  /** the wings on the back wall, off the car that is in: hung again with each car */
  const hung = new THREE.Group();
  scene.add(hung);
  let samples: Sample[] = [];
  const unhang = () => {
    for (const s of samples) s.dispose();
    samples = [];
    hung.clear();
  };
  const hang = (from: Car) => {
    unhang();
    (["2010s", "2000s", "1990s"] as const).forEach((style, i) => {
      const s = from.partSample("frontWing", style);
      if (!s) return;
      samples.push(s);
      const o = new THREE.Group();
      o.add(s.object);
      const box = new THREE.Box3().setFromObject(o);
      box.getCenter(s.object.position).negate();
      o.rotation.x = -0.9;
      o.position.set(ROOM.wings[0], 2.35 - i * 0.78, BACK - 0.5);
      hung.add(o);
    });
  };

  /** the lights: 0 dark, 1 all five lamps lit (the first lamp at 0.2, the second at 0.4...) */
  let level = 0;
  let levelTo = 0;
  const tint = new THREE.Color("#ff6a13");
  const applyLevel = () => {
    lamps.forEach((m, i) => m.color.setScalar(THREE.MathUtils.clamp(level * 5 - i, 0, 1) * 4));
    // in steps, as the lamps come on
    const lit = Math.min(1, Math.floor(level * 5 + 0.001) / 5 + 0.2 * Math.min(1, ((level * 5) % 1) * 3));
    scene.environmentIntensity = 0.05 + 0.95 * lit;
    key.intensity = 1.7 * lit;
    rim.intensity = 0.7 * lit;
    fill.intensity = 0.1 + 0.55 * lit;
    ground.uLevel.value = lit;
    boardMat.color.setScalar(0.12 + 0.88 * lit);
    laneMat.color.setScalar(0.1 + 0.6 * lit);
    panel.emissiveIntensity = 0.9 * lit;
    strip.color.copy(tint).multiplyScalar(0.1 + 0.9 * lit);
  };

  // ---- the car
  let built: Car | null = null;
  let model: CarModel | null = null;
  let axles: [number, number] = [-1.7, 1.7];
  let disposed = false;
  let blobs: THREE.Object3D[] = [];
  let spinning: THREE.Object3D[] = [];
  let want: GarageLook | null = null;
  /** how far the new coat has spread over the car (m); past its length it's done */
  const COVERED = 6.4;
  let coat = COVERED;
  const splash = new THREE.Vector3();
  /** the wall: LAPDLE and the number over the name of whose garage it is; no name, LAPDLE alone */
  const drawBoard = (paint: string, number: number | null, name: string | null) => {
    const { g } = board;
    const c = new THREE.Color(paint);
    // a dark paint would leave the wall black: a little light in it
    const hsl = c.getHSL({ h: 0, s: 0, l: 0 });
    const lit = `#${c.setHSL(hsl.h, hsl.s, Math.max(0.3, Math.min(0.8, hsl.l))).getHexString()}`;
    tint.set(lit);
    paintMat.color.set(paint);
    ground.uTint.value.set(lit);
    rim.color.set(lit).lerp(new THREE.Color("#ffffff"), 0.45);
    g.fillStyle = "#07080a";
    g.fillRect(0, 0, 2048, 512);
    const type = (px: number) => (g.font = `italic 900 ${px}px 'Archivo Variable', Archivo, 'Arial Black', Arial, sans-serif`);
    if ("fontStretch" in g) (g as CanvasRenderingContext2D & { fontStretch: string }).fontStretch = "expanded";
    g.textBaseline = "alphabetic";
    if (name) {
      const says = name.toUpperCase();
      type(112);
      g.fillStyle = "#f2f2ee";
      g.textAlign = "left";
      g.fillText(number ? `LAPDLE ${number}` : "LAPDLE", 60, 110);
      // (to the left, where a phone sees the wall)
      type(300);
      const px = Math.min(300, (300 * 1150) / g.measureText(says).width);
      type(px);
      g.fillStyle = lit;
      g.fillText(says, 60, 156 + px * 0.72);
    } else {
      type(430);
      g.textAlign = "center";
      g.fillStyle = lit;
      g.fillText("LAPDLE", 1024, 412, 1900);
    }
    // the wall is made of slats
    g.fillStyle = "rgba(7,8,10,0.55)";
    for (let y = 0; y < 512; y += 16) g.fillRect(0, y, 2048, 5);
    board.tex.needsUpdate = true;
  };

  const v = new THREE.Vector3();
  const w = new THREE.Vector3();
  const bring = (l: GarageLook, number: number | null) => {
    model = l.model;
    on.ready(false);
    levelTo = 0;
    const next = buildCarF1(full ? "full" : "lite", { ...l, tyreBand: SOFT_RED });
    next.setPrepare(async (o) => {
      if (built === next) await renderer.compileAsync(o, camera, scene);
      renderer.shadowMap.needsUpdate = true;
    });
    next.setMarks();
    next.setNumber(number);
    void next.ready.then(async () => {
      if (disposed || model !== l.model) return next.dispose();
      // the lights go down on the old car before the new one stands there
      while (level > 0.02 && !disposed) await new Promise(requestAnimationFrame);
      if (disposed || model !== l.model) return next.dispose();
      if (built) {
        rack.setCar(null);
        unhang();
        scene.remove(built.car);
        built.dispose();
      }
      built = next;
      scene.add(next.car);
      const [f, r] = ["wheel-FL", "wheel-RL"].map((n) => next.wheels.find((o) => o.name === n)?.getWorldPosition(v).z);
      axles = [f ?? -1.7, r ?? 1.7];
      blobs = next.car.children.filter((o) => o.renderOrder === 2);
      spinning = next.wheels.filter((o) => o.name.startsWith("wheel-R"));
      coat = COVERED;
      next.setLook({ ...(want ?? l), parts: undefined });
      next.setParts((want ?? l).parts);
      next.setGloss(1, 0.06);
      hang(next);
      await renderer.compileAsync(scene, camera).catch(() => {});
      if (disposed || built !== next) return;
      renderer.shadowMap.needsUpdate = true;
      rack.setCar(next);
      levelTo = 1;
      if (still) {
        level = 1;
        applyLevel();
      }
      // a new car is shown from its best side, the camera coming round to it as the lamps light up
      if (view === "car") {
        go("car");
        if (!still) {
          at.az = goal.az + 0.9;
          at.dist = goal.dist * 1.15;
        }
      }
      // the first time, in from the pit lane as they do
      if (view === "room" && !still && !entered) {
        at.dist = goal.dist * 1.45;
        at.az = goal.az - 0.3;
      }
      entered = true;
      on.ready(true);
    }, () => {
      if (!disposed && model === l.model) model = null; // offline: another press tries again
    });
  };

  // ---- the camera
  const camera = new THREE.PerspectiveCamera(28, 1, 0.1, 60);
  const rack = buildRack(scene, camera, still);
  const at = { az: Math.PI + 1.7, el: 0.1, dist: 9, x: 0, y: 0.45, z: 0 };
  const goal = { ...at };
  let view: GarageView = "room";
  let entered = false;
  /** the angle the room is seen from: it is looked round only so far, or a wall would be in the way */
  let front = 0;
  let zoom = 1;
  let size = { w: 1, h: 1, cover: 0, side: 0 };
  /** when it was last turned, and the angle it was left at: it sways round that by itself */
  let turned = -1e9;
  let rest = 0;
  const frameView = () => {
    const tan = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const s = VIEWS[view];
    // the panel covers the bottom of the picture: what's above it is what counts
    const free = Math.max(0.35, 1 - size.cover / size.h);
    // (held upright, a phone sees the middle of the room)
    const wide = view === "room" ? s.wide * THREE.MathUtils.clamp(camera.aspect / 1.5, 0.46, 1) : s.wide;
    goal.dist = Math.max(wide / (2 * tan * camera.aspect * (1 - size.side / size.w)), s.high / (2 * tan * free)) * zoom + (view === "car" ? 1 : view === "room" ? 0 : 0.6);
  };
  const go = (next: GarageView) => {
    view = next;
    zoom = 1;
    const s = VIEWS[next];
    [goal.x, goal.y, goal.z] = s.at;
    goal.el = s.el;
    // the short way round, and on the side the camera is already on
    const side = Math.sin(at.az) < -0.05 && next !== "car" && next !== "room" ? -1 : 1;
    if (side < 0) goal.x = -goal.x;
    goal.az = at.az + Math.atan2(Math.sin(side * s.az - at.az), Math.cos(side * s.az - at.az));
    front = goal.az;
    aimed = false;
    canvas.style.cursor = "";
    turned = performance.now();
    frameView();
    if (still) Object.assign(at, goal);
  };
  const resize = () => {
    size = { ...size, w: Math.max(1, canvas.clientWidth), h: Math.max(1, canvas.clientHeight) };
    renderer.setPixelRatio(ratio);
    renderer.setSize(size.w, size.h, false);
    // the mirror: three quarters of the picture's pixels, half on a phone
    const share = ratio * (full ? 0.75 : 0.5);
    floor.getRenderTarget().setSize(Math.round(size.w * share), Math.round(size.h * share));
    camera.aspect = size.w / size.h;
    // never narrower than 33 degrees across, or on a phone held upright the camera would stand outside the garage
    camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.max(Math.tan(THREE.MathUtils.degToRad(17)), Math.tan(THREE.MathUtils.degToRad(16.5)) / camera.aspect)));
    camera.setViewOffset(size.w, size.h, size.side / 2, size.cover / 2, size.w, size.h);
    frameView();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(canvas);

  // ---- hands on the car: drag round it, pinch or wheel closer, press a part
  const held = new Map<number, { x: number; y: number }>();
  let travelled = 0;
  let pinch = 0;
  const spin = { az: 0, el: 0 };
  const turn = (dx: number, dy: number) => {
    goal.az -= dx;
    goal.el = THREE.MathUtils.clamp(goal.el + dy, 0.03, view === "room" ? Math.asin(1.6 / goal.dist) : 1.25);
    // (from under the door's beam)
    if (view === "room") goal.az = THREE.MathUtils.clamp(goal.az, front - 0.8, front + 0.35);
    turned = performance.now();
  };
  const closer = (k: number) => {
    zoom = THREE.MathUtils.clamp(zoom * k, view === "room" ? 0.7 : 0.5, view === "room" ? 1.1 : 1.25);
    turned = performance.now();
    frameView();
  };
  /** from the door the whole car is one thing to press */
  let aimed = false;
  const ray = new THREE.Raycaster();
  const BODY = new THREE.Box3(new THREE.Vector3(-0.72, 0.05, -2.9), new THREE.Vector3(0.72, 0.95, 2.6));
  const WHOLE = new THREE.Box3(new THREE.Vector3(-1.1, 0, -3), new THREE.Vector3(1.1, 1.15, 2.7));
  const point = (x: number, y: number) => ray.setFromCamera(new THREE.Vector2((x / size.w) * 2 - 1, 1 - (y / size.h) * 2), camera);
  const onCar = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    point(e.clientX - r.left, e.clientY - r.top);
    return ray.ray.intersectsBox(WHOLE);
  };
  const down = (e: PointerEvent) => {
    if (!held.size) travelled = 0;
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.setPointerCapture(e.pointerId);
    spin.az = spin.el = 0;
    pinch = 0;
  };
  const move = (e: PointerEvent) => {
    const was = held.get(e.pointerId);
    if (!was) {
      aimed = view === "room" && level > 0.9 && onCar(e);
      canvas.style.cursor = aimed ? "pointer" : "";
      return;
    }
    const [dx, dy] = [e.clientX - was.x, e.clientY - was.y];
    held.set(e.pointerId, { x: e.clientX, y: e.clientY });
    travelled += Math.abs(dx) + Math.abs(dy);
    if (held.size === 2) {
      const [a, b] = [...held.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) closer(pinch / d);
      pinch = d;
      return;
    }
    spin.az = dx * 0.006;
    spin.el = dy * 0.004;
    turn(spin.az, spin.el);
  };
  const up = (e: PointerEvent) => {
    held.delete(e.pointerId);
    if (still) spin.az = spin.el = 0;
    if (e.type !== "pointerup" || travelled > 8) return;
    // a press: the nearest part under it that faces the camera
    const r = canvas.getBoundingClientRect();
    if (view === "room" && onCar(e)) return on.enter();
    let best: [Spot | RoomSpot, number] | null = null;
    for (const s of spotsNow()) {
      const p = project(s);
      const d = Math.hypot(p.x - (e.clientX - r.left), p.y - (e.clientY - r.top));
      if (p.seen && d < Math.max(44, size.w * 0.07) && (!best || d < best[1])) best = [s, d];
    }
    if (best) on.spot(best[0]);
  };
  const wheel = (e: WheelEvent) => {
    e.preventDefault();
    closer(Math.exp(e.deltaY * 0.0012));
  };
  const keys = (e: KeyboardEvent) => {
    const step: Record<string, () => void> = { ArrowLeft: () => turn(-0.18, 0), ArrowRight: () => turn(0.18, 0), ArrowUp: () => turn(0, 0.1), ArrowDown: () => turn(0, -0.1), "+": () => closer(0.88), "-": () => closer(1.14) };
    if (!step[e.key]) return;
    e.preventDefault();
    step[e.key]();
  };
  canvas.addEventListener("pointerdown", down);
  canvas.addEventListener("pointermove", move);
  canvas.addEventListener("pointerup", up);
  canvas.addEventListener("pointercancel", up);
  canvas.addEventListener("wheel", wheel, { passive: false });
  canvas.addEventListener("keydown", keys);

  const spotsNow = (): readonly (Spot | RoomSpot)[] => (view === "room" ? ROOM_SPOTS : SPOTS);
  /** where a spot is on the canvas (px), and whether it faces the camera */
  const project = (s: Spot | RoomSpot) => {
    if (s in ROOM) {
      v.set(...ROOM[s as RoomSpot]).project(camera);
      return { x: ((v.x + 1) / 2) * size.w, y: ((1 - v.y) / 2) * size.h, seen: Math.abs(v.x) < 0.92 };
    }
    const { at: p, faces } = PLACES[s as Spot];
    const side = camera.position.x < 0 ? -1 : 1;
    v.set(p[0] * side, p[1], axles[0] + p[2] * (axles[1] - axles[0]));
    w.copy(camera.position).sub(v).normalize();
    const seen = !faces || w.x * faces[0] * side + w.y * faces[1] + w.z * faces[2] > 0.12;
    v.project(camera);
    return { x: ((v.x + 1) / 2) * size.w, y: ((1 - v.y) / 2) * size.h, seen };
  };

  // ---- the engine: the car up on its stands, the rear wheels turning, the whole of it trembling with the revs
  let revs = 0;
  let speed = 0;
  let lift = 0;
  let knock = 9;
  let twirl = 0;
  const stands = new THREE.Group();
  {
    const steel = plain("#7f868f", 0.4);
    for (const z of [-1.25, 1.55]) {
      mesh(new THREE.BoxGeometry(0.7, 0.05, 0.1), steel, 0, 0.13, z, stands);
      for (const x of [-0.3, 0.3]) mesh(new THREE.BoxGeometry(0.06, 0.13, 0.32), steel, x, 0.065, z, stands);
    }
    stands.visible = false;
    scene.add(stands);
  }

  /** the change that waits for what was picked to reach the car, and whether that is paint, which spreads from where it lands */
  let arriving: (() => void) | null = null;
  let wet = false;
  const put = (l: GarageLook, number: number | null, name: string | null) => {
    const refit = !want || JSON.stringify(want.parts) !== JSON.stringify(l.parts);
    want = l;
    drawBoard(l.paint, number, name);
    applyLevel();
    if (l.model !== model) return bring(l, number);
    if (!built) return;
    if (wet && !still) {
      built.startWave(splash.x, splash.y, splash.z);
      coat = 0;
    }
    built.setLook({ ...l, parts: undefined });
    if (refit) {
      built.setParts(l.parts);
      renderer.shadowMap.needsUpdate = true;
    }
    built.setNumber(number);
  };

  let raf = 0;
  let last = performance.now();
  let slow = 0;
  let paints: ((s: Spot | RoomSpot, x: number, y: number, seen: boolean) => void) | null = null;
  const frame = () => {
    const t = performance.now();
    const real = (t - last) / 1000;
    const dt = Math.min(0.05, real);
    last = t;
    // a device that can't keep up (more than one frame in five late, so under about 50 a second) gets fewer pixels, once
    // the lights are on
    if (level === 1 && ratio > 1 && real < 0.5) {
      slow = real > 0.024 ? slow + 1 : Math.max(0, slow - 0.25);
      if (slow > 40) {
        ratio = Math.max(1, ratio - 0.25);
        slow = 0;
        resize();
      }
    }
    // the lamps come on in a second and a bit, and go out together
    if (level !== levelTo) {
      level = levelTo ? Math.min(1, level + dt / 1.25) : Math.max(0, level - dt / 0.28);
      applyLevel();
    }
    if (coat < COVERED && built) {
      coat = still ? COVERED : Math.min(COVERED, coat + dt * (2.4 + coat * 1.6));
      built.wave(coat < COVERED ? coat : 1e4);
      sweep.position.set(splash.x * 2.2, splash.y + 0.9, splash.z);
      sweep.intensity = 9 * (1 - coat / COVERED);
    }
    if (!held.size) {
      const f = Math.exp(-dt * 5);
      if (Math.abs(spin.az) > 1e-4 || Math.abs(spin.el) > 1e-4) turn(spin.az * dt * 60, spin.el * dt * 60);
      spin.az *= f;
      spin.el *= f;
      const idle = (t - turned) / 1000 - 4;
      if (idle < 0) rest = goal.az;
      else if (!still && view === "car") goal.az = rest + 0.75 * Math.sin(idle * 0.2);
      else if (!still && view === "room") goal.az = THREE.MathUtils.clamp(rest + 0.14 * Math.sin(idle * 0.22), front - 0.8, front + 0.35);
    }
    const k = 1 - Math.exp(-dt * (held.size ? 18 : 4.2));
    for (const c of ["az", "el", "dist", "x", "y", "z"] as const) at[c] += (goal[c] - at[c]) * k;
    // (from the door the back wall is twice as far off)
    fog.far = THREE.MathUtils.clamp(at.dist * 2 + 15, 27, 48);
    fog.near = fog.far * 0.41;
    const glow = ground.uAimed;
    glow.value += ((aimed ? 1 : 0) - glow.value) * (still ? 1 : 1 - Math.exp(-dt * 9));
    camera.position.set(at.x + at.dist * Math.sin(at.az) * Math.cos(at.el), Math.max(0.12, at.y + at.dist * Math.sin(at.el)), at.z + at.dist * Math.cos(at.az) * Math.cos(at.el));
    camera.lookAt(at.x, at.y, at.z);
    camera.updateMatrixWorld();
    for (const { s, o } of sides) o.visible = camera.position.x * s < 6;
    if (built) {
      const up = view === "engine" ? 0.11 : 0;
      lift = still ? up : lift + (up - lift) * (1 - Math.exp(-dt * 6));
      built.car.position.y = lift;
      for (const b of blobs) b.position.y = 0.006 - lift;
      stands.visible = lift > 0.09;
      const shake = still ? 0 : revs * 0.0011;
      // a part put on: the car nods on its suspension
      knock += dt;
      const nod = still || knock > 1 ? 0 : 0.012 * Math.exp(-knock * 6) * Math.sin(knock * 24);
      built.setAttitude(Math.sin(t * 0.21) * shake * 0.4 + nod * 0.5, Math.sin(t * 0.33) * shake, Math.sin(t * 0.27) * shake - nod);
      // new wheels: spun once by hand
      if (twirl > 0) {
        const left = Math.max(0, twirl - dt / 1.1);
        for (const o of built.wheels) o.rotation.x -= 2 * Math.PI * (twirl ** 3 - left ** 3);
        twirl = left;
      }
      for (const o of spinning) o.rotation.x -= (speed / 0.36) * dt;
      built.setSpinBlur((speed / 0.36) * dt);
      built.updateLights(t / 1000);
    }
    rack.tint(strip.color);
    rack.frame(t, dt, size.w, size.h);
    renderer.render(scene, camera);
    if (paints) for (const s of spotsNow()) {
      const p = project(s);
      paints(s, p.x, p.y, p.seen && level > 0.9);
    }
  };
  const loop = () => {
    raf = requestAnimationFrame(loop);
    frame();
  };
  resize();
  go("room");
  at.dist = goal.dist * 1.15;
  applyLevel();
  raf = requestAnimationFrame(loop);

  return {
    /** the car as the garage has it now: brought in if it's another one, repainted or refitted if it's the same (once what was picked has reached it) */
    set(l: GarageLook, number: number | null, name: string | null) {
      if (l.model === model && rack.flying()) arriving = () => put(l, number, name);
      else put(l, number, name);
    },
    /** what can be picked, standing where the page's buttons are */
    rack: { show: rack.show, select: rack.select, hover: rack.hover, hold: rack.hold },
    /** number i on the rack goes to the car: followed by set() with it on. `drop`: let go at a point of the picture (px) */
    take(i: number, item: RackItem, aim: Coloured = "paint", drop?: { x: number; y: number }) {
      if (!built) return;
      const side = camera.position.x < 0 ? -1 : 1;
      const to = new THREE.Matrix4();
      built.car.updateMatrixWorld(true);
      if (item.kind === "paint") {
        const p = AIM[aim];
        splash.set(p[0] * side, p[1], axles[0] + p[2] * (axles[1] - axles[0]));
        // thrown by hand: it lands where it was let go, if that is on the car
        if (drop) {
          point(drop.x, drop.y);
          const hit = ray.ray.intersectBox(BODY, v);
          if (hit) splash.copy(hit);
        }
        to.compose(splash, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -side * Math.PI / 2, 0)), new THREE.Vector3().setScalar(0.3));
      } else if (item.kind === "wheel") {
        const hub = built.front.find((o) => o.position.x * side > 0);
        if (hub) to.copy(hub.matrixWorld);
        // (the sample's outer face looks to -x)
        if (side > 0) to.multiply(new THREE.Matrix4().makeRotationY(Math.PI));
      } else if (item.kind === "picture") {
        const front = item.at === "frontWing";
        to.compose(v.set(0, front ? 0.35 : 0.75, front ? axles[0] - 0.7 : axles[1] + 0.35), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, at.az, 0)), w.setScalar(1));
      } else to.copy(built.car.matrixWorld);
      if (item.kind === "car") splash.set(0, 0.4, axles[0] - 0.8);
      wet = item.kind === "paint";
      rack.fly(i, to, { roll: item.kind === "wheel", shrink: wet || item.kind === "picture" }, () => {
        const next = arriving;
        arriving = null;
        if (item.kind === "wheel") twirl = still ? 0 : 1;
        if (item.kind !== "paint") knock = 0;
        next?.();
        wet = false;
      });
    },
    /** move the camera to what's being worked on */
    look: go,
    /** the panels over the bottom and the right of the picture (px): the car is framed clear of them */
    cover(px: number, side = 0) {
      size.cover = px;
      size.side = side;
      resize();
    },
    /** the engine running: its revs (0 to 1) and how fast the wheels turn (m/s) */
    run(r: number, v: number, braking: boolean) {
      revs = r;
      speed = v;
      built?.setRearLights(braking ? "harvest" : "off");
    },
    /** called every frame with where each spot is */
    spots(fn: typeof paints) {
      paints = fn;
    },
    /** the car as it stands, as a picture without the panel over it */
    async picture(): Promise<Blob | null> {
      const [W, H] = size.w > size.h ? [1920, 1080] : [1080, 1350];
      renderer.setPixelRatio(1);
      renderer.setSize(W, H, false);
      camera.aspect = W / H;
      camera.clearViewOffset();
      const fov = camera.fov;
      camera.fov = 2 * THREE.MathUtils.radToDeg(Math.atan(Math.max(Math.tan(THREE.MathUtils.degToRad(17)), Math.tan(THREE.MathUtils.degToRad(16.5)) / camera.aspect)));
      camera.updateProjectionMatrix();
      camera.layers.disable(1);
      renderer.render(scene, camera);
      camera.layers.enable(1);
      const blob = new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
      camera.fov = fov;
      resize();
      frame();
      return blob;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      canvas.removeEventListener("pointerdown", down);
      canvas.removeEventListener("pointermove", move);
      canvas.removeEventListener("pointerup", up);
      canvas.removeEventListener("pointercancel", up);
      canvas.removeEventListener("wheel", wheel);
      canvas.removeEventListener("keydown", keys);
      rack.dispose();
      unhang();
      built?.dispose();
      floor.dispose();
      for (const d of disposables) d.dispose();
      renderer.dispose();
    },
  };
}
