import { yieldToPlayer } from "./quiet";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CONDITION_CARS, type GameTrack, prepareTrack, resolveLine, simulateLap } from "@apex/engine";
import type { SceneryData } from "../game/surroundings";
import { FLORA_BY_TRACK, type Species, pickSpecies } from "../game/trees";
import { type StandParts, buildCrowd, buildGrandstand, standPieces } from "./grandstand";
import { type TreeInstance, type TreeKind, buildTreeImpostors } from "./treeImpostors";
import { buildBanking, ovalChain } from "./monzaBanking";
import { ferrisWheel, observationTower } from "./landmarks3d";
import { type Station, extrude, groundAt, inside, polygon, setGround, smooth, strip, toWorld, wall } from "./geometry";
import { type Surfaces, bandAlpha, boardTextures, distanceBoard, fenceAlpha, kerbTexture, surfaceTextures } from "./textures";
import concreteBarrierUrl from "./assets/concrete-road-barrier-polyhaven.glb?url";
import startGantryUrl from "./assets/start-finish-gantry-innerscene.glb?url";

/**
 * A whole circuit in 3D, for the full lap (Daily Quali): the real ground under it, the road all the way round with its
 * kerbs, run-off, gravel and barriers, the start line and the grid, and the real surroundings from OpenStreetMap
 * (data/scenery, © OpenStreetMap contributors, ODbL): woods as trees, grandstands full of people, buildings, water,
 * roads and the pit lane. Coordinates are the track's own metres (x east, y north), as three's (x, -z), y up; heights
 * are relative to the start line.
 */

// ---------------------------------------------------------------------------------------------------------------
// The ground (tools/track-builder/src/build-circuit-terrain.ts)
// ---------------------------------------------------------------------------------------------------------------
const grids = import.meta.glob<string>("../game/circuit3d/*.bin", { query: "?url", import: "default" });
const metas = import.meta.glob<CircuitGridMeta>("../game/circuit3d/*.json", { import: "default" });

interface CircuitGridMeta {
  x0: number;
  y0: number;
  step: number;
  nx: number;
  ny: number;
  /** metres per stored unit (0.01: centimetres) */
  unit: number;
  /** the road's height at every centre-line point (stored units) */
  road: number[];
}

export class CircuitGround {
  constructor(
    readonly meta: CircuitGridMeta,
    private readonly dm: Int16Array,
  ) {}

  /** The ground's height (m) at a point (track metres); outside the grid, the nearest edge. */
  at(x: number, y: number): number {
    const { x0, y0, step, nx, ny } = this.meta;
    const fx = Math.min(nx - 1.001, Math.max(0, (x - x0) / step));
    const fy = Math.min(ny - 1.001, Math.max(0, (y - y0) / step));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const d = this.dm;
    const a = d[j * nx + i];
    const b = d[j * nx + i + 1];
    const c = d[(j + 1) * nx + i];
    const e = d[(j + 1) * nx + i + 1];
    return ((a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + e * u) * v) * this.meta.unit;
  }

  /** The grid's extent (track metres). */
  get box(): [number, number, number, number] {
    const { x0, y0, step, nx, ny } = this.meta;
    return [x0, y0, x0 + (nx - 1) * step, y0 + (ny - 1) * step];
  }

  /** The mean height round the grid's edge: where the world beyond it sits. */
  edgeMean(): number {
    const { nx, ny } = this.meta;
    let s = 0;
    let n = 0;
    for (let i = 0; i < nx; i += 4) {
      s += this.dm[i] + this.dm[(ny - 1) * nx + i];
      n += 2;
    }
    for (let j = 0; j < ny; j += 4) {
      s += this.dm[j * nx] + this.dm[j * nx + nx - 1];
      n += 2;
    }
    return (s / n) * this.meta.unit;
  }
}

/** A circuit's ground, or null where none was built. */
export async function loadCircuitGround(trackId: string): Promise<CircuitGround | null> {
  const bin = grids[`../game/circuit3d/${trackId}.bin`];
  const meta = metas[`../game/circuit3d/${trackId}.json`];
  if (!bin || !meta) return null;
  const [url, m] = await Promise.all([bin(), meta()]);
  const buf = await (await fetch(url)).arrayBuffer();
  return new CircuitGround(m, new Int16Array(buf));
}

// ---------------------------------------------------------------------------------------------------------------
// The world
// ---------------------------------------------------------------------------------------------------------------
export interface CircuitWorldOptions {
  wet: boolean;
  street: boolean;
  /** "full" on computers; "lite" on phones: a coarser ground and fewer trees */
  detail: "full" | "lite";
  /** at most this many trees (default by detail) */
  maxTrees?: number;
  /** the trees' impostor atlases (game3d/treeImpostors.ts); no trees without them */
  treeAtlases?: Partial<Record<TreeKind, THREE.Texture>>;
  /** a city round the circuit (Interlagos in São Paulo): blocks fill the land the map leaves empty beyond the track */
  city?: boolean;
  /** a night race: lit windows in the glazed blocks and the pit building */
  night?: boolean;
  /** this circuit's own trackside colours: its kerb stripes and the painted strip outside the exit kerbs */
  look?: TrackLook;
}

export interface TrackLook {
  kerb: [string, string];
  /** the painted run-off strip beyond the exit kerbs, and how far out it reaches (m) */
  apron: string;
  apronTo: number;
  /** a dense forest (the Ardennes): woods planted closer together, and more trees drawn */
  forest?: boolean;
  /** the asphalt photo's brightness (r, g, b multipliers; 7 is the default grey): an older, darker, warmer surface */
  asphalt?: [number, number, number];
  /** the grass photo's tint: a lusher green */
  grass?: string;
  /** the trees' colour (r, g, b multipliers on the scanned trees) */
  trees?: [number, number, number];
  /** armco all round, no Tecpro blocks or boards (the Ardennes look) */
  armco?: boolean;
  /** asphalt run-off out to the barrier on the outside of corners, instead of gravel */
  paved?: boolean;
  /** the run-off asphalt's tint */
  runoff?: string;
  /** the grandstand seats' colour, how full the stands are (1 = the default crowd), the pit building's walls */
  seats?: string;
  crowd?: number;
  pits?: string;
  /** the houses' wall colour (default: the mixed building walls) */
  houses?: string;
}

/** circuits with their own trackside paint (the others keep red and white kerbs and green astroturf) */
export const TRACK_LOOKS: Record<string, TrackLook> = {
  // Spa: red and yellow kerbs, and the wide green-blue painted run-off at the exits
  spa: { kerb: ["#c8241c", "#e8c21a"], apron: "#4f9e8c", apronTo: 6, forest: true, asphalt: [4.85, 4.8, 4.7], grass: "#a8cdaa", trees: [0.92, 1.06, 0.86], armco: true, paved: true, runoff: "#9c968e", seats: "#5d636b", crowd: 0.3, pits: "#9a9fa3", houses: "#e9e6df" },
  // Monza: red and white kerbs, the green scraping strip, in the woods of the royal park; a new, dark surface (2024); the tifosi fill it
  monza: { kerb: ["#c8241c", "#e8e6df"], apron: "#3c8a4a", apronTo: 4, forest: true, asphalt: [5.6, 5.6, 5.6], grass: "#d4e2c4" },
  // Imola: in the park beside the river, the hills wooded; red tiles on the houses
  imola: { kerb: ["#c8241c", "#e8e6df"], apron: "#3c8a4a", apronTo: 3.5, forest: true, grass: "#d0e0c0", houses: "#e3d6bf" },
  // Silverstone: old airfield, wide open, lush English grass, big paved run-offs
  silverstone: { kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 4, grass: "#cfe2bf", paved: true, runoff: "#b4b0aa" },
  // Suzuka: red and white kerbs, gravel traps, wooded hills round the figure of eight
  suzuka: { kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 3.5, grass: "#cfe0bf", trees: [0.9, 1.02, 0.86] },
  // Zandvoort: in the dunes by the North Sea: pale, sandy dune grass, gravel, few trees
  zandvoort: { kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 3.5, grass: "#e9e6c8", trees: [0.95, 0.98, 0.85] },
  // Hungaroring: a dry bowl in summer: straw-coloured grass, dusty
  hungaroring: { kerb: ["#c8241c", "#e8e6df"], apron: "#3a8a4c", apronTo: 3.5, grass: "#e8e2bc", trees: [1.02, 1.0, 0.84], houses: "#e6dccb" },
  // Red Bull Ring: wide asphalt run-offs in the Styrian hills, forest on the slopes
  "red-bull-ring": { kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 4, forest: true, grass: "#d2e4c2", paved: true, runoff: "#a9a6a2" },
  // Barcelona: Mediterranean, dry and pale, paved run-offs
  barcelona: { kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 4, grass: "#e6e2c2", paved: true, runoff: "#b8b2a8", houses: "#ece2cf" },
  // Interlagos: green and yellow kerbs (Brazil's colours)
  interlagos: { kerb: ["#2e8b3e", "#f0c81c"], apron: "#2f8a45", apronTo: 3.5, grass: "#d6e4c0" },
  // Austin: red, white and blue stripes painted on the run-off; dry Texas grass
  austin: { kerb: ["#c8241c", "#e8e6df"], apron: "#2c4f9e", apronTo: 5, grass: "#e6e2c2", paved: true, runoff: "#aaa59e" },
  // Yas Marina: paved run-offs, desert all round
  "yas-marina": { kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 4, paved: true, runoff: "#b0aaa2" },
};

/** the circuits in the middle of a city, whose map stops at the circuit's edge */
export const CITY_CIRCUITS = new Set(["interlagos"]);

export interface CircuitWorld {
  group: THREE.Group;
  /** each side's barrier line (track metres), round the lap */
  barriers: [number, number][][];
  /** move what moves (the marshals' flags) to time t (s) */
  update(t: number): void;
  /** where the grandstands are (three's world coordinates, their crowd's middle), for the crowd's sound */
  stands: THREE.Vector3[];
  /** the centre line with its heights, for placing the car (track metres, metres up) */
  line: { x: number[]; y: number[]; h: number[]; s: number[] };
  dispose(): void;
}

const near2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;

const yieldToPage = yieldToPlayer;
// a tap waits for whatever holds the page: let it through every 40 ms or so of building (one second blocks on a laptop
// were several on a phone)
let sliceFrom = 0;
const yieldIfLong = async () => {
  if (performance.now() - sliceFrom < 40) return;
  await yieldToPage();
  sliceFrom = performance.now();
};

export async function buildCircuitWorld(track: GameTrack, ground: CircuitGround | null, osm: SceneryData | null, photo: Surfaces, o: CircuitWorldOptions): Promise<CircuitWorld> {
  const mark = (stage: string) => {
    if ((window as Window & { __lap3dDebug?: boolean }).__lap3dDebug) performance.mark(`lap3d:world-${stage}`);
  };
  mark("start");
  const group = new THREE.Group();
  const disposables: { dispose(): void }[] = [];
  const keep = <T extends { dispose(): void }>(x: T) => (disposables.push(x), x);
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, opts: { cast?: boolean; order?: number } = {}) => {
    const x = new THREE.Mesh(keep(g), m);
    x.receiveShadow = true;
    x.castShadow = opts.cast ?? false;
    if (opts.order !== undefined) x.renderOrder = opts.order;
    group.add(x);
    return x;
  };
  const tex = surfaceTextures(o.wet);
  for (const t of Object.values(tex)) keep(t);
  const wetRough = (r: number) => (o.wet ? r * 0.45 : r);

  const cl = track.centerline;
  const L = track.leftBoundary;
  const R = track.rightBoundary;
  const N = cl.length;
  const step = track.lengthMeters / N;
  const sAt = (i: number) => i * step;

  // the centre line in 25 m cells, for "how far from the track" and "which part of the lap is this": a dense grid over
  // the line's box (numbers, not string keys: this is asked tens of thousands of times while the world builds)
  const CELL = 25;
  let cx0 = Infinity, cy0 = Infinity, cx1 = -Infinity, cy1 = -Infinity;
  for (const [x, y] of cl) {
    cx0 = Math.min(cx0, Math.floor(x / CELL));
    cy0 = Math.min(cy0, Math.floor(y / CELL));
    cx1 = Math.max(cx1, Math.floor(x / CELL));
    cy1 = Math.max(cy1, Math.floor(y / CELL));
  }
  const GW = cx1 - cx0 + 1;
  const GH = cy1 - cy0 + 1;
  const cells: number[][] = Array.from({ length: GW * GH }, () => []);
  for (let i = 0; i < N; i++) cells[(Math.floor(cl[i][1] / CELL) - cy0) * GW + Math.floor(cl[i][0] / CELL) - cx0].push(i);
  const cellAt = (gx: number, gy: number) => (gx < cx0 || gx > cx1 || gy < cy0 || gy > cy1 ? null : cells[(gy - cy0) * GW + gx - cx0]);
  /**
   * The nearest centre-line point within `r` metres, and its squared distance, or [-1, Infinity]. Searched in rings
   * of cells outwards, stopping once a ring can't hold anything nearer than the best so far.
   */
  const nearestIndex = (x: number, y: number, r: number, skip?: (i: number) => boolean): [number, number] => {
    const gx = Math.floor(x / CELL);
    const gy = Math.floor(y / CELL);
    const k = Math.ceil(r / CELL);
    let best = -1;
    let bd = r * r;
    const visit = (a: number, b: number) => {
      const list = cellAt(gx + a, gy + b);
      if (!list) return;
      for (const i of list) {
        if (skip?.(i)) continue;
        const d = near2(cl[i][0], cl[i][1], x, y);
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
    };
    for (let ring = 0; ring <= k; ring++) {
      // every point in this ring is at least (ring - 1) cells away
      const nearest = (ring - 1) * CELL;
      if (ring > 1 && nearest * nearest > bd) break;
      if (ring === 0) {
        visit(0, 0);
        continue;
      }
      for (let a = -ring; a <= ring; a++) {
        visit(a, -ring);
        visit(a, ring);
      }
      for (let b = -ring + 1; b <= ring - 1; b++) {
        visit(-ring, b);
        visit(ring, b);
      }
    }
    return [best, best < 0 ? Infinity : bd];
  };
  // ---- the road's height: the lap's profile, smoothed once more (Gaussian, sigma 15 m), followed along the line
  // between its points; the ground blends from it to the real terrain away from the track. A car on it rides a smooth
  // road (the grid alone, in steps and in 5 m cells, shook it like a road full of holes).
  const profile = (() => {
    if (!ground) return new Float64Array(N);
    const raw = ground.meta.road.map((v) => v * ground.meta.unit);
    const sigma = 15 / step;
    const w = Math.ceil(3 * sigma);
    const kern = Array.from({ length: 2 * w + 1 }, (_, k) => Math.exp(-((k - w) ** 2) / (2 * sigma * sigma)));
    const ks = kern.reduce((a, b) => a + b, 0);
    return Float64Array.from(raw, (_, i) => kern.reduce((a, kv, k) => a + kv * raw[(i + k - w + N) % N], 0) / ks);
  })();
  const FLAT_IN = 26;
  const FLAT_TO = 70;
  /** the road's height under (x, y) and how far that is from the centre line, or null off the track */
  const roadAt = (x: number, y: number, r: number): [number, number] | null => {
    const [best, bd] = nearestIndex(x, y, r);
    if (best < 0) return null;
    let h = profile[best];
    let dist = Math.sqrt(bd);
    for (const j of [(best - 1 + N) % N, (best + 1) % N]) {
      const [ax, ay] = cl[best];
      const ex = cl[j][0] - ax;
      const ey = cl[j][1] - ay;
      const len2 = ex * ex + ey * ey;
      if (!len2) continue;
      const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2));
      const d = Math.hypot(x - ax - ex * u, y - ay - ey * u);
      if (u > 0 && d <= dist + 1e-6) {
        dist = d;
        h = profile[best] * (1 - u) + profile[j] * u;
      }
    }
    return [h, dist];
  };
  setGround(
    ground
      ? (x, y) => {
          const t0 = ground.at(x, y);
          const r = roadAt(x, y, FLAT_TO);
          if (!r) return t0;
          const t = Math.min(1, Math.max(0, (FLAT_TO - r[1]) / (FLAT_TO - FLAT_IN)));
          const k = t * t * (3 - 2 * t);
          return t0 * (1 - k) + r[0] * k;
        }
      : () => 0,
  );

  // the distance to the track on a 10 m grid, out to 420 m (further is "far")
  const DF = 10;
  const DFR = 420;
  const [bx0, by0, bx1, by1] = ground ? ground.box : [-3000, -3000, 3000, 3000];
  const dfx = Math.ceil((bx1 - bx0) / DF) + 1;
  const dfy = Math.ceil((by1 - by0) / DF) + 1;
  const dfield = new Float32Array(dfx * dfy).fill(DFR * DFR);
  {
    const r = Math.ceil(DFR / DF);
    for (let i = 0; i < N; i += 4) {
      if (i > 0 && i % 128 === 0) await yieldToPage();
      const ci = Math.round((cl[i][0] - bx0) / DF);
      const cj = Math.round((cl[i][1] - by0) / DF);
      for (let b = Math.max(0, cj - r); b <= Math.min(dfy - 1, cj + r); b++)
        for (let a = Math.max(0, ci - r); a <= Math.min(dfx - 1, ci + r); a++) {
          const d = near2(bx0 + a * DF, by0 + b * DF, cl[i][0], cl[i][1]);
          const k = b * dfx + a;
          if (d < dfield[k]) dfield[k] = d;
        }
    }
    for (let k = 0; k < dfield.length; k++) dfield[k] = Math.sqrt(dfield[k]);
  }
  /** about how far (m) a point is from the centre line, to within a few metres; DFR for anything further */
  const trackDist = (x: number, y: number) => {
    const fx = Math.min(dfx - 1.001, Math.max(0, (x - bx0) / DF));
    const fy = Math.min(dfy - 1.001, Math.max(0, (y - by0) / DF));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    const d = dfield;
    return (d[j * dfx + i] * (1 - u) + d[j * dfx + i + 1] * u) * (1 - v) + (d[(j + 1) * dfx + i] * (1 - u) + d[(j + 1) * dfx + i + 1] * u) * v;
  };
  const lapGap = (a: number, b: number) => {
    const d = Math.abs(a - b) % N;
    return Math.min(d, N - d);
  };

  await yieldToPage();
  mark("distance-ready");
  // ---- the ground: the real terrain, a fine mesh along the track and a coarse one to the edge, and a plain beyond
  const grassMat = keep(new THREE.MeshStandardMaterial({ map: photo.grass.map, normalMap: photo.grass.normal, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1, vertexColors: true, color: o.wet ? "#a0ae98" : o.look?.grass ?? "#e4ead5" }));
  // mown grass: as at a real circuit, the verges are cut in stripes that run with the track, light and dark by the way
  // the mower laid the blades; they fade out away from the circuit, where the grass is left longer
  grassMat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float trackDist;\nvarying float vTrackDist;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvTrackDist = trackDist;");
    sh.fragmentShader = sh.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vTrackDist;\nfloat gHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat gNoise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f); return mix(mix(gHash(i), gHash(i + vec2(1.0, 0.0)), u.x), mix(gHash(i + vec2(0.0, 1.0)), gHash(i + vec2(1.0, 1.0)), u.x), u.y); }")
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
        float band = vTrackDist / 7.5;
        float stripe = smoothstep(0.42, 0.58, abs(fract(band) - 0.5) * 2.0);
        float near = 1.0 - smoothstep(60.0, 95.0, vTrackDist);
        diffuseColor.rgb *= mix(1.0, 0.9 + 0.17 * stripe, near * step(9.0, vTrackDist));
        // a meadow isn't one colour: drier and lusher patches over tens of metres, and greyer, duller with distance
        vec2 gp = vMapUv;
        float lush = gNoise(gp * 0.035) * 0.65 + gNoise(gp * 0.11) * 0.35;
        diffuseColor.rgb *= 0.7 + 0.45 * lush;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15))), 0.24 + 0.16 * smoothstep(80.0, 400.0, vTrackDist));`,
      );
  };
  grassMat.customProgramCacheKey = () => "lapdle-mown-grass";
  const [gx0, gy0, gx1, gy1] = ground ? ground.box : [-3000, -3000, 3000, 3000];
  const beyond = ground ? ground.edgeMean() - 1.5 : 0;
  {
    const outline = new THREE.Shape([new THREE.Vector2(-9000, -9000), new THREE.Vector2(9000, -9000), new THREE.Vector2(9000, 9000), new THREE.Vector2(-9000, 9000)]);
    if (ground) outline.holes.push(new THREE.Path([new THREE.Vector2(gx0 + 2, gy0 + 2), new THREE.Vector2(gx0 + 2, gy1 - 2), new THREE.Vector2(gx1 - 2, gy1 - 2), new THREE.Vector2(gx1 - 2, gy0 + 2)]));
    const plain = new THREE.ShapeGeometry(outline);
    plain.rotateX(-Math.PI / 2);
    plain.translate(0, beyond, 0);
    const puv = plain.getAttribute("uv");
    const ppos = plain.getAttribute("position");
    const col = new Float32Array(ppos.count * 3).fill(0.92);
    for (let i = 0; i < puv.count; i++) puv.setXY(i, ppos.getX(i), -ppos.getZ(i));
    plain.setAttribute("color", new THREE.BufferAttribute(col, 3));
    mesh(plain, grassMat);
  }
  // a gentle unevenness in the grass's colour over tens of metres, so the big fields don't read as one tiled photo
  // under the woods the ground is the forest floor, dark and brown: seen between the trunks, it makes the forest
  // read as one mass instead of trees on a lawn
  const woods = new Float32Array(dfx * dfy);
  // filled row by row (even-odd crossings of each row's centre line)
  for (const area of osm?.areas.wood ?? []) {
    const n = area.length / 2;
    for (let j = 0; j < dfy; j++) {
      const y = by0 + j * DF;
      const xs: number[] = [];
      for (let a = 0, b = n - 1; a < n; b = a++) {
        const ya = area[2 * a + 1];
        const yb = area[2 * b + 1];
        if (ya > y !== yb > y) xs.push(area[2 * a] + ((y - ya) / (yb - ya)) * (area[2 * b] - area[2 * a]));
      }
      xs.sort((p, q) => p - q);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] - bx0) / DF));
        const i1 = Math.min(dfx - 1, Math.floor((xs[k + 1] - bx0) / DF));
        for (let i = i0; i <= i1; i++) woods[j * dfx + i] = 1;
      }
    }
    await yieldToPage();
  }
  const woodAt = (x: number, y: number) => {
    const fx = Math.min(dfx - 1.001, Math.max(0, (x - bx0) / DF));
    const fy = Math.min(dfy - 1.001, Math.max(0, (y - by0) / DF));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    return (woods[j * dfx + i] * (1 - u) + woods[j * dfx + i + 1] * u) * (1 - v) + (woods[(j + 1) * dfx + i] * (1 - u) + woods[(j + 1) * dfx + i + 1] * u) * v;
  };
  const tint = (x: number, y: number) => 0.86 + 0.13 * Math.sin(x * 0.013 + Math.sin(y * 0.021) * 2) * Math.sin(y * 0.011 + x * 0.004) + 0.07 * Math.sin(x * 0.07 + y * 0.05);
  if (ground) {
    const NEAR = 160;
    const fineStep = o.detail === "full" ? 5 : 16;
    const coarseStep = 20;
    // the coarse mesh over the whole grid, sunk out of sight where the fine one lies
    const land = async (stepM: number, only: ((x: number, y: number) => boolean) | null, sink: (x: number, y: number) => number) => {
      const nx = Math.floor((gx1 - gx0) / stepM) + 1;
      const ny = Math.floor((gy1 - gy0) / stepM) + 1;
      const index = new Int32Array(nx * ny).fill(-1);
      const pos: number[] = [];
      const uv: number[] = [];
      const col: number[] = [];
      const dist: number[] = [];
      const idx: number[] = [];
      const vert = (i: number, j: number) => {
        const k = j * nx + i;
        if (index[k] >= 0) return index[k];
        const x = gx0 + i * stepM;
        const y = gy0 + j * stepM;
        let h = groundAt(x, y) - 0.12 - sink(x, y);
        // the last 200 m ease to the plain beyond
        const edge = Math.min(x - gx0, gx1 - x, y - gy0, gy1 - y);
        const t = Math.min(1, Math.max(0, edge / 200));
        h = h * t + beyond * (1 - t);
        pos.push(x, h, -y);
        uv.push(x, y);
        const c = tint(x, y);
        const distance = trackDist(x, y);
        const w = distance > 28 ? woodAt(x, y) : 0;
        col.push(c * (1 - w * 0.62), c * (1 - w * 0.7), c * 0.97 * (1 - w * 0.78));
        dist.push(distance);
        return (index[k] = pos.length / 3 - 1);
      };
      for (let j = 0; j < ny - 1; j++) {
        if (j > 0 && j % 32 === 0) await yieldToPage();
        for (let i = 0; i < nx - 1; i++) {
          if (only && !only(gx0 + (i + 0.5) * stepM, gy0 + (j + 0.5) * stepM)) continue;
          const a = vert(i, j);
          const b = vert(i + 1, j);
          const c = vert(i, j + 1);
          const d = vert(i + 1, j + 1);
          // faces up (y up, track y is -z)
          idx.push(a, b, c, b, d, c);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute("trackDist", new THREE.Float32BufferAttribute(dist, 1));
      g.setIndex(idx);
      g.computeVertexNormals();
      mesh(g, grassMat);
    };
    const nearTrack = (x: number, y: number, r: number) => trackDist(x, y) < r;
    await land(fineStep, (x, y) => nearTrack(x, y, NEAR), () => 0);
    await land(coarseStep, null, (x, y) => (nearTrack(x, y, NEAR - 2 * coarseStep) ? 5 : 0));
  }

  await yieldToPage();
  mark("ground-ready");
  // ---- materials of the track
  const asphaltMat = keep(
    new THREE.MeshStandardMaterial({
      map: photo.asphalt.map,
      normalMap: photo.asphalt.normal,
      normalScale: new THREE.Vector2(o.wet ? 0.35 : 0.8, o.wet ? 0.35 : 0.8),
      roughness: o.wet ? 0.4 : 0.86,
      envMapIntensity: o.wet ? 0.8 : 0.4,
      color: o.look?.asphalt && !o.wet ? new THREE.Color(...o.look.asphalt) : new THREE.Color().setScalar(o.wet ? 2.6 : 7),
    }),
  );
  // the photo repeats every 2.5 m, and a car at speed covers about that in a frame, so the road seemed to crawl: patches
  // of older and newer tarmac over tens of metres (a non-repeating pattern) give the eye real ground to see go by
  asphaltMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
        float aHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float aNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(mix(aHash(i), aHash(i + vec2(1.0, 0.0)), u.x), mix(aHash(i + vec2(0.0, 1.0)), aHash(i + vec2(1.0, 1.0)), u.x), u.y);
        }`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
        vec2 mUv = vMapUv / 0.4;
        float patchy = aNoise(mUv * vec2(0.9, 0.035)) * 0.6 + aNoise(mUv * vec2(0.25, 0.11)) * 0.4;
        float fine = aNoise(mUv * vec2(3.0, 0.6));
        diffuseColor.rgb *= 0.82 + 0.3 * patchy + 0.06 * fine;`,
      )
      // older tarmac is polished smoother than new: a dull sheen in the worn patches, matt where it's fresh
      .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\n        roughnessFactor *= 0.86 + 0.22 * patchy;");
  };
  asphaltMat.customProgramCacheKey = () => "lapdle-asphalt-patches";
  const runoffMat = keep(new THREE.MeshStandardMaterial({ map: tex.runoff, roughness: wetRough(0.9), envMapIntensity: 0.3, color: !o.wet ? o.look?.runoff ?? "#ffffff" : "#ffffff" }));
  const gravelMat = keep(new THREE.MeshStandardMaterial({ map: photo.gravel.map, normalMap: photo.gravel.normal, roughness: 1, color: o.wet ? "#a99a7c" : "#d6c4a0" }));
  const paintMat = keep(new THREE.MeshStandardMaterial({ color: "#efefea", roughness: wetRough(0.6), polygonOffset: true, polygonOffsetFactor: -2 }));
  const kerbTex = keep(kerbTexture(o.look?.kerb));
  kerbTex.repeat.set(1 / 5, 1);
  const kerbMat = keep(new THREE.MeshStandardMaterial({ map: kerbTex, roughness: wetRough(0.55) }));
  const astroMat = keep(new THREE.MeshStandardMaterial({ color: o.look ? o.look.apron : o.wet ? "#2c6a3c" : "#2f8a45", roughness: o.look ? 0.7 : 0.85, polygonOffset: true, polygonOffsetFactor: -1 }));
  const band = keep(bandAlpha());
  band.repeat.set(1 / 2, 1);
  band.wrapS = THREE.RepeatWrapping;
  const rubberMat = keep(new THREE.MeshBasicMaterial({ color: "#0b0b0c", alphaMap: band, transparent: true, opacity: 0.08, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
  const railMat = keep(new THREE.MeshStandardMaterial({ color: "#b9bec4", metalness: 0.75, roughness: 0.35, side: THREE.DoubleSide }));
  const postMat = keep(new THREE.MeshStandardMaterial({ color: "#7d8288", metalness: 0.5, roughness: 0.5 }));
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: tex.concrete, roughness: 0.85, side: THREE.DoubleSide }));
  const fenceTex = keep(fenceAlpha());
  const fenceMat = keep(new THREE.MeshStandardMaterial({ color: "#8d949b", metalness: 0.5, roughness: 0.5, alphaMap: fenceTex, alphaTest: 0.35, side: THREE.DoubleSide }));
  const tecMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.6 }));

  // ---- the road all the way round (k = N closes the loop)
  const st = (ax: number, ay: number, bx: number, by: number, ha: number, hb: number, v: number): Station => ({ a: [ax, ay, ha], b: [bx, by, hb], v });
  const loop = <T>(f: (i: number, k: number) => T) => Array.from({ length: N + 1 }, (_, k) => f(k % N, k));
  mesh(strip(loop((i, k) => st(L[i][0], L[i][1], R[i][0], R[i][1], 0.03, 0.03, sAt(k)))), asphaltMat);
  // the rubbered racing line: where the cars really run (the day's perfect line, resolved by the game's engine), a
  // darker band with the two tyre tracks darker still, heavier where they brake; and braking marks before the hard
  // stops: pairs of black streaks at the tyres' width, some longer and darker (a lock-up)
  const lineNormal = (i: number): [number, number] => {
    const a = cl[(i - 1 + N) % N];
    const b = cl[(i + 1) % N];
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const d = Math.hypot(dx, dy) || 1;
    return [-dy / d, dx / d];
  };
  const pt = prepareTrack(track);
  const optimal = track.optimalLine ?? { knotOffsets: new Array(pt.k).fill(0) };
  const resolved = resolveLine(pt, optimal, CONDITION_CARS[o.wet ? "wet" : "dry"]);
  const lapSim = simulateLap({ track: pt, line: optimal, car: CONDITION_CARS[o.wet ? "wet" : "dry"] });
  const off = resolved.offsets;
  const onLine = (i: number, lateral: number): [number, number] => {
    const [nx, ny] = lineNormal(i);
    return [cl[i][0] + nx * (off[i] + lateral), cl[i][1] + ny * (off[i] + lateral)];
  };
  const lineBand = (from: number, to: number, h: number, keepAt: (i: number) => boolean) =>
    strip(
      loop((i, k) => {
        if (!keepAt(i)) return null;
        const a = onLine(i, from);
        const b = onLine(i, to);
        return st(a[0], a[1], b[0], b[1], h, h, sAt(k));
      }),
    );
  mesh(lineBand(-1.25, 1.25, 0.031, () => true), rubberMat, { order: 1 });
  const tracksMat = keep(new THREE.MeshBasicMaterial({ color: "#070707", alphaMap: band, transparent: true, opacity: 0.11, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3.5 }));
  for (const lat of [-0.8, 0.8]) mesh(lineBand(lat - 0.28, lat + 0.28, 0.0315, () => true), tracksMat, { order: 2 });
  // braking: where the perfect lap slows hard
  const v = lapSim.samples.speed;
  const braking = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const ahead = v[(i + 4) % N];
    if (v[i] - ahead > 4 * (step / 2.5)) braking[i] = 1;
  }
  const markTex = keep(bandAlpha());
  markTex.repeat.set(1 / 0.3, 1);
  markTex.wrapS = THREE.RepeatWrapping;
  const brakeMat = keep(new THREE.MeshBasicMaterial({ color: "#050505", alphaMap: markTex, transparent: true, opacity: 0.32, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  let r0 = 3;
  const rr = () => ((r0 = (r0 * 16807) % 2147483647) / 2147483647);
  for (let set = 0; set < 3; set++) {
    // a few cars' worth of marks, each a little to one side of the line
    const shift = (rr() - 0.5) * 1.2;
    const lockUp = rr() < 0.4;
    for (const lat of [-0.8, 0.8])
      mesh(
        lineBand(lat + shift - 0.15, lat + shift + 0.15, 0.032 + set * 0.0003, (i) => braking[i] === 1 && (lockUp || ((i * 7 + set * 13) % 9) < 6)),
        brakeMat,
        { order: 3 },
      );
  }

  await yieldToPage();
  mark("track-ready");
  // ---- where the corners are: each corner's stretch, its direction (+1 left), and what's inside or outside
  const turn = new Int8Array(N); // +1 a left-hander, -1 a right-hander, 0 a straight
  const bites = new Uint8Array(N); // the kerbed part of a corner
  const exitFrom = new Int32Array(N).fill(-1); // the apex index of the corner this point belongs to
  for (const c of track.corners) {
    const sign = c.direction === "left" ? 1 : -1;
    for (let k = c.startIndex - 16; k <= c.endIndex + 10; k++) {
      const i = (k + N) % N;
      turn[i] = sign;
      exitFrom[i] = c.apexIndex;
    }
    for (let k = c.startIndex - 2; k <= c.endIndex + 3; k++) bites[(k + N) % N] = 1;
  }

  // each side: outward normals, from the other edge
  interface Side {
    sign: 1 | -1;
    px: number[];
    py: number[];
    nx: number[];
    ny: number[];
  }
  const side = (A: number[][], B: number[][], sign: 1 | -1): Side => {
    const s: Side = { sign, px: [], py: [], nx: [], ny: [] };
    for (let i = 0; i < N; i++) {
      const dx = A[i][0] - B[i][0];
      const dy = A[i][1] - B[i][1];
      const d = Math.hypot(dx, dy) || 1;
      s.px.push(A[i][0]);
      s.py.push(A[i][1]);
      s.nx.push(dx / d);
      s.ny.push(dy / d);
    }
    return s;
  };
  const sides = [side(L, R, 1), side(R, L, -1)];
  const at = (sd: Side, i: number, d: number): [number, number] => [sd.px[i] + sd.nx[i] * d, sd.py[i] + sd.ny[i] * d];
  const band_ = (sd: Side, i: number, d0: number, d1: number, h0: number, h1: number, k: number) => {
    const [ax, ay] = at(sd, i, d0);
    const [bx, by] = at(sd, i, d1);
    return st(ax, ay, bx, by, h0, h1, sAt(k));
  };
  const halfWidth = track.widthMeters / 2;
  /** another part of the lap within r of (x, y), not this stretch */
  const nearOther = (x: number, y: number, r: number, i: number) => nearestIndex(x, y, r, (j) => lapGap(i, j) < 60)[0] >= 0;

  const barriers: [number, number][][] = [];
  const posts: { x: number; y: number; h: number }[] = [];
  const tecproAt: { x: number; y: number; a: number; colour: number }[] = [];
  const boardSlots: [number, number][][] = [];

  for (const sd of sides) {
    const outside = (i: number) => turn[i] !== 0 && sd.sign === -turn[i];
    const target = smooth(
      Array.from({ length: N }, (_, i) => (o.street ? (outside(i) ? 9 : 1.1) : outside(i) ? 28 : turn[i] ? 9 : 13)),
      8,
    );
    const clear = Array.from({ length: N }, (_, i) => {
      for (let d = 1; d <= target[i]; d += 1) {
        const [x, y] = at(sd, i, d);
        if (nearOther(x, y, halfWidth + 5, i)) return Math.max(1, d - 2);
      }
      return target[i];
    });
    const barrier = smooth(
      target.map((t, i) => Math.min(t, clear[i])),
      2,
    );
    // a paved circuit (Spa) runs asphalt out to the barrier on the outside of its corners, no gravel
    const tarmacTo = barrier.map((b, i) => (o.street ? b : Math.min(outside(i) ? (o.look?.paved ? b - 1.2 : 8) : 2.5, b - 0.4)));

    mesh(strip(loop((i, k) => band_(sd, i, -0.42, -0.24, 0.033, 0.033, k))), paintMat);
    mesh(strip(loop((i, k) => band_(sd, i, 0, tarmacTo[i], 0.026, 0.026, k))), runoffMat);
    if (!o.street)
      mesh(
        strip(loop((i, k) => (outside(i) && barrier[i] - 1.2 > tarmacTo[i] + 1 ? band_(sd, i, tarmacTo[i], barrier[i] - 1.2, 0.024, 0.024, k) : null))),
        gravelMat,
      );
    // kerbs: on the inside of the corner, and on the outside from the apex on (the exit kerb)
    const kerbHere = (i: number) => bites[i] === 1 && turn[i] !== 0 && (sd.sign === turn[i] || lapGap(i, exitFrom[i]) < 6 || (i - exitFrom[i] + N) % N < N / 2);
    mesh(
      strip(
        loop((i, k) => (kerbHere(i) ? band_(sd, i, -0.08, 1.15, 0.032, 0.085, k) : null)),
        false,
      ),
      kerbMat,
      { cast: true },
    );
    mesh(strip(loop((i, k) => (kerbHere(i) && sd.sign !== turn[i] ? band_(sd, i, 1.15, Math.min(o.look?.apronTo ?? 3.2, tarmacTo[i]), 0.028, 0.028, k) : null))), astroMat);

    // the barrier line, and what stands on it
    const line = loop((i) => at(sd, i, barrier[i]));
    barriers.push(line);
    const isTec = (i: number) => !o.look?.armco && outside(i);
    // a concrete wall, not armco, where a stand or the pits stand right behind the barrier
    const walled = !o.street && osm
      ? line.map((_, k) => {
          const [x, y] = at(sd, k % N, barrier[k % N] + 6);
          return osm.buildings.some((b) => b.k === "stand" && inside(b.p, x, y));
        })
      : null;
    if (walled) mesh(wall(line.map((p, k) => (walled[k] ? p : null)), 0, 1.9, true), wallMat, { cast: true });
    if (o.street) {
      mesh(wall(line, 0, 1.05, true), wallMat, { cast: true });
    } else {
      const armco = line.map((p, k) => (isTec(k % N) || walled?.[k] ? null : p));
      for (const [h0, h1] of [
        [0.4, 0.68],
        [0.76, 1.04],
      ])
        mesh(wall(armco, h0, h1), railMat, { cast: true });
      let acc = 0;
      for (let i = 1; i < N; i++) {
        acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (acc >= 3 && !isTec(i)) {
          acc = 0;
          const [x, y] = at(sd, i, barrier[i] + 0.12);
          posts.push({ x, y, h: 1.05 });
        }
      }
    }
    {
      let acc = 0;
      let count = 0;
      for (let i = 1; i < N; i++) {
        acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (acc < 1.5 || !isTec(i)) continue;
        acc = 0;
        const [x, y] = at(sd, i, barrier[i] + 0.5);
        const [x2, y2] = line[i + 1];
        tecproAt.push({ x, y, a: Math.atan2(y2 - line[i][1], x2 - line[i][0]), colour: count++ % 2 });
      }
    }
    const fenceLine = loop((i) => at(sd, i, barrier[i] + (isTec(i) ? 1.3 : 0.25)));
    mesh(wall(fenceLine, o.street ? 1.05 : 1.0, 4.2, true), fenceMat);
    {
      let acc = 0;
      for (let i = 1; i <= N; i++) {
        acc += Math.hypot(fenceLine[i][0] - fenceLine[i - 1][0], fenceLine[i][1] - fenceLine[i - 1][1]);
        if (acc < 4) continue;
        acc = 0;
        posts.push({ x: fenceLine[i][0], y: fenceLine[i][1], h: 4.3 });
      }
    }
    if (!o.street && !o.look?.armco) {
      let run: [number, number][] = [];
      let len = 0;
      for (let i = 1; i < N; i++) {
        if (isTec(i) || turn[i]) {
          run = [];
          len = 0;
          continue;
        }
        const p = at(sd, i, barrier[i] - 0.18);
        if (run.length) len += Math.hypot(p[0] - run[run.length - 1][0], p[1] - run[run.length - 1][1]);
        run.push(p);
        if (len >= 6) {
          boardSlots.push(run);
          run = [];
          len = -3;
        }
      }
    }
  }

  if (tecproAt.length) {
    const blocks = new THREE.InstancedMesh(keep(new THREE.BoxGeometry(1.48, 1.0, 1.0)), tecMat, tecproAt.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const red = new THREE.Color("#c8312b");
    const blue = new THREE.Color("#2f5fae");
    tecproAt.forEach((b, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.a);
      m.compose(toWorld(b.x, b.y, 0.5), q, new THREE.Vector3(1, 1, 1));
      blocks.setMatrixAt(k, m);
      blocks.setColorAt(k, b.colour ? red : blue);
    });
    blocks.castShadow = blocks.receiveShadow = true;
    group.add(blocks);
  }
  // Scanned concrete sections beside the start straight on street circuits. One light GLB is shared
  // by every instance; the procedural wall stays behind it and remains the mobile fallback.
  if (o.street && o.detail === "full") {
    try {
      const asset = await new GLTFLoader().loadAsync(concreteBarrierUrl);
      let part: THREE.Mesh | null = null;
      asset.scene.traverse((node) => {
        if (!part && node instanceof THREE.Mesh) part = node;
      });
      if (part) {
        const source = part as THREE.Mesh;
        const geo = keep(source.geometry);
        const mat = keep(source.material as THREE.MeshStandardMaterial);
        for (const texture of [mat.map, mat.normalMap, mat.roughnessMap, mat.metalnessMap]) if (texture && !disposables.includes(texture)) keep(texture);
        const from = 8;
        const countPerSide = 16;
        const sections = new THREE.InstancedMesh(geo, mat, countPerSide * 2);
        const matrix = new THREE.Matrix4();
        const rotation = new THREE.Quaternion();
        const up = new THREE.Vector3(0, 1, 0);
        let placed = 0;
        for (let side = 0; side < 2; side++) {
          const edge = barriers[side];
          const sd = sides[side];
          for (let n = 0; n < countPerSide; n++) {
            const i = Math.min(N - 2, Math.round((from + n * 1.58) / step));
            const [bx, by] = edge[i];
            const [ex, ey] = edge[i + 1];
            const x = bx - sd.nx[i] * 0.18;
            const y = by - sd.ny[i] * 0.18;
            rotation.setFromAxisAngle(up, Math.atan2(ey - by, ex - bx));
            matrix.compose(toWorld(x, y, -0.02), rotation, new THREE.Vector3(1, 1, 1));
            sections.setMatrixAt(placed++, matrix);
          }
        }
        sections.count = placed;
        sections.castShadow = sections.receiveShadow = true;
        group.add(sections);
      }
    } catch {
      // Scenery can still load when this optional model is unavailable.
    }
  }
  if (posts.length) {
    const inst = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.045, 0.05, 1, 6)), postMat, posts.length);
    const m = new THREE.Matrix4();
    posts.forEach((p, k) => {
      m.compose(toWorld(p.x, p.y, p.h / 2), new THREE.Quaternion(), new THREE.Vector3(1, p.h, 1));
      inst.setMatrixAt(k, m);
    });
    inst.castShadow = true;
    group.add(inst);
  }
  boardTextures().forEach((t, k, all) => {
    keep(t);
    t.repeat.set(1 / 6, 1);
    const mat = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, side: THREE.DoubleSide }));
    const mine = boardSlots.filter((_, i) => i % all.length === k);
    if (mine.length) mesh(wall(mine.flatMap((run) => [...run, null]), 0.12, 1.02), mat, { cast: true });
  });
  if (boardSlots.length) {
    const runs = boardSlots.flatMap((run) => [...run, null]);
    const frameMat = keep(new THREE.MeshStandardMaterial({ color: "#343b3e", metalness: 0.55, roughness: 0.48, side: THREE.DoubleSide }));
    mesh(wall(runs, 0.07, 0.14), frameMat, { cast: true });
    mesh(wall(runs, 1.00, 1.08), frameMat, { cast: true });
  }

  // Larger printed boards on the outside of selected bends, fixed to steel uprights just ahead of the catch fence.
  // They follow the real circuit's barrier rather than being free-floating scenery.
  if (!o.street) {
    const signs = boardTextures().map((t) => {
      keep(t);
      return keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.72, side: THREE.DoubleSide }));
    });
    const backing = keep(new THREE.MeshStandardMaterial({ color: "#252c30", metalness: 0.35, roughness: 0.62 }));
    track.corners.forEach((c, n) => {
      const i = c.apexIndex;
      const outer = c.direction === "left" ? -1 : 1;
      for (const direction of n === 0 ? [outer, -outer] : [outer]) {
        const sd = sides.find((side) => side.sign === direction)!;
        const [bx, by] = barriers[sides.indexOf(sd)][i];
        const x = bx - sd.nx[i] * 0.12;
        const y = by - sd.ny[i] * 0.12;
        const sign = new THREE.Group();
        const panel = new THREE.Mesh(keep(new THREE.BoxGeometry(7.6, 2.05, 0.12)), backing);
        panel.position.y = 2.65;
        panel.castShadow = true;
        sign.add(panel);
        const print = new THREE.Mesh(keep(new THREE.PlaneGeometry(7.36, 1.83)), signs[n % signs.length]);
        print.position.set(0, 2.65, 0.067);
        sign.add(print);
        for (const offset of [-3.35, 3.35]) {
          const upright = new THREE.Mesh(keep(new THREE.BoxGeometry(0.12, 2.9, 0.16)), backing);
          upright.position.set(offset, 1.45, -0.11);
          upright.castShadow = true;
          sign.add(upright);
        }
        sign.position.copy(toWorld(x, y));
        sign.rotation.y = Math.atan2(-sd.nx[i], sd.ny[i]);
        group.add(sign);
      }
    });
  }

  // braking boards before the tight corners, on the outside, counting down
  const boards = new THREE.Group();
  boards.name = "distance-boards";
  group.add(boards);
  for (const c of track.corners) {
    const a = cl[c.startIndex];
    const b = cl[c.apexIndex];
    const e = cl[c.endIndex];
    // how sharp: the turn of the heading over the corner
    const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const h2 = Math.atan2(e[1] - b[1], e[0] - b[0]);
    let dh = Math.abs(h2 - h1);
    if (dh > Math.PI) dh = 2 * Math.PI - dh;
    if (dh < 0.9) continue;
    const sd = sides.find((s) => s.sign === (c.direction === "left" ? -1 : 1))!;
    for (const d of [150, 100, 50]) {
      const k = (c.startIndex - Math.round(d / step) + N) % N;
      const t = keep(distanceBoard(String(d)));
      const mat = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
      const board = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 1.4, 0.1)), mat);
      const [bx, by] = at(sd, k, o.street ? 0.6 : 2.2);
      board.position.copy(toWorld(bx, by, 1.75));
      const ahead = toWorld(cl[(k + 1) % N][0], cl[(k + 1) % N][1]).sub(toWorld(cl[k][0], cl[k][1]));
      board.rotation.y = Math.atan2(-ahead.x, -ahead.z);
      board.castShadow = true;
      const post = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.06, 1.05)), postMat);
      post.position.copy(toWorld(bx, by, 0.52));
      boards.add(board, post);
    }
  }

  await yieldToPage();
  mark("corners-ready");
  // ---- the start line and the grid: a white line across at the start, and twenty boxes behind it, staggered
  {
    const [nx, ny] = lineNormal(0);
    const dirX = ny;
    const dirY = -nx;
    // the lap runs from index 0 towards index 1
    const fwd = Math.sign((cl[1][0] - cl[0][0]) * dirX + (cl[1][1] - cl[0][1]) * dirY) || 1;
    const boxes: THREE.BufferGeometry[] = [];
    const quadAt = (cx: number, cy: number, along: number, across: number) => {
      // a flat white rectangle, `along` the lap and `across` it, centred on (cx, cy)
      const g = new THREE.PlaneGeometry(across, along);
      g.rotateX(-Math.PI / 2);
      // the plane's "along" (three's z) turned onto the lap's direction (track y is three's -z)
      g.rotateY(Math.atan2(dirX * fwd, -dirY * fwd));
      g.translate(cx, groundAt(cx, cy) + 0.034, -cy);
      boxes.push(g);
    };
    quadAt(cl[0][0], cl[0][1], 0.6, track.widthMeters - 0.6);
    for (let p = 0; p < 20; p++) {
      const back = 8 + p * 8;
      const k = (N - Math.round(back / step)) % N;
      const off = (p % 2 ? -1 : 1) * halfWidth * 0.45;
      const [nnx, nny] = lineNormal(k);
      const cx = cl[k][0] + nnx * off;
      const cy = cl[k][1] + nny * off;
      // the box's front bar and its two short sides
      quadAt(cx, cy, 0.2, 4.0);
    }
    const merged = mergeGeometries(boxes);
    for (const b of boxes) b.dispose();
    if (merged) mesh(merged, paintMat);
  }

  // ---- the start gantry over the line: two posts and a beam, five pods of red lights (off), facing the grid
  {
    const darkMat = keep(new THREE.MeshStandardMaterial({ color: "#1d1f23", roughness: 0.6, metalness: 0.3 }));
    const lampMat = keep(new THREE.MeshStandardMaterial({ color: "#2a0606", emissive: "#5a0a08", roughness: 0.3 }));
    const [nx, ny] = lineNormal(0);
    const span = halfWidth + 3;
    const g = new THREE.Group();
    const imolaSigns: THREE.Mesh[] = [];
    const beamH = 7;
    for (const sgn of [-1, 1]) {
      const post = new THREE.Mesh(keep(new THREE.BoxGeometry(0.6, beamH + 1.4, 0.6)), darkMat);
      post.position.set(sgn * span, (beamH + 1.4) / 2, 0);
      g.add(post);
    }
    const beam = new THREE.Mesh(keep(new THREE.BoxGeometry(span * 2 + 0.6, 1.4, 0.8)), darkMat);
    beam.position.set(0, beamH + 0.7, 0);
    g.add(beam);
    if (track.id === "imola") {
      // The real start bridge names the circuit. One small sign on each face makes the straight recognisable
      // from both the grid and the chase camera, without loading another 3D model or photo texture.
      const canvas = document.createElement("canvas");
      canvas.width = 1024;
      canvas.height = 160;
      const paint = canvas.getContext("2d")!;
      paint.fillStyle = "#111417";
      paint.fillRect(0, 0, canvas.width, canvas.height);
      paint.fillStyle = "#168a55";
      paint.fillRect(0, 0, 16, canvas.height);
      paint.fillStyle = "#d32e2d";
      paint.fillRect(canvas.width - 16, 0, 16, canvas.height);
      paint.fillStyle = "#f2f1ec";
      paint.textAlign = "center";
      paint.textBaseline = "middle";
      paint.font = "900 92px Archivo, Arial, sans-serif";
      paint.fillText("IMOLA", 512, 69);
      paint.font = "600 29px Archivo, Arial, sans-serif";
      paint.fillText("AUTODROMO ENZO E DINO FERRARI", 512, 132);
      const signTexture = keep(new THREE.CanvasTexture(canvas));
      signTexture.colorSpace = THREE.SRGBColorSpace;
      const signMaterial = keep(new THREE.MeshBasicMaterial({ map: signTexture, side: THREE.FrontSide }));
      for (const facing of [-1, 1]) {
        const sign = new THREE.Mesh(keep(new THREE.PlaneGeometry(span * 2, 1.32)), signMaterial);
        sign.position.set(0, beamH + 0.72, facing * 0.405);
        if (facing < 0) sign.rotation.y = Math.PI;
        g.add(sign);
        imolaSigns.push(sign);
      }
    }
    for (let k = 0; k < 5; k++) {
      const pod = new THREE.Mesh(keep(new THREE.BoxGeometry(0.7, 1.6, 0.5)), darkMat);
      pod.position.set((k - 2) * 1.0, beamH - 0.8, 0.5);
      g.add(pod);
      for (const dy of [-0.35, 0.35]) {
        const lamp = new THREE.Mesh(keep(new THREE.CircleGeometry(0.2, 16)), lampMat);
        lamp.position.set((k - 2) * 1.0, beamH - 0.8 + dy, 0.76);
        g.add(lamp);
      }
    }
    g.traverse((m) => {
      if (m instanceof THREE.Mesh) m.castShadow = true;
    });
    // The full scene uses a downloaded CC0 truss and light panel. Its painted start line was removed
    // from the GLB so the existing road markings stay aligned with the lap. Phones keep the simpler gantry.
    let gantry: THREE.Group = g;
    if (o.detail === "full") {
      try {
        const asset = await new GLTFLoader().loadAsync(startGantryUrl);
        const imported = asset.scene;
        imported.scale.x = (span * 2) / 17.4;
        const seen = new Set<THREE.BufferGeometry | THREE.Material>();
        imported.traverse((node) => {
          if (!(node instanceof THREE.Mesh)) return;
          node.castShadow = true;
          node.receiveShadow = true;
          for (const resource of [node.geometry, ...(Array.isArray(node.material) ? node.material : [node.material])]) {
            if (!seen.has(resource)) {
              seen.add(resource);
              keep(resource);
            }
          }
        });
        for (const sign of imolaSigns) {
          imported.add(sign);
          sign.position.y = 6.75;
          sign.position.z = Math.sign(sign.position.z) * 0.405;
          sign.scale.x = 1 / imported.scale.x;
        }
        gantry = imported;
      } catch {
        // The procedural gantry is ready if the optional scenery asset cannot load.
      }
    }
    // Its x runs across the track; +z faces the grid behind the start line.
    gantry.position.copy(toWorld(cl[0][0], cl[0][1], 0));
    gantry.rotation.y = Math.atan2(ny, nx);
    const back = toWorld(cl[N - 4][0], cl[N - 4][1]).sub(gantry.position);
    const facing = new THREE.Vector3(0, 0, 1).applyQuaternion(gantry.quaternion);
    if (facing.dot(back) < 0) gantry.rotation.y += Math.PI;
    group.add(gantry);
  }

  // the flags wave: one clock for all of them, set by update()
  const flagUniforms = { uTime: { value: 0 } };
  const ledMat = keep(new THREE.MeshStandardMaterial({ color: "#062b10", emissive: "#2aff6a", emissiveIntensity: 1.6, roughness: 0.4 }));
  const marshalMats = { suit: keep(new THREE.MeshStandardMaterial({ color: "#ff7a1a", roughness: 0.85 })), skin: keep(new THREE.MeshStandardMaterial({ color: "#d9a07a", roughness: 0.7 })), flag: keep(new THREE.MeshStandardMaterial({ color: "#1f5fd6", roughness: 0.8, side: THREE.DoubleSide })) };
  const operatorMats = { suit: keep(new THREE.MeshStandardMaterial({ color: "#23262c", roughness: 0.85 })), skin: marshalMats.skin, flag: marshalMats.flag };
  // ---- marshal posts: a white cabin on legs behind the barrier on the outside of every corner, with its number
  if (!o.street) {
    const cabinMat = keep(new THREE.MeshStandardMaterial({ color: "#eceae4", roughness: 0.8 }));
    const legMat = keep(new THREE.MeshStandardMaterial({ color: "#9a9ea4", roughness: 0.6, metalness: 0.4 }));
    const glassMat = keep(new THREE.MeshStandardMaterial({ color: "#2b3640", roughness: 0.15, metalness: 0.4 }));
    track.corners.forEach((c, k) => {
      const sd = sides.find((x) => x.sign === (c.direction === "left" ? -1 : 1))!;
      const i = c.apexIndex;
      const line = barriers[sides.indexOf(sd)];
      const [bx, by] = line[i];
      const px = bx + sd.nx[i] * 3.5;
      const py = by + sd.ny[i] * 3.5;
      const g = new THREE.Group();
      for (const [lx, lz] of [[-0.9, -0.9], [0.9, -0.9], [-0.9, 0.9], [0.9, 0.9]]) {
        const leg = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 6)), legMat);
        leg.position.set(lx, 1.3, lz);
        g.add(leg);
      }
      const cabin = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 2.2, 2.2)), cabinMat);
      cabin.position.y = 3.7;
      g.add(cabin);
      const glass = new THREE.Mesh(keep(new THREE.PlaneGeometry(1.8, 0.8)), glassMat);
      glass.position.set(0, 4.1, 1.11);
      g.add(glass);
      const roof = new THREE.Mesh(keep(new THREE.BoxGeometry(2.6, 0.15, 2.6)), legMat);
      roof.position.y = 4.88;
      g.add(roof);
      const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.9, 0.9)), keep(new THREE.MeshStandardMaterial({ map: keep(numberPlate(k + 1)), roughness: 0.6 })));
      plate.position.set(0, 3.15, 1.111);
      g.add(plate);
      g.traverse((m) => {
        if (m instanceof THREE.Mesh) m.castShadow = true;
      });
      g.position.copy(toWorld(px, py, 0));
      // its front (+z) towards the track
      // the light panel on a pole at the barrier (green: the track is clear) and a marshal in orange, a blue flag
      // waving for the car behind
      // over the advertising boards, so the driver sees them
      const panel = new THREE.Mesh(keep(new THREE.BoxGeometry(1.0, 0.7, 0.12)), ledMat);
      panel.position.set(3.6, 3.6, 0.9);
      const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.05, 0.05, 3.3, 6)), legMat);
      pole.position.set(3.6, 1.65, 0.9);
      g.add(panel, pole);
      // the marshal on the cabin's steps, raised above the boards
      const step = new THREE.Mesh(keep(new THREE.BoxGeometry(1.1, 1.3, 1.1)), legMat);
      step.position.set(-3.6, 0.65, 0.6);
      g.add(step);
      const marshal = buildMarshal(marshalMats, keep, flagUniforms, k);
      marshal.position.set(-3.6, 1.3, 0.6);
      g.add(marshal);
      g.rotation.y = Math.atan2(-sd.nx[i], sd.ny[i]);
      group.add(g);
    });
  }

  // ---- TV camera towers: scaffolding with a platform, a camera and its operator, on the inside of every third corner
  if (!o.street) {
    const scaffMat = keep(new THREE.MeshStandardMaterial({ color: "#a7abb0", metalness: 0.6, roughness: 0.45 }));
    const camMat = keep(new THREE.MeshStandardMaterial({ color: "#1b1c20", roughness: 0.5 }));
    track.corners.forEach((c, k) => {
      if (k % 3 !== 1) return;
      const inside = sides.find((x) => x.sign === (c.direction === "left" ? 1 : -1))!;
      const i = (c.apexIndex + 8) % N;
      const line = barriers[sides.indexOf(inside)];
      const [bx, by] = line[i];
      const px = bx + inside.nx[i] * 4;
      const py = by + inside.ny[i] * 4;
      const g = new THREE.Group();
      const H = 6;
      for (const [lx, lz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        const leg = new THREE.Mesh(keep(new THREE.BoxGeometry(0.08, H, 0.08)), scaffMat);
        leg.position.set(lx * 0.9, H / 2, lz * 0.9);
        g.add(leg);
      }
      for (let y = 1.5; y < H; y += 1.5)
        for (const r of [0, Math.PI / 2]) {
          const brace = new THREE.Mesh(keep(new THREE.BoxGeometry(1.9, 0.05, 0.05)), scaffMat);
          brace.position.set(0, y, 0);
          brace.rotation.y = r;
          const b2 = brace.clone();
          brace.position.z = 0.9;
          b2.position.z = -0.9;
          if (r) {
            brace.position.set(0.9, y, 0);
            b2.position.set(-0.9, y, 0);
          }
          g.add(brace, b2);
        }
      const deck = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 0.12, 2.2)), scaffMat);
      deck.position.y = H;
      const cam = new THREE.Mesh(keep(new THREE.BoxGeometry(0.35, 0.35, 0.7)), camMat);
      cam.position.set(0, H + 1.35, 0.3);
      const lens = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.1, 0.12, 0.5, 12).rotateX(Math.PI / 2)), camMat);
      lens.position.set(0, H + 1.35, 0.85);
      const op = buildMarshal(operatorMats, keep, null, k);
      op.position.set(0, H + 0.06, -0.4);
      g.add(deck, cam, lens, op);
      g.traverse((m) => {
        if (m instanceof THREE.Mesh) m.castShadow = true;
      });
      g.position.copy(toWorld(px, py, 0));
      // the camera looks at the track
      g.rotation.y = Math.atan2(-inside.nx[i], inside.ny[i]);
      group.add(g);
    });
  }

  // ---- painted logos on the tarmac run-off outside the corners, as circuits paint their sponsors there
  if (!o.street) {
    const logoTex = keep(paintedLogo());
    const logoMat = keep(new THREE.MeshStandardMaterial({ map: logoTex, transparent: true, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
    track.corners.forEach((c) => {
      const outside = sides.find((x) => x.sign === (c.direction === "left" ? -1 : 1))!;
      const i = (c.apexIndex + 10) % N;
      const [bx, by] = barriers[sides.indexOf(outside)][i];
      const room = Math.hypot(bx - outside.px[i], by - outside.py[i]);
      if (room < 9) return;
      const d = Math.min(room - 3, 5.5);
      const cx = outside.px[i] + outside.nx[i] * d;
      const cy = outside.py[i] + outside.ny[i] * d;
      // the logo along the track, its letters readable from the car: draped on the ground
      const [nx, ny] = [outside.nx[i], outside.ny[i]];
      const tx = -ny;
      const ty = nx;
      const W = 15;
      const Hh = 3.4;
      const g = new THREE.PlaneGeometry(W, Hh, 12, 3);
      const p = g.getAttribute("position");
      for (let k = 0; k < p.count; k++) {
        const u = p.getX(k);
        const w = p.getY(k);
        const x = cx + tx * u - nx * w;
        const y = cy + ty * u - ny * w;
        p.setXYZ(k, x, groundAt(x, y) + 0.034, -y);
      }
      g.computeVertexNormals();
      const m = new THREE.Mesh(keep(g), logoMat);
      m.receiveShadow = true;
      m.renderOrder = 2;
      group.add(m);
    });
  }

  await yieldToPage();
  mark("surroundings-start");
  // ---- the surroundings (OpenStreetMap)
  const inBox = (x: number, y: number) => x > gx0 && x < gx1 && y > gy0 && y < gy1;
  // trees keep 30 m from the centre line; in a dense forest (the Ardennes) they come in to the barrier line along the
  // straights, where the barriers stand 13 m from the edge (never near a corner and its run-off)
  const offTrack = (x: number, y: number, r = 30) => {
    const d = trackDist(x, y);
    if (d > r) return true;
    if (!o.look?.forest || r !== 30 || d < halfWidth + 16) return false;
    const [i] = nearestIndex(x, y, 40);
    return i >= 0 && turn[i] === 0 && turn[(i + 10) % N] === 0 && turn[(i - 10 + N) % N] === 0;
  };
  const flora = FLORA_BY_TRACK[track.id] ?? "temperate";
  const trees: { x: number; y: number; s: Species; h: number; tint: number; d: number; low?: boolean }[] = [];
  let seed = 7;
  const rnd = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  // a dense forest is planted over the map's woods, which often run over houses: keep a yard clear round every building
  const homes = o.look?.forest && osm
    ? osm.buildings.map((b) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < b.p.length; i += 2) [x0, x1, y0, y1] = [Math.min(x0, b.p[i]), Math.max(x1, b.p[i]), Math.min(y0, b.p[i + 1]), Math.max(y1, b.p[i + 1])];
        return [x0 - 12, y0 - 12, x1 + 12, y1 + 12];
      })
    : [];
  // Spa: the white house at the bottom of Eau Rouge, on the right beyond the stream (no map has it this close to the
  // track, so it's placed from the onboard: 1,060 m into the lap, 30 m off the edge)
  const eauRouge = o.look?.forest && track.id === "spa"
    ? (() => {
        const i = Math.round(1060 / step) % N;
        const j = (i + 2) % N;
        const dx = cl[j][0] - cl[i][0];
        const dy = cl[j][1] - cl[i][1];
        const l = Math.hypot(dx, dy) || 1;
        const off = halfWidth + 30;
        return { x: cl[i][0] + (dy / l) * off, y: cl[i][1] - (dx / l) * off, a: Math.atan2(dy, dx) };
      })()
    : null;
  if (eauRouge) (homes as number[][]).push([eauRouge.x - 16, eauRouge.y - 16, eauRouge.x + 16, eauRouge.y + 16]);
  // Monza: the old oval's banked curves, from the map's other raceway; no trees on them
  const banking = track.id === "monza" && osm
    ? buildBanking(ovalChain(osm.raceway.filter((r) => !r.pit).map((r) => r.p)), {
        halfWidth,
        near: (x, y) => {
          const [i] = nearestIndex(x, y, 60);
          if (i < 0) return null;
          const j = (i + 2) % N;
          const dx = cl[j][0] - cl[i][0];
          const dy = cl[j][1] - cl[i][1];
          const l = Math.hypot(dx, dy) || 1;
          return { d: Math.hypot(x - cl[i][0], y - cl[i][1]), dir: [dx / l, dy / l] };
        },
      })
    : null;
  if (banking) for (const [x, y] of banking.footprint) (homes as number[][]).push([x - 12, y - 12, x + 12, y + 12]);
  // the famous landmarks the map marks (as in 2D): big wheels, one per site; at Austin the observation tower, the mapped
  // tower nearest the circuit. Wheels turned to face the track; no trees on them (Spielberg's bull is left out: it
  // stands behind the main grandstand, out of sight from the track)
  const toCl = (x: number, y: number) => {
    let best = Infinity, bx = 0, by = 0;
    for (const [cx, cy] of cl) {
      const d = (cx - x) ** 2 + (cy - y) ** 2;
      if (d < best) [best, bx, by] = [d, cx - x, cy - y];
    }
    return { d: Math.sqrt(best), dx: bx, dy: by };
  };
  const marks = osm ? osm.landmarks : [];
  const wheelList = marks.filter((l) => l.k === "wheel").sort((a, b) => b.r - a.r);
  const landmarks = [
    ...wheelList.filter((w, i) => !wheelList.slice(0, i).some((q) => (q.x - w.x) ** 2 + (q.y - w.y) ** 2 < 120 * 120)),
    ...(track.id === "austin" ? marks.filter((l) => l.k === "tower").sort((a, b) => toCl(a.x, a.y).d - toCl(b.x, b.y).d).slice(0, 1) : []),
  ];
  for (const l of landmarks) (homes as number[][]).push([l.x - 30, l.y - 30, l.x + 30, l.y + 30]);
  const plant = (x: number, y: number, low = false) => {
    if (!inBox(x, y) || !offTrack(x, y)) return;
    if (homes.some((h) => x > h[0] && x < h[2] && y > h[1] && y < h[3])) return;
    const s = low ? "broad" : pickSpecies(flora, rnd());
    const h = s === "conifer" ? 16 + rnd() * 14 : s === "palm" ? 7 + rnd() * 7 : 11 + rnd() * 12;
    trees.push({ x, y, s, h, tint: rnd(), d: trackDist(x, y), low });
  };
  const blockers: number[][] = [];
  const standSpots: THREE.Vector3[] = [];
  if (osm) {
    const waterMat = keep(new THREE.MeshStandardMaterial({ color: o.wet ? "#2c3d47" : "#24506a", roughness: 0.08, metalness: 0.3, envMapIntensity: 1.1 }));
    const pavingMat = keep(new THREE.MeshStandardMaterial({ map: tex.paving, roughness: 0.9 }));
    const sandMat = keep(new THREE.MeshStandardMaterial({ color: "#c9b48c", roughness: 1 }));
    const farmMat = keep(new THREE.MeshStandardMaterial({ map: photo.grass.map, color: "#e2d58e", roughness: 1 }));
    const layer: [keyof SceneryData["areas"], THREE.Material, number][] = [
      ["farm", farmMat, 0.004],
      ["urban", pavingMat, 0.006],
      ["parking", pavingMat, 0.008],
      ["pier", pavingMat, 0.3],
      ["sand", sandMat, 0.006],
      ["water", waterMat, 0.05],
    ];
    for (const [kind, mat, h] of layer)
      for (const area of osm.areas[kind] ?? []) {
        await yieldIfLong();
        const g = polygon(area, h, kind === "water");
        if (g) mesh(g, mat);
        if (kind !== "farm") blockers.push(area);
      }
    // woods: trees round the edge and through the inside (closer together near the track, where they're seen)
    for (const area of osm.areas.wood ?? []) {
      await yieldIfLong();
      for (let i = 0; i < area.length; i += 2) {
        const ax = area[i];
        const ay = area[i + 1];
        const bx = area[(i + 2) % area.length];
        const by = area[(i + 3) % area.length];
        const len = Math.hypot(bx - ax, by - ay);
        for (let d = 0; d < len; d += o.look?.forest ? 4 : 6) {
          plant(ax + ((bx - ax) * d) / len + (rnd() - 0.5) * 3, ay + ((by - ay) * d) / len + (rnd() - 0.5) * 3);
          // a dense forest's edge: a lower row of leafy trees in front, filling in under the crowns
          if (o.look?.forest && d % 8 < 4) plant(ax + ((bx - ax) * d) / len + (rnd() - 0.5) * 2, ay + ((by - ay) * d) / len + (rnd() - 0.5) * 2, true);
        }
      }
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let i = 0; i < area.length; i += 2) {
        minX = Math.min(minX, area[i]);
        maxX = Math.max(maxX, area[i]);
        minY = Math.min(minY, area[i + 1]);
        maxY = Math.max(maxY, area[i + 1]);
      }
      // row by row: where the row crosses the area's edge, once, then the points between the crossings (testing each
      // point against a forest of thousands of vertices held a phone for seconds)
      const gap = o.look?.forest ? 7 : 11;
      for (let y = minY; y < maxY; y += gap) {
        const yr = y + 4;
        const xs: number[] = [];
        for (let i = 0, j = area.length - 2; i < area.length; j = i, i += 2) {
          const yi = area[i + 1];
          const yj = area[j + 1];
          if (yi > yr !== yj > yr) xs.push(area[i] + ((yr - yi) * (area[j] - area[i])) / (yj - yi));
        }
        if (xs.length < 2) continue;
        xs.sort((a, b) => a - b);
        for (let x = minX; x < maxX; x += gap) {
          const px = x + rnd() * (gap - 3);
          const py = y + rnd() * (gap - 3);
          let inSpan = false;
          for (let k = 0; k + 1 < xs.length && xs[k] <= px; k += 2) if (px <= xs[k + 1]) inSpan = true;
          if (inSpan) plant(px, py);
        }
      }
    }
    // the Ardennes: where a wood reaches within 50 m of the track, it runs on to the barrier line instead of stopping at
    // OpenStreetMap's edge, so the lap runs between walls of trees
    if (o.look?.forest) {
      const woods = (osm.areas.wood ?? []).map((a) => {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < a.length; i += 2) [x0, x1, y0, y1] = [Math.min(x0, a[i]), Math.max(x1, a[i]), Math.min(y0, a[i + 1]), Math.max(y1, a[i + 1])];
        return { a, box: [x0, y0, x1, y1] };
      });
      const inWood = (x: number, y: number) => woods.some(({ a, box }) => x >= box[0] && x <= box[2] && y >= box[1] && y <= box[3] && inside(a, x, y));
      // the buildings aren't blockers yet (they come later), so their footprints are tested here too
      const busy = (x: number, y: number) => blockers.some((b) => inside(b, x, y)) || osm.buildings.some((b) => inside(b.p, x, y));
      for (const sd of sides)
        for (let i = 0; i < N; i += Math.max(1, Math.round(5 / step))) {
          const [wx, wy] = at(sd, i, 50);
          if (!inWood(wx, wy)) continue;
          for (let d = 16; d < 50; d += 5) {
            const [x, y] = at(sd, i, d + (rnd() - 0.5) * 3);
            if (!busy(x, y)) plant(x + (rnd() - 0.5) * 3, y + (rnd() - 0.5) * 3, d < 22 && rnd() < 0.5);
          }
        }
    }
    for (const area of osm.areas.scrub ?? []) for (let i = 0; i < area.length; i += 8) plant(area[i], area[i + 1]);
    for (let i = 0; i < osm.trees.length; i += 2) plant(osm.trees[i], osm.trees[i + 1]);

    // roads, the pit lane and the rivers
    const ribbon = (p: number[], w: number, h: number) => {
      const s: (Station | null)[] = [];
      let v = 0;
      for (let i = 0; i < p.length; i += 2) {
        const j = i + 2 < p.length ? i : i - 2;
        const dx = p[j + 2] - p[j];
        const dy = p[j + 3] - p[j + 1];
        const d = Math.hypot(dx, dy) || 1;
        if (i) v += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        const nx = (-dy / d) * (w / 2);
        const ny = (dx / d) * (w / 2);
        s.push({ a: [p[i] + nx, p[i + 1] + ny, h], b: [p[i] - nx, p[i + 1] - ny, h], v });
      }
      return strip(s);
    };
    const streetMat = keep(new THREE.MeshStandardMaterial({ map: photo.asphalt.map, color: new THREE.Color().setScalar(7.5), roughness: 0.9 }));
    await yieldIfLong();
    for (const r of osm.roads) {
      await yieldIfLong();
      mesh(ribbon(r.p, r.w, 0.012), streetMat);
    }
    for (const r of osm.raceway) if (r.pit && r.p.length >= 4) mesh(ribbon(r.p, 12, 0.016), asphaltMat);
    for (const w of osm.waterways) if (w.w >= 6) mesh(ribbon(w.p, w.w, 0.04), waterMat);

    // buildings at their height; grandstands raked towards the track and full of people, under a light roof
    // plain rendered walls, darker at their foot where the ground shades them; only the pit building has its glazed front
    const wallMats = ["#eeeae2", "#dce0df", "#d5d9d7", "#e7e7df"].map((t) => keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: t, roughness: 0.93, side: THREE.DoubleSide })));
    const roofMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.roof, color: "#d7d9d8", roughness: 0.82, metalness: 0.12, side: THREE.DoubleSide }));
    const fasciaMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#b4b8b9", roughness: 0.9, side: THREE.DoubleSide }));
    const ventMat = keep(new THREE.MeshStandardMaterial({ color: "#717b80", metalness: 0.45, roughness: 0.55 }));
    // the bigger blocks (hospitality, offices) have their storeys of glazing; sheds and kiosks stay plain
    const officeMat = keep(new THREE.MeshStandardMaterial({ map: keep(glazingTexture()), color: "#e6e4de", roughness: 0.75, side: THREE.DoubleSide }));
    const imolaTowerWall = track.id === "imola" ? keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#f0f0ea", roughness: 0.83, side: THREE.DoubleSide })) : null;
    const imolaTowerGlass = track.id === "imola" ? keep(new THREE.MeshStandardMaterial({ color: "#293b43", roughness: 0.28, metalness: 0.22, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })) : null;
    const imolaTowerRed = track.id === "imola" ? keep(new THREE.MeshStandardMaterial({ color: "#af2d2b", roughness: 0.62, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })) : null;
    const standWallMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#c8cbca", roughness: 0.9, side: THREE.DoubleSide }));
    // Spa: grey seats, half full (as the reference onboard looks under cloud), not a wall of colour
    const seatMat = keep(new THREE.MeshStandardMaterial({ color: o.look?.seats ?? "#284a86", roughness: 0.6 }));
    const crowdStands: StandParts["people"][] = [];
    // a light roof: its underside is all in shade, so a little light of its own keeps it from going black
    const canopyMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.roof, color: "#c9ced2", emissive: "#4a4e54", roughness: 0.72, metalness: 0.15, side: THREE.DoubleSide }));
    // southern Europe and Brazil roof their houses in red clay tiles; elsewhere slate grey
    const tileRoof = ["imola", "monza", "barcelona", "interlagos", "hungaroring"].includes(track.id);
    const houseRoofMat = keep(new THREE.MeshStandardMaterial({ color: tileRoof ? "#9a4a34" : "#4a4d52", roughness: 0.8, side: THREE.DoubleSide }));
    const houseWallMat = keep(new THREE.MeshStandardMaterial({ color: o.look?.houses ?? "#e9e6df", roughness: 0.92, side: THREE.DoubleSide }));
    const pitsMat = keep(new THREE.MeshStandardMaterial({ map: keep(glazingTexture()), color: o.look?.pits ?? "#e4e2dc", roughness: 0.6, side: THREE.DoubleSide }));
    // a pit building: a dark band of glass along its upper floor
    const pitGlass = !o.street ? keep(new THREE.MeshStandardMaterial({ color: "#252c31", roughness: 0.25, metalness: 0.3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })) : null;
    if (o.night) {
      // after dark, the panes glow: most offices lit warm, the pit building's garages all bright
      officeMat.emissiveMap = keep(litWindowsTexture(0.55));
      officeMat.emissive.set("#ffd7a1");
      officeMat.emissiveIntensity = 1.3;
      pitsMat.emissiveMap = keep(litWindowsTexture(0.95));
      pitsMat.emissive.set("#f4f1ff");
      pitsMat.emissiveIntensity = 1.6;
    }
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const bucket = (m: THREE.Material, g: THREE.BufferGeometry) => {
      const l = buckets.get(m);
      if (l) l.push(g);
      else buckets.set(m, [g]);
    };
    let buildingCount = 0;
    for (const b of osm.buildings) {
      if (++buildingCount % 32 === 0) await yieldToPage();
      const flat = b.p;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < flat.length; i += 2) {
        cx += flat[i];
        cy += flat[i + 1];
      }
      cx /= flat.length / 2;
      cy /= flat.length / 2;
      blockers.push(flat);
      // a "stand" hundreds of metres long beside the start line is the pit building with its roof terraces (Spa's is
      // mapped so): built as the pits, not as seats
      let kind = b.k;
      if (kind === "stand") {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (let i = 0; i < flat.length; i += 2) [x0, x1, y0, y1] = [Math.min(x0, flat[i]), Math.max(x1, flat[i]), Math.min(y0, flat[i + 1]), Math.max(y1, flat[i + 1])];
        if (Math.hypot(x1 - x0, y1 - y0) > 250 && Math.hypot(cx - cl[0][0], cy - cl[0][1]) < 200) kind = "pits";
      }
      if (kind === "stand") {
        // a real grandstand: tiers of concrete, rows of seats, people in them, a roof on the deep ones
        // (a stand curved round a corner in pieces, each turned to its stretch of track)
        const pieces = standPieces(flat, (x, y) => {
          const [ti] = nearestIndex(x, y, 400);
          return ti >= 0 ? { x: cl[ti][0], y: cl[ti][1], s: ti * step } : null;
        });
        for (const piece of pieces) {
          let base = Infinity;
          for (let i = 0; i < piece.flat.length; i += 2) base = Math.min(base, groundAt(piece.flat[i], piece.flat[i + 1]));
          const stand = buildGrandstand(piece.flat, piece.away, Math.max(6, b.h), base, rnd, (o.detail === "full" ? 0.74 : 0.3) * (o.look?.crowd ?? 1));
          if (!stand) continue;
          for (const g of stand.concrete) bucket(standWallMat, g);
          for (const g of stand.seats) bucket(seatMat, g);
          for (const g of stand.steel) bucket(postMat, g);
          for (const g of stand.roof) bucket(canopyMat, g);
          if (stand.people.length) crowdStands.push(stand.people);
        }
      } else {
        let area2 = 0;
        for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) area2 += flat[j] * flat[i + 1] - flat[i] * flat[j + 1];
        const footprint = Math.abs(area2) / 2;
        // a small building out in the country is a house with a pitched roof, not a flat-topped block
        const house = !o.street && !CITY_CIRCUITS.has(track.id) && kind !== "pits" && footprint < 700;
        const h = house ? (footprint < 30 ? 2.8 : Math.min(b.h, 6.5)) : Math.max(3, b.h);
        const e = extrude(flat, () => h);
        if (!e) continue;
        const imolaTower = track.id === "imola" && h > 20 && Math.hypot(cx - cl[0][0], cy - cl[0][1]) < 350;
        if (house && footprint >= 30 && flat.length <= 48 && inside(flat, cx, cy)) {
          const base = Math.min(...Array.from({ length: flat.length / 2 }, (_, k) => groundAt(flat[2 * k], flat[2 * k + 1])));
          bucket(houseRoofMat, hipRoof(flat, cx, cy, base + h, Math.min(5, Math.sqrt(footprint) * 0.35)));
        }
        bucket(imolaTower ? imolaTowerWall! : kind === "pits" ? pitsMat : house && o.look?.houses ? houseWallMat : h >= 7 ? officeMat : wallMats[Math.floor(Math.abs(cx * 7 + cy * 13)) % wallMats.length], e.walls);
        bucket(roofMat, e.roof);
        if (h >= 7) {
          const base = Math.min(...Array.from({ length: flat.length / 2 }, (_, k) => groundAt(flat[2 * k], flat[2 * k + 1])));
          bucket(fasciaMat, buildingFascia(flat, base + h - 0.45, base + h + 0.35));
          if (kind === "pits" && pitGlass) bucket(pitGlass, buildingFascia(flat, base + h * 0.5, base + h - 0.9));
          if (imolaTower) {
            // White floor slabs, dark horizontal glazing and a red top echo Imola's control tower.
            for (let floor = 0; floor < 5; floor++) bucket(imolaTowerGlass!, buildingFascia(flat, base + 2.3 + floor * 3.4, base + 3.55 + floor * 3.4));
            bucket(imolaTowerRed!, buildingFascia(flat, base + h + 0.36, base + h + 1.18));
          }
          if (inside(flat, cx, cy)) {
            for (const [dx, dy] of [[0, 0], [4.5, 2.5], [-4.5, -2.5]]) {
              if (!inside(flat, cx + dx, cy + dy)) continue;
              const vent = new THREE.BoxGeometry(1.8, 0.65, 1.1);
              vent.translate(cx + dx, base + h + 0.39, -(cy + dy));
              bucket(ventMat, vent);
            }
          }
        }
      }
    }
    // ---- the city round the circuit: on every plot the map leaves empty, well away from the track, a block of flats or
    // an office (taller further out), or low houses packed on the slopes, as round Interlagos
    if (o.city && ground) {
      const { x0, y0, step, nx, ny } = ground.meta;
      const crnd = (() => {
        let q = 777;
        return () => ((q = (q * 16807) % 2147483647) / 2147483647);
      })();
      const busy = [...blockers, ...(osm.areas.wood ?? []), ...(osm.areas.grass ?? [])];
      const boxes = busy.map((p) => {
        let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
        for (let i = 0; i < p.length; i += 2) {
          a = Math.min(a, p[i]); c = Math.max(c, p[i]);
          b = Math.min(b, p[i + 1]); d = Math.max(d, p[i + 1]);
        }
        return [a, b, c, d];
      });
      const taken = (x: number, y: number) => busy.some((p, k) => x >= boxes[k][0] - 6 && x <= boxes[k][2] + 6 && y >= boxes[k][1] - 6 && y <= boxes[k][3] + 6 && inside(p, x, y));
      const PLOT = 34;
      const cityGroundMat = keep(new THREE.MeshStandardMaterial({ map: tex.paving, color: "#9a9a96", roughness: 0.95 }));
      let blocks = 0;
      const limit = o.detail === "full" ? 6000 : 1200;
      for (let y = y0 + PLOT / 2; y < y0 + (ny - 1) * step; y += PLOT)
        for (let x = x0 + PLOT / 2; x < x0 + (nx - 1) * step; x += PLOT) {
          if (blocks >= limit) break;
          await yieldIfLong();
          const far = trackDist(x, y);
          if (far < 150 || crnd() < 0.18) continue;
          const px = x + (crnd() - 0.5) * 8;
          const py = y + (crnd() - 0.5) * 8;
          if (taken(px, py)) continue;
          // further out, taller: low houses near the circuit's edge, towers of flats beyond
          const k = Math.min(1, (far - 150) / 600);
          const tower = crnd() < 0.12 + 0.35 * k;
          const w = tower ? 16 + crnd() * 10 : 9 + crnd() * 12;
          const dpt = tower ? 16 + crnd() * 10 : 8 + crnd() * 12;
          const h = tower ? 22 + crnd() * (30 + 40 * k) : 4 + crnd() * 6;
          const a = crnd() * Math.PI;
          const ca = Math.cos(a), sa = Math.sin(a);
          const flat: number[] = [];
          for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) flat.push(px + (u * w * ca - v * dpt * sa) / 2, py + (u * w * sa + v * dpt * ca) / 2);
          const e = extrude(flat, () => h);
          if (!e) continue;
          // the plot paved round it (streets and yards), not mown grass
          const plot = polygon([x - PLOT / 2, y - PLOT / 2, x + PLOT / 2, y - PLOT / 2, x + PLOT / 2, y + PLOT / 2, x - PLOT / 2, y + PLOT / 2], 0.7, false);
          if (plot) bucket(cityGroundMat, plot);
          bucket(h >= 7 ? officeMat : wallMats[Math.floor(crnd() * wallMats.length)], e.walls);
          bucket(roofMat, e.roof);
          blocks++;
        }
    }
    for (const [m, geos] of buckets) {
      await yieldIfLong();
      const flat = geos.map((g) => (g.index ? g.toNonIndexed() : g));
      const merged = mergeGeometries(flat);
      for (const g of geos) g.dispose();
      for (const g of flat) if (!geos.includes(g)) g.dispose();
      if (merged) mesh(merged, m, { cast: true });
    }
    if (eauRouge) group.add(chalet(eauRouge.x, eauRouge.y, eauRouge.a, groundAt(eauRouge.x, eauRouge.y), keep));
    for (const l of landmarks) {
      const t = toCl(l.x, l.y);
      const base = groundAt(l.x, l.y) - 0.1;
      if (l.k === "wheel") group.add(ferrisWheel(l.x, l.y, base, Math.min(60, Math.max(36, l.r * 1.3)), Math.atan2(t.dx, -t.dy), keep));
      else group.add(observationTower(l.x, l.y, base, keep));
    }
    if (banking) {
      // weathered concrete, out of use since 1969: the running surface a little darker than its walls
      const bankMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#9a9890", roughness: 0.95, side: THREE.DoubleSide }));
      const bankWall = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#bdbab2", roughness: 0.92, side: THREE.DoubleSide }));
      mesh(banking.surface, bankMat, { cast: true });
      mesh(banking.walls, bankWall, { cast: true });
      mesh(banking.rail, wallMat, { cast: true });
    }
    // Monza: the podium hung out over the main straight from the pit building, by the finish line
    if (track.id === "monza") {
      const pit = osm.raceway.find((r) => r.pit);
      const i = 0;
      const j = 3;
      const dx = cl[j][0] - cl[i][0];
      const dy = cl[j][1] - cl[i][1];
      const l = Math.hypot(dx, dy) || 1;
      const [nx, ny] = [dy / l, -dx / l]; // the right of the direction of travel
      let side = 1;
      if (pit) {
        let best = Infinity;
        for (let k = 0; k < pit.p.length; k += 2) {
          const d = Math.hypot(pit.p[k] - cl[i][0], pit.p[k + 1] - cl[i][1]);
          if (d < best) [best, side] = [d, Math.sign((pit.p[k] - cl[i][0]) * nx + (pit.p[k + 1] - cl[i][1]) * ny) || 1];
        }
      }
      const reach = 22; // from beyond the pit lane out to over the near half of the track
      const cx = cl[i][0] + nx * side * (halfWidth + 22 - reach / 2);
      const cy = cl[i][1] + ny * side * (halfWidth + 22 - reach / 2);
      const top = groundAt(cl[i][0], cl[i][1]) + 11;
      const podium = new THREE.Group();
      const slabMat = keep(new THREE.MeshStandardMaterial({ color: "#3b3f44", roughness: 0.5, metalness: 0.3 }));
      const glassMat = keep(new THREE.MeshStandardMaterial({ color: "#9fb4bf", roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.45 }));
      const add = (g: THREE.BufferGeometry, m: THREE.Material, y: number, z = 0, px = 0) => {
        const x = new THREE.Mesh(keep(g), m);
        x.position.set(px, y, z);
        x.castShadow = x.receiveShadow = true;
        podium.add(x);
      };
      // local x along the straight, z across it (towards the track at -z after the turn below)
      add(new THREE.BoxGeometry(24, 1.4, reach), slabMat, top - 0.7);
      add(new THREE.BoxGeometry(24, 1.1, 0.06), glassMat, top + 0.55, -reach / 2);
      for (const sx of [-1, 1]) add(new THREE.BoxGeometry(0.06, 1.1, reach), glassMat, top + 0.55, 0, sx * 12);
      // a sign band along its front edge
      add(new THREE.BoxGeometry(24, 1.2, 0.3), keep(new THREE.MeshStandardMaterial({ color: "#c8241c", roughness: 0.6 })), top - 1.9, -reach / 2 + 0.2);
      podium.position.set(cx, 0, -cy);
      // turn local -z to point from the pits to the track: world direction (-nx*side, ny*side) in three's (x, -z)
      podium.rotation.y = Math.atan2(nx * side, -ny * side);
      group.add(podium);
    }
    // the crowd, stand by stand: people in full near the camera, simpler ones further off (THREE.LOD picks), each
    // stand culled on its own; the same seed for both, so nobody changes clothes as the camera comes closer
    let people = 0;
    for (const [k, list] of crowdStands.entries()) {
      await yieldIfLong();
      standSpots.push(new THREE.Vector3(list.reduce((a, p) => a + p.x, 0) / list.length, list[0].h, -list.reduce((a, p) => a + p.y, 0) / list.length));
      people += list.length;
      const c = new THREE.Vector3();
      for (const p of list) c.add(new THREE.Vector3(p.x, p.h, -p.y));
      c.divideScalar(list.length);
      const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const lod = new THREE.LOD();
      lod.position.copy(c);
      if (o.detail === "full") {
        const near = buildCrowd(list, seeded(1000 + k), "full", c);
        lod.addLevel(near.group, 0);
        disposables.push(near);
      }
      const far = buildCrowd(list, seeded(1000 + k), "lite", c);
      lod.addLevel(far.group, o.detail === "full" ? 130 : 0);
      disposables.push(far);
      group.add(lod);
    }
    void people;
  }

  await yieldToPage();
  mark("trees-start");
  // ---- trees: impostors of real scanned trees (game3d/treeImpostors.ts), the nearest to the track first, up to what
  // the device draws easily
  trees.sort((a, b) => a.d - b.d);
  trees.length = Math.min(trees.length, o.maxTrees ?? (o.detail === "full" ? (o.look?.forest ? 60000 : 30000) : 6000));
  if (o.treeAtlases) {
    const list: TreeInstance[] = trees.map((t) => {
      const conifer = t.s === "conifer";
      const kind: TreeKind = conifer ? (t.tint < 0.7 ? "fir-a" : "fir-b") : "broad-a";
      const height = t.low ? 5 + t.tint * 4 : conifer ? 17 + t.tint * 12 : 9 + t.tint * 7;
      const p = toWorld(t.x, t.y, -0.15);
      return { kind, x: p.x, y: p.y, z: p.z, height, tint: (t.tint * 7.31) % 1 };
    });
    const forest = buildTreeImpostors(list, o.treeAtlases, o.look?.trees);
    group.add(forest.group);
    disposables.push(forest);
  }

  // ---- the line with its heights, for placing the car
  const line = { x: cl.map((p) => p[0]), y: cl.map((p) => p[1]), h: Array.from(profile, (h) => h + 0.03), s: cl.map((_, i) => sAt(i)) };

  mark("done");
  return {
    group,
    barriers,
    stands: standSpots,
    update(t: number) {
      flagUniforms.uTime.value = t;
    },
    line,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/** The raised concrete-and-metal edge of a flat roof, following the building's actual OSM footprint. */
/**
 * A white two-storey house with a steep grey gable roof, two dormers and rows of dark windows (Spa's house at Eau Rouge).
 * (x, y) in track metres, `a` the track's direction there (the long side faces the track).
 */
function chalet(x: number, y: number, a: number, base: number, keep: <T extends { dispose(): void }>(t: T) => T): THREE.Group {
  const g = new THREE.Group();
  const white = keep(new THREE.MeshStandardMaterial({ color: "#efede8", roughness: 0.9 }));
  const roof = keep(new THREE.MeshStandardMaterial({ color: "#8e9296", roughness: 0.7, side: THREE.DoubleSide }));
  const dark = keep(new THREE.MeshStandardMaterial({ color: "#2b3034", roughness: 0.35, metalness: 0.2 }));
  const W = 16, D = 10, H = 6.4, R = 5.2;
  const box = (w: number, h: number, d: number, m: THREE.Material, px: number, py: number, pz: number) => {
    const mesh = new THREE.Mesh(keep(new THREE.BoxGeometry(w, h, d)), m);
    mesh.position.set(px, py, pz);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };
  box(W, H, D, white, 0, H / 2, 0);
  // the gable roof: a triangle across the depth, run along the length, overhanging all round
  const tri = new THREE.Shape([new THREE.Vector2(-D / 2 - 0.6, 0), new THREE.Vector2(D / 2 + 0.6, 0), new THREE.Vector2(0, R)]);
  const rg = keep(new THREE.ExtrudeGeometry(tri, { depth: W + 1, bevelEnabled: false }));
  rg.translate(0, 0, -(W + 1) / 2);
  rg.rotateY(Math.PI / 2);
  const rm = new THREE.Mesh(rg, roof);
  rm.position.y = H;
  rm.castShadow = true;
  g.add(rm);
  // white gable ends under the roof
  const gable = keep(new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-D / 2, 0), new THREE.Vector2(D / 2, 0), new THREE.Vector2(0, R - 0.6)])));
  for (const sx of [-1, 1]) {
    const m = new THREE.Mesh(gable, white);
    m.rotation.y = (sx * Math.PI) / 2;
    m.position.set(sx * (W / 2 + 0.01), H, 0);
    g.add(m);
  }
  // windows: two rows on both long sides, and the dormers on the roof facing the track
  for (const sz of [-1, 1])
    for (const fy of [1.6, 4.4])
      for (let k = -2; k <= 2; k++) box(1.1, 1.4, 0.08, dark, k * 3, fy, sz * (D / 2 + 0.03));
  for (const k of [-3.5, 3.5]) {
    box(2.2, 2.0, 2.4, white, k, H + 1.6, -D / 2 + 2.2);
    box(1.0, 1.1, 0.08, dark, k, H + 1.6, -D / 2 + 0.98);
  }
  g.position.set(x, base, -y);
  // the long side (local x) along the track, the dormer side (-z) towards it
  g.rotation.y = a;
  return g;
}

/** a hipped roof: a slope from every edge of the footprint up to a peak over its middle (houses, chalets) */
function hipRoof(flat: number[], cx: number, cy: number, top: number, rise: number): THREE.BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < flat.length; i += 2) {
    const ax = flat[i], ay = flat[i + 1];
    const bx = flat[(i + 2) % flat.length], by = flat[(i + 3) % flat.length];
    pos.push(ax, top, -ay, bx, top, -by, cx, top + rise, -cy);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

function buildingFascia(flat: number[], y0: number, y1: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  let distance = 0;
  for (let i = 0; i < flat.length; i += 2) {
    const ax = flat[i], ay = flat[i + 1];
    const bx = flat[(i + 2) % flat.length], by = flat[(i + 3) % flat.length];
    const len = Math.hypot(bx - ax, by - ay);
    for (const v of [
      [ax, y0, -ay, distance, 0], [bx, y0, -by, distance + len, 0], [bx, y1, -by, distance + len, y1 - y0],
      [ax, y0, -ay, distance, 0], [bx, y1, -by, distance + len, y1 - y0], [ax, y1, -ay, distance, y1 - y0],
    ]) {
      pos.push(v[0], v[1], v[2]);
      uv.push(v[3], v[4]);
    }
    distance += len;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** Reflective glazing, concrete bands, mullions and small variations in each pane. One tile spans two storeys. */
/** glazingTexture's panes, lit (a share of them, at random) on black: the facade's glow at night, as an emissive map */
function litWindowsTexture(share: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 512, 512);
  let seed = 977;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const top of [0, 256])
    for (let column = 0; column < 8; column++) {
      if (random() > share) continue;
      const v = 150 + Math.floor(random() * 105);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fillRect(column * 64 + 5, top + 53, 55, 151);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // the same tiling as glazingTexture, so the lit panes sit on its windows
  t.repeat.set(1 / 7, 1 / 7);
  return t;
}

function glazingTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#aeb7bc";
  g.fillRect(0, 0, 512, 512);
  let seed = 381;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const top of [0, 256]) {
    // The opaque beam and spandrel give the long facade a real floor thickness.
    g.fillStyle = "#d5d7d5";
    g.fillRect(0, top + 2, 512, 45);
    g.fillStyle = "#a5afb4";
    g.fillRect(0, top + 211, 512, 38);
    g.fillStyle = "#65737b";
    g.fillRect(0, top + 47, 512, 5);
    g.fillStyle = "#4d5b63";
    g.fillRect(0, top + 207, 512, 5);
    for (let column = 0; column < 8; column++) {
      const x = column * 64 + 5;
      const y = top + 53;
      const light = random();
      const pane = g.createLinearGradient(x, y, x + 57, y + 150);
      pane.addColorStop(0, light > 0.7 ? "#7994a2" : "#506b7b");
      pane.addColorStop(0.45, light > 0.7 ? "#455c69" : "#253947");
      pane.addColorStop(1, "#172a35");
      g.fillStyle = pane;
      g.fillRect(x, y, 55, 151);
      // Soft sky reflections shift between panes instead of repeating a flat blue rectangle.
      g.fillStyle = `rgba(210,227,232,${0.07 + random() * 0.16})`;
      g.beginPath();
      g.moveTo(x + 7 + random() * 9, y + 3);
      g.lineTo(x + 32 + random() * 14, y + 3);
      g.lineTo(x + 12 + random() * 17, y + 150);
      g.lineTo(x, y + 150);
      g.fill();
      g.fillStyle = "rgba(9,22,32,0.3)";
      g.fillRect(x + 2, y + 126, 51, 25);
      g.fillStyle = "#8a989d";
      g.fillRect(x + 55, y - 2, 5, 157);
      g.fillStyle = "rgba(230,238,239,0.6)";
      g.fillRect(x + 55, y - 2, 1, 157);
    }
    g.fillStyle = "rgba(32,46,53,0.23)";
    g.fillRect(0, top + 247, 512, 9);
  }
  for (let i = 0; i < 3500; i++) {
    g.fillStyle = `rgba(30,39,42,${random() * 0.045})`;
    g.fillRect(random() * 512, random() * 512, 1 + random() * 3, 1 + random() * 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 7, 1 / 7);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}


/** A marshal post's number: black on white. */
function numberPlate(n: number): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f3ef";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#111";
  g.font = "bold 84px Archivo, Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A marshal (or a camera operator): a person in overalls standing, and, with `flag`, a flag on a short pole held up and
 * waving (the cloth bends in the vertex shader on the shared clock).
 */
function buildMarshal(
  mats: { suit: THREE.Material; skin: THREE.Material; flag: THREE.Material },
  keep: <T extends { dispose(): void }>(x: T) => T,
  flag: { uTime: { value: number } } | null,
  seed: number,
): THREE.Group {
  const g = new THREE.Group();
  const legs = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.13, 0.75, 3, 8)), mats.suit);
  legs.position.y = 0.52;
  legs.scale.set(1.15, 1, 0.8);
  const torso = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.19, 0.42, 3, 10)), mats.suit);
  torso.position.y = 1.28;
  torso.scale.set(1.1, 1, 0.75);
  const head = new THREE.Mesh(keep(new THREE.SphereGeometry(0.11, 10, 8)), mats.skin);
  head.position.y = 1.72;
  g.add(legs, torso, head);
  if (flag) {
    const arm = new THREE.Mesh(keep(new THREE.CapsuleGeometry(0.05, 0.5, 2, 6)), mats.suit);
    arm.position.set(0.24, 1.62, 0.05);
    arm.rotation.z = -0.5;
    const pole = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.015, 0.015, 1.1, 6)), mats.skin);
    pole.position.set(0.42, 2.25, 0.05);
    const cloth = new THREE.PlaneGeometry(0.9, 0.62, 10, 4);
    cloth.translate(0.45, 0, 0);
    const m = (mats.flag as THREE.MeshStandardMaterial).clone();
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = flag.uTime;
      sh.vertexShader = sh.vertexShader
        .replace("#include <common>", "#include <common>\nuniform float uTime;")
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          float k = position.x / 0.9;
          transformed.z += sin(position.x * 7.0 - uTime * 9.0 + ${(seed * 1.7).toFixed(2)}) * 0.09 * k + sin(uTime * 3.1 + ${seed.toFixed(1)}) * 0.12 * k;
          transformed.y -= k * k * 0.06;`,
        );
    };
    m.customProgramCacheKey = () => "lapdle-flag";
    keep(m);
    const f = new THREE.Mesh(keep(cloth), m);
    f.position.set(0.43, 2.55, 0.05);
    f.rotation.y = Math.PI / 2;
    g.add(arm, pole, f);
  }
  g.traverse((o) => {
    if (o instanceof THREE.Mesh) o.castShadow = true;
  });
  return g;
}

/** The run-off's painted logo: Lapdle's name in white and orange, worn a little by the cars that ran over it. */
function paintedLogo(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.clearRect(0, 0, 1024, 256);
  g.font = "900 190px Archivo, Arial, sans-serif";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(255,255,255,0.86)";
  g.fillText("LAPDLE", 512, 138);
  g.fillStyle = "rgba(255,106,19,0.9)";
  g.fillRect(150, 214, 724, 16);
  // wear: tyre-coloured scuffs
  g.globalCompositeOperation = "destination-out";
  let s = 9;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let k = 0; k < 900; k++) {
    g.fillStyle = `rgba(0,0,0,${0.15 + r() * 0.35})`;
    g.fillRect(r() * 1024, r() * 256, 2 + r() * 30, 1 + r() * 3);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
