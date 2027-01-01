import { yieldIfLong, yieldToPlayer } from "./quiet";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { CONDITION_CARS, type GameTrack, prepareTrack, resolveLine, simulateLap } from "@apex/engine";
import type { SceneryData } from "../game/surroundings";
import { FLORA_BY_TRACK, type Species, pickSpecies } from "../game/trees";
import { AUSTIN_PAINT, DOTS, REACH, STRIP, drawPaint } from "./austinPaint";
import { type GroundMap, groundShader, lush, plants } from "./groundMap";
import { type Spectator, type Tuft, buildSpectators, buildVerge, grassShader, sunThroughGrass } from "./verge";
import { type StandParts, buildCrowd, buildGrandstand, clearRoad, standPieces } from "./grandstand";
import { type TreeInstance, type TreeKind, buildTreeImpostors, treeKind, treeScale, treeWidth } from "./treeImpostors";
import { type NearModels, buildNearTrees } from "./nearTrees";
import { buildBanking, ovalChain } from "./monzaBanking";
import { monzaPits } from "./monzaPits";
import { ferrisWheel, observationTower } from "./landmarks3d";
import { type PitPart, monacoRoad, pitBuilding, pitFront, quays } from "./monacoHarbour";
import { FACADES, FLOOR, type Front, dressFronts, facadeTextures, fittedWalls, grow, sidesOf, railAlpha, shopTexture, slab } from "./rivieraFacade";
import { pullToCliff, rockDistance, rockFaces } from "./monacoRock";
import { type BlockPart, glassBlock, hallBlock, roomTextures, sheetTexture } from "./tracksideBlocks";
import { FENCE, PITS, isOpenStand, isPitBlock, isTurn1Stand, pitTents, townPlot } from "./interlagos";
import { MONACO_STANDS, RACE_STANDS } from "./monacoStands";
import { buildPalms } from "./palms";
import { SPHERE } from "./vegasSphere";
import { yacht } from "./yacht";
import { type WaterfrontPart, fairmont, overpass, panels, quaiKennedy, stripedStone, waterfront, waterfrontHeight, yachtClub } from "./monacoWaterfront";
import { type Part, type Parts, type Roadside, type Site, bigScreen, freeSite, ledPicture, lightPanel, marquee, mobileCrane, screenPicture, siteMatrix, telehandler } from "./monacoFurniture";
import { CROSSINGS, MARSHAL_POSTS, TOWERS, footbridge, spaTower } from "./circuitCrossings";
import { silverstoneWing } from "./silverstoneWing";
import { panelTexture } from "./solids";
import { buildVehicles, parkingBays, vehiclePaint } from "./parkedVehicles";
import { PIT_PLANS, drawPits, pitAt } from "./pitBuildings";
import { ribTexture, spaPits } from "./spaPits";
import { pitMouths } from "./pitMouths";
import { podiumTexture, spielbergPits } from "./spielbergPits";
import { isMainStand, mainStand, spielbergWing } from "./spielbergWing";
import { canopyTexture, vegasPits } from "./vegasPits";
import { dressLandmark, landmarkHeight, landmarkFront, landmarkMaterials, monacoLandmark } from "./monacoLandmarks";
import { cutIntoSections, joinStill } from "./sections";
import { CREST, CUTTING, DECK, FLYOVERS, separate } from "./flyover";
import { stationAt, type Station, boardWall, pressed, retainingWall, extrude, groundAt, inside, polygon, setGround, smooth, strip, toWorld, wall } from "./geometry";
import { type Surfaces, apronTexture, bandAlpha, loadPicture, loadRoad, wornPaint, paintedShapes, patchyTarmac, boardTextures, distanceBoard, fenceAlpha, kerbTexture, rubberAlpha, masonryTextures } from "./textures";
import concreteBarrierUrl from "./assets/concrete-road-barrier-polyhaven.glb?url";
import startGantryUrl from "./assets/start-finish-gantry-innerscene.glb?url";
import fluorescentUrl from "./assets/fluorescent-light-polyhaven.glb?url";
import cliffColour from "./assets/marble-cliff-polyhaven-color.webp?url";
import cliffNormal from "./assets/marble-cliff-polyhaven-normal.webp?url";
import tilesColour from "./assets/white-tiles-polyhaven-color.webp?url";
import tilesNormal from "./assets/white-tiles-polyhaven-normal.webp?url";
import tilesRough from "./assets/white-tiles-polyhaven-rough.webp?url";
import tunnelHdrUrl from "./assets/tunnel-concrete_tunnel_02-polyhaven.hdr?url";

/** Track centre-line indices covered by a tunnel (from the OSM tunnel=yes road along the lap). */
const TUNNELS: Record<string, [number, number]> = { monaco: [610, 756] };
/** Paved run-off as wide as the street: Monaco's escape road, straight on at the harbour chicane, up to the buildings (centre-line indices, side as in `sides`, m) */
const ESCAPES: Record<string, { from: number; to: number; sign: number; out: number }> = { monaco: { from: 836, to: 878, sign: -1, out: 18 } };
/** Where the wall between pit lane and road begins at Spielberg's pit entry (centre-line index), how far on it keeps beside the road, how near (m), how far the rail outside the lane runs (m), and the painted wedge before it; measured on the aerial photo */
const NOSES: Record<string, { at: number; to: number; out: number; rail: number; wedge: { tip: [number, number]; left: [number, number]; right: [number, number] } }> = { "red-bull-ring": { at: 1548, to: 1596, out: 3.2, rail: 185, wedge: { tip: [622, -130], left: [620, -184], right: [632.5, -184] } } };
/** Gravel right from the kerb where the map has none or the open photo is older than it: Piratella at Imola, the chicane and the left after it at the Hungaroring (as ESCAPES; estimates) */
const BEDS: Record<string, (typeof ESCAPES)[string][]> = {
  imola: [{ from: 1100, to: 1186, sign: 1, out: 30 }],
  hungaroring: [{ from: 844, to: 880, sign: 1, out: 26 }, { from: 1074, to: 1098, sign: -1, out: 24 }],
};
/**
 * Room between the road and the barrier on the outside of Monaco's corners (lap metres from, to, and the room in metres):
 * only here is there an escape road or a run-off; everywhere else the rail stands beside the road. Estimates.
 */
const MONACO_ROOM: [number, number, number][] = [[150, 285, 12], [1075, 1165, 8], [1395, 1465, 4], [2320, 2420, 2.4], [2665, 2760, 5]];
/** Guardrail right at the road's edge up to a bend, ending in a bare corner: Monaco's harbour chicane, on the left from the tunnel (centre-line indices, side as in `sides`) */
const RAILS: Record<string, { from: number; to: number; sign: number }> = { monaco: { from: 800, to: 840, sign: 1 } };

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

/** where the real trees stand (tools/track-builder/src/build-canopy.ts): x, y and height of each, in 0.1 m */
const canopies = import.meta.glob<string>("../game/canopy/*.bin", { query: "?url", import: "default" });
/** how far from the lap those reach (m) */
const CANOPY_REACH = 450;

/** A circuit's real trees, or null where none are mapped (or they don't arrive: the woods are planted then). */
export async function loadCanopy(trackId: string): Promise<Int16Array | null> {
  const bin = canopies[`../game/canopy/${trackId}.bin`];
  if (!bin) return null;
  try {
    const r = await fetch(await bin());
    return r.ok ? new Int16Array(await r.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/** the paint beside the road, from aerial photos (tools/track-builder/src/build-paint.ts) */
const paints = import.meta.glob<string>(["../game/paint/*.bin", "../game/runoff/*.bin"], { query: "?url", import: "default" });
/**
 * What lies beside a circuit's road, from aerial photos: `side`s one after the other (left, right), each `rows` rows `pitch`
 * metres apart outwards from the road's edge, `fine` columns to a centre-line point. 1 to 5 are paint (PAINT_COLOURS), 7
 * new dark tarmac; where the photo was read whole (`surface`: build-runoff.ts) also 6 tarmac, 8 gravel and 9 the fence.
 */
export interface Runoff {
  cells: Uint8Array;
  rows: number;
  pitch: number;
  fine: number;
  surface: boolean;
}
/** the run-off is laid in strips this wide where paint goes over it (m) */
const PAINT_CUTS = [0, 3, 6, 9, 12, 15, 18, 23, 28, 34, 44, 54, 65];
/** what the numbers stand for (green and blue: the circuit's own, TrackLook.apron and .blue) */
const PAINT_COLOURS: Record<number, string> = { 2: "#b8323f", 3: "#e0b81c", 4: "#d9d8d2", 7: "#5d5e61" };

/** A circuit's run-off; null where it isn't mapped. */
export async function loadPaint(trackId: string): Promise<Runoff | null> {
  const surface = `../game/runoff/${trackId}.bin` in paints;
  const bin = paints[`../game/${surface ? "runoff" : "paint"}/${trackId}.bin`];
  if (!bin) return null;
  try {
    const r = await fetch(await bin());
    if (!r.ok) return null;
    const cells = unpackPaint(new Uint8Array(await r.arrayBuffer()));
    return surface ? { cells, rows: 130, pitch: 0.5, fine: 3, surface } : { cells, rows: 72, pitch: 0.25, fine: 1, surface };
  } catch {
    return null;
  }
}

/** pairs of a number and how many times it repeats */
export function unpackPaint(runs: Uint8Array): Uint8Array {
  let n = 0;
  for (let i = 1; i < runs.length; i += 2) n += runs[i];
  const out = new Uint8Array(n);
  for (let i = 0, at = 0; i < runs.length; at += runs[i + 1], i += 2) out.fill(runs[i], at, at + runs[i + 1]);
  return out;
}

/**
 * One side's paint as a picture, across by along the lap: how much of each of up to four `kinds` is there, a channel each,
 * averaged over the weights `along` and `out` (its cells' steps make a line where an edge runs askew).
 */
export function paintPicture(side: Uint8Array, n: number, rows: number, kinds: number[], along: number[], out = [1]): THREE.DataTexture {
  const sums = new Uint16Array(n * rows * 4);
  const whole = along.reduce((a, b) => a + b) * out.reduce((a, b) => a + b);
  const [ha, ho] = [along.length >> 1, out.length >> 1];
  // (each painted cell adds itself to those around it: most of the picture is bare)
  for (let k = 0; k < rows; k++)
    for (let i = 0; i < n; i++) {
      const c = side[k * n + i] ? kinds.indexOf(side[k * n + i]) : -1;
      if (c < 0) continue;
      for (let b = 0; b < out.length; b++) {
        const row = Math.min(rows - 1, Math.max(0, k + b - ho));
        for (let a = 0; a < along.length; a++) sums[(((i + a - ha + n) % n) * rows + row) * 4 + c] += along[a] * out[b];
      }
    }
  // (Spa's lap is longer than the widest picture phones can hold: there the cells are a little longer)
  const m = Math.min(n, 8192);
  const px = new Uint8Array(m * rows * 4);
  for (let i = 0; i < m; i++) {
    const from = Math.floor((i * n) / m) * rows * 4;
    for (let p = 0; p < rows * 4; p++) if (sums[from + p]) px[i * rows * 4 + p] = (255 * sums[from + p]) / whole;
  }
  const t = new THREE.DataTexture(px, rows, m);
  t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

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
  /** measured by laser: the road's lean at every centre-line point, rise per mille to the left; the grid is then the real ground right up to the asphalt */
  bank?: number[];
  /** and where it is a bowl, not a slope (Hugenholtz: steeper and steeper outwards): the curve across from that point on, 1/10000 m per square metre */
  bow?: { from: number; q: number[] };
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
  /** 3D models for the trees next to the camera (computers) */
  nearTrees?: NearModels;
  /** where the real trees stand (loadCanopy); without them trees are planted over the map's woods */
  canopy?: Int16Array | null;
  /** the real painted run-off (loadPaint); without it the exit kerbs get the look's own strip */
  paint?: Runoff | null;
  /** the real ground's colours (loadGroundMap); without them it is grass all round, or the look's desert */
  groundMap?: GroundMap | null;
  /** a city round the circuit (Interlagos in São Paulo): blocks fill the land the map leaves empty beyond the track */
  city?: boolean;
  /** the sun's direction, on a clear dry day only */
  sun?: THREE.Vector3;
  /** a night race: lit windows in the glazed blocks and the pit building */
  night?: boolean;
  /** this circuit's own trackside colours: its kerb stripes and the painted strip outside the exit kerbs */
  look?: TrackLook;
}

export interface TrackLook {
  kerb: [string, string];
  /** the painted run-off strip beyond the exit kerbs (null: this circuit has none), and how far out it reaches (m); also the green of the real paint (loadPaint) */
  apron: string | null;
  apronTo: number;
  /** a dense forest (the Ardennes): woods planted closer together, and more trees drawn */
  forest?: boolean;
  /** the road's own grey (r, g, b multipliers; 7 is old, sun-bleached tarmac), judged from race photos: laid in 2024 or since it is dark (Monza, Spa, Austin, Interlagos, Suzuka), Barcelona's is old and pale */
  asphalt?: [number, number, number];
  /** the grass photo's tint: a lusher green */
  grass?: string;
  /** the trees' colour (r, g, b multipliers on the scanned trees) */
  trees?: [number, number, number];
  /** armco all round, no Tecpro blocks or boards (the Ardennes look) */
  armco?: boolean;
  /** the gravel's own colour, where it isn't the usual pale one */
  gravel?: string;
  /** asphalt run-off out to the barrier on the outside of corners, instead of gravel */
  paved?: boolean;
  /** the blue and the red of the real paint (loadPaint) */
  blue?: string;
  red?: string;
  /** the run-off asphalt's tint */
  runoff?: string;
  /** the corners (numbered from 0) with grass, not a run-off, on their outside */
  lawns?: number[];
  /** the concrete wall between the pit lane and the road */
  pitWall?: string;
  /** the grandstand seats' colour (or colours, in diagonal bands), how full the stands are (1 = the default crowd), the pit building's walls */
  seats?: string | string[];
  crowd?: number;
  pits?: string;
  /** the grandstands' roofs: "tents" of white cloth, or their colour (default: grey metal) */
  standRoof?: string;
  /** the stretches of the lap where the grandstands have a roof (m from the start line, may be negative); without it they all do */
  roofed?: [number, number][];
  /** the houses' wall colour (default: the mixed building walls) */
  houses?: string;
  /** how much of the open land carries trees the map doesn't have (0..1) */
  copses?: number;
  /** sand dunes: bare sand between the grass, low scrub in place of copses */
  dunes?: boolean;
  /** bands painted along the paved run-off outside the corners, from the road outwards */
  bands?: string[];
  /** the colours the crowd wears here more than elsewhere, and how often (against about 100 for all the others together) */
  fans?: [string, number][];
  /** the water's own colour (default: the Mediterranean's blue) */
  water?: string;
  /** the dark green of the ground's own picture is scrub: bushes stand on it, which the map of tall trees leaves out */
  scrub?: boolean;
  /** bare desert ground of this colour in place of grass */
  desert?: string;
  /** some of the houses are built of this stone instead */
  stone?: string;
}

/** circuits with their own trackside paint (the others keep red and white kerbs and green astroturf) */
export const TRACK_LOOKS: Record<string, TrackLook> = {
  // Spa: red and yellow kerbs, and the wide green-blue painted run-off at the exits
  spa: { asphalt: [4.5, 4.5, 4.6], fans: [["#f07a1c", 35]], kerb: ["#c8241c", "#e8c21a"], apron: "#4f9e8c", apronTo: 6, forest: true, grass: "#cfd6a6", trees: [1.55, 1.5, 1.2], armco: true, paved: true, runoff: "#9c968e", seats: "#5d636b", crowd: 0.8, pits: "#9a9fa3", houses: "#e4dfd3", stone: "#a3937c" },
  // Monza: red and white kerbs, the green scraping strip, in the woods of the royal park; a new, dark surface (2024); the tifosi fill it
  monza: { asphalt: [4.5, 4.55, 4.75], standRoof: "#dcdcd7", fans: [["#c4161c", 90], ["#e8e4dc", 15], ["#f0c81c", 8]], kerb: ["#c8241c", "#e8e6df"], apron: "#3c8a4a", apronTo: 4, forest: true, grass: "#d4e2c4" },
  // Imola: in the park beside the river, the hills wooded; red tiles on the houses
  imola: { asphalt: [5.5, 5.45, 5.35], roofed: [[-60, 290]], fans: [["#c4161c", 70], ["#e8e4dc", 15], ["#f0c81c", 8]], copses: 0.6, seats: "#2b8f80", pitWall: "#b3282a", kerb: ["#c8241c", "#e8e6df"], apron: "#259070", apronTo: 3.5, forest: true, grass: "#d0e0c0", houses: "#e3d6bf" },
  // Silverstone: old airfield, wide open, lush English grass, big paved run-offs
  silverstone: { asphalt: [4.9, 4.95, 5.1], standRoof: "#ecebe6", fans: [["#f58020", 18], ["#e8e4dc", 10]], copses: 0.35, kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 4, grass: "#cfe2bf", paved: true, runoff: "#b4b0aa" },
  // Suzuka: red and white kerbs, gravel traps, wooded hills round the figure of eight
  suzuka: { asphalt: [4.55, 4.4, 4.45], standRoof: "#d9d9d4", roofed: [[-300, 300]], copses: 0.4, kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 3.5, grass: "#cfe0bf", trees: [0.9, 1.02, 0.86] },
  // Zandvoort: in the dunes by the North Sea: pale, sandy dune grass, gravel, few trees; orange and white kerbs, no paint beside them
  zandvoort: { asphalt: [5, 4.85, 4.7], dunes: true, copses: 0.45, fans: [["#f07a1c", 110], ["#e8620f", 60]], kerb: ["#e58a2b", "#e8e6df"], apron: null, apronTo: 3.5, grass: "#f2e4ba", trees: [1.0, 1.0, 0.82] },
  // Hungaroring: a dry bowl in summer: straw-coloured grass, dusty
  hungaroring: { asphalt: [5.3, 5.2, 5.1], standRoof: "#e2e1dc", roofed: [[-220, 220]], fans: [["#f07a1c", 22], ["#c4161c", 12]], copses: 0.45, paved: true, lawns: [9, 11, 14], runoff: "#bdb8ae", kerb: ["#c8241c", "#e8e6df"], apron: "#3a8a4c", apronTo: 3.5, grass: "#e8e2bc", trees: [1.02, 1.0, 0.84], houses: "#e6dccb" },
  // Red Bull Ring: wide asphalt run-offs in the Styrian hills, forest on the slopes
  "red-bull-ring": { asphalt: [4.8, 4.85, 5], roofed: [[-230, 190]], seats: ["#d9dcde", "#4c6cab"], fans: [["#f07a1c", 80]], kerb: ["#c8241c", "#e8e6df"], apron: "#2f8f7a", apronTo: 4, forest: true, grass: "#d2e4c2", paved: true, runoff: "#a9a6a2" },
  // Barcelona: Mediterranean, dry and pale, paved run-offs
  barcelona: { asphalt: [7, 6.9, 6.7], roofed: [[-160, 130], [4080, 4190]], fans: [["#0e6b58", 22], ["#c4161c", 18]], copses: 0.4, kerb: ["#c8241c", "#e8e6df"], apron: "#2b9458", apronTo: 4, grass: "#e6e2c2", paved: true, runoff: "#b8b2a8", houses: "#ece2cf" },
  // Interlagos: green and yellow kerbs (Brazil's colours), asphalt run-offs painted turquoise beside the track
  interlagos: { asphalt: [4.4, 4.4, 4.5], standRoof: "#e9e8e3", fans: [["#f2cf1d", 35], ["#1f8a45", 25]], copses: 0.25, kerb: ["#2e8b3e", "#f0c81c"], apron: "#3f9f9a", apronTo: 3.5, bands: ["#3f9f9a", "#3f9f9a", "#3f9f9a"], grass: "#dedfb8", paved: true, runoff: "#a5a29c" },
  // Austin: the stars and stripes on its run-offs come from the photo; dry Texas grass
  austin: { asphalt: [4.95, 4.8, 4.65], standRoof: "#e9e8e3", copses: 0.5, scrub: true, water: "#26332c", kerb: ["#c8241c", "#e8e6df"], apron: "#25806b", apronTo: 5, blue: "#22356f", red: "#b8402a", grass: "#e6e2c2", gravel: "#b4a68e", paved: true, runoff: "#d9d4ca" },
  // Las Vegas: streets and car parks in the Nevada desert
  "las-vegas": { asphalt: [5.6, 5.6, 5.8], desert: "#a89a86", kerb: ["#c8241c", "#e8e6df"], apron: "#2f8a45", apronTo: 3.2 },
  // Yas Marina: paved run-offs, desert all round
  "yas-marina": { asphalt: [4.6, 4.65, 4.8], standRoof: "tents", desert: "#c9b594", water: "#123038", kerb: ["#c8241c", "#e8e6df"], apron: "#1f6fae", apronTo: 5, blue: "#1b4c86", paved: true, runoff: "#b0aaa2" },
};

/** the blades' own colour (linear: the grass photo's mean as the blades' shader darkens it), which the real ground's colour is measured against */
const BLADE = [0.14, 0.21, 0.045];

/**
 * The open sea by a circuit. Zandvoort's coast is straight to within 30 m over the whole map (OpenStreetMap), 450 m from the
 * lap: the land's outline and the sea's beyond the map, the sea's reaching under the beach, whose real slope makes the
 * waterline; `level` on the scale of the ground's heights.
 */
const COASTS: Record<string, { land: P2[]; sea: P2[]; level: number; offshore(x: number, y: number): boolean }> = {
  zandvoort: {
    land: [[-4450, -9000], [9000, -9000], [9000, 9000], [2820, 9000], [-250, 1398]],
    sea: [[-4430, -9000], [-1340, -1300], [-250, 1400], [2840, 9000], [-9000, 9000], [-9000, -9000]],
    level: -4.3,
    offshore: (x, y) => x < -1398 + (y + 1300) * 0.4039 + 60,
  },
};
type P2 = [number, number];

/** the circuits in the middle of a city, whose map stops at the circuit's edge */
export const CITY_CIRCUITS = new Set(["interlagos"]);

/** Stripes painted along the run-off (centre-line points, side as in `sides`, colours from the road outwards), from photos: the outside of Eau Rouge, then of Raidillon */
/** The teams' yards behind the pits, asphalt from fence to building (read off the game's own ground pictures): from the air, at 10 m a pixel, they were a brown blur. */
const YARDS: Record<string, number[]> = {
  "red-bull-ring": [11, -334, 57, -327, 74, -300, 131, -285, 200, -266, 238, -242, 279, -238, 322, -264, 371, -264, 387, -292, 400, -307, 120, -370, 53, -385, -18, -377],
  zandvoort: [-176, 414, -137, 410, -153, 349, -169, 286, -179, 228, -208, 176, -255, 148, -292, 134, -229, 291],
};
/** the concrete scan's own average, undone */
const PALE = 5;
const STRIPES: Record<string, { from: number; to: number; sign: number; colours: string[]; kerb?: boolean }[]> = {
  spa: [
    { from: 362, to: 383, sign: 1, colours: ["#b8323f", "#b8323f", "#b8323f", "#b8323f"] },
    { from: 384, to: 412, sign: 1, colours: ["#e0b81c", "#d9d8d2", "#e0b81c", "#d9d8d2"], kerb: true },
  ],
};

export interface CircuitWorld {
  group: THREE.Group;
  /** each side's barrier line (track metres), round the lap */
  barriers: [number, number][][];
  /** per centre-line point: 1 under a tunnel's roof */
  tunnel: Float32Array;
  /** move what moves (the marshals' flags) to time t (s) */
  /** the trees' crowns (three's coordinates), for cameras to look past */
  trees: { x: number; z: number; r: number; top: number }[];
  update(t: number, camera?: THREE.PerspectiveCamera): void;
  /** where the grandstands are (three's world coordinates, their crowd's middle), for the crowd's sound */
  stands: THREE.Vector3[];
  /** the centre line with its heights, for placing the car (track metres, metres up) */
  line: { x: number[]; y: number[]; h: number[]; s: number[] };
  dispose(): void;
}

const near2 = (ax: number, ay: number, bx: number, by: number) => (ax - bx) ** 2 + (ay - by) ** 2;

const yieldToPage = yieldToPlayer;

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
  /** small things beside the road: a phone doesn't draw them where they would be 2 or 3 pixels tall */
  const small = (g: THREE.Object3D) => {
    if (o.detail === "full") return void group.add(g);
    const lod = new THREE.LOD();
    lod.position.copy(g.position);
    g.position.set(0, 0, 0);
    lod.addLevel(g, 0);
    lod.addLevel(new THREE.Object3D(), 400);
    group.add(lod);
  };
  // pictures and models needed further down are asked for now, so they come in and unpack while the ground is built
  // (a failure is dealt with where they are used)
  const early = new Map<string, Promise<THREE.Texture>>();
  if (TUNNELS[track.id]) {
    for (const url of [cliffColour, cliffNormal, tilesColour, tilesNormal, tilesRough]) early.set(url, loadPicture(url));
    for (const url of [fluorescentUrl, tunnelHdrUrl]) void fetch(url).then((r) => r.arrayBuffer()).catch(() => {});
  }
  const road = loadRoad();
  for (const p of [road, ...early.values()]) p.catch(() => {});
  const tex = masonryTextures();
  for (const t of Object.values(tex)) keep(t);
  const wetRough = (r: number) => (o.wet ? r * 0.45 : r);

  const cl = track.centerline;
  const L = track.leftBoundary;
  const R = track.rightBoundary;
  const N = cl.length;
  const step = track.lengthMeters / N;
  const sAt = (i: number) => i * step;
  // the centre line as plain numbers, for the searches below: they run hundreds of thousands of times
  const X = Float64Array.from(cl, (p) => p[0]);
  const Y = Float64Array.from(cl, (p) => p[1]);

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
      for (let n = 0; n < list.length; n++) {
        const i = list[n];
        if (skip?.(i)) continue;
        const dx = X[i] - x;
        const dy = Y[i] - y;
        const d = dx * dx + dy * dy;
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
  const lapGap = (a: number, b: number) => {
    const d = Math.abs(a - b) % N;
    return Math.min(d, N - d);
  };
  const fly = ground ? FLYOVERS[track.id] : undefined;
  const profile = (() => {
    if (!ground) return new Float64Array(N);
    const raw = track.id === "monaco" ? cl.map((_, i) => monacoRoad(sAt(i))) : ground.meta.road.map((v) => v * ground.meta.unit);
    const sigma = (ground.meta.bank ? 5 : 15) / step;
    const w = Math.ceil(3 * sigma);
    const kern = Array.from({ length: 2 * w + 1 }, (_, k) => Math.exp(-((k - w) ** 2) / (2 * sigma * sigma)));
    const ks = kern.reduce((a, b) => a + b, 0);
    const h = Float64Array.from(raw, (_, i) => kern.reduce((a, kv, k) => a + kv * raw[(i + k - w + N) % N], 0) / ks);
    if (fly) separate(h, step, fly);
    return h;
  })();
  // Monaco's quays and terraces: the road's level held further out, over the rough height map of a city on a cliff
  // (where the ground is measured by laser it is the road's own level already: only the verge is evened out)
  const lean = ground?.meta.bank?.map((b) => b / 1000);
  const bow = ground?.meta.bow && cl.map((_, i) => (ground.meta.bow!.q[i - ground.meta.bow!.from] ?? 0) / 1e4);
  const FLAT_IN = track.id === "monaco" ? 45 : lean ? track.widthMeters / 2 + 5 : 26;
  const FLAT_TO = track.id === "monaco" ? 110 : lean ? track.widthMeters / 2 + 20 : 70;
  /** the road's height under (x, y) and how far that is from the centre line, or null off the track */
  const roadAt = (x: number, y: number, r: number, skip?: (i: number) => boolean): [number, number] | null => {
    const [best, bd] = nearestIndex(x, y, r, skip);
    if (best < 0) return null;
    let dist = Math.sqrt(bd);
    const ax = X[best];
    const ay = Y[best];
    for (let side = -1; side <= 1; side += 2) {
      const j = (best + side + N) % N;
      const ex = X[j] - ax;
      const ey = Y[j] - ay;
      const len2 = ex * ex + ey * ey;
      if (!len2) continue;
      const u = Math.max(0, Math.min(1, ((x - ax) * ex + (y - ay) * ey) / len2));
      dist = Math.min(dist, Math.sqrt((x - ax - ex * u) ** 2 + (y - ay - ey * u) ** 2));
    }
    const [i, u] = stationAt(L, R, best, x, y);
    const h = profile[i] * (1 - u) + profile[(i + 1) % N] * u;
    if (!lean) return [h, dist];
    const j = (i + 1) % N;
    const left = Math.sign((X[j] - X[i]) * (y - Y[i]) - (Y[j] - Y[i]) * (x - X[i])) * Math.min(dist, track.widthMeters / 2 + 1.5);
    // (the measured height is the mean of 5 m either way, whose squares average 10)
    return [h + (lean[i] * (1 - u) + lean[j] * u) * left + (bow ? (bow[i] * (1 - u) + bow[j] * u) * (left * left - 10) : 0), dist];
  };
  // Monaco climbs past itself: the harbour road and the road up to the Casino run 40 m apart and 20 m different in level.
  // Between two stretches the ground slopes from one to the other (every road point weighs in by its distance), instead
  // of jumping where the nearest one changes, which the ground mesh drew as a row of rock spikes.
  const LEDGE = 15;
  const lower = profile.map((h) => Math.exp(-h / 7));
  const between = (x: number, y: number, h: number, d: number) => {
    if (d <= LEDGE) return h;
    let sum = 0;
    let weight = 0;
    for (let i = 0; i < N; i += 4) {
      const dx = X[i] - x;
      const dy = Y[i] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 > FLAT_TO * FLAT_TO) continue;
      const dist = Math.sqrt(d2);
      // the lower road's level reaches most of the way across: the step is a wall under the upper road, behind the buildings
      const off = Math.max(1, dist - LEDGE);
      const w = lower[i] / (off * off * off);
      sum += w * profile[i];
      weight += w;
    }
    const t = Math.min(1, (d - LEDGE) / 6);
    return weight ? h + (sum / weight - h) * t * t * (3 - 2 * t) : h;
  };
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
      await yieldIfLong();
      const ci = Math.round((cl[i][0] - bx0) / DF);
      const cj = Math.round((cl[i][1] - by0) / DF);
      const a0 = Math.max(0, ci - r);
      const a1 = Math.min(dfx - 1, ci + r);
      const b1 = Math.min(dfy - 1, cj + r);
      for (let b = Math.max(0, cj - r); b <= b1; b++) {
        const dy = by0 + b * DF - Y[i];
        for (let a = a0, k = b * dfx + a0; a <= a1; a++, k++) {
          const dx = bx0 + a * DF - X[i];
          const d = dx * dx + dy * dy;
          if (d < dfield[k]) dfield[k] = d;
        }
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
  // (the grid's distance is right to within some 30 m: well past that there's no road to look for)
  const roadNear = (x: number, y: number): [number, number] | null => {
    if (trackDist(x, y) > FLAT_TO + 60) return null;
    if (fly && Math.hypot(x - X[fly.over], y - Y[fly.over]) < 150) {
      // where the lap crosses itself: the lower road in its cutting, the banks of the upper one beside it
      const low = roadAt(x, y, FLAT_TO, (i) => lapGap(i, fly.under) > 75);
      const high = roadAt(x, y, FLAT_TO, (i) => lapGap(i, fly.over) > 75);
      if (low && high) {
        const out = Math.max(0, low[1] - CUTTING);
        const off = Math.max(0, high[1] - CREST);
        return [out ? low[0] + ((high[0] - low[0]) * out) / (out + off) : low[0], Math.min(low[1], high[1])];
      }
    }
    return roadAt(x, y, FLAT_TO);
  };
  // Yas Island is flat, made ground a couple of metres over the sea: the hills of several metres in its heights are the
  // satellite's error, and hid the marina
  const lowest = Math.min(...profile);
  const landAt = (x: number, y: number) => (track.id === "yas-marina" ? lowest + 2.2 + 0.15 * ground!.at(x, y) : ground!.at(x, y));
  setGround(
    ground
      ? (px, py) => {
          let [x, y] = [px, py];
          let r = roadNear(x, y);
          if (track.id === "monaco") {
            [x, y] = pullToCliff(x, y, r ? Math.min(1, Math.max(0, (r[1] - 18) / 20)) : 1);
            if (x !== px || y !== py) r = roadNear(x, y);
          }
          const t0 = landAt(x, y);
          if (!r) return t0;
          const t = Math.min(1, Math.max(0, (FLAT_TO - r[1]) / (FLAT_TO - FLAT_IN)));
          const k = t * t * (3 - 2 * t);
          return t0 * (1 - k) + (track.id === "monaco" ? between(x, y, r[0], r[1]) : r[0]) * k;
        }
      : () => 0,
    (x, y) => !!bow && bow[nearestIndex(x, y, 30)[0]] > 0,
  );
  /** how far the road at centre-line point i stands clear of the ground at (x, y): on the bridge only */
  const deckLift = (i: number, x: number, y: number) => (fly && lapGap(i, fly.over) <= DECK ? Math.max(0, profile[i] - groundAt(x, y)) : 0);

  await yieldToPage();
  mark("distance-ready");
  // ---- the ground: the real terrain, a fine mesh along the track and a coarse one to the edge, and a plain beyond
  // Monaco is town from the sea up to the hilltops: its ground is paved and built on (gardens and woods coloured in),
  // and its harbour and the sea lie at sea level, a few metres below the road along the quay
  const riviera = track.id === "monaco";
  // the circuits round a harbour: water at sea level, quays, yachts
  const harbour = riviera || track.id === "yas-marina";
  const real = o.groundMap;
  const grassMat = riviera
    ? keep(new THREE.MeshStandardMaterial({ map: photo.asphalt.map, normalMap: photo.asphalt.normal, color: new THREE.Color(5.2, 5.6, 6), roughness: 0.95, vertexColors: true }))
    : o.look?.desert && !real
      ? keep(new THREE.MeshStandardMaterial({ map: photo.gravel.map, normalMap: photo.gravel.normal, roughness: 1, vertexColors: true, color: o.look.desert }))
      : keep(new THREE.MeshStandardMaterial({ map: photo.grass.map, normalMap: photo.grass.normal, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 1, vertexColors: true, color: real ? (o.wet ? "#a3a8a4" : "#d2cbc2") : o.wet ? "#a0ae98" : o.look?.grass ?? "#e4ead5" }));
  if (riviera) {
    grassMat.onBeforeCompile = (sh) => masonry(sh, photo.architecture.concrete, o.wet);
    grassMat.customProgramCacheKey = () => `lapdle-masonry-2-${o.wet}`;
  }
  // mown grass: as at a real circuit, the verges are cut in stripes that run with the track, light and dark by the way
  // the mower laid the blades; they fade out away from the circuit, where the grass is left longer
  const sunny = !!o.sun;
  const lawnMat = riviera ? keep(new THREE.MeshStandardMaterial({ map: photo.grass.map, normalMap: photo.grass.normal, roughness: 1, vertexColors: true, color: o.wet ? "#a0ae98" : "#e4ead5" })) : grassMat;
  if (real) {
    grassMat.onBeforeCompile = (sh) => {
      groundShader(sh, real, sunny ? 1 : 0.4);
      if (o.sun) sunThroughGrass(sh, o.sun, "0.45 * gPlants");
    };
    grassMat.customProgramCacheKey = () => `lapdle-ground-map-${sunny}`;
  } else if (!o.look?.desert) {
    lawnMat.onBeforeCompile = (sh) => {
      grassShader(sh, sunny, o.look?.dunes);
      if (o.sun) sunThroughGrass(sh, o.sun, "0.45");
    };
    lawnMat.customProgramCacheKey = () => `lapdle-mown-grass-${sunny}-${!!o.look?.dunes}`;
  }
  const [gx0, gy0, gx1, gy1] = ground ? ground.box : [-3000, -3000, 3000, 3000];
  const beyond = ground ? ground.edgeMean() - 1.5 : 0;
  const coast = ground ? COASTS[track.id] : undefined;
  // (the North Sea is a greyer green)
  const openSeaMat = () => keep(new THREE.MeshStandardMaterial({ color: o.wet ? "#2c3d47" : coast ? "#3b5a58" : "#24506a", roughness: 0.08, metalness: 0.3, envMapIntensity: 1.1 }));
  {
    // (on the coast the land ends at the beach: the plain goes round the map on the land's side only)
    const outline = new THREE.Shape((coast ? [...coast.land, [gx1 - 2, gy1 - 2], [gx1 - 2, gy0 + 2], [gx0 + 2, gy0 + 2]] : [[-9000, -9000], [9000, -9000], [9000, 9000], [-9000, 9000]]).map(([x, y]) => new THREE.Vector2(x, y)));
    if (coast) {
      const water = new THREE.ShapeGeometry(new THREE.Shape(coast.sea.map(([x, y]) => new THREE.Vector2(x, y))));
      water.rotateX(-Math.PI / 2);
      water.translate(0, coast.level, 0);
      mesh(water, openSeaMat());
    } else if (ground) outline.holes.push(new THREE.Path([new THREE.Vector2(gx0 + 2, gy0 + 2), new THREE.Vector2(gx0 + 2, gy1 - 2), new THREE.Vector2(gx1 - 2, gy1 - 2), new THREE.Vector2(gx1 - 2, gy0 + 2)]));
    const plain = new THREE.ShapeGeometry(outline);
    plain.rotateX(-Math.PI / 2);
    plain.translate(0, beyond, 0);
    const puv = plain.getAttribute("uv");
    const ppos = plain.getAttribute("position");
    const col = new Float32Array(ppos.count * 3).fill(0.92);
    for (let i = 0; i < puv.count; i++) puv.setXY(i, ppos.getX(i), -ppos.getZ(i));
    plain.setAttribute("color", new THREE.BufferAttribute(col, 3));
    // round Monaco the land beyond the map is the far hills (drawn as the skyline); the plain is the open sea
    if (track.id === "monaco") {
      plain.translate(0, Math.min(...profile) - 2.5 - beyond, 0);
      mesh(plain, openSeaMat());
    } else mesh(plain, grassMat);
  }
  // a gentle unevenness in the grass's colour over tens of metres, so the big fields don't read as one tiled photo
  // under the woods the ground is the forest floor, dark and brown: seen between the trunks, it makes the forest
  // read as one mass instead of trees on a lawn
  const woods = new Float32Array(dfx * dfy);
  // a town-sized paved area (Monaco's whole city is one) can't be draped as one polygon: its triangles span hillsides
  // and cut through the road a level below. It colours the ground instead, which already follows the road.
  const extent = (a: number[]) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < a.length; i += 2) [x0, x1, y0, y1] = [Math.min(x0, a[i]), Math.max(x1, a[i]), Math.min(y0, a[i + 1]), Math.max(y1, a[i + 1])];
    return Math.hypot(x1 - x0, y1 - y0);
  };
  const HUGE = 600;
  // Monaco: smaller water than this (m across) is a pool at street level, like the one the Piscine is named after
  const SEA_FROM = 70;
  const paved = new Float32Array(dfx * dfy);
  const lawn = new Float32Array(riviera ? dfx * dfy : 0);
  const sea = new Float32Array(harbour ? dfx * dfy : 0);
  const seaLevel = lowest - (riviera ? 2.5 : 0.4);
  // the shore is a quay all round the harbour and along the circuit; the Rock keeps its cliffs
  const quay = harbour ? quays((osm?.areas.water ?? []).filter((a) => extent(a) > SEA_FROM), seaLevel, (x, y) => trackDist(x, y) < 260 && (!riviera || rockDistance(x, y) > 45)) : null;
  const fields = [
    ...(osm?.areas.wood ?? []).map((a) => [a, woods] as const),
    ...[...(osm?.areas.urban ?? []), ...(osm?.areas.parking ?? [])].filter((a) => extent(a) > HUGE).map((a) => [a, paved] as const),
    ...(riviera ? (osm?.areas.grass ?? []).map((a) => [a, lawn] as const) : []),
    ...(harbour ? (osm?.areas.water ?? []).filter((a) => extent(a) > SEA_FROM).map((a) => [a, sea] as const) : []),
  ];
  // filled row by row (even-odd crossings of each row's centre line)
  for (const [area, cover] of fields) {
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
        for (let i = i0; i <= i1; i++) cover[j * dfx + i] = 1;
      }
    }
    await yieldIfLong();
  }
  const coverAt = (field: Float32Array, x: number, y: number) => {
    const fx = Math.min(dfx - 1.001, Math.max(0, (x - bx0) / DF));
    const fy = Math.min(dfy - 1.001, Math.max(0, (y - by0) / DF));
    const i = Math.floor(fx);
    const j = Math.floor(fy);
    const u = fx - i;
    const v = fy - j;
    return (field[j * dfx + i] * (1 - u) + field[j * dfx + i + 1] * u) * (1 - v) + (field[(j + 1) * dfx + i] * (1 - u) + field[(j + 1) * dfx + i + 1] * u) * v;
  };
  const woodAt = (x: number, y: number) => coverAt(woods, x, y);
  const tint = (x: number, y: number) => 0.86 + 0.13 * Math.sin(x * 0.013 + Math.sin(y * 0.021) * 2) * Math.sin(y * 0.011 + x * 0.004) + 0.07 * Math.sin(x * 0.07 + y * 0.05);
  const halfWidth = track.widthMeters / 2;
  /** the ground mesh's own height at a point near the track: flat triangles between its corners */
  // (finer at Monaco: its hillsides start right behind the rails, and a big triangle climbs over them onto the road)
  const FINE = riviera ? 4 : 5;
  const fineStep = o.detail === "full" ? FINE : 16;
  /** Monaco's hairpin: where a lower stretch of the road passes within r of (x, y) and a higher one is nearer, the lower one's height */
  const roadBelow = (x: number, y: number, r: number) => {
    if (!riviera || trackDist(x, y) > r + 8) return null;
    const [best] = nearestIndex(x, y, r);
    if (best < 0) return null;
    let low = Infinity;
    for (let i = 0; i < N; i++) if (profile[i] < low && near2(x, y, X[i], Y[i]) < r * r && lapGap(i, best) > 12) low = profile[i];
    return low < groundAt(x, y) - 1.5 ? low : null;
  };
  /** the height the ground mesh is drawn at: held down to a lower road beside it, the step up to the higher one is a wall */
  const drawnAt = (x: number, y: number) => roadBelow(x, y, halfWidth + 3.3 + fineStep) ?? groundAt(x, y);
  const corners = new Map<number, number>();
  const cornerAt = (i: number, j: number) => {
    const k = j * 100000 + i;
    let h = corners.get(k);
    if (h === undefined) corners.set(k, (h = drawnAt(gx0 + i * FINE, gy0 + j * FINE) - 0.12));
    return h;
  };
  const meshAt = (x: number, y: number) => {
    const [fx, fy] = [(x - gx0) / FINE, (y - gy0) / FINE];
    const [i, j] = [Math.floor(fx), Math.floor(fy)];
    const [u, v] = [fx - i, fy - j];
    const [b, c] = [cornerAt(i + 1, j), cornerAt(i, j + 1)];
    if (u + v <= 1) return cornerAt(i, j) * (1 - u - v) + b * u + c * v;
    return cornerAt(i + 1, j + 1) * (u + v - 1) + b * (1 - v) + c * (1 - u);
  };
  if (ground) {
    const NEAR = 160;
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
      // Monaco's gardens, in real grass
      const garden: number[] = [];
      const vert = (i: number, j: number) => {
        const k = j * nx + i;
        if (index[k] >= 0) return index[k];
        const x = gx0 + i * stepM;
        const y = gy0 + j * stepM;
        let h = drawnAt(x, y) - 0.12 - sink(x, y);
        // the last 200 m ease to the plain beyond
        const edge = Math.min(x - gx0, gx1 - x, y - gy0, gy1 - y);
        const t = Math.min(1, Math.max(0, edge / 200));
        if (!coast?.offshore(x, y)) h = h * t + beyond * (1 - t);
        // under the harbour and the sea the ground drops to the sea bed, its edge a stone quay
        // (from 3.5 m inland of a quay, so the mesh's slope hides under the paved edge: see quays)
        const shore = quay ? quay.inland(x, y) : Infinity;
        if (harbour && (shore === Infinity ? coverAt(sea, x, y) > 0.5 && trackDist(x, y) > 13 : shore < 3.5)) h = Math.min(h, seaLevel - 3);
        pos.push(x, h, -y);
        uv.push(x, y);
        const c = tint(x, y);
        const distance = trackDist(x, y);
        const w = distance > 28 ? woodAt(x, y) : 0;
        // paved town: a warm light grey instead of the grass's green (the texture keeps some grain)
        const pv = (riviera ? 1 - coverAt(lawn, x, y) : coverAt(paved, x, y)) * (1 - w);
        const lawnHere = riviera ? coverAt(lawn, x, y) : 0;
        if (riviera) {
          // pale paving, and the bare limestone of the Rock and the hillsides where it's too steep to build
          const slope = Math.hypot(groundAt(x + 6, y) - groundAt(x - 6, y), groundAt(x, y + 6) - groundAt(x, y - 6)) / 12;
          const rock = distance > 14 ? Math.min(1, Math.max(0, (slope - 0.55) / 0.35)) : 0;
          const shade = [[1.15 - 0.75 * lawnHere, 1.5], [1.1 - 0.5 * lawnHere, 1.38], [1.02 - 0.72 * lawnHere, 1.18]].map(([flat, cliff]) => flat * (1 - rock) + cliff * rock);
          col.push(c * (1 - w * 0.5) * shade[0], c * (1 - w * 0.4) * shade[1], c * (1 - w * 0.6) * shade[2]);
        }
        else if (real) col.push(1, 1, 1);
        else col.push(c * (1 - w * 0.62) * (1 - pv) + 0.62 * pv, c * (1 - w * 0.7) * (1 - pv) + 0.5 * pv, c * 0.97 * (1 - w * 0.78) * (1 - pv) + 0.5 * pv);
        dist.push(distance);
        return (index[k] = pos.length / 3 - 1);
      };
      for (let j = 0; j < ny - 1; j++) {
        await yieldIfLong();
        for (let i = 0; i < nx - 1; i++) {
          if (only && !only(gx0 + (i + 0.5) * stepM, gy0 + (j + 0.5) * stepM)) continue;
          const a = vert(i, j);
          const b = vert(i + 1, j);
          const c = vert(i, j + 1);
          const d = vert(i + 1, j + 1);
          // faces up (y up, track y is -z)
          const green = riviera && coverAt(lawn, gx0 + (i + 0.5) * stepM, gy0 + (j + 0.5) * stepM) > 0.5;
          (green ? garden : idx).push(a, b, c, b, d, c);
        }
      }
      // flat cells over a road that falls and turns can come up through it: those are lowered by as much as they do
      for (let n = 0; n < N; n++)
        for (let across = 0; across <= 1; across += 0.125) {
          const x = L[n][0] + (R[n][0] - L[n][0]) * across;
          const y = L[n][1] + (R[n][1] - L[n][1]) * across;
          const [fx, fy] = [(x - gx0) / stepM, (y - gy0) / stepM];
          const [i, j] = [Math.floor(fx), Math.floor(fy)];
          const [u, v] = [fx - i, fy - j];
          const upper = u + v > 1;
          const at3 = [upper ? j * nx + nx + i + 1 : j * nx + i, j * nx + i + 1, j * nx + nx + i].map((c) => index[c] ?? -1);
          if (at3.some((c) => c < 0)) continue;
          const [wa, wb, wc] = upper ? [u + v - 1, 1 - v, 1 - u] : [1 - u - v, u, v];
          const over = pos[at3[0] * 3 + 1] * wa + pos[at3[1] * 3 + 1] * wb + pos[at3[2] * 3 + 1] * wc - (groundAt(x, y) - 0.04);
          if (over > 0) for (const c of at3) pos[c * 3 + 1] -= over;
        }
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute("trackDist", new THREE.Float32BufferAttribute(dist, 1));
      // (normals over both, so the ground shades smoothly across a garden's edge)
      g.setIndex(idx.concat(garden));
      g.computeVertexNormals();
      g.setIndex(idx);
    await yieldIfLong();
      if (garden.length) {
        const lawnGeo = g.clone();
        lawnGeo.setIndex(garden);
        lawnGeo.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(pos.length).fill(0.95), 3));
        mesh(lawnGeo, lawnMat);
      }
      mesh(g, grassMat);
    };
    const nearTrack = (x: number, y: number, r: number) => trackDist(x, y) < r;
    // (and finely along the Rock's cliffs, which a 20 m mesh would cut across)
    const nearRock = (x: number, y: number, r: number) => riviera && rockDistance(x, y) < r;
    await land(fineStep, (x, y) => nearTrack(x, y, NEAR) || nearRock(x, y, 59), () => 0);
    // (left out by the track, not only sunk: on a steep hillside its long triangles came up through the fine ones)
    await land(coarseStep, (x, y) => !nearTrack(x, y, NEAR - 3 * coarseStep), (x, y) => (nearTrack(x, y, NEAR - 2 * coarseStep) || nearRock(x, y, 20) ? 5 : 0));
    await yieldIfLong();
    if (quay) {
      mesh(quay.walls(), keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, vertexColors: true, color: "#d8d0c0", roughness: 0.9, side: THREE.DoubleSide })));
      mesh(quay.deck(), keep(new THREE.MeshStandardMaterial({ map: tex.paving, color: riviera ? "#d9d4ca" : new THREE.Color(2.3, 2.2, 2), roughness: 0.9, side: THREE.DoubleSide })));
    }
    await yieldIfLong();
    if (riviera) {
      const [map, normalMap] = await Promise.all([cliffColour, cliffNormal].map(async (url) => {
        const t = keep(await (early.get(url) ?? loadPicture(url)));
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 8;
        return t;
      }));
      map.colorSpace = THREE.SRGBColorSpace;
      const cliffMat = keep(new THREE.MeshStandardMaterial({ map, normalMap, color: "#d9dbd8", vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
    await yieldIfLong();
      await yieldIfLong();
      for (const g of rockFaces(o.detail === "full")) mesh(g, cliffMat, { cast: true });
    }
  }

  await yieldToPage();
  mark("ground-ready");
  // ---- materials of the track
  // the road: a scan of clean race asphalt (Make the corner keeps the coarser one, whose darkness the colours were set for)
  const { map: roadMap, normal: roadNormal } = await road;
  keep(roadMap);
  keep(roadNormal);
  if (riviera) {
    // Monaco's squares and pavements: the same tarmac, paler
    grassMat.map = roadMap;
    grassMat.normalMap = roadNormal;
    grassMat.color.setRGB(2.5, 2.55, 2.7);
  }
  const LIGHTER = 0.225;
  const asphaltMat = keep(
    new THREE.MeshStandardMaterial({
      map: roadMap,
      normalMap: roadNormal,
      normalScale: new THREE.Vector2(o.wet ? 0.35 : 0.55, o.wet ? 0.35 : 0.55),
      roughness: o.wet ? 0.4 : 0.72,
      envMapIntensity: o.wet ? 0.8 : 0.4,
      color: (o.look?.asphalt && !o.wet ? new THREE.Color(...o.look.asphalt) : new THREE.Color().setScalar(o.wet ? 2.6 : 7)).multiplyScalar(o.wet || o.street ? LIGHTER : LIGHTER * 1.8), // (pale enough in the sun for the shadows over it to show)
    }),
  );
  const roof = TUNNELS[track.id]?.map((i) => i * step) as [number, number] | undefined;
  patchyTarmac(asphaltMat, o.wet, !!o.sun, roof, o.detail === "full");
  const runoffMat = keep(new THREE.MeshStandardMaterial({ map: roadMap, normalMap: roadNormal, roughness: wetRough(0.9), envMapIntensity: 0.3, color: new THREE.Color(!o.wet ? o.look?.runoff ?? "#b0aba4" : "#ffffff").multiplyScalar(o.wet ? 0.8 : 4) }));
  // the same tarmac beside the road: its joints, patches and stones, not one flat grey
  patchyTarmac(runoffMat, o.wet, !!o.sun, roof, o.detail === "full");
  // the real gravel traps, where the map has them (Spa): from how far out to how far out at each point (m)
  const traps = (osm?.areas.gravel ?? []).map((p) => {
    const [xs, ys] = [0, 1].map((k) => p.filter((_, i) => i % 2 === k));
    return { p, x0: Math.min(...xs) - 42, x1: Math.max(...xs) + 42, y0: Math.min(...ys) - 42, y1: Math.max(...ys) + 42 };
  });
  const gravelMat = keep(new THREE.MeshStandardMaterial({ map: photo.gravel.map, normalMap: photo.gravel.normal, roughness: 1, color: o.look?.gravel ? new THREE.Color(o.look.gravel).multiplyScalar(o.wet ? 0.65 : 1) : traps.length ? (o.wet ? "#97907f" : "#c2b8a6") : o.wet ? "#a99a7c" : "#d6c4a0" }));
  const paintMat = keep(new THREE.MeshStandardMaterial({ color: "#efefea", roughness: wetRough(0.6), polygonOffset: true, polygonOffsetFactor: -2 }));
  const edgeMat = keep(paintMat.clone());
  wornPaint(edgeMat);
  const jointMat = keep(new THREE.MeshBasicMaterial({ color: "#101012", transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
  const kerbTex = keep(kerbTexture(o.look?.kerb, 8));
  kerbTex.repeat.set(1 / 40, 1);
  const kerbMat = keep(new THREE.MeshStandardMaterial({ map: kerbTex, roughness: wetRough(0.55) }));
  // permanent circuits: worn paint with white blocks along its outer edge
  const apronTex = o.street && !riviera ? null : keep(apronTexture(o.look?.apron ?? (o.wet ? "#2c6a3c" : "#2f8a45")));
  const astroMat = keep(new THREE.MeshStandardMaterial({ map: apronTex, color: apronTex ? "#ffffff" : o.look?.apron ? o.look.apron : o.wet ? "#2c6a3c" : "#2f8a45", roughness: o.look ? 0.7 : 0.85, polygonOffset: true, polygonOffsetFactor: -1 }));
  // the rain washes most of it away
  // (dry, on computers, laid rubber is polished: it shines against the sun, and stands a few millimetres proud of the road)
  const rubber = (color: string, alphaMap: THREE.Texture, opacity: number, polygonOffsetFactor: number) => {
    const all = { color, alphaMap, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor };
    return keep(o.wet || o.detail !== "full" ? new THREE.MeshBasicMaterial(all) : new THREE.MeshStandardMaterial({ ...all, roughness: 0.46, envMapIntensity: 0.25, bumpMap: alphaMap, bumpScale: 0.012 }));
  };
  const rubberMat = rubber("#0b0b0c", keep(rubberAlpha(4.4)), o.wet ? 0.12 : 0.58, -3);
  const railMat = keep(new THREE.MeshStandardMaterial({ color: "#b4b7ba", metalness: 0.4, roughness: 0.5, side: THREE.DoubleSide }));
  const postMat = keep(new THREE.MeshStandardMaterial({ color: "#7d8288", metalness: 0.5, roughness: 0.5 }));
  const wallMat = keep(new THREE.MeshStandardMaterial({ map: tex.concrete, roughness: 0.85, side: THREE.DoubleSide }));
  const fenceTex = keep(fenceAlpha());
  const fenceMat = keep(new THREE.MeshStandardMaterial({ color: "#8d949b", metalness: 0.5, roughness: 0.5, alphaMap: fenceTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }));
  // once a mesh is only a couple of pixels wide the wires beat against the pixels as dots: from there an even grey veil
  fenceMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace(
      "#include <alphamap_fragment>",
      `float cells = 4.0 * max(length(dFdx(vAlphaMapUv)), length(dFdy(vAlphaMapUv)));
      diffuseColor.a *= mix(texture2D(alphaMap, vAlphaMapUv).g, 0.17, smoothstep(0.12, 0.4, cells));`,
    );
  };
  fenceMat.customProgramCacheKey = () => "lapdle-fence-veil";
  const tecMat = keep(new THREE.MeshStandardMaterial({ roughness: 0.6, map: keep(tecproTexture()) }));

  // ---- the road all the way round (k = N closes the loop)
  const st = (ax: number, ay: number, bx: number, by: number, ha: number, hb: number, v: number): Station => ({ a: [ax, ay, ha], b: [bx, by, hb], v });
  const loop = <T>(f: (i: number, k: number) => T) => Array.from({ length: N + 1 }, (_, k) => f(k % N, k));
  mesh(strip(loop((i, k) => st(L[i][0], L[i][1], R[i][0], R[i][1], 0.03 + deckLift(i, L[i][0], L[i][1]), 0.03 + deckLift(i, R[i][0], R[i][1]), sAt(k)))), asphaltMat);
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
        return st(a[0], a[1], b[0], b[1], h + deckLift(i, a[0], a[1]), h + deckLift(i, b[0], b[1]), sAt(k));
      }),
    );
  mesh(lineBand(-2.2, 2.2, 0.031, () => true), rubberMat, { order: 1 });
  const tracksMat = rubber("#070707", keep(rubberAlpha(0.7)), o.wet ? 0.12 : 0.42, -3.5);
  for (const lat of [-0.8, 0.8]) mesh(lineBand(lat - 0.35, lat + 0.35, 0.0315, () => true), tracksMat, { order: 2 });
  const v = lapSim.samples.speed;
  const braking = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const ahead = v[(i + 4) % N];
    if (v[i] - ahead > 4 * (step / 2.5)) braking[i] = 1;
  }
  // through the corners and under braking the rubber lies thick: one smooth dark band down the line, which narrows away
  // to nothing at both ends (`thick`: 0 none, 1 full, eased over some 40 m)
  const worked = new Float32Array(N);
  for (const c of track.corners) for (let k = c.startIndex - 6; k <= c.endIndex + 6; k++) worked[(k + N) % N] = 1;
  for (let i = 0; i < N; i++) if (braking[i]) worked[i] = 1;
  const ease = Math.max(2, Math.round(20 / step));
  const thick = Array.from(worked, (_, i) => {
    let sum = 0;
    for (let k = -ease; k <= ease; k++) sum += worked[(i + k + N) % N];
    return sum / (2 * ease + 1);
  });
  const heavyTex = keep(bandAlpha());
  heavyTex.rotation = Math.PI / 2; // (the band narrows, so it is laid out by its share across, which strip() puts in v)
  const heavyMat = keep(new THREE.MeshBasicMaterial({ color: "#0c0c0e", alphaMap: heavyTex, transparent: true, opacity: o.wet ? 0.08 : 0.62, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3.2 }));
  mesh(
    strip(
      loop((i, k) => {
        if (thick[i] <= 0) return null;
        const a = onLine(i, -2.1 * thick[i]);
        const b = onLine(i, 2.1 * thick[i]);
        return st(a[0], a[1], b[0], b[1], 0.0312 + deckLift(i, a[0], a[1]), 0.0312 + deckLift(i, b[0], b[1]), sAt(k));
      }),
      false,
    ),
    heavyMat,
    { order: 1.5 },
  );
  const markTex = keep(bandAlpha());
  markTex.repeat.set(1 / 0.3, 1);
  markTex.wrapS = THREE.RepeatWrapping;
  const brakeMat = rubber("#050505", markTex, o.wet ? 0.32 : 0.5, -4);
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
  /** (on the bridge the point carries its lift over the ground as a third number, which wall() and pressed() add) */
  const at = (sd: Side, i: number, d: number): [number, number] => {
    const p: [number, number] = [sd.px[i] + sd.nx[i] * d, sd.py[i] + sd.ny[i] * d];
    const up = deckLift(i, p[0], p[1]);
    if (up) (p as number[]).push(up);
    return p;
  };
  const band_ = (sd: Side, i: number, d0: number, d1: number, h0: number, h1: number, k: number) => {
    const [ax, ay] = at(sd, i, d0);
    const [bx, by] = at(sd, i, d1);
    return st(ax, ay, bx, by, h0 + deckLift(i, ax, ay), h1 + deckLift(i, bx, by), sAt(k));
  };
  /** another part of the lap within r of (x, y), not this stretch */
  // (Monaco's two legs either side of the hairpin are 13 m apart and 45 points)
  const nearOther = (x: number, y: number, r: number, i: number) => nearestIndex(x, y, r, (j) => lapGap(i, j) < (riviera ? 24 : 60))[0] >= 0;

  const tunnel = TUNNELS[track.id];
  /** what is carried over the road, and Monaco's waterfront (monacoWaterfront.ts), by material */
  const fronts3d = new Map<WaterfrontPart, THREE.BufferGeometry[]>();
  const front = (part: WaterfrontPart, g: THREE.BufferGeometry) => {
    const flat = g.index ? g.toNonIndexed() : g;
    (fronts3d.get(part) ?? fronts3d.set(part, []).get(part)!).push(flat);
  };
  const stoneMat = riviera ? keep(new THREE.MeshStandardMaterial({ map: tex.concrete, color: "#cdc4b2", roughness: 0.95, side: THREE.DoubleSide })) : null;
  if (stoneMat) {
    stoneMat.onBeforeCompile = grassMat.onBeforeCompile;
    stoneMat.customProgramCacheKey = grassMat.customProgramCacheKey;
  }
  const barriers: [number, number][][] = [];
  const pits = track.id === "interlagos" ? PITS : null;
  const posts: { x: number; y: number; h: number; up?: number }[] = [];
  const beams: THREE.BufferGeometry[] = [];
  const tecproAt: { x: number; y: number; a: number; colour: number }[] = [];
  const boardSlots: [number, number][][] = [];
  /** each side's barrier and where its grass begins (m from the road's edge), for the verges */
  const edges: { sd: Side; barrier: number[]; tarmacTo: number[]; grassFrom: number[]; outside: (i: number) => boolean }[] = [];

  // Monaco's walls stand on the pavement: a run-off never reaches into the buildings beside it
  const roadside = riviera ? (osm?.buildings ?? []).filter((b) => b.y === undefined && b.p.some((_, i) => i % 2 === 0 && trackDist(b.p[i], b.p[i + 1]) < 30)) : (osm?.buildings ?? []).filter((b) => b.k === "stand");
  // and a permanent circuit's stand in front of the columns of the bridges over it
  const bridgeLegs = (CROSSINGS[track.id] ?? []).flatMap((c) => {
    const span = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
    const [ux, uy] = [(c.b[0] - c.a[0]) / span, (c.b[1] - c.a[1]) / span];
    // (and of the earth banks that carry a road up to its bridge: their feet, 13 m either way of the deck)
    const reach = (c.width ?? 4) / 2 + 13;
    const feet = c.kind === "road" ? [0, span].flatMap((l) => Array.from({ length: 13 }, (_, k) => [l, reach * (k / 6 - 1)])) : [];
    return [...c.legs.map((l) => [l, 0]), ...feet].map(([l, z]) => [c.a[0] + ux * l - uy * z, c.a[1] + uy * l + ux * z]);
  });
  // the pit wall at Spielberg, Monza and Spa: the lane's inner edge, not far from the road (not at Spa's old pits, down the hill)
  const pitPlan = PIT_PLANS[track.id];
  const mapLanes = !o.street && !pits && (pitPlan || ["red-bull-ring", "monza", "spa"].includes(track.id)) ? (osm?.raceway ?? []).filter((r) => r.pit && (track.id !== "spa" || r.p.some((x, k) => k % 2 === 0 && Math.hypot(x - cl[0][0], r.p[k + 1] - cl[0][1]) < 200))).map((r) => r.p) : [];
  // (the Hungaroring's lane isn't on the map, nor the end of Zandvoort's)
  const wallLanes = pitPlan?.lane ? [[...pitAt(pitPlan)(pitPlan.lane[0], pitPlan.lane[2]), ...pitAt(pitPlan)(pitPlan.lane[1], pitPlan.lane[2])], ...mapLanes] : mapLanes;
  const inLane = (x: number, y: number) => wallLanes.some((p) => p.some((_, k) => k % 2 === 0 && k + 3 < p.length && segmentDistance(x, y, p[k], p[k + 1], p[k + 2], p[k + 3]) < 3.4));
  // where the pit lane leaves the road and joins it again (pitMouths.ts)
  const nose = NOSES[track.id];
  const { lanes: pitLanesLed, mouths } = pitMouths(o.street || pits ? [] : (osm?.raceway ?? []).filter((r) => r.pit && r.p.length >= 4).map((r) => r.p), N, halfWidth, (n, i, d) => at(sides[n], i, d), (x, y) => {
    const [i, d2] = nearestIndex(x, y, 40);
    return [i, Math.sqrt(d2)];
  }, nose);
  const laid = o.paint;
  const drawn = track.id === "austin" && laid?.surface ? AUSTIN_PAINT : [];
  // (drawn from their shapes further down: here only the tarmac under them)
  for (const z of drawn) {
    const n = N * laid!.fine;
    const side = laid!.cells.subarray(z.sign === 1 ? 0 : laid!.cells.length / 2);
    for (let k = STRIP / laid!.pitch; k < REACH / laid!.pitch; k++) for (let i = z.from * laid!.fine; i < z.to * laid!.fine; i++) if (side[k * n + i] > 0 && side[k * n + i] < 6) side[k * n + i] = 6;
  }
  // turn 1's run-off as it was measured: the photo's black tarmac and tyre wall had been read as the end of it
  for (const z of drawn) {
    if (!z.yard) continue;
    const n = N * laid!.fine;
    const half = z.sign === 1 ? 0 : laid!.cells.length / 2;
    for (let i = z.from; i <= z.to; i++) {
      const spot = (k: number) => at(sides.find((s) => s.sign === z.sign)!, i, (k + 0.5) * laid!.pitch);
      let red = 0;
      for (let k = 0; k < laid!.rows; k++) if (inside(z.fields[0].p.flat(), ...spot(k))) red = k + 1;
      if (!red) continue;
      let end = red;
      while (end < laid!.rows - 1 && inside(z.yard.flat(), ...spot(end))) end++;
      for (let k = STRIP / laid!.pitch; k < laid!.rows; k++) for (let q = 0; q < laid!.fine; q++) laid!.cells[half + k * n + i * laid!.fine + q] = k < red ? 6 : k < end ? 8 : 9;
    }
  }
  /** one side's rows of the run-off read from photos */
  const laidOn = (sign: number) => laid!.cells.subarray(sign === 1 ? 0 : laid!.cells.length / 2, sign === 1 ? laid!.cells.length / 2 : undefined);
  for (const sd of sides) {
    const lawns = (o.look?.lawns ?? []).map((k) => track.corners[k].apexIndex);
    const outside = (i: number) => turn[i] !== 0 && sd.sign === -turn[i] && !lawns.includes(exitFrom[i]);
    // where the photo shows it: how far out the tarmac, then the gravel, reach, and where the fence is (m; 0: none)
    const seen = laid?.surface
      ? Array.from({ length: N }, (_, i) => {
          // (behind the pit wall it is the pit lane and the paddock)
          if ([4, 7, 10, 13, 16, 19].some((d) => inLane(...at(sd, i, d)))) return { tarmac: 0, to: 0, fence: 0 };
          const cells = laidOn(sd.sign);
          const cell = (k: number) => cells[k * N * laid.fine + i * laid.fine];
          let k = 0;
          while (k < laid.rows && cell(k) && cell(k) !== 9) k++;
          // (paint may run into the gravel: the bed is what lies outside the last tarmac)
          let from = k;
          while (from && cell(from - 1) !== 6 && cell(from - 1) !== 7) from--;
          while (from < k && cell(from) !== 8) from++;
          let fence = k;
          while (fence < laid.rows && cell(fence) !== 9) fence++;
          return { tarmac: (k - from > 2 ? from : k) * laid.pitch, to: k * laid.pitch, fence: fence < laid.rows ? fence * laid.pitch : 0 };
        })
      : null;
    await yieldIfLong();
    const beds = (BEDS[track.id] ?? []).filter((b) => b.sign === sd.sign);
    const trap = Array.from({ length: N }, (_, i): [number, number] | null => {
      const bed = beds.find((b) => i >= b.from && i <= b.to);
      if (bed) return [o.look?.apronTo ?? 3.2, seen?.[i].to || bed.out];
      if (seen?.[i].to) return seen[i].to > seen[i].tarmac ? [seen[i].tarmac, seen[i].to] : null;
      const [ex, ey] = at(sd, i, 0);
      const close = traps.filter((g) => ex > g.x0 && ex < g.x1 && ey > g.y0 && ey < g.y1);
      let [from, to] = [0, 0];
      for (let d = 2; close.length && d <= 42; d += 0.5) {
        const [x, y] = at(sd, i, d);
        if (nearOther(x, y, halfWidth + 5, i)) break;
        if (!close.some((g) => inside(g.p, x, y))) continue;
        from ||= d;
        to = d;
      }
      return to - from > 1.5 ? [from, to] : null;
    });
    // (read point by point off the photo a bed's edges are ragged: each is averaged with its neighbours of the same bed)
    if (seen) {
      const raw = trap.map((t) => t && ([...t] as [number, number]));
      raw.forEach((t, i) => {
        if (!t) return;
        const near = [t];
        for (const way of [1, -1]) for (let k = 1; k <= 4; k++) {
          const other = raw[(i + way * k + N) % N];
          if (!other || Math.abs(other[0] - t[0]) + Math.abs(other[1] - t[1]) > 8) break;
          near.push(other);
        }
        trap[i] = [0, 1].map((e) => near.reduce((a, q) => a + q[e], 0) / near.length) as [number, number];
        if (seen[i].to) [seen[i].tarmac, seen[i].to] = trap[i]!;
      });
    }
    await yieldIfLong();
    const escape = ESCAPES[track.id];
    await yieldIfLong();
    const target = smooth(
      Array.from({ length: N }, (_, i) => (escape && sd.sign === escape.sign && i >= escape.from && i <= escape.to ? escape.out : seen && (seen[i].fence || seen[i].to > 3) ? Math.min(60, Math.max(seen[i].to + 1.5, seen[i].fence ? seen[i].fence - 1.2 : 0)) : riviera ? (outside(i) ? MONACO_ROOM.find(([a, b]) => sAt(i) >= a && sAt(i) <= b)?.[2] ?? 1.3 : 1.1) : o.street ? (outside(i) ? 9 : 1.1) : trap[i] ? trap[i]![1] + 2.5 : outside(i) ? 28 : turn[i] ? 9 : 13)),
      // (the photo's own line is followed closely: averaged over 80 m, the wide end of a hairpin's run-off was cut off)
      seen ? 2 : 8,
    );
    const bank = new Float32Array(N).fill(Infinity);
    /** Austin's stars reach further out than a barrier kept smooth would leave them */
    const starred = (i: number) => drawn.some((z) => z.sign === sd.sign && i >= z.from && i <= z.to);
    /** and turn 1's fence is where it was measured, up the bank or not */
    const fenced = (i: number) => drawn.some((z) => z.yard && z.sign === sd.sign && i >= z.from && i <= z.to);
    const clearAt = (i: number) => {
      if (fly && (lapGap(i, fly.over) <= DECK + 12 || lapGap(i, fly.under) <= DECK + 8)) return 1;
      for (let d = 1; d <= target[i]; d += 1) {
        const [x, y] = at(sd, i, d);
        if (inLane(x, y)) return Math.max(0.8, d - 1);
        // (inside a tight corner the way out leads back to the road)
        if (seen && d > 6 && !starred(i) && nearestIndex(x, y, (halfWidth + d) * 0.85, (j) => lapGap(i, j) < 6)[0] >= 0) return d - 2;
        if (nearOther(x, y, halfWidth + 5, i) || bridgeLegs.some(([a, b]) => Math.hypot(a - x, b - y) < 5) || roadside.some((b) => inside(b.p, x, y))) return Math.max(1, d - 2);
        // nor up a hillside: the barrier stops short of where the ground starts to climb
        // (at Interlagos the gravel ran up the hillside to the road above)
        if (!riviera && !fenced(i) && d > Math.max(3, seen?.[i].to ?? 0) && groundAt(...at(sd, i, d + 3)) - groundAt(...at(sd, i, 0)) > 1.1) return (bank[i] = d);
        if (riviera && groundAt(...at(sd, i, d + 5)) - groundAt(...at(sd, i, 0)) > 0.6) return Math.max(1, d - 1);
      }
      return target[i];
    };
    const clear: number[] = [];
    for (let i = 0; i < N; i++) {
      clear.push(clearAt(i));
      if (i % 4 === 0) await yieldIfLong();
    }
    const barrier = smooth(
      // (along the foot of the bank, not up and down it where the slope eases for a few metres)
      target.map((t, i) => Math.min(t, clear[i], ...Array.from({ length: fenced(i) ? 1 : starred(i) ? 5 : 25 }, (_, k, w = fenced(i) ? 0 : starred(i) ? 2 : 12) => bank[(i + k - w + N) % N]))),
      2,
    );
    const rail = RAILS[track.id];
    if (rail?.sign === sd.sign) for (let i = rail.from; i <= rail.to; i++) barrier[i] = 0.6;
    // round the outside of the pit lane where it leaves the road, then between the two: the line breaks there
    const mouth = new Map(mouths.filter((m) => sides[m.side] === sd).flatMap((m) => [...m.mid]));
    const broken = new Set(mouths.filter((m) => sides[m.side] === sd).map((m) => m.last));
    if (nose && broken.size && sides[mouths[0].side] === sd) for (let i = nose.at; i <= nose.to; i++) barrier[i] = nose.out;
    for (const [i, d] of mouth) {
      barrier[i] = d < 0 ? Math.max(barrier[i], d + 6.8) : d + 6.8;
      trap[i] = null;
    }
    // the pit wall
    if (pits && sd.sign === 1) for (let i = Math.ceil(pits.from / step); i <= pits.to / step; i++) barrier[(i + N) % N] = pits.wall;
    await yieldIfLong();
    // a paved circuit (Spa) runs asphalt out to the barrier on the outside of its corners, no gravel
    const tarmacTo = barrier.map((b, i) => (o.street ? b : seen && (seen[i].to || track.id === "austin") ? Math.min(Math.max(0.3, Math.min(seen[i].tarmac, trap[i]?.[0] ?? Infinity)), b - 0.4) : trap[i] ? Math.min(trap[i]![0], b - 0.4) : Math.min(outside(i) ? (o.look?.paved ? b - 1.2 : 8) : 2.5, b - 0.4)));

    for (const [i, d] of mouth) tarmacTo[i] = Math.max(0.3, d - 5.4);
    // the lane's own white line, along its outside
    if (mouth.size) mesh(strip(loop((i, k) => (mouth.has(i) ? band_(sd, i, mouth.get(i)! + 4.9, mouth.get(i)! + 5.06, 0.033, 0.033, k) : null))), edgeMat);
    if (nose && mouth.size) {
      // the red and white wedge painted where lane and road part, and the red nose of the wall
      const { tip, left, right } = nose.wedge;
      const cuts = [0, 0.33, 0.66, 1];
      ["#c23a35", "#e4e3de", "#c23a35"].forEach((color, n) =>
        mesh(
          strip(
            Array.from({ length: 28 }, (_, j) => {
              const on = (f: number): [number, number] => [0, 1].map((c) => tip[c] + ((left[c] + (right[c] - left[c]) * f - tip[c]) * j) / 27) as [number, number];
              return st(...on(cuts[n]), ...on(cuts[n + 1]), 0.055, 0.055, j * 2);
            }),
          ),
          keep(new THREE.MeshStandardMaterial({ color, roughness: wetRough(0.8), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })),
          { order: 1 },
        ),
      );
      const [[x0, y0], [x1, y1]] = [at(sd, nose.at, nose.out), at(sd, nose.at + 4, nose.out)];
      for (let l = 0; l < 6; l++) tecproAt.push({ x: x0 + ((x1 - x0) * l) / 6, y: y0 + ((y1 - y0) * l) / 6, a: Math.atan2(y1 - y0, x1 - x0), colour: 0 });
    }

    await yieldIfLong();
    mesh(strip(loop((i, k) => band_(sd, i, -0.42, -0.24, 0.033, 0.033, k))), edgeMat);
    // the joint where the road's tarmac meets the run-off's: a dark, uneven line of tar
    if (!o.street) mesh(strip(loop((i, k) => (tarmacTo[i] > 1 ? band_(sd, i, -0.05, 0.05, 0.0325, 0.0325, k) : null))), jointMat, { order: 1 });
    // (cut where the painted bands begin and end: laid as one wide strip it rose through them on uneven ground)
    const painted = (o.look?.apronTo ?? 3.2) + 1.5;
    const cuts = laid ? [...PAINT_CUTS, Infinity] : [0, ...(o.look?.bands ? [painted, ...o.look.bands.map((_, n) => painted + (n + 1) * 2.4)] : []), Infinity];
    await yieldIfLong();
    for (let c = 0; c + 1 < cuts.length; c++)
      mesh(strip(loop((i, k) => (c === 0 || [-1, 0, 1].some((q) => tarmacTo[(i + q + N) % N] > cuts[c]) ? band_(sd, i, cuts[c], Math.max(cuts[c], Math.min(cuts[c + 1], tarmacTo[i])), 0.026, 0.026, k) : null))), runoffMat);
    const hasBed = (i: number) => !!(seen ? trap[i] : outside(i) || trap[i]) && barrier[i] - 1.2 > tarmacTo[i] + 1;
    /** how much of its width a bed has here: its last 10 m draw in to the tarmac in a curve, not a square cut */
    const full = barrier.map((_, i) => {
      if (!hasBed(i)) return 0;
      let end = 1;
      while (end < 5 && hasBed((i + end) % N) && hasBed((i - end + N) % N)) end++;
      return Math.sqrt(1 - (1 - end / 5) ** 2);
    });
    const bedIn = (i: number, from: number, to: number): [number, number] => {
      if (!hasBed(i)) return [0, 0];
      const edge = Math.min(barrier[i] - 1.2, seen && trap[i] ? trap[i]![1] : Infinity);
      return [Math.max(from, tarmacTo[i]), Math.min(to, tarmacTo[i] + (edge - tarmacTo[i]) * full[i])];
    };
    await yieldIfLong();
    if (!o.street)
      for (const [from, to] of laid ? [...PAINT_CUTS.slice(1), Infinity].map((c, n) => [PAINT_CUTS[n], c]) : [[0, Infinity]])
        mesh(
          strip(
            loop((i, k) => {
              const [a, b] = bedIn(i, from, to);
              if (b > a) return band_(sd, i, a, b, 0.024, 0.024, k);
              // where the next point's bed reaches into this strip, it runs out to a point here, not in a step
              if (!hasBed(i) || ![-1, 1].some((q) => ((c) => c[1] > c[0])(bedIn((i + q + N) % N, from, to)))) return null;
              const end = tarmacTo[i] >= to ? to : from;
              return band_(sd, i, end, end, 0.024, 0.024, k);
            }),
          ),
          gravelMat,
        );
    // the real paint, laid over all of that in the same widths so that nothing rises through it
    await yieldIfLong();
    const paintTo = new Float32Array(N);
    if (laid) {
      const cells = laidOn(sd.sign);
      const n = N * laid.fine;
      const isPaint = (c: number) => (c > 0 && c < 6) || c === 7;
      for (let i = 0; i < N; i++) for (let k = laid.rows; k-- > 0 && !paintTo[i]; ) if (isPaint(cells[k * n + i * laid.fine])) paintTo[i] = Math.min((k + 1) * laid.pitch, barrier[i] - 0.6);
      const kinds = [1, 2, 3, 4, 5, 7].filter((c) => cells.includes(c));
      const colours: Record<number, string> = { ...PAINT_COLOURS, 1: o.look?.apron ?? "#2f8a45", 2: o.look?.red ?? PAINT_COLOURS[2], 5: o.look?.blue ?? "#2c4f9e" };
      // (four colours to a picture)
      for (let q = 0; q < kinds.length; q += 4) {
        const four = kinds.slice(q, q + 4);
        const map = keep(paintPicture(cells, n, laid.rows, four, laid.fine > 1 ? [1, 3, 6, 8, 6, 3, 1] : [1, 2, 3, 2, 1], laid.fine > 1 ? [1, 2, 1] : undefined));
        const mat = keep(new THREE.MeshStandardMaterial({ map, roughness: wetRough(0.8), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
        paintedShapes(mat, four.map((c) => colours[c]));
        for (let c = 0; c + 1 < PAINT_CUTS.length; c++) {
          const [from, to] = [PAINT_CUTS[c], PAINT_CUTS[c + 1]];
          if (from >= laid.rows * laid.pitch) break;
          const painted = (i: number) => [i, i + 1, i + N - 1].some((j) => paintTo[j % N] > from);
          const g = strip(loop((i, k) => (painted(i) && barrier[i] - 0.6 > from ? band_(sd, i, from, Math.min(to, barrier[i] - 0.6), 0.03, 0.03, k) : null)));
          const uv = g.getAttribute("uv");
          for (let v = 0; v < uv.count; v++) uv.setXY(v, (uv.getX(v) + from) / (laid.rows * laid.pitch), uv.getY(v) / track.lengthMeters + 0.5 / n);
          mesh(g, mat, { order: 1 });
        }
      }
    }
    await yieldIfLong();
    for (const z of drawn.filter((d) => d.sign === sd.sign)) {
      const metres = sAt(z.to) - sAt(z.from);
      const map = keep(new THREE.CanvasTexture(drawPaint(z, metres, (i, d) => at(sd, i, d), { red: o.look?.red ?? PAINT_COLOURS[2], white: PAINT_COLOURS[4], navy: "#262c4a", tar: "#303134" }, o.detail === "full" ? DOTS : DOTS / 2)));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      const mat = keep(new THREE.MeshStandardMaterial({ map, roughness: wetRough(0.8), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }));
      for (let c = 0; c + 1 < PAINT_CUTS.length && PAINT_CUTS[c] < REACH; c++) {
        const [from, to] = [PAINT_CUTS[c], Math.min(REACH, PAINT_CUTS[c + 1])];
        const g = strip(loop((i, k) => (i >= z.from && i <= z.to && barrier[i] - 0.6 > from ? band_(sd, i, from, Math.min(to, barrier[i] - 0.6), 0.031, 0.031, k) : null)));
        const uv = g.getAttribute("uv");
        for (let v = 0; v < uv.count; v++) uv.setXY(v, (uv.getY(v) - sAt(z.from)) / metres, 1 - (uv.getX(v) + from) / REACH);
        mesh(g, mat, { order: 2 });
      }
    }
    await yieldIfLong();
    const stripes = (STRIPES[track.id] ?? []).filter((z) => z.sign === sd.sign);
    if (!laid) for (const z of stripes)
      z.colours.forEach((color, n) => {
        const d = 2 + n * 2.3;
        // (the outer ones start a little later, as on the real one)
        mesh(strip(loop((i, k) => (i >= z.from + n * 2 && i <= z.to - n && tarmacTo[i] > d + 1.3 ? band_(sd, i, d, d + 1.2, 0.03, 0.03, k) : null))), keep(new THREE.MeshStandardMaterial({ color, roughness: 0.8 })));
      });
    if (!laid) o.look?.bands?.forEach((color, n) => {
      const d = painted + n * 2.4;
      mesh(strip(loop((i, k) => (outside(i) && tarmacTo[i] > d + 3 ? band_(sd, i, d, d + 2.4, 0.03, 0.03, k) : null))), keep(new THREE.MeshStandardMaterial({ color, roughness: 0.8 })));
    });
    // kerbs: on the inside of the corner, and on the outside from the apex on (the exit kerb)
    const kerbHere = (i: number) => (rail?.sign === sd.sign && i > rail.to && i < rail.to + 8) || (escape && sd.sign === escape.sign && i >= escape.from && i < escape.from + 26) || stripes.some((z) => z.kerb && i >= z.from && i <= z.to) || bites[i] === 1 && turn[i] !== 0 && (sd.sign === turn[i] || lapGap(i, exitFrom[i]) < 6 || (i - exitFrom[i] + N) % N < N / 2);
    await yieldIfLong();
    mesh(
      strip(
        loop((i, k) => (kerbHere(i) ? band_(sd, i, -0.08, 1.15, 0.032, 0.085, k) : null)),
        false,
      ),
      kerbMat,
      { cast: true },
    );
    await yieldIfLong();
    if (!laid && o.look?.apron !== null) mesh(strip(loop((i, k) => (kerbHere(i) && !riviera && !stripes.some((z) => z.kerb && i >= z.from && i <= z.to) && (!o.street || sd.sign !== turn[i]) ? band_(sd, i, 1.15, Math.min(o.look?.apronTo ?? 3.2, tarmacTo[i]), 0.028, 0.028, k) : null)), !!o.street), astroMat);

    // the barrier line, and what stands on it
    await yieldIfLong();
    const line = loop((i) => at(sd, i, barrier[i]));
    barriers.push(line);
    const isTec = (i: number) => !o.look?.armco && outside(i) && !(fly && Math.min(lapGap(i, fly.over), lapGap(i, fly.under)) <= DECK + 12);
    // a concrete wall, not armco, where a stand or the pits stand right behind the barrier
    await yieldIfLong();
    const walled = !o.street && osm
      ? line.map((_, k) => {
          const [x, y] = at(sd, k % N, barrier[k % N] + 6);
          // (Spa's pit wall is concrete too)
          return ((track.id === "spa" || pitPlan) && inLane(...at(sd, k % N, barrier[k % N] + 3))) || osm.buildings.some((b) => b.k === "stand" && inside(b.p, x, y));
        })
      : null;
    edges.push({ sd, barrier, tarmacTo, grassFrom: tarmacTo.map((t, i) => (mouth.has(i) ? barrier[i] : seen ? Math.min(barrier[i], Math.max(t, trap[i]?.[1] ?? 0)) : outside(i) || trap[i] ? barrier[i] : Math.max(t, paintTo[i]))), outside });
    if (walled) {
      const byPits = (k: number) => !!o.look?.pitWall && inLane(...at(sd, k % N, barrier[k % N] + 3));
      mesh(wall(line.map((p, k) => (walled[k] && !broken.has(k % N) && !byPits(k) ? p : null)), 0, 1.9, true), wallMat, { cast: true });
      if (o.look?.pitWall) mesh(wall(line.map((p, k) => (walled[k] && !broken.has(k % N) && byPits(k) ? p : null)), 0, 1.9, true), keep(new THREE.MeshStandardMaterial({ map: tex.concrete, color: o.look.pitWall, roughness: 0.7, side: THREE.DoubleSide })), { cast: true });
    }
    // a W-beam rail, bulging towards the road
    const beam = (skip: (k: number) => boolean, h0: number, h1: number) =>
      beams.push(pressed([0, 0.07, 0.08, 0.015, 0.015, 0.08, 0.07, 0].map((d) => loop((i, k) => (skip(k) ? null : at(sd, i, barrier[i] - d)))), [0, 0.16, 0.34, 0.46, 0.54, 0.66, 0.84, 1].map((t) => h0 + (h1 - h0) * t)));
    await yieldIfLong();
    if (riviera) {
      // Monaco's streets are lined with three rails of steel, one on the other, on close-set posts
      for (const h of [0.06, 0.4, 0.74]) beam(() => false, h, h + 0.32);
      let acc = 0;
      for (let i = 1; i < N; i++) {
        acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (acc < 2) continue;
        acc = 0;
        const [x, y] = at(sd, i, barrier[i] + 0.1);
        posts.push({ x, y, h: 1.08 });
      }
    } else if (o.street) {
      mesh(wall(line, 0, 1.05, true), wallMat, { cast: true });
    } else {
      for (const [h0, h1] of [
        [0.4, 0.68],
        [0.76, 1.04],
      ])
        beam((k) => isTec(k % N) || broken.has(k % N) || !!walled?.[k], h0, h1);
      let acc = 0;
      for (let i = 1; i < N; i++) {
        acc += Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]);
        if (acc >= 3 && !isTec(i)) {
          acc = 0;
          const [x, y] = at(sd, i, barrier[i] + 0.12);
          posts.push({ x, y, h: 1.05, up: deckLift(i, x, y) });
        }
      }
    }
    {
      // blocks strapped together in one unbroken line: in front of the wall at Monaco, on the barrier line elsewhere
      const off = riviera ? -0.6 : 0.5;
      let ahead = 0;
      let count = 0;
      for (let i = 0; i < N; i++) {
        if (!isTec(i) || broken.has(i) || (riviera && barrier[i] < 2.2)) {
          ahead = 0;
          continue;
        }
        const [x1, y1] = at(sd, i, barrier[i] + off);
        const [x2, y2] = at(sd, (i + 1) % N, barrier[(i + 1) % N] + off);
        const len = Math.hypot(x2 - x1, y2 - y1);
        // two and two at Monaco, longer stretches of a colour on the permanent circuits
        for (; ahead < len; ahead += 1.5) tecproAt.push({ x: x1 + ((x2 - x1) * ahead) / len, y: y1 + ((y2 - y1) * ahead) / len, a: Math.atan2(y2 - y1, x2 - x1), colour: Math.floor(count++ / (riviera ? 2 : 6)) % 2 });
        ahead -= len;
      }
    }
    await yieldIfLong();
    if (riviera) {
      // where the hillside climbs from the road, a stone wall holds it back, as along the whole of the real climb and
      // the way out of the tunnel: without it the ground ran up in bare slopes right behind the rails
      const rise = smooth(
        Array.from({ length: N }, (_, i) => {
          const [fx, fy] = at(sd, i, barrier[i] + 2.2);
          let top = 0;
          for (let d = 3; d <= 9; d += 1) {
            const [x, y] = at(sd, i, barrier[i] + d);
            top = Math.max(top, nearOther(x, y, halfWidth + 5, i) ? 0 : groundAt(x, y) - groundAt(fx, fy));
          }
          return top;
        }),
        3,
      );
      const held = (i: number) => {
        if (rise[i] < 0.9 || (tunnel && i >= tunnel[0] - 1 && i <= tunnel[1] + 1)) return false;
        return [2.2, 4, 6, 8, 9.5].every((d) => {
          const [x, y] = at(sd, i, barrier[i] + d);
          // (a hairpin folds back on itself: further out must also be further from the road)
          return !nearOther(x, y, halfWidth + 5, i) && Math.sqrt(nearestIndex(x, y, 60)[1]) > halfWidth + barrier[i] + d - 1 && (d > 3 || !roadside.some((b) => inside(b.p, x, y)));
        });
      };
      const g = retainingWall(
        loop((i) => {
          if (!held(i)) return null;
          const foot = at(sd, i, barrier[i] + 2.2);
          return { foot, back: at(sd, i, barrier[i] + 9.5), top: groundAt(foot[0], foot[1]) + rise[i] + 0.25 };
        }),
      );
      mesh(g, stoneMat!, { cast: true });
      // and where the road itself runs above another stretch of it, the wall that carries it
      const carried = loop((i) => {
        const [x, y] = at(sd, i, barrier[i] + 0.35);
        return roadBelow(x, y, 32) === null ? null : ([x, y] as [number, number]);
      });
      mesh(wall(carried, -14, 0.02, true), stoneMat!, { cast: true });
    }
    await yieldIfLong();
    const fenceLine = loop((i) => at(sd, i, barrier[i] + (isTec(i) ? 1.3 : 0.25)));
    // no catch fence inside a tunnel: its tiled wall stands right behind the barrier
    const underground = (i: number) => !!tunnel && i >= tunnel[0] && i <= tunnel[1];
    await yieldIfLong();
    mesh(wall(fenceLine.map((p, k) => (underground(k % N) || broken.has(k % N) ? null : p)), o.street ? 1.05 : 1.0, 4.2, true), fenceMat);
    {
      let acc = 0;
      for (let i = 1; i <= N; i++) {
        acc += Math.hypot(fenceLine[i][0] - fenceLine[i - 1][0], fenceLine[i][1] - fenceLine[i - 1][1]);
        if (acc < 4 || underground(i % N)) continue;
        acc = 0;
        posts.push({ x: fenceLine[i][0], y: fenceLine[i][1], h: 4.3, up: deckLift(i % N, fenceLine[i][0], fenceLine[i][1]) });
      }
    }
    await yieldIfLong();
    if ((!o.street || riviera || o.night) && !o.look?.armco) {
      let run: [number, number][] = [];
      let len = 0;
      // printed to be read from the track: on the right-hand side the wall runs right to left
      // (at Monaco every other stretch is left as bare steel)
      let stretch = 0;
      const hang = (r: [number, number][]) => r.length > 1 && !(riviera && stretch++ % 2) && boardSlots.push(sd.sign > 0 ? r : [...r].reverse());
      for (let i = 1; i < N; i++) {
        if (isTec(i) || underground(i) || broken.has(i)) {
          hang(run);
          run = [];
          len = 0;
          continue;
        }
        const p = at(sd, i, barrier[i] - (riviera ? 0.1 : 0.18));
        if (run.length) len += Math.hypot(p[0] - run[run.length - 1][0], p[1] - run[run.length - 1][1]);
        run.push(p);
        // a brand holds a stretch of the wall, then the next one
        if (len >= 36) {
          hang(run);
          run = [p];
          len = 0;
        }
      }
      hang(run);
    }
  }

  await yieldIfLong();
  if (fly) {
    // the bridge: its slab and the faces of its beams, and the walls that hold the banks up beside the lower road
    const deck = Array.from({ length: 2 * DECK - 1 }, (_, k) => fly.over - DECK + 1 + k);
    mesh(strip(deck.map((i) => { const [a, b] = sides.map((sd) => at(sd, i, 1.6)); return st(a[0], a[1], b[0], b[1], deckLift(i, a[0], a[1]) - 1.1, deckLift(i, b[0], b[1]) - 1.1, sAt(i)); })), wallMat, { cast: true });
    for (const sd of sides) mesh(wall(deck.map((i) => at(sd, i, 1.6)), -1.1, 0.35, true), wallMat, { cast: true });
    for (const sd of sides) {
      const face = Array.from({ length: 41 }, (_, k) => fly.under - 20 + k).map((i) => {
        const foot = at(sd, i, 2.1);
        const back = at(sd, i, CUTTING - halfWidth + 3);
        const [over, d2] = nearestIndex(foot[0], foot[1], 40, (j) => lapGap(j, fly.over) > 40);
        const rise = Math.min(groundAt(back[0], back[1]) + 0.15, over >= 0 && d2 < CREST * CREST ? profile[over] - 1.05 : groundAt(foot[0], foot[1]) + 0.8 + (20 - lapGap(i, fly.under)) * 0.7);
        return rise - groundAt(foot[0], foot[1]) > 0.7 ? { foot, back, top: rise } : null;
      });
      mesh(retainingWall(face), wallMat, { cast: true });
    }
  }
  // and the rail that goes on outside the pit lane, up to the first building
  for (const m of mouths) {
    const end = m.rail.findIndex(([x, y]) => osm?.buildings.some((b) => inside(b.p, x, y)));
    const run = end < 0 ? m.rail : m.rail.slice(0, end);
    if (run.length < 2) continue;
    for (const h of [0.4, 0.76]) beams.push(pressed([0, 0.07, 0.08, 0.015, 0.015, 0.08, 0.07, 0].map((d) => run.map(([x, y], i): [number, number] => {
      const [p, q] = [run[Math.max(0, i - 1)], run[Math.min(run.length - 1, i + 1)]];
      const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      return [x - ((q[1] - p[1]) / l) * d, y + ((q[0] - p[0]) / l) * d];
    })), [0, 0.16, 0.34, 0.46, 0.54, 0.66, 0.84, 1].map((t) => h + 0.28 * t)));
    for (const [x, y] of run) posts.push({ x, y, h: 1.05 });
  }
  await yieldIfLong();
  if (beams.length) mesh(mergeGeometries(beams), railMat, { cast: true });
  for (const g of beams) g.dispose();
  await yieldIfLong();
  if (tecproAt.length) {
    const blocks = new THREE.InstancedMesh(keep(o.detail === "full" || riviera ? new RoundedBoxGeometry(1.48, 1.0, 1.0, o.detail === "full" ? 2 : 1, 0.09) : new THREE.BoxGeometry(1.48, 1.0, 1.0)), tecMat, tecproAt.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const red = new THREE.Color("#c8312b");
    const other = new THREE.Color(riviera ? "#2f5fae" : "#e6e5e0");
    tecproAt.forEach((b, k) => {
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), b.a);
      m.compose(toWorld(b.x, b.y, 0.5), q, new THREE.Vector3(1, 1, 1));
      blocks.setMatrixAt(k, m);
      blocks.setColorAt(k, b.colour ? other : red);
    });
    blocks.castShadow = blocks.receiveShadow = true;
    group.add(blocks);
  }
  // Scanned concrete sections beside the start straight on street circuits. One light GLB is shared
  // by every instance; the procedural wall stays behind it and remains the mobile fallback.
  if (o.street && !riviera && o.detail === "full") {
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
  // ---- the verges of a permanent circuit: blades of grass, people watching from the banks, light masts
  await yieldIfLong();
  if (!o.street && ground) {
    let seed = 90217;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const pits = (pitLanesLed.length ? pitLanesLed : (osm?.raceway ?? []).filter((r) => r.pit).map((r) => r.p)).map((p) => [p, 7.5] as const);
    const lanes = [...pits, ...(osm?.roads ?? []).map((r) => [r.p, r.w / 2 + 0.3] as const)];
    const near = (list: readonly (readonly [number[], number])[], x: number, y: number, r: number) =>
      list.filter(([p, w]) => {
        for (let i = 0; i + 3 < p.length; i += 2) {
          const [dx, dy] = [p[i + 2] - p[i], p[i + 3] - p[i + 1]];
          const t = Math.min(1, Math.max(0, ((x - p[i]) * dx + (y - p[i + 1]) * dy) / (dx * dx + dy * dy || 1)));
          if (Math.hypot(x - p[i] - dx * t, y - p[i + 1] - dy * t) < w + r) return true;
        }
        return false;
      });
    const solid = [...(osm?.buildings ?? []).map((b) => b.p), ...(osm?.areas.water ?? []), ...(osm?.areas.parking ?? []), ...(osm?.areas.urban ?? [])];
    const solidNear = (x: number, y: number, r: number) =>
      solid.filter((p) => {
        let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
        for (let i = 0; i < p.length; i += 2) [x0, x1, y0, y1] = [Math.min(x0, p[i]), Math.max(x1, p[i]), Math.min(y0, p[i + 1]), Math.max(y1, p[i + 1])];
        return x > x0 - r && x < x1 + r && y > y0 - r && y < y1 + r;
      });
    if (o.detail === "full") {
      const chunks: Tuft[][] = [];
      const run = Math.max(1, Math.round(25 / step));
      for (const { sd, barrier, grassFrom } of edges)
        for (let i0 = 0; i0 < N; i0 += run) {
          await yieldIfLong();
          const list: Tuft[] = [];
          const mid = at(sd, Math.min(N - 1, i0 + (run >> 1)), 8);
          const byLanes = near(lanes, mid[0], mid[1], 50);
          const bySolid = solidNear(mid[0], mid[1], 50);
          for (let i = i0; i < Math.min(N, i0 + run); i++) {
            if (fly && Math.min(lapGap(i, fly.over), lapGap(i, fly.under)) <= DECK) continue;
            const j = (i + 1) % N;
            const width = Math.max(0, barrier[i] + 5 - grassFrom[i]);
            for (let n = Math.round(width * step * 5); n > 0; n--) {
              const u = rnd();
              // thicker by the road, where the camera passes
              const d = grassFrom[i] + width * Math.pow(rnd(), 1.35);
              const [ax, ay] = at(sd, i, d);
              const [bx, by] = at(sd, j, d);
              const [x, y] = [ax + (bx - ax) * u, ay + (by - ay) * u];
              const dist = trackDist(x, y);
              if (dist < halfWidth + 2.3 || byLanes.length && near(byLanes, x, y, 0).length || bySolid.some((p) => inside(p, x, y))) continue;
              if (real) {
                const here = real.at(x, y);
                if (plants(here) < 0.5) continue;
                const green = lush(here, sunny ? 1 : 0.4);
                list.push({ x, y: meshAt(x, y), z: -y, tint: here.map((v, k) => (v * v * green[k]) / BLADE[k]) as [number, number, number], dist });
                continue;
              }
              const c = tint(x, y);
              const w = dist > 28 ? woodAt(x, y) : 0;
              list.push({ x, y: meshAt(x, y), z: -y, tint: [c * (1 - w * 0.62), c * (1 - w * 0.7), c * 0.97 * (1 - w * 0.78)], dist });
            }
          }
          chunks.push(list);
        }
      await yieldIfLong();
      await yieldIfLong();
      const verge = keep(await buildVerge(chunks, grassMat, o.sun, o.look?.dunes));
      group.add(verge.group);
    }
    // groups of spectators on the grass outside the corners, behind the fence, where the map leaves the land free
    for (const [k, c] of track.corners.entries()) {
      const e = edges.find((x) => x.sd.sign === (c.direction === "left" ? -1 : 1))!;
      const list: Spectator[] = [];
      const people = o.detail === "full" ? 240 : 30;
      for (let n = 0; n < people / 3; n++) {
        const i = (c.apexIndex + Math.round(((rnd() - 0.5) * (o.detail === "full" ? 190 : 110)) / step) + N) % N;
        const d = e.barrier[i] + 6 + 16 * rnd() ** 1.3;
        const pose = rnd() < 0.55 ? "stand" : "sit";
        const [x0, y0] = at(e.sd, i, d);
        if (trackDist(x0, y0) < halfWidth + e.barrier[i] + 3 || woodAt(x0, y0) > 0.3 || near(lanes, x0, y0, 2).length || solidNear(x0, y0, 3).some((p) => inside(p, x0, y0))) continue;
        // twos to fours, a step apart
        for (let m = 1 + Math.ceil(rnd() * 3); m > 0; m--) {
          const [x, y] = [x0 + (rnd() - 0.5) * 2.6, y0 + (rnd() - 0.5) * 2.6];
          list.push({ x, y, h: o.detail === "full" ? meshAt(x, y) : groundAt(x, y) - 0.12, face: Math.atan2(-e.sd.nx[i], e.sd.ny[i]), pose });
        }
      }
      if (!list.length) continue;
      const centre = new THREE.Vector3();
      for (const p of list) centre.add(new THREE.Vector3(p.x, p.h, -p.y));
      centre.divideScalar(list.length);
      const lod = new THREE.LOD();
      lod.position.copy(centre);
      const seeded = (v: number) => () => ((v = (v * 16807) % 2147483647) / 2147483647);
      if (o.detail === "full") lod.addLevel(keep(buildSpectators(list, seeded(700 + k), "full", centre, o.look?.fans)).group, 0);
      lod.addLevel(keep(buildSpectators(list, seeded(700 + k), "lite", centre, o.look?.fans)).group, o.detail === "full" ? 90 : 0);
      group.add(lod);
    }
    await yieldIfLong();
    // light masts behind the barriers, off by day (at night the circuit has its floodlights: see floodlights.ts)
    if (!o.night) {
      const masts: { p: THREE.Vector3; yaw: number }[] = [];
      const every = Math.round(140 / step);
      for (let i = every >> 1, k = 0; i < N; i += every, k++) {
        const e = edges[k % 2];
        const [x, y] = at(e.sd, i, e.barrier[i] + 3);
        if (trackDist(x, y) < halfWidth + 4 || near(lanes, x, y, 1).length || solidNear(x, y, 3).some((p) => inside(p, x, y))) continue;
        masts.push({ p: new THREE.Vector3(x, groundAt(x, y) - 0.3, -y), yaw: Math.atan2(-e.sd.nx[i], e.sd.ny[i]) });
      }
      const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
      const pole = keep(mergeGeometries([new THREE.CylinderGeometry(0.11, 0.24, 18, 8).translate(0, 9, 0).toNonIndexed(), ...[17.1, 18].map((h) => box(3.4, 0.09, 0.09, 0, h, 0.12).toNonIndexed())]));
      const lamps = keep(mergeGeometries([17.1, 18].flatMap((h) => [-1.35, -0.45, 0.45, 1.35].map((x) => new THREE.BoxGeometry(0.62, 0.5, 0.2).rotateX(0.45).translate(x, h, 0.3)))));
      const mastMat = keep(new THREE.MeshStandardMaterial({ color: "#a9adb1", metalness: 0.45, roughness: 0.5 }));
      const lampMat = keep(new THREE.MeshStandardMaterial({ color: "#c9ced2", metalness: 0.3, roughness: 0.25 }));
      for (const [g, mat] of [[pole, mastMat], [lamps, lampMat]] as const) {
        const inst = new THREE.InstancedMesh(g, mat, masts.length);
        masts.forEach((s, k) => inst.setMatrixAt(k, new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.p)));
        inst.castShadow = true;
        group.add(inst);
      }
    }
  }
  await yieldIfLong();
  if (posts.length) {
    const inst = new THREE.InstancedMesh(keep(new THREE.CylinderGeometry(0.045, 0.05, 1, 6, 1, o.detail === "lite")), keep(postMat.clone()), posts.length);
    const m = new THREE.Matrix4();
    posts.forEach((p, k) => {
      m.compose(toWorld(p.x, p.y, p.h / 2 + (p.up ?? 0)), new THREE.Quaternion(), new THREE.Vector3(1, p.h, 1));
      inst.setMatrixAt(k, m);
    });
    inst.castShadow = true;
    group.add(inst);
  }
  await yieldIfLong();
  const boardMats = boardTextures().map((t) => {
    keep(t);
    t.repeat.set(1 / 6, 1);
    // at night the boards are lit panels
    return keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.5, side: THREE.DoubleSide, ...(o.night ? { emissiveMap: t, emissive: "#ffffff", emissiveIntensity: 0.55 } : {}) }));
  });
  boardMats.forEach((mat, k, all) => {
    const mine = boardSlots.filter((_, i) => i % all.length === k);
    if (!mine.length) return;
    mesh(boardWall(mine), mat, { cast: true });
  });
  await yieldIfLong();
  if (boardSlots.length) {
    const runs = boardSlots.flatMap((run) => [...run, null]);
    const frameMat = keep(new THREE.MeshStandardMaterial({ color: "#343b3e", metalness: 0.55, roughness: 0.48, side: THREE.DoubleSide }));
    mesh(wall(runs, 0.07, 0.14), frameMat, { cast: true });
    mesh(wall(runs, 1.00, 1.08), frameMat, { cast: true });
  }

  await yieldIfLong();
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
        const uprights = [-3.35, 3.35].map((x) => new THREE.BoxGeometry(0.12, 2.9, 0.16).translate(x, 1.45, -0.11));
        const panel = new THREE.Mesh(keep(mergeGeometries([new THREE.BoxGeometry(7.6, 2.05, 0.12).translate(0, 2.65, 0), ...uprights])), backing);
        panel.castShadow = true;
        sign.add(panel);
        const print = new THREE.Mesh(keep(new THREE.PlaneGeometry(7.36, 1.83)), signs[n % signs.length]);
        print.position.set(0, 2.65, 0.067);
        sign.add(print);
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
  await yieldIfLong();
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
      // Monaco: on the wall, not on the pavement in front of it, and none in the middle of the corner before
      if (riviera && turn[k] !== 0) continue;
      const wallAt = barriers[sides.indexOf(sd)][k];
      const t = keep(distanceBoard(String(d)));
      const mat = keep(new THREE.MeshStandardMaterial({ map: t, roughness: 0.6 }));
      const board = new THREE.Mesh(keep(new THREE.BoxGeometry(2.2, 1.4, 0.1)), mat);
      const [bx, by] = at(sd, k, riviera ? Math.hypot(wallAt[0] - sd.px[k], wallAt[1] - sd.py[k]) + 0.12 : o.street ? 0.6 : 2.2);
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
  await yieldIfLong();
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
  const marshalMats = { band: keep(new THREE.MeshStandardMaterial({ color: "#e8eaea", roughness: 0.35 })), boot: keep(new THREE.MeshStandardMaterial({ color: "#1c1d20", roughness: 0.8 })), suit: keep(new THREE.MeshStandardMaterial({ color: "#ff7a1a", roughness: 0.85 })), skin: keep(new THREE.MeshStandardMaterial({ color: "#d9a07a", roughness: 0.7 })), flag: keep(new THREE.MeshStandardMaterial({ color: "#1f5fd6", roughness: 0.8, side: THREE.DoubleSide })) };
  const operatorMats = { suit: keep(new THREE.MeshStandardMaterial({ color: "#23262c", roughness: 0.85 })), skin: marshalMats.skin, flag: marshalMats.flag };
  /** what stands behind the barriers already: x, y, radius */
  const taken: [number, number, number][] = [];
  // ---- marshal posts: a white cabin on legs behind the barrier on the outside of every corner, with its number
  if (!o.street) {
    const cabinMat = keep(new THREE.MeshStandardMaterial({ color: "#eceae4", roughness: 0.8 }));
    const legMat = keep(new THREE.MeshStandardMaterial({ color: "#9a9ea4", roughness: 0.6, metalness: 0.4 }));
    const glassMat = keep(new THREE.MeshStandardMaterial({ color: "#2b3640", roughness: 0.15, metalness: 0.4 }));
    // where the map has the posts (their huts are among its buildings), theirs; otherwise one outside every corner
    const mapped = MARSHAL_POSTS[track.id]?.map(([m, sign, name]) => ({ i: Math.round(m / step) % N, sign: -sign, name }));
    (mapped ?? track.corners.map((c, k) => ({ i: c.apexIndex, sign: c.direction === "left" ? -1 : 1, name: String(k + 1) }))).forEach(({ i, sign, name }, k) => {
      const sd = sides.find((x) => x.sign === sign)!;
      const line = barriers[sides.indexOf(sd)];
      const [bx, by] = line[i];
      const px = bx + sd.nx[i] * 3.5;
      const py = by + sd.ny[i] * 3.5;
      taken.push([px, py, 5.5]);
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
      const plate = new THREE.Mesh(keep(new THREE.PlaneGeometry(0.9, 0.9)), keep(new THREE.MeshStandardMaterial({ map: keep(numberPlate(name)), roughness: 0.6 })));
      plate.position.set(0, 3.15, 1.111);
      g.add(plate);
      if (mapped) {
        g.clear();
        plate.position.set(3.6, 2.7, 0.98);
        g.add(plate);
      }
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
      small(g);
    });
  }

  // ---- TV camera towers: scaffolding with a platform, a camera and its operator, on the inside of every third corner
  const cameraTower = (() => {
    const scaffMat = keep(new THREE.MeshStandardMaterial({ color: "#a7abb0", metalness: 0.6, roughness: 0.45 }));
    const camMat = keep(new THREE.MeshStandardMaterial({ color: "#1b1c20", roughness: 0.5 }));
    return (px: number, py: number, nx: number, ny: number, k: number, H = 6) => {
      taken.push([px, py, 2.5]);
      const g = new THREE.Group();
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
      g.rotation.y = Math.atan2(-nx, ny);
      small(g);
    };
  })();
  if (!o.street)
    track.corners.forEach((c, k) => {
      if (k % 3 !== 1) return;
      const inside = sides.find((x) => x.sign === (c.direction === "left" ? 1 : -1))!;
      const i = (c.apexIndex + 8) % N;
      const [bx, by] = barriers[sides.indexOf(inside)][i];
      cameraTower(bx + inside.nx[i] * 4, by + inside.ny[i] * 4, inside.nx[i], inside.ny[i], k);
    });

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
      if (edges.find((e) => e.sd === outside)!.tarmacTo[i] < 7.3) return; // (gravel or grass there)
      const d = Math.min(room - 3, 5.5);
      // (not across Spa's stripes)
      if (laid) {
        const cells = laidOn(outside.sign);
        const busy = (j: number, m: number) => {
          const c = cells[Math.round(m / laid.pitch) * N * laid.fine + ((j + N) % N) * laid.fine];
          return laid.surface ? c !== 6 : c > 2;
        };
        if (Array.from({ length: 9 }, (_, a) => i + a - 4).some((j) => [2.5, 4, 5.5, 7].some((m) => busy(j, m)))) return;
      }
      const cx = outside.px[i] + outside.nx[i] * d;
      const cy = outside.py[i] + outside.ny[i] * d;
      // the logo along the track, its letters readable from the car: draped on the ground
      const [nx, ny] = [outside.nx[i], outside.ny[i]];
      const tx = ny;
      const ty = -nx;
      const W = 15;
      const Hh = 3.4;
      const g = new THREE.PlaneGeometry(W, Hh, 12, 3);
      const p = g.getAttribute("position");
      for (let k = 0; k < p.count; k++) {
        const u = p.getX(k);
        const w = p.getY(k);
        const x = cx + tx * u + nx * w;
        const y = cy + ty * u + ny * w;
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
  const trees: { x: number; y: number; s: Species; h: number; tint: number; d: number; low?: boolean; real?: boolean }[] = [];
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
  const yards = homes.length;
  const crossings = CROSSINGS[track.id] ?? [];
  const tower = TOWERS[track.id];
  for (const c of crossings) (homes as number[][]).push([Math.min(c.a[0], c.b[0]) - 9, Math.min(c.a[1], c.b[1]) - 4, Math.max(c.a[0], c.b[0]) + 9, Math.max(c.a[1], c.b[1]) + 4]);
  if (tower) (homes as number[][]).push([tower.x - 12, tower.y - 12, tower.x + 12, tower.y + 12]);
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
    if (!inBox(x, y) || !offTrack(x, y) || (o.canopy && trackDist(x, y) < CANOPY_REACH)) return;
    if (homes.some((h) => x > h[0] && x < h[2] && y > h[1] && y < h[3])) return;
    if (YARDS[track.id] && inside(YARDS[track.id], x, y)) return;
    const s = low ? "broad" : pickSpecies(flora, rnd());
    const h = s === "conifer" ? 16 + rnd() * 14 : s === "palm" ? 7 + rnd() * 7 : 11 + rnd() * 12;
    trees.push({ x, y, s, h, tint: rnd(), d: trackDist(x, y), low });
  };
  if (o.canopy) {
    const built = (osm?.buildings ?? []).map((b) => {
      const xs = b.p.filter((_, i) => i % 2 === 0);
      const ys = b.p.filter((_, i) => i % 2 === 1);
      return { p: b.p, box: [Math.min(...xs) - 3, Math.min(...ys) - 3, Math.max(...xs) + 3, Math.max(...ys) + 3] };
    });
    const kept = homes.slice(yards);
    // spruce is planted in stands: patches of the hillside, not one tree in three
    const patch = (x: number, y: number) => 0.5 + 0.25 * (Math.sin(x / 41 + Math.sin(y / 67) * 2) + Math.sin(y / 37 - Math.sin(x / 59) * 2));
    for (let k = 0; k < o.canopy.length; k += 3) {
      if (k % 3000 === 0) await yieldIfLong();
      const [x, y, h] = [o.canopy[k] / 10, o.canopy[k + 1] / 10, o.canopy[k + 2] / 10];
      const d = trackDist(x, y);
      if (!inBox(x, y) || kept.some((b) => x > b[0] && x < b[2] && y > b[1] && y < b[3])) continue;
      if (built.some(({ p, box }) => x > box[0] && x < box[2] && y > box[1] && y < box[3] && [[0, 0], [2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].some(([u, w]) => inside(p, x + u, y + w)))) continue;
      if (d < 70) {
        // behind the barrier, and no crown over the road
        const [i] = nearestIndex(x, y, 72);
        if (i < 0) continue;
        const j = (i + 1) % N;
        const left = (cl[j][0] - cl[i][0]) * (y - cl[i][1]) - (cl[j][1] - cl[i][1]) * (x - cl[i][0]) > 0;
        const barrier = edges.find((e) => e.sd.sign === (left ? 1 : -1))!.barrier[i];
        if (d - halfWidth < Math.max(barrier + 2.5, h * 0.4 + 2)) continue;
      }
      const s = h < 5 ? "broad" : pickSpecies(flora, flora === "mixed" ? (rnd() < 0.15 ? 0 : patch(x, y) * 0.6 + (rnd() - 0.5) * 0.12) : rnd());
      // (the map smooths a spruce's narrow tip away: they come out about a quarter too short)
      trees.push({ x, y, s, h: s === "conifer" && flora === "mixed" ? h * 1.3 : h, tint: rnd(), d, real: true });
      // what grows under the edge of the forest, which no map from above can show
      if (flora === "mixed" && h > 8 && d < halfWidth + 50 && rnd() < 0.5) {
        const [bx, by] = [x + (rnd() - 0.5) * 6, y + (rnd() - 0.5) * 6];
        if (trackDist(bx, by) > d + 1) trees.push({ x: bx, y: by, s: "broad", h: 3 + rnd() * 3, tint: rnd(), d, low: true, real: true });
      }
    }
  }
  if (real && o.look?.scrub) {
    for (let gy = by0; gy < by1; gy += 8) {
      await yieldIfLong();
      for (let gx = bx0; gx < bx1; gx += 8) {
        const [x, y] = [gx + rnd() * 8, gy + rnd() * 8];
        const d = trackDist(x, y);
        if (d < 36 || d > CANOPY_REACH || !inBox(x, y)) continue;
        const c = real.at(x, y);
        // (the darker, the denser)
        if (c[0] + c[1] + c[2] > 1.02 - 0.3 * rnd() || c[1] < c[2] * 1.12) continue;
        trees.push({ x, y, s: "broad", h: 2.5 + rnd() * 4, tint: rnd(), d, low: true, real: true });
      }
    }
  }
  const blockers: number[][] = [];
  const standSpots: THREE.Vector3[] = [];
  if (osm) {
    const waterMat = keep(new THREE.MeshStandardMaterial({ color: o.wet ? "#2c3d47" : o.look?.water ?? "#24506a", roughness: 0.08, metalness: 0.3, envMapIntensity: 1.1 }));
    waterMat.onBeforeCompile = (sh) => {
      sh.uniforms.uTime = flagUniforms.uTime;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec2 vSea;").replace("#include <project_vertex>", "#include <project_vertex>\nvSea = (modelMatrix * vec4(transformed, 1.0)).xz;");
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec2 vSea;\nuniform float uTime;")
        // small waves crossing each other, gone where they'd be finer than a pixel
        .replace(
          "#include <normal_fragment_maps>",
          `vec2 slope = vec2(0.0);
          float grain = length(fwidth(vSea));
          for (int i = 0; i < 5; i++) {
            float turn = float(i) * 2.4 + 0.6;
            float fine = 0.7 * pow(1.75, float(i));
            vec2 way = vec2(cos(turn), sin(turn));
            slope += way * cos(dot(vSea, way) * fine + uTime * sqrt(9.8 * fine) * 0.6 + sin(dot(vSea, way.yx) * fine * 0.31) * 1.7) * 0.022 * (1.0 - smoothstep(0.4, 1.6, grain * fine));
          }
          normal = normalize(normal + (viewMatrix * vec4(slope.x, 0.0, slope.y, 0.0)).xyz);`,
        );
      // how much it mirrors of what stands round it, in the image's alpha (wetRoad.ts)
      if (harbour && o.detail === "full") sh.fragmentShader = sh.fragmentShader.replace("#include <opaque_fragment>", "#include <opaque_fragment>\ngl_FragColor.a = 0.12;");
    };
    const pavingMat = keep(new THREE.MeshStandardMaterial({ map: tex.paving, roughness: 0.9 }));
    const yardMat = keep(new THREE.MeshStandardMaterial({ map: roadMap, normalMap: roadNormal, roughness: wetRough(0.92), color: new THREE.Color("#b3b1ad").multiplyScalar(o.wet ? 2.4 : 5.6) }));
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
        // (the ground's own picture has the fields and car parks already, and the gravel where the run-off was read from a photo)
        if ((real && kind !== "water" && kind !== "pier" && (kind !== "sand" || o.paint?.surface)) || ((kind === "urban" || kind === "parking") && extent(area) > HUGE)) {
          blockers.push(area);
          continue;
        }
        if (harbour && kind === "pier") {
          // a mole or a pontoon: its deck level, a little over the water, with sides
          const flat = area[0] === area[area.length - 2] && area[1] === area[area.length - 1] ? area.slice(0, -2) : area;
          const deck = polygon(flat, 0, true);
          if (!deck) continue;
          const y = seaLevel + (extent(area) > 90 ? 1.6 : 0.8);
          deck.translate(0, y - deck.getAttribute("position").getY(0), 0);
          mesh(deck, pavingMat);
          mesh(buildingFascia(flat, seaLevel - 2, y), wallMat);
          blockers.push(area);
          continue;
        }
        // a pool over the road is one on a roof (the Fairmont's, over the tunnel)
        if (harbour && kind === "water" && extent(area) <= SEA_FROM && area.some((_, i) => i % 2 === 0 && trackDist(area[i], area[i + 1]) < halfWidth + 1)) continue;
        let g = polygon(area, h, kind === "water");
        // (a hillside inside a mapped car park is grass: at the Hungaroring it was a slope of bare concrete)
        if (g && !riviera && (kind === "urban" || kind === "parking")) {
          g = g.index ? g.toNonIndexed() : g;
          const p = g.getAttribute("position");
          const flat: number[] = [];
          for (let t = 0; t < p.count; t += 3) {
            const [ax, ay, az] = [p.getX(t + 1) - p.getX(t), p.getY(t + 1) - p.getY(t), p.getZ(t + 1) - p.getZ(t)];
            const [bx, by, bz] = [p.getX(t + 2) - p.getX(t), p.getY(t + 2) - p.getY(t), p.getZ(t + 2) - p.getZ(t)];
            const up = az * bx - ax * bz;
            if (Math.abs(up) > 0.96 * Math.hypot(up, ay * bz - az * by, ax * by - ay * bx)) flat.push(t, t + 1, t + 2);
          }
          g.setIndex(flat);
          // where a car park reaches under the lap it stays under it: over a crest its 8 m triangles would show through
          for (let k = 0; k < p.count; k++) if (trackDist(p.getX(k), -p.getZ(k)) < halfWidth + 1) p.setY(k, p.getY(k) - 0.35);
        }
        if (g && harbour && kind === "water") {
          // the sea at its level; a pool brim-full at the highest ground round it
          const brim = Math.max(...area.flatMap((_, i) => (i % 2 ? [] : groundAt(area[i], area[i + 1])))) + 0.05;
          g.translate(0, (extent(area) > SEA_FROM ? seaLevel : brim) - g.getAttribute("position").getY(0), 0);
        }
        if (g) mesh(g, mat);
        if (kind !== "farm") blockers.push(area);
      }
    if (YARDS[track.id]) {
      const yard = polygon(YARDS[track.id], 0.06);
      if (yard) mesh(yard, yardMat);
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
    // copses and lone trees over the open land, which the map leaves bare
    if (o.look?.copses) {
      const taken = [...blockers, ...(osm.areas.water ?? []), ...(osm.areas.farm ?? []), ...osm.buildings.map((b) => b.p)];
      const lanes = [...osm.roads.map((l) => l.p), ...osm.raceway.map((l) => l.p)];
      const free = (x: number, y: number) =>
        !taken.some((p) => inside(p, x, y)) && !lanes.some((p) => p.some((_, i) => i % 2 === 0 && Math.hypot(p[i] - x, p[i + 1] - y) < 14));
      // scrub stands thicker than copses do, and closer to the track
      const [cell, from] = o.look.dunes ? [30, 24] : [80, 45];
      for (let gy = by0; gy < by1; gy += cell)
        for (let gx = bx0; gx < bx1; gx += cell) {
          await yieldIfLong();
          const [cx, cy] = [gx + rnd() * cell, gy + rnd() * cell];
          const [chance, size] = [rnd(), rnd()];
          const d = trackDist(cx, cy);
          if (chance > o.look.copses || d < from || d > 400) continue;
          const count = 1 + Math.floor(size * size * 16);
          for (let n = 0; n < count; n++) {
            const [a, away] = [rnd() * Math.PI * 2, Math.sqrt(rnd()) * (3 + count * 1.6)];
            const [x, y] = [cx + Math.cos(a) * away * 1.5, cy + Math.sin(a) * away];
            if (trackDist(x, y) > halfWidth + (o.look.dunes ? 14 : 30) && free(x, y)) plant(x, y, rnd() < 0.25);
          }
        }
    }
    for (const area of osm.areas.scrub ?? []) for (let i = 0; i < area.length; i += 8) plant(area[i], area[i + 1]);
    for (let i = 0; i < osm.trees.length; i += 2) plant(osm.trees[i], osm.trees[i + 1]);

    // roads, the pit lane and the rivers
    const ribbon = (p: number[], w: number, h: number, off = 0) => {
      const s: (Station | null)[] = [];
      let v = 0;
      for (let i = 0; i < p.length; i += 2) {
        const j = i + 2 < p.length ? i : i - 2;
        const dx = p[j + 2] - p[j];
        const dy = p[j + 3] - p[j + 1];
        const d = Math.hypot(dx, dy) || 1;
        if (i) v += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]);
        const [nx, ny] = [-dy / d, dx / d];
        const [a, b] = [off + w / 2, off - w / 2];
        s.push({ a: [p[i] + nx * a, p[i + 1] + ny * a, h], b: [p[i] + nx * b, p[i + 1] + ny * b, h], v });
      }
      return strip(s);
    };
    /** a street laid over the ground every 5 m, left out where the hill is too steep for one (steps, a road cut into it) */
    const street = (p: number[], w: number) => {
      const s: (Station | null)[] = [];
      let v = 0;
      for (let i = 0; i + 3 < p.length; i += 2) {
        const [dx, dy] = [p[i + 2] - p[i], p[i + 3] - p[i + 1]];
        const d = Math.hypot(dx, dy);
        if (!d) continue;
        const [nx, ny] = [((-dy / d) * w) / 2, ((dx / d) * w) / 2];
        const n = Math.ceil(d / 5);
        for (let k = i ? 1 : 0; k <= n; k++) {
          const [x, y] = [p[i] + (dx * k) / n, p[i + 1] + (dy * k) / n];
          const across = Math.abs(groundAt(x + nx, y + ny) - groundAt(x - nx, y - ny)) / w;
          const along = Math.abs(groundAt(x + dx / d, y + dy / d) - groundAt(x - dx / d, y - dy / d)) / 2;
          s.push(Math.max(across, along) > 0.3 || trackDist(x, y) < halfWidth + 1 ? null : { a: [x + nx, y + ny, 0.012], b: [x - nx, y - ny, 0.012], v: v + (d * k) / n });
        }
        v += d;
      }
      return strip(s);
    };
    const streetMat = keep(new THREE.MeshStandardMaterial({ map: photo.asphalt.map, color: new THREE.Color().setScalar(7.5), roughness: 0.9 }));
    await yieldIfLong();
    for (const r of real ? [] : osm.roads) {
      await yieldIfLong();
      mesh(street(r.p, r.w), streetMat);
    }
    // (a point every 8 m at most: a long straight piece of pit lane cut through the road where it falls away)
    const close = (p: number[], every = 8) => {
      const out = p.slice(0, 2);
      for (let i = 2; i < p.length; i += 2) {
        const n = Math.max(1, Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) / every));
        for (let k = 1; k <= n; k++) out.push(p[i - 2] + ((p[i] - p[i - 2]) * k) / n, p[i - 1] + ((p[i + 1] - p[i - 1]) * k) / n);
      }
      return out;
    };
    for (const p of pitLanesLed.length ? pitLanesLed : osm.raceway.filter((r) => r.pit && r.p.length >= 4).map((r) => r.p)) mesh(mergeGeometries([-4.5, -1.5, 1.5, 4.5].map((off) => ribbon(close(p, 2.5), 3, 0.02, off))), asphaltMat); // (in four: as one sheet the ground came up through it)
    for (const w of osm.waterways) if (w.w >= 6) mesh(ribbon(w.p, w.w, 0.04), waterMat);

    // buildings at their height; grandstands raked towards the track and full of people, under a light roof
    // plain rendered walls, darker at their foot where the ground shades them; only the pit building has its glazed front
    const wallMats = ["#eeeae2", "#dce0df", "#d5d9d7", "#e7e7df"].map((t) => keep(new THREE.MeshStandardMaterial({ map: photo.architecture.roof, color: t, roughness: 0.93, side: THREE.DoubleSide })));
    const roofMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.roof, color: "#d7d9d8", roughness: 0.82, metalness: 0.12, side: THREE.DoubleSide }));
    // (the roof photo is dark metal, a tenth of the light: from the air most big roofs are white or pale grey)
    const paleRoofs = riviera ? [] : [6.6, 6.6, 4.2, 4.2, 2.2].map((k) => keep(new THREE.MeshStandardMaterial({ map: photo.architecture.roof, color: new THREE.Color("#fbf9f3").multiplyScalar(k), roughness: 0.85, side: THREE.DoubleSide })));
    const roofOf = (pick: number) => paleRoofs[Math.floor(pick * 977) % paleRoofs.length] ?? roofMat;
    const fasciaMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#b4b8b9", roughness: 0.9, side: THREE.DoubleSide }));
    const ventMat = keep(new THREE.MeshStandardMaterial({ color: "#717b80", metalness: 0.45, roughness: 0.55 }));
    // the bigger blocks (hospitality, offices) have their storeys of glazing; sheds and kiosks stay plain
    const officeMat = keep(new THREE.MeshStandardMaterial({ map: keep(glazingTexture()), color: "#e6e4de", roughness: 0.75, side: THREE.DoubleSide }));
    // the big flat-roofed ones round the paddock in the round (tracksideBlocks.ts)
    const rooms = roomTextures();
    keep(rooms.map), keep(rooms.lit);
    const roomMat = keep(new THREE.MeshStandardMaterial({ map: rooms.map, roughness: 0.12, metalness: 0.25, envMapIntensity: 1.1, side: THREE.DoubleSide, ...(o.night ? { emissiveMap: rooms.lit, emissive: "#ffffff", emissiveIntensity: 1.1 } : {}) }));
    const blockMats: Record<BlockPart, THREE.Material> | null = riviera ? null : {
      glass: roomMat,
      white: keep(new THREE.MeshStandardMaterial({ color: o.look?.pits ?? "#e6e5e0", roughness: 0.7, side: THREE.DoubleSide })),
      grey: keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#a7abad", roughness: 0.9, side: THREE.DoubleSide })),
      frame: keep(new THREE.MeshStandardMaterial({ color: "#2a2f34", metalness: 0.5, roughness: 0.45, side: THREE.DoubleSide })),
      rail: keep(new THREE.MeshStandardMaterial({ color: "#6a7278", metalness: 0.5, roughness: 0.4, alphaMap: keep(railAlpha()), alphaTest: 0.4, side: THREE.DoubleSide })),
      sheet: keep(new THREE.MeshStandardMaterial({ map: keep(sheetTexture()), color: "#c9ced1", metalness: 0.2, roughness: 0.6, side: THREE.DoubleSide })),
      door: keep(new THREE.MeshStandardMaterial({ color: "#5f6a72", metalness: 0.3, roughness: 0.55, side: THREE.DoubleSide })),
      accent: keep(new THREE.MeshStandardMaterial({ color: "#3b4a57", roughness: 0.6, side: THREE.DoubleSide })),
    };
    const imolaTowerWall = track.id === "imola" ? keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: "#f0f0ea", roughness: 0.83, side: THREE.DoubleSide })) : null;
    const imolaTowerGlass = track.id === "imola" ? keep(new THREE.MeshStandardMaterial({ color: "#293b43", roughness: 0.28, metalness: 0.22, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })) : null;
    const imolaTowerRed = track.id === "imola" ? keep(new THREE.MeshStandardMaterial({ color: "#af2d2b", roughness: 0.62, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })) : null;
    /** the scan is of dark concrete: how light it comes out is the colour's to say */
    const pale = (c: string) => new THREE.Color(c).multiplyScalar(PALE);
    const standWallMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: pale("#d2d4d3"), roughness: 0.9, side: THREE.DoubleSide }));
    // Spa: grey seats, half full (as the reference onboard looks under cloud), not a wall of colour
    const seatMats = [o.look?.seats ?? "#284a86"].flat().map((color) => keep(new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...(o.night ? { emissive: "#284a86", emissiveIntensity: 0.3 } : {}) })));
    const crowdStands: StandParts["people"][] = [];
    /** Monaco: people watching from the balconies over the road, building by building */
    const balconies: Spectator[][] = [];
    // a light roof: its underside is all in shade, so a little light of its own keeps it from going black
    // (white cloth lets the daylight through)
    const canopy = o.look?.standRoof;
    const canopyMat = keep(new THREE.MeshStandardMaterial(canopy ? { color: canopy === "tents" ? "#f3f0e8" : canopy, emissive: o.night ? "#5a564c" : canopy === "tents" ? "#6b6861" : "#4a4b4a", roughness: 0.8, side: THREE.DoubleSide } : { map: photo.architecture.roof, color: "#c9ced2", emissive: "#4a4e54", roughness: 0.72, metalness: 0.15, side: THREE.DoubleSide }));
    const roofedAt = (x: number, y: number) => {
      const [i] = nearestIndex(x, y, 400);
      return !o.look?.roofed || (i >= 0 && o.look.roofed.some(([a, b]) => [0, -track.lengthMeters].some((k) => i * step + k >= a && i * step + k <= b)));
    };
    // southern Europe and Brazil roof their houses in red clay tiles; elsewhere slate grey
    const tileRoof = ["monaco", "imola", "monza", "barcelona", "interlagos", "hungaroring"].includes(track.id);
    const houseRoofMat = keep(new THREE.MeshStandardMaterial({ map: keep(roofTiles(tileRoof)), roughness: 0.85, side: THREE.DoubleSide }));
    const houseWallMat = keep(new THREE.MeshStandardMaterial({ color: o.look?.houses ?? "#e9e6df", roughness: 0.92, side: THREE.DoubleSide }));
    // the houses' plaster, by region, with whole windows, shutters and weathered walls (as Monaco's flats have)
    const houseFacade = o.street ? null : facadeTextures("classic");
    if (houseFacade) keep(houseFacade.map), keep(houseFacade.roughnessMap);
    const plasters = (houseFacade ? (tileRoof ? ["#efe2c8", "#e6c798", "#e2bda2", "#f3efe6", "#d9b98c"] : ["#f2f0ea", "#e4e0d6", "#d8d2c4", "#efe9dc", o.look?.stone ?? "#cfc6b6"]) : []).map((color) =>
      keep(new THREE.MeshStandardMaterial({ map: houseFacade!.map, roughnessMap: houseFacade!.roughnessMap, color, roughness: 1, side: THREE.DoubleSide })),
    );
    const plasterOf = (pick: number) => plasters[Math.floor(pick * 733) % plasters.length];
    const pitsMat = keep(new THREE.MeshStandardMaterial({ map: keep(glazingTexture()), color: o.look?.pits ?? "#e4e2dc", roughness: 0.6, side: THREE.DoubleSide }));
    const paneMat = keep(new THREE.MeshStandardMaterial({ color: "#232b31", roughness: 0.2, metalness: 0.3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
    // a pit building: a dark band of glass along its upper floor
    const pitGlass = !o.street ? keep(new THREE.MeshStandardMaterial({ color: "#252c31", roughness: 0.25, metalness: 0.3, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 })) : null;
    if (o.night) {
      // after dark, the panes glow: most offices lit warm, the pit building's garages all bright
      officeMat.emissiveMap = keep(litWindowsTexture(0.42));
      officeMat.emissive.set("#ffffff");
      officeMat.emissiveIntensity = 1.15;
      pitsMat.emissiveMap = keep(litWindowsTexture(0.95));
      pitsMat.emissive.set("#f4f1ff");
      pitsMat.emissiveIntensity = 1.6;
    }
    // the Riviera's plastered blocks of flats: cream, ochre, salmon and pale yellow, shuttered windows on every floor,
    // the low ones roofed in clay tiles
    // three kinds of wall, each in four plasters
    const facades = riviera ? FACADES.map((f) => facadeTextures(f, o.detail === "full")) : [];
    const fronts: Front[] = [];
    for (const f of facades) keep(f.map), keep(f.roughnessMap);
    const rivieraWalls = facades.map((f, k) =>
      [["#f0e4cc", "#e9cfa4", "#e9c6ae", "#efe9dc"], ["#f1ece1", "#e6dccb", "#dfd6cc", "#f0e2c4"], ["#f3f0ea", "#e9e3d8", "#ddd8d0", "#efe5d3"]][k].map((c) => keep(new THREE.MeshStandardMaterial({ map: f.map, roughnessMap: f.roughnessMap, color: c, roughness: 1, side: THREE.DoubleSide }))),
    );
    const famousMats = facades.length ? landmarkMaterials(facades[0].map, keep) : null;
    const shopMat = riviera ? keep(new THREE.MeshStandardMaterial({ map: keep(shopTexture()), roughness: 0.35, side: THREE.DoubleSide })) : null;
    const slabMat = riviera ? keep(new THREE.MeshStandardMaterial({ color: "#e4dfd4", roughness: 0.9, side: THREE.DoubleSide })) : null;
    const balconyMat = riviera ? keep(new THREE.MeshStandardMaterial({ color: "#5b6064", metalness: 0.4, roughness: 0.5, alphaMap: keep(railAlpha()), alphaTest: 0.4, side: THREE.DoubleSide })) : null;
    const parapetMat = riviera ? keep(new THREE.MeshStandardMaterial({ color: "#8fa3a8", metalness: 0.3, roughness: 0.15, side: THREE.DoubleSide })) : null;
    const buckets = new Map<THREE.Material, THREE.BufferGeometry[]>();
    const bucket = (m: THREE.Material, g: THREE.BufferGeometry) => {
      const l = buckets.get(m);
      if (l) l.push(g);
      else buckets.set(m, [g]);
    };
    // the grandstands put up for the race weekend (Monaco, Las Vegas): in sections about 25 m long, each turned to its stretch of road,
    // and only where there is room (not on a building, not on another stretch of the lap)
    const raceStands: (SceneryData["buildings"][number] & { roof?: boolean })[] = [];
    if (RACE_STANDS[track.id]) {
      const built = (x: number, y: number) => roadside.some((b) => inside(b.p, x, y));
      for (const { from, to, side, depth, roof } of RACE_STANDS[track.id]) {
        const n = sides.findIndex((x) => x.sign === (side === "left" ? 1 : -1));
        const sd = sides[n];
        const count = Math.max(1, Math.round((to - from) / 25));
        for (let k = 0; k < count; k++) {
          const i0 = Math.round((from + ((to - from) * k) / count) / step);
          const i1 = Math.round((from + ((to - from) * (k + 1)) / count) / step);
          const place = (i: number, back: number) => at(sd, i, Math.hypot(barriers[n][i][0] - sd.px[i], barriers[n][i][1] - sd.py[i]) + 1.8 + back);
          // the section's front straight from end to end, clear of the barrier where the road bends towards it
          const [a, b] = [place(i0, 0), place(i1, 0)];
          const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const [tx, ty] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
          const [fx, fy] = side === "left" ? [-ty, tx] : [ty, -tx];
          let out = 0;
          for (let i = i0; i <= i1; i++) {
            const [x, y] = place(i, 0);
            out = Math.max(out, (x - a[0]) * fx + (y - a[1]) * fy);
          }
          const rect = (d: number) => [[0.3, out], [len - 0.3, out], [len - 0.3, out + d], [0.3, out + d]].map(([t, f]): [number, number] => [a[0] + tx * t + fx * f, a[1] + ty * t + fy * f]);
          // as deep as there is room for
          const fits = (d: number) => {
            for (let t = 0.3; t <= len; t += 2)
              for (let f = out; f <= out + d; f += 2) {
                const [x, y] = [a[0] + tx * t + fx * f, a[1] + ty * t + fy * f];
                if (built(x, y) || nearestIndex(x, y, halfWidth + 2)[0] >= 0) return false;
              }
            return true;
          };
          let d = depth;
          while (d >= 5 && !fits(d)) d -= 1;
          if (d >= 5) raceStands.push({ p: rect(d).flat(), h: 1.4 + d * 0.62, k: "stand", roof });
        }
      }
    }
    const pitMats: Record<PitPart, THREE.Material> = {
      white: keep(new THREE.MeshStandardMaterial({ color: o.look?.pits ?? "#e9e8e3", roughness: 0.7 })),
      dark: keep(new THREE.MeshStandardMaterial({ color: "#22262b", roughness: 0.6 })),
      glass: keep(new THREE.MeshStandardMaterial({ color: "#4d6470", roughness: 0.08, metalness: 0.5, envMapIntensity: 1.2, emissive: "#ffdca8", emissiveIntensity: o.night ? 0.14 : 0 })),
      room: roomMat,
      rail: keep(new THREE.MeshStandardMaterial({ color: "#9fb4bd", roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.32, depthWrite: false })),
      steel: postMat,
      light: keep(new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#fff6e4", emissiveIntensity: 1.4 })),
      band: keep(new THREE.MeshStandardMaterial({ color: riviera ? "#c8312b" : "#ff6a13", roughness: 0.5 })),
      floor: keep(new THREE.MeshStandardMaterial({ color: "#b9bdbf", roughness: 0.35 })),
    };
    const pitSet = (pitPlan || ["red-bull-ring", "monza", "spa"].includes(track.id)) && {
      matt: keep(new THREE.MeshStandardMaterial({ map: keep(panelTexture()), vertexColors: true, roughness: pitPlan ? 0.62 : 0.42, metalness: pitPlan ? 0.08 : 0.4, side: THREE.DoubleSide })),
      glass: keep(new THREE.MeshStandardMaterial({ color: "#4a5d66", roughness: 0.06, metalness: 0.65, envMapIntensity: 1.4, side: THREE.DoubleSide, emissive: "#ffdca8", emissiveIntensity: o.night ? 0.14 : 0 })),
      rail: keep(new THREE.MeshStandardMaterial({ color: "#9fc4bd", roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.38, depthWrite: false, side: THREE.DoubleSide })),
      sign: keep(new THREE.MeshStandardMaterial({ map: keep(podiumTexture()), roughness: 0.6, side: THREE.DoubleSide })),
      road: asphaltMat,
      room: roomMat,
      light: pitMats.light,
      ribs: keep(new THREE.MeshStandardMaterial({ map: keep(ribTexture()), roughness: 0.5, metalness: 0.35, side: THREE.DoubleSide })),
    };
    const pitLanes = osm.raceway.filter((r) => r.pit).map((r) => r.p);
    if (riviera || pits || track.id === "las-vegas") {
      // the pits beside the start straight (Monaco's on the harbour side): the lane, its lines, the building
      const sd = sides.find((x) => x.sign === (riviera ? -1 : 1))!;
      const beside = (s: number, out: number): [number, number] => {
        const f = ((s + track.lengthMeters) % track.lengthMeters) / step;
        const i = Math.floor(f) % N;
        const [a, b] = [at(sd, i, out), at(sd, (i + 1) % N, out)];
        return [a[0] + (b[0] - a[0]) * (f - Math.floor(f)), a[1] + (b[1] - a[1]) * (f - Math.floor(f))];
      };
      const along = (s0: number, s1: number, d0: number, d1: number, h: number) =>
        strip(Array.from({ length: Math.round((s1 - s0) / 4) + 1 }, (_, k) => s0 + k * 4).map((s) => {
          const [a, b] = [beside(s, d0), beside(s, d1)];
          return st(a[0], a[1], b[0], b[1], h, h, s);
        }));
      const paint = keep(new THREE.MeshStandardMaterial({ color: "#eceae4", roughness: 0.7, side: THREE.DoubleSide }));
      if (pits) {
        const [g0, g1] = pits.garages;
        const [b0, b1] = pits.offices;
        mesh(along(pits.from, pits.to, pits.wall + 0.3, pits.laneTo + 0.4, 0.02), asphaltMat);
        mesh(along(g0, g1, 5.4, 5.55, 0.035), paint);
        const block = (d0: number, d1: number, h: number, m: THREE.Material) => {
          const e = extrude([...beside(g0, d0), ...beside(g1, d0), ...beside(g1, d1), ...beside(g0, d1)], () => h);
          if (!e) return;
          bucket(m, e.walls);
          bucket(roofMat, e.roof);
        };
        // (its own axis runs against the lap, so that the building is to its right)
        if (pitSet) drawPits(pitPlan, (s, r) => beside(g1 - s, pits.front + r), groundAt, o.detail === "full", (part, g) => bucket(pitSet[part], g));
        block(b0, b1, 10, pitsMat);
        bucket(keep(new THREE.MeshStandardMaterial({ color: "#f1f1ee", roughness: 0.8, side: THREE.DoubleSide })), pitTents(beside, g0, g1, pits.front - 1, pits.depth + 1, groundAt));
        blockers.push([...beside(pits.from, 0), ...beside(g1, 0), ...beside(g1, b1), ...beside(pits.from, b1)]);
      } else if (!riviera) {
        // Las Vegas: the lane right under the pit building's front (vegasPits.ts)
        mesh(along(-250, 206, 1.7, 13.5, 0.03), asphaltMat);
        mesh(along(-110, 198, 9.4, 9.55, 0.045), paint);
      } else {
        mesh(along(-280, 96, 1.7, 12, 0.014), asphaltMat);
        mesh(along(-230, 10, 6, 6.15, 0.03), paint);
        if (pitSet) drawPits(pitPlan, (s, r) => beside(s - 228, 12 + r), groundAt, o.detail === "full", (part, g) => bucket(pitSet[part], g));
      }
    }
    const standPlans = osm.buildings.filter((b) => b.k === "stand");
    for (const mapped of [...osm.buildings, ...raceStands]) {
      await yieldIfLong();
      const flat = mapped.p;
      const known = riviera && mapped.k !== "stand" ? waterfrontHeight(flat) : null;
      const b = known ? { ...mapped, h: known } : mapped;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < flat.length; i += 2) {
        cx += flat[i];
        cy += flat[i + 1];
      }
      cx /= flat.length / 2;
      cy /= flat.length / 2;
      // (a stand mapped twice, whole and block by block: a row of houses stood on Imola's)
      if (b.y === undefined && standPlans.some((s) => s !== mapped && planArea(s.p) > planArea(flat) && inside(s.p, cx, cy))) continue;
      blockers.push(flat);
      if (pits && isPitBlock(cx, cy)) continue;
      if (b.y !== undefined) {
        // (over a road that climbs, its underside clears the highest point below it)
        const below = cl.filter(([x, y]) => inside(flat, x, y) || flat.some((_, i) => i % 2 === 0 && Math.hypot(flat[i] - x, flat[i + 1] - y) < halfWidth + 3));
        const road = Math.max(...(below.length ? below : [cl[Math.max(0, nearestIndex(cx, cy, 400)[0])]]).map(([x, y]) => groundAt(x, y)));
        overpass(flat, road + b.y, road + b.h, front, (x, y) => (trackDist(x, y) > halfWidth + (tunnel ? 9 : 4) ? groundAt(x, y) : null));
        continue;
      }
      const place = riviera ? waterfront(flat) : null;
      if (place) {
        const base = groundAt(...(cl[nearestIndex(cx, cy, 400)[0]] as [number, number]));
        (place === "yacht" ? yachtClub : quaiKennedy)(flat, base, front);
        continue;
      }
      // the long building beside the pit lane: garages, terraces and roof, bay by bay on its footprint. Where the map has
      // no pit lane, the one along the start straight. (A "stand" is one only by the start line: Spa's is mapped so.)
      if (track.id === "las-vegas" && b.h === SPHERE.height) continue; // (vegasSphere.ts)
      let kind = pits && isTurn1Stand(cx, cy) ? "stand" : b.k;
      const fromStart = Math.hypot(cx - cl[0][0], cy - cl[0][1]);
      const pit = riviera || (kind === "stand" && fromStart > 200) ? null : pitFront(flat, pitLanes) ?? (kind !== "stand" && fromStart < 300 && (kind === "pits" || !pitLanes.length) ? pitFront(flat, [cl.flatMap((c) => [c[0], c[1]])], 60) : null);
      if (pitSet && pitPlan?.o && inside(flat, ...pitAt(pitPlan)(pitPlan.knots.at(-1)! * 0.4, 6))) {
        drawPits(pitPlan, pitAt(pitPlan), groundAt, o.detail === "full", (part, g) => bucket(pitSet[part], g));
        continue;
      }
      if (pitPlan?.also && inside(flat, ...pitAt(pitPlan)(...pitPlan.also))) continue;
      if (pit && track.id === "silverstone") {
        const matt = keep(new THREE.MeshStandardMaterial({ map: keep(panelTexture()), vertexColors: true, roughness: 0.55, metalness: 0.15, side: THREE.DoubleSide }));
        const glass = keep(new THREE.MeshStandardMaterial({ color: "#3f5f66", roughness: 0.07, metalness: 0.55, envMapIntensity: 1.2, side: THREE.DoubleSide }));
        silverstoneWing(groundAt, o.detail === "full", (part, g) => bucket({ matt, glass, room: roomMat, light: pitMats.light }[part], g));
        continue;
      }
      if (track.id === "monza" && b.k === "pits" && pitSet) {
        // (the map has them as two buildings: drawn together, at the first)
        if (cy < -600) monzaPits(groundAt, o.detail === "full", (part, g) => bucket(pitSet[part], g));
        continue;
      }
      if (pit && pitSet && track.id === "spa") {
        spaPits(groundAt, o.detail === "full", (part, g) => bucket(pitSet[part], g));
        continue;
      }
      if (pit && pitSet && track.id === "red-bull-ring") {
        spielbergPits(groundAt, o.detail === "full", (part, g) => bucket(pitSet[part], g));
        continue;
      }
      if (pit && track.id === "las-vegas") {
        const matt = keep(new THREE.MeshStandardMaterial({ map: keep(panelTexture()), vertexColors: true, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide }));
        const glow = keep(canopyTexture());
        const sign = keep(new THREE.MeshStandardMaterial({ color: "#000000", emissive: "#ffffff", emissiveMap: glow, emissiveIntensity: 1.2, side: THREE.DoubleSide }));
        vegasPits(groundAt, o.detail === "full", !!o.night, (part, g) => bucket({ matt, sign, room: roomMat, light: pitMats.light }[part], g));
        continue;
      }
      if (pit && o.detail === "full") {
        pitBuilding(pit.at, 0, pit.length, 0, pit.depth, (part, g) => bucket(pitMats[part], g));
        continue;
      }
      if (pit) kind = "pits";
      if (kind === "stand") {
        // a real grandstand: tiers of concrete, rows of seats, people in them, a roof on the deep ones
        // (a stand curved round a corner in pieces, each turned to its stretch of track)
        const main = pitSet && track.id === "red-bull-ring" && isMainStand(cx, cy);
        if (main) spielbergWing(groundAt, o.detail === "full", (part, g) => bucket(pitSet[part], g));
        const pieces: { flat: number[]; away: [number, number]; base?: number }[] = main ? mainStand(groundAt) : standPieces(flat, (x, y) => {
          const [ti] = nearestIndex(x, y, 400);
          return ti >= 0 ? { x: cl[ti][0], y: cl[ti][1], s: ti * step } : null;
        });
        for (const piece of pieces) {
          clearRoad(piece, (x, y) => trackDist(x, y) < halfWidth + 3);
          let base = piece.base ?? Infinity;
          if (piece.base === undefined) for (let i = 0; i < piece.flat.length; i += 2) base = Math.min(base, groundAt(piece.flat[i], piece.flat[i + 1]));
          const stand = buildGrandstand(piece.flat, piece.away, Math.max(6, b.h), base, rnd, (o.detail === "full" ? 0.74 : 0.3) * (o.look?.crowd ?? 1), "roof" in b || (pits && isOpenStand(cx, cy)) ? { roof: !!(b as (typeof raceStands)[number]).roof, fine: o.detail === "full" } : undefined, main || !roofedAt(cx, cy) ? "none" : canopy === "tents" ? "tents" : "flat");
          if (!stand) continue;
          for (const g of stand.concrete) bucket(standWallMat, g);
          for (const g of stand.seats) bucket(seatMats[(g.userData.block ?? 0) % seatMats.length], g);
          for (const g of stand.steel) bucket(postMat, g);
          for (const g of stand.roof) bucket(canopyMat, g);
          if (stand.people.length) crowdStands.push(stand.people);
        }
      } else {
        const footprint = planArea(flat);
        // a small building out in the country is a house with a pitched roof, not a flat-topped block (by the track, an office)
        const house = !o.street && !(CITY_CIRCUITS.has(track.id) && (b.h > 11 || inside(FENCE, cx, cy))) && kind !== "pits" && footprint < 700 && !(track.id !== "spa" && footprint > 200 && trackDist(cx, cy) < (footprint > 300 ? 160 : 60));
        // Monaco's map gives most buildings no height (they come in at the 7 m default): its flats run to 4-14 floors,
        // more on a bigger footprint
        const pick = Math.abs(Math.sin(cx * 12.9898 + cy * 78.233) * 43758.5453) % 1;
        // (along Quai Antoine Ier five, so the Rock and the Palace rise over the roofs behind Rascasse)
        const floors = Math.min(riviera && cx > -331 && cx < 175 && cy > -585 && cy < -482 ? 5 : 14, Math.max(3, Math.round(2 + Math.sqrt(footprint) / 5 + pick * 5)));
        const tall = house ? (footprint < 30 ? 2.8 : Math.max(1, Math.min(footprint > 260 ? 3 : 2, Math.round(b.h / FLOOR))) * FLOOR + 0.35) : riviera && b.h === 7 && kind !== "pits" ? floors * 3.2 + 0.6 : Math.max(3, b.h);
        const beside = riviera && kind !== "pits" && tall >= 6.7 && o.detail === "full" && trackDist(cx, cy) < 170;
        // (a whole number of floors beside the circuit: no blank wall over the top windows)
        const h = beside ? Math.max(2, Math.round((tall - 0.6) / FLOOR)) * FLOOR + 0.6 : tall;
        // tall blocks are modern or terraced, low ones mostly the old town's
        const style = h > 26 ? 1 + (Math.floor(pick * 311) % 2) : Math.floor(pick * 311) % 4 ? 0 : 1;
        const famous = famousMats && monacoLandmark(flat);
        if (famous && famousMats) {
          const e = extrude(flat, () => landmarkHeight(famous, flat));
          if (e) {
            if (famous.facade !== "plain" && o.detail === "full" && trackDist(cx, cy) < 170) {
              e.walls.dispose();
              await landmarkFront(famous, flat, famousMats, bucket);
            } else bucket(famousMats[famous.facade], e.walls);
            if (famous.mansard) e.roof.dispose();
            else bucket(roofMat, e.roof);
            dressLandmark(famous, flat, famousMats, bucket);
          }
          continue;
        }
        const e = extrude(flat, () => h);
        if (!e) continue;
        // a marshals' hut (Spa's map has some eighty): glazed all round to watch the track, under a roof that overhangs.
        // A house has its windows, a row to a storey
        if (house) {
          const ring = flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1] ? flat.slice(0, -2) : flat;
          const corners = Array.from({ length: ring.length / 2 }, (_, k) => groundAt(ring[2 * k], ring[2 * k + 1]));
          const base = Math.min(...corners);
          const hut = footprint < 30;
          const row = hut ? windowRow(ring, Math.max(...corners) + 1, Math.min(Math.max(...corners) + 2, base + h - 0.25), 30, 0.25) : null;
          if (row) bucket(paneMat, row);
          if (hut) {
            const eaves = grow(ring, 0.35);
            e.roof.dispose();
            const top = extrude(eaves, () => 0.16);
            bucket(houseWallMat, e.walls);
            if (top) {
              for (const g of [top.walls, top.roof]) g.translate(0, base + h - Math.min(...Array.from({ length: eaves.length / 2 }, (_, k) => groundAt(eaves[2 * k], eaves[2 * k + 1]))), 0);
              bucket(houseRoofMat, top.walls);
              bucket(houseRoofMat, top.roof);
              bucket(houseRoofMat, slab(ring, eaves, base + h - 0.02, base + h));
            }
            continue;
          }
        }
        if (blockMats && !house && kind !== "pits" && h >= 5 && footprint >= 120 && !(track.id === "imola" && h > 20)) {
          const away = trackDist(cx, cy);
          const base = Math.min(...Array.from({ length: flat.length / 2 }, (_, k) => groundAt(flat[2 * k], flat[2 * k + 1])));
          const block = { flat, base, h, pick, fine: o.detail === "full" && away < 260 };
          const put = (part: BlockPart, g: THREE.BufferGeometry) => bucket(blockMats[part], g);
          // (a big one the map says nothing about, away from the road: a hall)
          if (b.u || (footprint > 1800 && b.h === 7 && away > 60 && !o.street)) hallBlock(block, b.u === "garages", put);
          else glassBlock(block, put);
          e.walls.dispose();
          bucket(roofOf(pick), e.roof);
          for (const [dx, dy] of [[0, 0], [4.5, 2.5], [-4.5, -2.5]]) {
            if (!inside(flat, cx + dx, cy + dy)) continue;
            const vent = new THREE.BoxGeometry(1.8, 0.9, 1.1);
            vent.translate(cx + dx, base + h + 0.4, -(cy + dy));
            bucket(ventMat, vent);
          }
          continue;
        }
        const imolaTower = track.id === "imola" && h > 20 && Math.hypot(cx - cl[0][0], cy - cl[0][1]) < 350;
        if (house && footprint >= 30 && flat.length <= 48 && inside(flat, cx, cy)) {
          const base = Math.min(...Array.from({ length: flat.length / 2 }, (_, k) => groundAt(flat[2 * k], flat[2 * k + 1])));
          // the roof reaches out over the walls, and they stand on a stone foot
          const ring = flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1] ? flat.slice(0, -2) : flat;
          const eaves = grow(ring, 0.55);
          bucket(slabMat ?? fasciaMat, slab(ring, eaves, base + h - 0.3, base + h - 0.15));
          bucket(standWallMat, buildingFascia(grow(ring, 0.05), base - 1, base + 0.6));
          const roof = houseRoof(eaves, cx, cy, base + h - 0.15, pick < 0.45);
          bucket(houseRoofMat, roof.slopes);
          if (roof.gables) bucket(plasterOf(pick), roof.gables);
          const flue = new THREE.BoxGeometry(0.7, 1.5, 0.55);
          flue.translate(roof.flue.x, roof.flue.y + 0.35, roof.flue.z);
          bucket(standWallMat, flue);
          // the walls: whole windows on every side
          const wallSides = sidesOf(ring);
          e.walls.dispose();
          e.walls = fittedWalls(wallSides, base - 1, base + h, 0);
        }
        const villa = riviera && !known && h < 15 && footprint < 600 && flat.length <= 48 && inside(flat, cx, cy);
        if (villa) {
          const base = Math.min(...Array.from({ length: flat.length / 2 }, (_, k) => groundAt(flat[2 * k], flat[2 * k + 1])));
          bucket(houseRoofMat, houseRoof(flat, cx, cy, base + h, false).slopes);
        }
        if (beside) e.walls.dispose();
        else bucket(imolaTower ? imolaTowerWall! : riviera && kind !== "pits" ? rivieraWalls[style][Math.floor(pick * 997) % 4] : kind === "pits" ? pitsMat : house ? plasterOf(pick) : h >= 7 ? officeMat : wallMats[Math.floor(Math.abs(cx * 7 + cy * 13)) % wallMats.length], e.walls);
        if (!villa) bucket(roofOf(pick), e.roof);
        // beside the circuit the balconies stand out from the walls, with their rails, and there are shops at street level
        if (beside) {
          const ring = flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1] ? flat.slice(0, -2) : flat;
          const base = Math.min(...Array.from({ length: ring.length / 2 }, (_, k) => groundAt(ring[2 * k], ring[2 * k + 1])));
          // its walls, whole windows on every side, and bare plaster over the top floor
          const wallSides = sidesOf(ring);
          const wallMat = rivieraWalls[style][Math.floor(pick * 997) % 4];
          const floorsUp = Math.floor(h / FLOOR - 0.05);
          bucket(wallMat, fittedWalls(wallSides, base - 1, base + floorsUp * FLOOR, 0));
          bucket(wallMat, fittedWalls(wallSides, base + floorsUp * FLOOR, base + h, 2.4, 0, true));
          bucket(shopMat!, fittedWalls(wallSides, base, base + FLOOR - 0.12, 0, 0.05));
          bucket(slabMat!, slab(ring, grow(ring, style === 0 ? 0.42 : 0.22), base + h - 0.32, base + h - 0.04));
          if (style === 0) for (let f = 2; f <= floorsUp; f++) bucket(slabMat!, slab(ring, grow(ring, 0.09), base + f * FLOOR - 0.2, base + f * FLOOR));
          const hasBalcony = (f: number) => f >= 2 && f * FLOOR < h - 1.5 && !(style === 0 ? f % 2 : style === 1 ? (f * 7 + Math.floor(pick * 50)) % 3 : false);
          fronts.push({
            kind: FACADES[style],
            base,
            floors: floorsUp,
            balcony: hasBalcony,
            // only what can be seen from the road
            sides: wallSides.filter((s) => {
              const [x, y] = [s.a[0] + (s.tx * s.len) / 2, s.a[1] + (s.ty * s.len) / 2];
              const d = trackDist(x, y);
              return s.bays > 0 && d < 70 && trackDist(x + s.ox * 5, y + s.oy * 5) < d + 1;
            }),
          });
          bucket(slabMat!, slab(ring, grow(ring, 0.5), base + FLOOR - 0.12, base + FLOOR + 0.1));
          const deep = style === 0 ? 0.6 : 1.15;
          const edge = grow(ring, deep);
          // a classic front has them on one floor in two, a modern one here and there, a terraced one on every floor
          const watching: Spectator[] = [];
          const watch = (y: number) => {
            for (let k = 0; k < ring.length; k += 2) {
              const [ax, ay, bx, by] = [ring[k], ring[k + 1], ring[(k + 2) % ring.length], ring[(k + 3) % ring.length]];
              const len = Math.hypot(bx - ax, by - ay);
              for (let t = 0.7; t < len - 0.7; t += 0.9) {
                if (rnd() > 0.65) continue;
                // just inside the rail, on whichever side of the wall the balcony is
                const [px, py] = [ax + ((bx - ax) * t) / len, ay + ((by - ay) * t) / len];
                const s = inside(ring, px + (by - ay) / len / 5, py - (bx - ax) / len / 5) ? -1 : 1;
                const [ox, oy] = [(s * (by - ay)) / len, (-s * (bx - ax)) / len];
                const [x, z] = [px + ox * (deep - 0.28), py + oy * (deep - 0.28)];
                const d = trackDist(x, z);
                if (d > 16 && d < 55 && trackDist(x + ox * 4, z + oy * 4) < d - 1.5) watching.push({ x, y: z, h: y, face: Math.atan2(ox, -oy), pose: "stand" });
              }
            }
          };
          for (let f = 2; f * FLOOR < h - 1.5; f++) {
            if (!hasBalcony(f)) continue;
            const y = base + f * FLOOR;
            bucket(slabMat!, slab(ring, edge, y - 0.12, y + 0.08));
            bucket(style === 2 && pick < 0.5 ? parapetMat! : balconyMat!, buildingFascia(edge, y + 0.08, y + 1.08));
            if (f <= 8) watch(y + 0.08);
          }
          if (watching.length) balconies.push(watching);
        }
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
    // ---- the town round the circuit: on every plot the map leaves empty outside its fence, houses packed wall to wall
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
      // one material for the lot, each face in its own colour: twelve materials meant six hundred more draw calls
      const townMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
      const painted = (hex: string, g: THREE.BufferGeometry) => {
        const c = new THREE.Color(hex);
        const n = g.getAttribute("position").count;
        g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
        bucket(townMat, g);
      };
      const cityGroundMat = keep(new THREE.MeshStandardMaterial({ map: tex.paving, color: "#9a9a96", roughness: 0.95 }));
      // plaster in the colours of the neighbourhood, some of it still bare brick; tiles new and old, sheet metal, slabs
      const townWalls = ["#dcd6ca", "#cfc1a4", "#c09c7e", "#9c6549", "#cdd1ce", "#b5bdb0"];
      const tiles = ["#a5603f", "#8f5139", "#774433"];
      const slabs = ["#a5a49f", "#c9cac8", "#86827b"];
      let blocks = 0;
      const limit = o.detail === "full" ? 24000 : 5000;
      // from the fence outwards, so the limit is spent where the car passes
      const plots: { x: number; y: number; far: number }[] = [];
      for (let y = y0 + PLOT / 2; y < y0 + (ny - 1) * step; y += PLOT)
        for (let x = x0 + PLOT / 2; x < x0 + (nx - 1) * step; x += PLOT) if (!inside(FENCE, x, y)) plots.push({ x, y, far: trackDist(x, y) });
      plots.sort((a, b) => a.far - b.far);
      for (const { x, y, far } of plots) {
        if (blocks >= limit) break;
        await yieldIfLong();
        if (far < 60 || taken(x, y)) continue;
        const plot = polygon([x - PLOT / 2, y - PLOT / 2, x + PLOT / 2, y - PLOT / 2, x + PLOT / 2, y + PLOT / 2, x - PLOT / 2, y + PLOT / 2], 0.3, false);
        if (plot) bucket(cityGroundMat, plot);
        for (const { p, h, roof, tower } of townPlot(x, y, PLOT, crnd)) {
          const [hx, hy] = [(p[0] + p[4]) / 2, (p[1] + p[5]) / 2];
          if (taken(hx, hy) || inside(FENCE, hx, hy)) continue;
          const e = extrude(p, () => h);
          if (!e) continue;
          const base = Math.min(...[0, 2, 4, 6].map((i) => groundAt(p[i], p[i + 1])));
          painted(tower ? townWalls[4] : townWalls[Math.floor(crnd() * townWalls.length)], e.walls);
          if (roof === "tile") {
            e.roof.dispose();
            painted(tiles[Math.floor(crnd() * tiles.length)], houseRoof(p, hx, hy, base + h, false).slopes);
          } else painted(slabs[Math.floor(crnd() * slabs.length)], e.roof);
          if (o.detail === "full" && (tower || far < 260))
            for (let f = 1; f + 1.3 < h; f += 2.9) {
              const row = windowRow(p, base + f, base + f + 1.2, 3.2, tower ? 1.2 : 1.05);
              if (row) bucket(paneMat, row);
            }
          blocks++;
        }
      }
    }
    for (const [m, geos] of buckets) {
      await yieldIfLong();
      const flat: THREE.BufferGeometry[] = [];
      for (const g of geos) {
        flat.push(g.index ? g.toNonIndexed() : g);
        await yieldIfLong();
      }
      // in meshes of up to some 150,000 points: Monaco's 1.4 million in one held the page for a third of a second on its way
      // to the graphics card (see-through ones stay whole: their parts are blended in this order)
      for (let i = 0; i < flat.length; ) {
        const part: THREE.BufferGeometry[] = [];
        for (let n = 0; i < flat.length && (m.transparent || !part.length || n + flat[i].attributes.position.count < 150000); i++) {
          part.push(flat[i]);
          n += flat[i].attributes.position.count;
        }
        const merged = mergeGeometries(part);
        if (merged) mesh(merged, m, { cast: true });
        await yieldIfLong();
      }
      for (const g of geos) g.dispose();
      const own = new Set(geos);
      for (const g of flat) if (!own.has(g)) g.dispose();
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
      const bankMat = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: pale("#9a9890"), roughness: 0.95, side: THREE.DoubleSide }));
      const bankWall = keep(new THREE.MeshStandardMaterial({ map: photo.architecture.concrete, color: pale("#8f8c84"), roughness: 0.92, side: THREE.DoubleSide }));
      mesh(banking.surface, bankMat, { cast: true });
      mesh(banking.walls, bankWall, { cast: true });
      mesh(banking.rail, wallMat, { cast: true });
    }
    // the crowd, stand by stand: people in full near the camera, simpler ones further off (THREE.LOD picks), each
    // stand culled on its own; the same seed for both, so nobody changes clothes as the camera comes closer
    // (Suzuka has twice the seats of the others: there every stand is thinned out alike, on phones to what Monza draws)
    const seated = crowdStands.reduce((n, l) => n + l.length, 0);
    const share = Math.min(1, (o.detail === "full" ? 42000 : 20000) / seated);
    for (const [k, all] of crowdStands.entries()) {
      await yieldIfLong();
      const list = share < 1 ? all.filter((_, i) => Math.floor((i + 1) * share) > Math.floor(i * share)) : all;
      if (!list.length) continue;
      standSpots.push(new THREE.Vector3(list.reduce((a, p) => a + p.x, 0) / list.length, list[0].h, -list.reduce((a, p) => a + p.y, 0) / list.length));
      const c = new THREE.Vector3();
      for (const p of list) c.add(new THREE.Vector3(p.x, p.h, -p.y));
      c.divideScalar(list.length);
      const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const lod = new THREE.LOD();
      lod.position.copy(c);
      if (o.detail === "full") {
        const near = buildCrowd(list, seeded(1000 + k), "full", c, o.look?.fans, o.night);
        lod.addLevel(near.group, 0);
        disposables.push(near);
      }
      const far = buildCrowd(list, seeded(1000 + k), "lite", c, o.look?.fans, o.night);
      lod.addLevel(far.group, o.detail === "full" ? 130 : 0);
      lod.addLevel(far.distant, 300);
      disposables.push(far);
      group.add(lod);
    }
    if (fronts.length) {
      await yieldIfLong();
      const dressed = keep(dressFronts(fronts, { classic: facades[0].openings, modern: facades[1].openings, terrace: facades[2].openings }, balconyMat!));
      group.add(dressed.group);
    }
    for (const [k, list] of balconies.entries()) {
      await yieldIfLong();
      const c = list.reduce((a, p) => a.add(new THREE.Vector3(p.x, p.h, -p.y)), new THREE.Vector3()).divideScalar(list.length);
      const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const lod = new THREE.LOD();
      lod.position.copy(c);
      lod.addLevel(keep(buildSpectators(list, seeded(3000 + k), "full", c, o.look?.fans)).group, 0);
      lod.addLevel(keep(buildSpectators(list, seeded(3000 + k), "lite", c, o.look?.fans)).group, 60);
      lod.addLevel(new THREE.Group(), 260);
      group.add(lod);
    }
    {
      // ---- what the race weekend puts up beside the road, wherever there really is room for it
      await yieldIfLong();
      await yieldIfLong();
      const solid = [...osm.buildings, ...raceStands].map((b) => b.p).filter((p) => p.some((_, i) => i % 2 === 0 && trackDist(p[i], p[i + 1]) < 120));
      solid.push(...(osm.areas.water ?? []).filter((a) => extent(a) <= SEA_FROM));
      // what stands in each 20 m square, so a spot is checked against its neighbours only
      const cells = new Map<string, { solid: number[][]; trees: typeof trees }>();
      const cellOf = (a: number, b: number) => {
        const key = `${a},${b}`;
        if (!cells.has(key)) cells.set(key, { solid: [], trees: [] });
        return cells.get(key)!;
      };
      const sq = (q: number) => Math.floor(q / 20);
      for (const p of solid) {
        const xs = p.filter((_, i) => i % 2 === 0);
        const ys = p.filter((_, i) => i % 2);
        for (let a = sq(Math.min(...xs)); a <= sq(Math.max(...xs)); a++) for (let b = sq(Math.min(...ys)); b <= sq(Math.max(...ys)); b++) cellOf(a, b).solid.push(p);
      }
      for (const t of trees) if (t.d < 80) for (const a of new Set([sq(t.x - 2.5), sq(t.x + 2.5)])) for (const b of new Set([sq(t.y - 2.5), sq(t.y + 2.5)])) cellOf(a, b).trees.push(t);
      await yieldIfLong();
      const placed = taken;
      const free = (x: number, y: number) => {
        const [i, d2] = nearestIndex(x, y, 60);
        if (i < 0) return false;
        const n = (x - cl[i][0]) * sides[0].nx[i] + (y - cl[i][1]) * sides[0].ny[i] > 0 ? 0 : 1;
        const lap = i * step;
        // behind the barrier, off the pit lane and its building, clear of the tunnel's ends, at the road's own level
        if (Math.sqrt(d2) < Math.hypot(barriers[n][i][0] - cl[i][0], barriers[n][i][1] - cl[i][1]) + 0.35) return false;
        if (riviera && sides[n].sign === -1 && Math.sqrt(d2) < 40 && (lap < 115 || lap > track.lengthMeters - 300)) return false;
        if (tunnel && i > tunnel[0] - 8 && i < tunnel[1] + 8) return false;
        if (Math.abs(groundAt(x, y) - groundAt(cl[i][0], cl[i][1])) > (riviera ? 1.2 : 2.5) || (harbour && coverAt(sea, x, y) > 0.05)) return false;
        // off the pit lanes and the old oval too
        if (!riviera && osm.raceway.some((w) => w.p.some((_, k) => k % 2 === 0 && k + 3 < w.p.length && segmentDistance(x, y, w.p[k], w.p[k + 1], w.p[k + 2], w.p[k + 3]) < 9))) return false;
        if (quay && quay.inland(x, y) < 1) return false;
        if (placed.some(([px, py, r]) => Math.hypot(px - x, py - y) < r)) return false;
        const near = cells.get(`${sq(x)},${sq(y)}`);
        return !near || (!near.solid.some((p) => inside(p, x, y)) && !near.trees.some((t) => Math.hypot(t.x - x, t.y - y) < 2.5));
      };
      const road: Roadside = {
        count: N,
        at: (i, n, out) => [barriers[n][i][0] + sides[n].nx[i] * out, barriers[n][i][1] + sides[n].ny[i] * out],
        normal: (i, n) => [sides[n].nx[i], sides[n].ny[i]],
        free,
      };
      const bridgeMat = keep(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: o.wet ? 0.55 : 0.92 }));
      bridgeMat.onBeforeCompile = (sh) => castConcrete(sh, photo.architecture.concrete, o.wet);
      bridgeMat.customProgramCacheKey = () => `lapdle-cast-concrete-${o.wet}`;
      const mats: Record<Part, THREE.Material> = {
        yellow: keep(new THREE.MeshPhysicalMaterial({ color: "#e9a800", roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.25, side: THREE.DoubleSide })),
        dark: keep(new THREE.MeshStandardMaterial({ color: "#24272b", roughness: 0.6, metalness: 0.2 })),
        steel: keep(new THREE.MeshStandardMaterial({ color: "#a9aeb3", roughness: 0.4, metalness: 0.65 })),
        glass: keep(new THREE.MeshStandardMaterial({ color: "#26333b", roughness: 0.08, metalness: 0.5 })),
        tyre: keep(new THREE.MeshStandardMaterial({ color: "#17181a", roughness: 0.92 })),
        white: keep(new THREE.MeshStandardMaterial({ color: "#e6e5e0", roughness: 0.75 })),
        canvas: keep(new THREE.MeshStandardMaterial({ color: "#f1f0ec", roughness: 0.85, side: THREE.DoubleSide })),
        red: keep(new THREE.MeshStandardMaterial({ color: "#c4261d", roughness: 0.5 })),
        concrete: bridgeMat,
        banner: boardMats[0],
        mesh: fenceMat,
        bank: grassMat,
        screen: keep(new THREE.MeshBasicMaterial({ map: keep(screenPicture(cl.map((p): [number, number] => [p[0], p[1]]))), color: o.night || o.wet ? "#b8b8b8" : "#ffffff" })),
        led: keep(new THREE.MeshBasicMaterial({ map: keep(ledPicture()) })),
      };
      const put = (parts: Parts, at: THREE.Matrix4[]) => {
        if (at.length)
          for (const [part, list] of Object.entries(parts) as [Part, THREE.BufferGeometry[]][]) {
            const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
            const all = new THREE.InstancedMesh(keep(mergeGeometries(flat)), mats[part], at.length);
            at.forEach((m, k) => all.setMatrixAt(k, m));
            all.name = `furniture-${part}`;
            all.castShadow = part !== "led" && part !== "screen" && part !== "mesh";
            all.receiveShadow = true;
            group.add(all);
            for (const g of flat) g.dispose();
          }
        for (const g of Object.values(parts).flat()) g.dispose();
      };
      const way = (i: number): [number, number] => [cl[(i + 1) % N][0] - cl[i][0], cl[(i + 1) % N][1] - cl[i][1]];
      const stand = (s: Site, turnTo = 0) => siteMatrix(s, groundAt(s.x, s.y), turnTo, way(s.i));
      const outsideOf = (c: (typeof track.corners)[number]) => sides.findIndex((x) => x.sign === (c.direction === "left" ? -1 : 1)) as 0 | 1;
      const both = (n: 0 | 1): (0 | 1)[] => [n, n ? 0 : 1];
      await yieldIfLong();
      // the bridges over the track and the tower, where the map has them
      for (const [k, c] of crossings.entries()) {
        await yieldIfLong();
        const [dx, dy] = [c.b[0] - c.a[0], c.b[1] - c.a[1]];
        const span = Math.hypot(dx, dy);
        // the point of the lap it stands over
        let [i, best] = [0, Infinity];
        for (let x = 0; x <= span; x += 1) {
          const [px, py] = [c.a[0] + (dx * x) / span, c.a[1] + (dy * x) / span];
          const [k] = nearestIndex(px, py, 60);
          const d = k < 0 ? Infinity : Math.hypot(cl[k][0] - px, cl[k][1] - py);
          if (d < best) [i, best] = [k, d];
        }
        const level = groundAt(cl[i][0], cl[i][1]);
        mats.banner = boardMats[k % boardMats.length];
        const under = (x: number, z = 0) => groundAt(c.a[0] + (dx * x + dy * z) / span, c.a[1] + (dy * x - dx * z) / span) - level;
        put(footbridge(c, under, o.detail === "full" && !o.look?.desert), [new THREE.Matrix4().makeRotationY(Math.atan2(dy, dx)).setPosition(c.a[0], level, -c.a[1])]);
        placed.push([(c.a[0] + c.b[0]) / 2, (c.a[1] + c.b[1]) / 2, span / 2 + 10]);
      }
      if (tower) {
        put(spaTower(), [new THREE.Matrix4().makeRotationY(Math.atan2(tower.face[0], -tower.face[1])).setPosition(tower.x, groundAt(tower.x, tower.y) - 0.3, -tower.y)]);
        placed.push([tower.x, tower.y, 14]);
      }
      await yieldIfLong();
      // big screens across the road from the grandstands
      const screens: Site[] = [];
      const watched = riviera
        ? MONACO_STANDS.map(({ from, to, side }) => ({ mid: Math.round((from + to) / 2 / step), across: (side === "left" ? -1 : 1) as number }))
        : standSpots.flatMap((p) => {
            const [i] = nearestIndex(p.x, -p.z, 90);
            return i < 0 ? [] : [{ mid: i, across: (p.x - cl[i][0]) * sides[0].nx[i] + (-p.z - cl[i][1]) * sides[0].ny[i] > 0 ? sides[1].sign : sides[0].sign }];
          });
      await yieldIfLong();
      for (const { mid, across } of watched) {
        if (screens.some((q) => lapGap(q.i, mid) < (riviera ? 60 : 160))) continue;
        const s = freeSite(road, mid, [sides.findIndex((x) => x.sign === across) as 0 | 1], 9, 2.4, 24);
        if (s) screens.push(s), placed.push([s.x, s.y, 6]);
      }
      put(bigScreen(), screens.map((s) => stand(s, 0.45)));
      await yieldIfLong();
      // the cranes, by the corners
      const cranes: Site[] = [];
      await yieldIfLong();
      for (const c of track.corners) {
        if (cranes.some((q) => lapGap(q.i, c.apexIndex) < 70)) continue;
        // (past the corner's own advertising board)
        const s = freeSite(road, (c.apexIndex + (riviera ? 0 : Math.round(16 / step))) % N, both(outsideOf(c)), riviera ? 14.5 : 8, riviera ? 4.6 : 3.4, 30);
        if (s) cranes.push(s), placed.push([s.x, s.y, 8]);
      }
      put(riviera ? mobileCrane() : telehandler(), cranes.map((s) => stand(s)));
      await yieldIfLong();
      // a camera on scaffolding at every third corner (a permanent circuit has its own, with its marshal posts)
      let cameras = 0;
      track.corners.forEach((c, k) => {
        if (!riviera || k % 3 !== 1) return;
        const s = freeSite(road, (c.apexIndex + 8) % N, both(outsideOf(c)), 2.4, 2.4, 14);
        if (!s) return;
        cameras++;
        cameraTower(s.x, s.y, s.nx, s.ny, k, 4.5);
      });
      await yieldIfLong();
      // marshals behind the barrier before every corner, one with the flag, and the light panel on the fence
      const panels: THREE.Matrix4[] = [];
      let posts = -100;
      track.corners.forEach((c, k) => {
        if (!riviera || c.startIndex - posts < 16) return;
        posts = c.startIndex;
        const n = outsideOf(c);
        const i = (c.startIndex + N - 4) % N;
        if (tunnel && i > tunnel[0] - 4 && i < tunnel[1] + 4) return;
        // (its plot deep enough to be clear of the balconies)
        const p = freeSite(road, i, both(n), 1.6, 1.9, 12, [0.5, 1.5]);
        if (p) panels.push(stand({ ...p, x: p.x - p.nx * 0.95, y: p.y - p.ny * 0.95 }, 1.1));
        const s = freeSite(road, i, both(n), 2.2, 0.9, 12, [0.5, 1.5]);
        if (!s) return;
        const pair = new THREE.Group();
        const near = new THREE.LOD();
        near.name = "furniture-marshals";
        near.applyMatrix4(stand(s, 0.5));
        near.addLevel(pair, 0).addLevel(new THREE.Group(), 150);
        [-0.55, 0.55].forEach((dx, m) => {
          const who = buildMarshal(marshalMats, keep, m ? flagUniforms : null, k);
          who.position.set(dx, 0.25, 0);
          pair.add(who);
        });
        const step = new THREE.Mesh(keep(new THREE.BoxGeometry(2, 0.25, 0.8)), mats.steel);
        step.position.y = 0.125;
        pair.add(step);
        group.add(near);
      });
      put(lightPanel(), panels);
      await yieldIfLong();
      // the squares: marquees in rows, and people about
      const tents: THREE.Matrix4[] = [];
      const strollers: Spectator[] = [];
      const crnd = (x: number, y: number) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
      const seen = new Set<string>();
      for (let i = 0; riviera && i < N; i += 3) {
        await yieldIfLong();
        for (const n of [0, 1] as const)
          for (const out of [9, 16, 23, 30]) {
            const [x, y] = road.at(i, n, out);
            const key = `${Math.round(x / 7)},${Math.round(y / 7)}`;
            if (seen.has(key)) continue;
            seen.add(key);
            const [nx, ny] = road.normal(i, n);
            const open = (r: number) => [[0, 0], [r, r], [-r, r], [r, -r], [-r, -r], [r, 0], [-r, 0], [0, r], [0, -r]].every(([u, w]) => free(x + ny * u + nx * w, y - nx * u + ny * w) && coverAt(lawn, x + ny * u, y - nx * u) < 0.2);
            if (crnd(Math.floor(x / 40), Math.floor(y / 40)) < 0.45 && tents.length < 60 && open(3.2)) {
              const h = groundAt(x, y);
              if ([[3, 3], [-3, 3], [3, -3], [-3, -3]].every(([u, w]) => Math.abs(groundAt(x + u, y + w) - h) < 0.35)) {
                tents.push(stand({ i, side: n, x, y, nx, ny }));
                placed.push([x, y, 3.4]);
              }
            } else if (o.detail === "full" && open(0.6))
              for (let k = 0; k < 2; k++) {
                const [a, b] = [x + (crnd(x + k, y) - 0.5) * 5, y + (crnd(x, y + k) - 0.5) * 5];
                if (free(a, b)) strollers.push({ x: a, y: b, h: groundAt(a, b), face: Math.atan2(-nx, ny) + (crnd(a, b) - 0.5) * 3, pose: "stand" });
              }
          }
      }
      put(marquee(), tents);
      const groups = new Map<number, Spectator[]>();
      for (const p of strollers) {
        const cell = Math.floor(p.x / 60) * 10007 + Math.floor(p.y / 60);
        groups.set(cell, [...(groups.get(cell) ?? []), p]);
      }
      for (const [k, list] of [...groups.values()].entries()) {
        await yieldIfLong();
        const c = list.reduce((a, p) => a.add(new THREE.Vector3(p.x, p.h, -p.y)), new THREE.Vector3()).divideScalar(list.length);
        const seeded = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
        const lod = new THREE.LOD();
        lod.name = "furniture-people";
        lod.position.copy(c);
        lod.addLevel(keep(buildSpectators(list, seeded(5000 + k), "full", c, o.look?.fans)).group, 0);
        lod.addLevel(keep(buildSpectators(list, seeded(5000 + k), "lite", c, o.look?.fans)).group, 60);
        lod.addLevel(new THREE.Group(), 260);
        group.add(lod);
      }
      group.userData.furniture = {  screens: screens.map((s) => Math.round(s.i * step)), cranes: cranes.map((s) => Math.round(s.i * step)), cameras, panels: panels.length, tents: tents.length, strollers: strollers.length };
    }
  }

  if (osm && !riviera) {
    // ---- the spectators' cars in the car parks, and the teams' trucks behind the pits
    await yieldIfLong();
    const boxes = [...osm.buildings.map((b) => b.p), ...(osm.areas.water ?? [])].map((p) => {
      const [xs, ys] = [p.filter((_, i) => i % 2 === 0), p.filter((_, i) => i % 2)];
      return { p, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    });
    const wooded = new Set(trees.map((t) => `${Math.round(t.x / 4)},${Math.round(t.y / 4)}`));
    const clear = (x: number, y: number) =>
      trackDist(x, y) > halfWidth + 26 && !wooded.has(`${Math.round(x / 4)},${Math.round(y / 4)}`) && !boxes.some((b) => x > b.x0 - 1 && x < b.x1 + 1 && y > b.y0 - 1 && y < b.y1 + 1 && inside(b.p, x, y)) &&
      !osm.raceway.some((w) => w.p.some((_, k) => k % 2 === 0 && k + 3 < w.p.length && segmentDistance(x, y, w.p[k], w.p[k + 1], w.p[k + 2], w.p[k + 3]) < 8));
    const filled = (x: number, y: number) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
    // the paddock: beside the start straight on the pit lane's side, in the row with the most room
    const lane = osm.raceway.filter((r) => r.pit).flatMap((r) => r.p.flatMap((_, k) => (k % 2 ? [] : [[r.p[k], r.p[k + 1]]]))).sort((a, b) => Math.hypot(a[0] - cl[0][0], a[1] - cl[0][1]) - Math.hypot(b[0] - cl[0][0], b[1] - cl[0][1]))[0];
    let trucks: [number, number, number][] = [];
    if (lane) {
      const sd = sides[(lane[0] - cl[0][0]) * sides[0].nx[0] + (lane[1] - cl[0][1]) * sides[0].ny[0] > 0 ? 0 : 1];
      const [nx, ny] = [sd.nx[0], sd.ny[0]];
      for (let out = 40; out <= 110; out += 3) {
        const row: typeof trucks = [];
        for (let s = -170; s <= 170; s += 3.7) {
          const [x, y] = [cl[0][0] + nx * out + ny * s, cl[0][1] + ny * out - nx * s];
          if ([-9, -4.5, 0, 4.5, 9].every((e) => clear(x + nx * e, y + ny * e)) && Math.abs(groundAt(x + nx * 8, y + ny * 8) - groundAt(x - nx * 8, y - ny * 8)) < 1) row.push([x, y, Math.atan2(ny, nx)]);
        }
        if (row.length > trucks.length) trucks = row;
      }
      // (two or three on their own have only found a gap in the infield)
      trucks.length = trucks.length < 8 ? 0 : Math.min(trucks.length, o.detail === "full" ? 36 : 14);
    }
    const bays = (osm.areas.parking ?? []).flatMap((a) => parkingBays(a, inside)).map((b) => ({ b, d: trackDist(b[0], b[1]) })).filter(({ b, d }) => d < 420 && filled(b[0], b[1]) < 0.78).sort((a, b) => a.d - b.d);
    const cars: [number, number, number][] = [];
    const most = o.detail === "full" ? 1500 : 260;
    for (const { b } of bays) {
      if (cars.length === most) break;
      if (!trucks.some(([x, y]) => Math.hypot(x - b[0], y - b[1]) < 12) && clear(b[0], b[1])) cars.push(b);
    }
    group.add(keep(buildVehicles(cars, trucks, !real ? groundAt : o.detail === "full" ? meshAt : (x, y) => groundAt(x, y) - 0.12, keep(vehiclePaint()), o.detail === "full")).group);
    group.userData.vehicles = { cars: cars.length, trucks: trucks.length };
  }

  await yieldToPage();
  mark("trees-start");
  // ---- trees: impostors of real scanned trees (game3d/treeImpostors.ts), the nearest to the track first, up to what
  // the device draws easily
  // (a phone draws a sixth of the real ones: all along the barriers, thinner and thinner up the hills)
  const rank = new Map(o.canopy && o.detail === "lite" ? trees.map((t) => [t, t.d * (0.3 + 1.6 * ((t.tint * 31.7) % 1))]) : []);
  trees.sort((a, b) => (rank.get(a) ?? a.d) - (rank.get(b) ?? b.d));
  trees.length = Math.min(trees.length, o.maxTrees ?? (o.detail === "full" ? (o.look?.forest ? 60000 : 30000) : 6000));
  const crowns: { x: number; z: number; r: number; top: number }[] = [];
  if (flora === "desert" && trees.length) {
    const grove = trees.splice(0).map((t) => ({ ...toWorld(t.x, t.y, -0.15), height: 6 + t.tint * 4, tint: (t.tint * 7.31) % 1, far: t.d > 90 }));
    for (const t of grove) crowns.push({ x: t.x, z: t.z, r: 3.2, top: t.y + t.height + 1.5 });
    const palms = buildPalms(grove, o.detail, o.detail === "full");
    group.add(palms.group);
    disposables.push(palms);
  }
  let closeUp: ReturnType<typeof buildNearTrees> | undefined;
  if (o.treeAtlases) {
    const list: TreeInstance[] = trees.map((t) => {
      const conifer = t.s === "conifer";
      const kind = treeKind(track.id, conifer, (t.tint * 13.7) % 1);
      const height = t.real ? t.h : o.look?.dunes ? (kind === "olive" ? 1.4 + t.tint * 2.4 : 5 + t.tint * 4) : t.low ? 5 + t.tint * 4 : kind === "olive" ? 5 + t.tint * 3 : kind === "cypress" ? 10 + t.tint * 8 : conifer ? 17 + t.tint * 12 : 11 + t.tint * 9;
      const p = toWorld(t.x, t.y, -0.15);
      return { kind, x: p.x, y: p.y, z: p.z, height, tint: (t.tint * 7.31) % 1 };
    });
    for (const t of list) crowns.push({ x: t.x, z: t.z, r: treeWidth(t), top: t.y + t.height });
    const forest = buildTreeImpostors(list, o.treeAtlases, o.look?.trees, o.sun, o.detail === "full");
    group.add(forest.group);
    disposables.push(forest);
    if (o.nearTrees) {
      closeUp = buildNearTrees(list, o.nearTrees, forest.hide, treeScale, o.look?.trees ?? [1, 1, 1], o.sun);
      group.add(closeUp.group);
      disposables.push(closeUp);
    }
  }

  // ---- a tunnel over the road (Monaco's under the Fairmont, its ends from the OSM tunnel way of Boulevard Louis II):
  // tiled walls just behind the barriers, a low ceiling with two rows of lamps, and a deck on top whose shadow darkens
  // the road inside
  if (tunnel) {
    const [i0, i1] = tunnel;
    const H = 6.2;
    // the walls in white glazed tiles, the ceiling bare concrete with cross beams, lamps a scanned fluorescent fitting
    // (all CC0 from Poly Haven: Long White Tiles, Mounted Fluorescent Lights)
    const tiled = async (url: string, colour: boolean) => {
      const t = keep(await (early.get(url) ?? loadPicture(url)));
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(1 / 2, 1 / 2);
      if (colour) t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      return t;
    };
    const [tc, tn, tr] = await Promise.all([tiled(tilesColour, true), tiled(tilesNormal, false), tiled(tilesRough, false)]);
    const tileMat = keep(new THREE.MeshStandardMaterial({ map: tc, normalMap: tn, roughnessMap: tr, color: "#eeeeea", side: THREE.DoubleSide }));
    const ceilMat = keep(new THREE.MeshStandardMaterial({ map: tex.concrete, color: "#6e6b65", roughness: 0.95, side: THREE.DoubleSide }));
    const range = Array.from({ length: i1 - i0 + 1 }, (_, k) => i0 + k);
    // each side's wall: 0.8 m behind its barrier
    const edge = sides.map((sd, n) => range.map((i): [number, number] => at(sd, i, Math.hypot(barriers[n][i][0] - sd.px[i], barriers[n][i][1] - sd.py[i]) + 0.8)));
    for (const line of edge) mesh(wall(line, 0, H + 1.6, true), tileMat, { cast: true });
    mesh(strip(range.map((_, k) => st(edge[0][k][0], edge[0][k][1], edge[1][k][0], edge[1][k][1], H, H, sAt(range[k])))), ceilMat, { cast: true });
    mesh(strip(range.map((_, k) => st(edge[0][k][0], edge[0][k][1], edge[1][k][0], edge[1][k][1], H + 1.6, H + 1.6, sAt(range[k])))), wallMat, { cast: true });
    // the portals: the face above each opening
    for (const k of [0, range.length - 1]) mesh(wall([edge[0][k], edge[1][k]], H, H + 1.6, true), wallMat, { cast: true });
    // over its mouth, the Fairmont
    if (riviera) {
      const [land, sea] = sides[0].sign === -1 ? [edge[0], edge[1]] : [edge[1], edge[0]];
      const wide = (i: number) => Math.hypot(land[i - i0][0] - sea[i - i0][0], land[i - i0][1] - sea[i - i0][1]);
      fairmont(
        {
          from: i0,
          to: i0 + 66,
          // (the sail stands before the tunnel begins)
          at: (i, out) => {
            const k = Math.max(0, i - i0);
            const w = wide(i0 + k);
            const [x, y] = [land[k][0] + ((land[k][0] - sea[k][0]) / w) * out, land[k][1] + ((land[k][1] - sea[k][1]) / w) * out];
            return i >= i0 ? [x, y] : [x + cl[i][0] - cl[i0][0], y + cl[i][1] - cl[i0][1]];
          },
          sea: (i) => -wide(i),
          level: (i) => groundAt(cl[i][0], cl[i][1]),
          foot: groundAt,
          roof: H + 1.6,
        },
        front,
      );
    }
    // along the lap every 4 m: a lamp 2.4 m in from each wall; every 8 m a beam across the ceiling
    const lampAt: { x: number; y: number; turn: number }[] = [];
    const beams: THREE.BufferGeometry[] = [];
    let acc = 4;
    let nth = 0;
    for (let k = 1; k < range.length; k++) {
      const dx = cl[range[k]][0] - cl[range[k - 1]][0];
      const dy = cl[range[k]][1] - cl[range[k - 1]][1];
      acc += Math.hypot(dx, dy);
      if (acc < 4) continue;
      acc = 0;
      const [ax, ay] = edge[0][k];
      const [bx, by] = edge[1][k];
      const w = Math.hypot(bx - ax, by - ay) || 1;
      for (const [ex, ey, ox, oy] of [[ax, ay, bx, by], [bx, by, ax, ay]]) {
        lampAt.push({ x: ex + ((ox - ex) / w) * 2.4, y: ey + ((oy - ey) / w) * 2.4, turn: Math.atan2(dy, dx) });
      }
      if (nth++ % 2) continue;
      const b = new THREE.BoxGeometry(w, 0.55, 0.45);
      b.rotateY(Math.atan2(by - ay, bx - ax));
      const mx = (ax + bx) / 2;
      const my = (ay + by) / 2;
      b.translate(mx, groundAt(mx, my) + H - 0.27, -my);
      beams.push(b);
    }
    if (beams.length) {
      mesh(mergeGeometries(beams), ceilMat, { cast: true });
      for (const b of beams) b.dispose();
    }
    try {
      const asset = await new GLTFLoader().loadAsync(fluorescentUrl);
      const parts: THREE.Mesh[] = [];
      asset.scene.updateMatrixWorld(true);
      asset.scene.traverse((node) => {
        if (node instanceof THREE.Mesh) parts.push(node);
      });
      const scale = new THREE.Vector3(2.2, 3, 3);
      const spots = lampAt.map((l) => new THREE.Matrix4().compose(new THREE.Vector3(l.x, groundAt(l.x, l.y) + H - 0.55, -l.y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), l.turn), scale));
      const lit = keep(new THREE.MeshBasicMaterial({ color: "#fff1d2" }));
      const tube = new THREE.Box3();
      for (const part of parts) {
        const mat = keep(part.material as THREE.MeshStandardMaterial);
        for (const t of [mat.map, mat.normalMap, mat.roughnessMap, mat.emissiveMap]) if (t && !disposables.includes(t)) keep(t);
        // the tube glass: its emission map is in the file, its strength isn't
        if (mat.emissiveMap) {
          mat.emissive.set("#fff1d2");
          mat.emissiveIntensity = 5;
          tube.setFromObject(part);
        }
        keep(part.geometry);
      }
      // the whole fitting close by, a plain lit bar down the tunnel, nothing from the far side of town: all 150 of them,
      // screws and all, were drawn from the start line too, through the buildings
      const far = keep(new THREE.BoxGeometry(...tube.getSize(new THREE.Vector3()).toArray()).translate(...tube.getCenter(new THREE.Vector3()).toArray()));
      for (let k = 0; k < spots.length; k += 20) {
        const some = spots.slice(k, k + 20);
        const mid = some.reduce((a, m) => a.add(new THREE.Vector3().setFromMatrixPosition(m)), new THREE.Vector3()).divideScalar(some.length);
        const row = (g: THREE.BufferGeometry, m: THREE.Material, own?: THREE.Matrix4) => {
          const lamps = new THREE.InstancedMesh(g, m, some.length);
          some.forEach((at, n) => lamps.setMatrixAt(n, new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z).multiply(at).multiply(own ?? new THREE.Matrix4())));
          return lamps;
        };
        const near = new THREE.Group();
        for (const part of parts) near.add(row(part.geometry, part.material as THREE.Material, part.matrixWorld));
        const lod = new THREE.LOD();
        lod.position.copy(mid);
        lod.addLevel(near, 0).addLevel(row(far, lit), o.detail === "full" ? 110 : 55).addLevel(new THREE.Group(), 500);
        group.add(lod);
      }
    } catch {
      // no fittings: the tunnel is lit all the same
    }
  }

  if (fronts3d.size) {
    const std = (p: THREE.MeshStandardMaterialParameters) => keep(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, ...p }));
    const make: Record<WaterfrontPart, () => THREE.Material> = {
      plaster: () => std({ map: keep(panels()), color: "#ecd6bd" }),
      rooms: () => std({ map: keep(facadeTextures("terrace").map), color: "#ecd9c3" }),
      white: () => std({ color: "#eceae4", roughness: 0.7 }),
      glass: () => std({ color: "#33454f", roughness: 0.08, metalness: 0.55, envMapIntensity: 1.2 }),
      stone: () => std({ map: keep(stripedStone()) }),
      dark: () => std({ color: "#1d2226", roughness: 0.2, metalness: 0.4 }),
      teal: () => std({ color: "#6f9c9e", roughness: 0.1, metalness: 0.5 }),
      awning: () => std({ color: "#5a3a2c" }),
      rail: () => std({ color: "#b9c6cb", roughness: 0.1, metalness: 0.4, transparent: true, opacity: 0.45, depthWrite: false }),
      roof: () => std({ map: tex.concrete, color: "#a8a49a", roughness: 0.95 }),
      water: () => std({ color: "#3f9fc0", roughness: 0.08 }),
    };
    for (const [part, list] of fronts3d) {
      mesh(mergeGeometries(list), make[part](), { cast: part !== "rail" });
      for (const g of list) g.dispose();
    }
  }

  // ---- Monaco's harbour full of yachts: moored stern-to along the quays and the pontoons (the Mediterranean way), the
  // biggest along the circuit, as on a race weekend
  if (harbour && osm) {
    const boats: THREE.Matrix4[] = [];
    const taken = new Set<string>();
    const free = (x: number, y: number) => !taken.has(`${Math.round(x / 4)},${Math.round(y / 4)}`);
    const wet = (x: number, y: number) => coverAt(sea, x, y) > 0.95 && !standSpots.some((p) => Math.hypot(p.x - x, p.z + y) < 14);
    for (const ring of [...(osm.areas.pier ?? []), ...(osm.areas.water ?? []).filter((a) => extent(a) > 300 && extent(a) < 1500)]) {
      const n = ring.length / 2;
      for (let a = 0; a < n; a++) {
        const ax = ring[2 * a], ay = ring[2 * a + 1];
        const bx = ring[(2 * a + 2) % ring.length], by = ring[(2 * a + 3) % ring.length];
        const len = Math.hypot(bx - ax, by - ay);
        // (Yas Marina's berths are half empty, and the breakwaters out in its channel, east of 430 m, have none)
        if (len < 8 || (!riviera && ax > 430)) continue;
        // the side of the edge the water is on: either way round, whichever is wet
        let nx = -(by - ay) / len;
        let ny = (bx - ax) / len;
        if (!wet(ax + (bx - ax) / 2 + nx * 12, ay + (by - ay) / 2 + ny * 12)) [nx, ny] = [-nx, -ny];
        for (let d = 3; d < len - 3; ) {
          const x = ax + ((bx - ax) * d) / len + nx * 1.5;
          const y = ay + ((by - ay) * d) / len + ny * 1.5;
          const near = trackDist(x, y) < 120;
          const L = (near ? 18 : 10) + rnd() * (near ? 22 : 14);
          // the hull's footprint on a 4 m grid: along its length, and its beam either side
          const cells: [number, number][] = [];
          for (let k = 0; k <= 8; k++)
            for (const w of [-0.1, 0, 0.1]) cells.push([x + nx * L * k * 0.125 - ny * L * w, y + ny * L * k * 0.125 + nx * L * w]);
          if (wet(x + nx * L * 0.5, y + ny * L * 0.5) && wet(x + nx * L, y + ny * L) && cells.every(([cx, cy]) => free(cx, cy))) {
            for (const [cx, cy] of cells) taken.add(`${Math.round(cx / 4)},${Math.round(cy / 4)}`);
            boats.push(new THREE.Matrix4().compose(new THREE.Vector3(x, seaLevel, -y), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(ny, nx)), new THREE.Vector3(L, L, L)));
          }
          d += L * 0.2 + (riviera ? 2.5 : 4 + rnd() * 14);
        }
      }
    }
    const hullMat = keep(new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.22, side: THREE.DoubleSide }));
    const upperMat = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4 }));
    const glassMat = keep(new THREE.MeshStandardMaterial({ color: "#121a20", roughness: 0.08, metalness: 0.5 }));
    // the longer, the more decks; most hulls white, some navy, grey or black
    const HULLS = ["#f4f4f0", "#f4f4f0", "#f4f4f0", "#eceae2", "#f4f4f0", "#1c2c44", "#f4f4f0", "#8d979f", "#f4f4f0", "#23272c"].map((c) => new THREE.Color(c));
    const size = new THREE.Vector3();
    for (const [decks, from, to] of [[1, 0, 16], [2, 16, 27], [3, 27, 99]] as const) {
      const fleet = boats.map((m, i) => ({ m, i, L: size.setFromMatrixScale(m).x })).filter((b) => b.L >= from && b.L < to);
      if (!fleet.length) continue;
      const parts = yacht(decks);
      for (const [g, m] of [[parts.hull, hullMat], [parts.upper, upperMat], [parts.glass, glassMat]] as const) {
        const mesh = new THREE.InstancedMesh(keep(g), m, fleet.length);
        fleet.forEach((b, k) => {
          mesh.setMatrixAt(k, b.m);
          if (m === hullMat) mesh.setColorAt(k, HULLS[b.i % HULLS.length]);
        });
        mesh.castShadow = true;
        group.add(mesh);
      }
    }
  }

  // ---- the line with its heights, for placing the car
  const line = { x: cl.map((p) => p[0]), y: cl.map((p) => p[1]), h: Array.from(profile, (h) => h + 0.03), s: cl.map((_, i) => sAt(i)) };

  for (const c of group.children) {
    if (c instanceof THREE.LOD) for (const l of c.levels) joinStill(l.object, keep);
    else if (c instanceof THREE.Group && c !== boards) joinStill(c, keep);
  }
  joinStill(group, keep, false);
  cutIntoSections(group, keep);
  // the shadows are drawn in this order with one material, set up anew whenever the kind of mesh changes: like with like
  const kind = (m: THREE.Object3D) => (m instanceof THREE.Mesh ? (m instanceof THREE.InstancedMesh ? (m.instanceColor ? 5 : 3) : 1) + ((Array.isArray(m.material) ? m.material[0] : m.material).side === THREE.DoubleSide ? 1 : 0) : 0);
  group.children.sort((a, b) => kind(a) - kind(b));
  // nothing here moves (flags wave in their shader): no need to work out where a thousand parts are every frame
  group.updateMatrixWorld(true);
  group.traverse((m) => void (m.matrixAutoUpdate = false));
  mark("done");
  return {
    group,
    barriers,
    /** per centre-line point: 1 under a tunnel's roof */
    tunnel: Float32Array.from(cl, (_, i) => (tunnel && i > tunnel[0] + 2 && i < tunnel[1] - 1 ? 1 : 0)),
    stands: standSpots,
    trees: crowns,
    update(t: number, camera?: THREE.PerspectiveCamera) {
      flagUniforms.uTime.value = t;
      if (camera) closeUp?.update(t, camera);
    },
    line,
    dispose() {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Concrete cast in place, by the thing's own metres: the photo's grain, the joints between the formwork's panels, dark
 * streaks where rain runs down from the edges, and splashed dirt at the foot.
 */
function castConcrete(sh: THREE.WebGLProgramParametersWithUniforms, photo: THREE.Texture, wet: boolean) {
  sh.uniforms.uStone = { value: photo };
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vCastP;\nvarying vec3 vCastN;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvCastP = position;\nvCastN = normal;");
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", `#include <common>
varying vec3 vCastP;
varying vec3 vCastN;
uniform sampler2D uStone;
float castNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); vec4 h = fract(sin(vec4(dot(i, vec2(127.1, 311.7)), dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7)), dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7)), dot(i + 1.0, vec2(127.1, 311.7)))) * 43758.5453); return mix(mix(h.x, h.y, f.x), mix(h.z, h.w, f.x), f.y); }`)
    .replace("#include <color_fragment>", `#include <color_fragment>
{
  vec3 n = abs(vCastN);
  bool level = n.y > 0.7;
  vec2 uv = level ? vCastP.xz : vec2(n.x > n.z ? vCastP.z : vCastP.x, vCastP.y);
  vec2 fw = fwidth(uv) + 1e-4;
  float tone = dot(texture2D(uStone, uv / 3.0).rgb, vec3(0.333)) * 0.65 + dot(texture2D(uStone, uv / 11.0).rgb, vec3(0.333)) * 0.35;
  vec2 cell = uv / vec2(2.4, 1.25);
  vec2 d = (0.5 - abs(fract(cell) - 0.5)) * vec2(2.4, 1.25);
  vec2 joint = (1.0 - smoothstep(vec2(0.006), vec2(0.016) + fw, d)) * clamp(0.06 / fw, 0.0, 1.0);
  float panel = fract(sin(dot(floor(cell), vec2(12.9898, 78.233))) * 43758.5453);
  float streak = level ? 0.0 : smoothstep(0.52, 0.85, castNoise(vec2(uv.x * 4.5, uv.y * 0.22))) * (0.6 + 0.4 * castNoise(uv * vec2(9.0, 0.5)));
  float foot = (1.0 - smoothstep(0.1, 1.6, vCastP.y + castNoise(uv * 1.3) * 0.7)) * (level ? 0.0 : 1.0);
  vec3 face = vec3(0.47, 0.455, 0.42) * (0.45 + 1.15 * tone) * (0.92 + 0.14 * panel) * (1.0 - 0.35 * max(joint.x, joint.y));
  face *= 1.0 - 0.26 * streak;
  face = mix(face, vec3(0.2, 0.185, 0.15), foot * 0.5);
  diffuseColor.rgb *= face * ${wet ? "0.62" : "1.0"};
}`);
}

/**
 * Monaco is built in terraces: wherever the ground is too steep to stand on it is a wall of stone blocks, laid in
 * courses half a metre high, the weathering from a photographed wall.
 */
function masonry(sh: THREE.WebGLProgramParametersWithUniforms, photo: THREE.Texture, wet: boolean) {
  sh.uniforms.uStone = { value: photo };
  sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nattribute float trackDist;\nvarying float vFromRoad;\nvarying vec3 vStoneP;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvFromRoad = trackDist;\nvStoneP = (modelMatrix * vec4(position, 1.0)).xyz;");
  sh.fragmentShader = sh.fragmentShader
    .replace("#include <common>", `#include <common>
varying vec3 vStoneP;
varying float vFromRoad;
uniform sampler2D uStone;`)
    .replace("#include <color_fragment>", `#include <color_fragment>
{
  vec3 n = abs(normalize(cross(dFdx(vStoneP), dFdy(vStoneP))));
  vec2 uv = vec2(n.x > n.z ? vStoneP.z : vStoneP.x, vStoneP.y);
  vec2 fw = fwidth(uv) + 1e-4;
  vec3 tone = texture2D(uStone, uv / 5.0).rgb;
  float steep = 1.0 - smoothstep(0.62, 0.7, n.y);
  float row = floor(uv.y / 0.5);
  vec2 cell = vec2(uv.x / 1.15 + 0.5 * mod(row, 2.0), uv.y / 0.5);
  float hash = fract(sin(dot(vec2(floor(cell.x), row), vec2(12.9898, 78.233))) * 43758.5453);
  // the joints: a couple of centimetres wide, a pixel at least, fading out where they'd be finer than that
  vec2 d = (0.5 - abs(fract(cell) - 0.5)) * vec2(1.15, 0.5);
  vec2 joint = (1.0 - smoothstep(vec2(0.004), vec2(0.012) + fw, d)) * clamp(0.05 / fw, 0.0, 1.0);
  vec3 stone = vec3(0.74, 0.67, 0.55) * (0.15 + 1.25 * tone) * (0.76 + 0.4 * hash) * (1.0 - 0.4 * max(joint.x, joint.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, stone * ${wet ? "0.7" : "1.0"}, steep);
  // the squares, away from the road: granite slabs in courses, framed every few metres by a darker band
  float square = smoothstep(12.0, 14.0, vFromRoad) * smoothstep(0.93, 0.98, n.y);
  vec2 g = vStoneP.xz;
  vec2 gw = fwidth(g) + 1e-4;
  float course = floor(g.y / 0.6);
  vec2 slab = vec2(g.x / 0.9 + 0.5 * mod(course, 2.0), g.y / 0.6);
  float tone2 = fract(sin(dot(vec2(floor(slab.x), course), vec2(39.346, 11.135))) * 43758.5453);
  vec2 e = (0.5 - abs(fract(slab) - 0.5)) * vec2(0.9, 0.6);
  vec2 gap = (1.0 - smoothstep(vec2(0.003), vec2(0.01) + gw, e)) * clamp(0.04 / gw, 0.0, 1.0);
  vec2 frame = abs(fract(g / 7.2) - 0.5) * 7.2;
  float band = 1.0 - smoothstep(0.42, 0.45 + max(gw.x, gw.y), 3.6 - max(frame.x, frame.y));
  vec3 paving = diffuseColor.rgb * mix(vec3(1.04, 0.98, 0.9), vec3(0.6, 0.56, 0.54), band) * (0.86 + 0.28 * mix(tone2, 0.5, clamp(max(gw.x, gw.y) * 2.0, 0.0, 1.0))) * (1.0 - 0.45 * max(gap.x, gap.y));
  diffuseColor.rgb = mix(diffuseColor.rgb, paving, square);
}`);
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
  // the gable ends have theirs too, one more under the roof; a stone foot all round and a chimney
  const stone = keep(new THREE.MeshStandardMaterial({ color: "#8f887c", roughness: 0.95 }));
  for (const sx of [-1, 1]) {
    for (const fy of [1.6, 4.4]) for (const k of [-2.6, 0, 2.6]) box(0.08, 1.4, 1.1, dark, sx * (W / 2 + 0.03), fy, k);
    box(0.08, 1.2, 1, dark, sx * (W / 2 + 0.05), H + 1.7, 0);
  }
  box(W + 0.12, 1.6, D + 0.12, stone, 0, -0.1, 0);
  box(1.1, 2.6, 0.8, stone, W / 4, H + R - 0.2, 0.6);
  for (const k of [-3.5, 3.5]) {
    box(2.2, 2.0, 2.4, white, k, H + 1.6, -D / 2 + 2.2);
    box(1.0, 1.1, 0.08, dark, k, H + 1.6, -D / 2 + 0.98);
  }
  g.position.set(x, base, -y);
  // the long side (local x) along the track, the dormer side (-z) towards it
  g.rotation.y = a;
  return g;
}

/** Panes along each side of a building, one to every `pitch` metres (at least one), `gap` of wall between them. */
export function windowRow(ring: number[], y0: number, y1: number, pitch: number, gap: number): THREE.BufferGeometry | null {
  const inner = grow(ring, 0.04);
  const pos: number[] = [];
  for (let i = 0; i < inner.length; i += 2) {
    const [ax, ay, bx, by] = [inner[i], inner[i + 1], inner[(i + 2) % inner.length], inner[(i + 3) % inner.length]];
    const len = Math.hypot(bx - ax, by - ay);
    const n = Math.max(1, Math.floor(len / pitch));
    if (len / n < gap * 2 + 0.4) continue;
    for (let k = 0; k < n; k++) {
      const [p, q] = [(k + gap / (len / n)) / n, (k + 1 - gap / (len / n)) / n];
      const [px, py, qx, qy] = [ax + (bx - ax) * p, ay + (by - ay) * p, ax + (bx - ax) * q, ay + (by - ay) * q];
      pos.push(px, y0, -py, qx, y0, -qy, qx, y1, -qy, px, y0, -py, qx, y1, -qy, px, y1, -py);
    }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.computeVertexNormals();
  return g;
}

/**
 * A house's roof over its eaves: on a plain four-cornered house a ridge along it, hipped at the ends or running through
 * to its gables (whose walls come with it); a peak on any other footprint. `flue`: where a chimney stands (three's coordinates).
 */
export function houseRoof(eaves: number[], cx: number, cy: number, top: number, gabled: boolean): { slopes: THREE.BufferGeometry; gables: THREE.BufferGeometry | null; flue: THREE.Vector3 } {
  const n = eaves.length / 2;
  const at = (i: number): [number, number] => [eaves[2 * (i % n)], eaves[2 * (i % n) + 1]];
  type P = [number, number, number];
  const pos: number[] = [];
  const uv: number[] = [];
  const ends: number[] = [];
  /** a slope from the eave a-b up to its highest points, its tiles laid along the eave */
  const slope = (a: [number, number], b: [number, number], up: P[]) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [tx, ty] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const put = ([x, y, z]: P) => {
      const [dx, dy] = [x - a[0], y - a[1]];
      pos.push(x, z, -y);
      uv.push(dx * tx + dy * ty, Math.hypot(dx * ty - dy * tx, z - top));
    };
    const ring: P[] = [[...a, top], [...b, top], ...up];
    for (let k = 1; k + 1 < ring.length; k++) for (const q of [0, k, k + 1]) put(ring[q]);
  };
  let flue: P;
  if (n === 4) {
    const side = (i: number) => Math.hypot(at(i + 1)[0] - at(i)[0], at(i + 1)[1] - at(i)[1]);
    const s = side(0) + side(2) >= side(1) + side(3) ? 0 : 1; // the long sides: s and s + 2
    const across = (side(s + 1) + side(s + 3)) / 2;
    const long = (side(s) + side(s + 2)) / 2;
    const rise = Math.min(4.5, across * 0.24);
    const mid = (i: number): [number, number] => [(at(i)[0] + at(i + 1)[0]) / 2, (at(i)[1] + at(i + 1)[1]) / 2];
    const [m0, m1] = [mid(s + 3), mid(s + 1)];
    const inset = gabled ? 0 : Math.min(0.5, (across * 0.5) / long);
    const ridge = (t: number): P => [m0[0] + (m1[0] - m0[0]) * t, m0[1] + (m1[1] - m0[1]) * t, top + rise];
    const [r0, r1] = [ridge(inset), ridge(1 - inset)];
    slope(at(s), at(s + 1), [r1, r0]);
    slope(at(s + 2), at(s + 3), [r0, r1]);
    if (!gabled) {
      slope(at(s + 1), at(s + 2), [r1]);
      slope(at(s + 3), at(s), [r0]);
    } else {
      // the gable walls, in line with the house's own (the eaves stand out 0.55 m)
      const back = 0.55 / long;
      for (const [i, t] of [[s + 1, 1 - back], [s + 3, back]] as const) {
        const [p, q] = [at(i), at(i + 1)];
        const [ox, oy] = [ridge(t)[0] - mid(i)[0], ridge(t)[1] - mid(i)[1]];
        for (const [x, y, z] of [[p[0] + ox, p[1] + oy, top], [q[0] + ox, q[1] + oy, top], ridge(t)] as P[]) ends.push(x, z - 0.06, -y);
      }
    }
    flue = ridge(0.3);
  } else {
    const xs = eaves.filter((_, i) => i % 2 === 0);
    const ys = eaves.filter((_, i) => i % 2 === 1);
    const peak: P = [cx, cy, top + Math.min(4, Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.22)];
    for (let i = 0; i < n; i++) slope(at(i), at(i + 1), [peak]);
    flue = [cx + (at(0)[0] - cx) * 0.25, cy + (at(0)[1] - cy) * 0.25, top + (peak[2] - top) * 0.75];
  }
  const build = (p: number[], t: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(t, 2));
    g.computeVertexNormals();
    return g;
  };
  // (the gables in bare plaster: one spot of the wall's texture, beside a window)
  return { slopes: build(pos, uv), gables: ends.length ? build(ends, ends.flatMap((_, k) => (k % 3 ? [] : [0.05 + (k % 9) * 0.01, 2.5]))) : null, flue: new THREE.Vector3(flue[0], flue[2], -flue[1]) };
}

/** Roof tiles, 4 m by 4 m: rows of round clay ones, each its own shade, or flat slates. */
function roofTiles(clay: boolean): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  let seed = 311;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [cols, rows] = clay ? [16, 10] : [12, 14];
  const [w, h] = [512 / cols, 512 / rows];
  for (let r = 0; r < rows; r++)
    for (let k = -1; k < cols; k++) {
      const x = (k + (clay ? 0 : (r % 2) / 2)) * w;
      const v = 0.78 + rnd() * 0.44;
      const [R, G, B] = clay ? (rnd() < 0.12 ? [128, 98, 76] : [172, 92, 62]) : [96, 101, 108];
      const tone = (f: number) => `rgb(${R * v * f},${G * v * f},${B * v * f})`;
      const s = g.createLinearGradient(x, 0, x + w, 0);
      if (clay) for (const [t, f] of [[0, 0.42], [0.22, 0.95], [0.45, 1.18], [0.75, 0.9], [1, 0.42]]) s.addColorStop(t, tone(f));
      else s.addColorStop(0, tone(1));
      g.fillStyle = s;
      g.fillRect(x, r * h, w - (clay ? 0 : 1.5), h);
      // the shadow under the row above
      g.fillStyle = "rgba(20,14,12,0.42)";
      g.fillRect(x, r * h, w, clay ? 5 : 3);
    }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 4, 1 / 4);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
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
  c.width = c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, 1024, 1024);
  let seed = 977;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // four of glazingTexture's tiles each way (its panes are 64 x 256 of 512)
  for (let row = 0; row < 8; row++)
    for (let column = 0; column < 32; column++) {
      if (random() > share) continue;
      const v = 60 + random() * random() * 195;
      const [r, b] = random() < 0.75 ? [1, 0.45 + random() * 0.25] : [0.85, 1];
      g.fillStyle = `rgb(${v * r},${v * 0.84},${v * b})`;
      const drawn = random() < 0.4 ? random() * 24 : 0;
      g.fillRect(column * 32 + 3, row * 128 + 27 + drawn, 27, 75 - drawn);
    }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  // the same tiling as glazingTexture, so the lit panes sit on its windows
  t.repeat.set(1 / 28, 1 / 28);
  t.anisotropy = 8;
  return t;
}

/** A Tecpro block's moulded face: ribs along it, the strap slots, a dark joint at each end. Tinted by the block's colour. */
function tecproTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 192;
  c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f2f2f2";
  g.fillRect(0, 0, 192, 128);
  for (let y = 14; y < 128; y += 25) {
    g.fillStyle = "rgba(0,0,0,0.38)";
    g.fillRect(8, y, 176, 4);
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.fillRect(8, y + 4, 176, 2);
  }
  g.fillStyle = "rgba(0,0,0,0.6)";
  for (const x of [0, 187]) g.fillRect(x, 0, 5, 128);
  for (const x of [44, 140]) for (const y of [24, 92]) g.fillRect(x, y, 10, 12);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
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
/** from (x, y) to the segment a-b */
function segmentDistance(x: number, y: number, ax: number, ay: number, bx: number, by: number): number {
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - ax - dx * t, y - ay - dy * t);
}

function numberPlate(n: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f3ef";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#111";
  g.font = `bold ${n.length > 2 ? 60 : 84}px Archivo, Arial, sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(n, 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/**
 * A marshal (or a camera operator): a person in overalls standing, and, with `flag`, a flag on a short pole held up and
 * waving (the cloth bends in the vertex shader on the shared clock).
 */
function buildMarshal(
  mats: { suit: THREE.Material; skin: THREE.Material; flag: THREE.Material; band?: THREE.Material; boot?: THREE.Material },
  keep: <T extends { dispose(): void }>(x: T) => T,
  flag: { uTime: { value: number } } | null,
  seed: number,
): THREE.Group {
  const g = new THREE.Group();
  const limb = (r: number, len: number, x: number, y: number, z: number, lean = 0) => new THREE.CapsuleGeometry(r, len, 3, 9).rotateZ(lean).translate(x, y, z);
  const add = (m: THREE.Material, parts: THREE.BufferGeometry[]) => {
    g.add(new THREE.Mesh(keep(mergeGeometries(parts)), m));
    for (const p of parts) p.dispose();
  };
  add(mats.suit, [
    // loose overalls: trouser legs down to the boots, one outline from the hips over the waist to the shoulders
    ...[-0.095, 0.095].map((x) => new THREE.CylinderGeometry(0.108, 0.082, 0.82, 12).translate(x, 0.51, 0)),
    new THREE.LatheGeometry([[0.001, 0.84], [0.13, 0.85], [0.182, 0.92], [0.172, 1.06], [0.188, 1.24], [0.2, 1.36], [0.165, 1.45], [0.075, 1.5], [0.05, 1.53]].map(([r, y]) => new THREE.Vector2(r, y)), 18).scale(1.12, 1, 0.72),
    limb(0.062, 0.46, -0.262, 1.15, 0.02, -0.1), ...(flag ? [] : [limb(0.062, 0.46, 0.262, 1.15, 0.02, 0.1)]),
    // the cap: its crown and its peak
    new THREE.SphereGeometry(0.118, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 1.67, 0), new THREE.CylinderGeometry(0.09, 0.09, 0.015, 12).translate(0, 1.67, 0.09),
  ]);
  add(mats.skin, [new THREE.SphereGeometry(0.105, 12, 10).scale(0.92, 1.12, 1).translate(0, 1.63, 0), limb(0.045, 0.08, 0, 1.49, 0), new THREE.SphereGeometry(0.05, 8, 6).translate(-0.29, 0.86, 0.03)]);
  add(mats.boot ?? mats.suit, [-0.095, 0.095].map((x) => new RoundedBoxGeometry(0.13, 0.13, 0.29, 2, 0.04).translate(x, 0.065, 0.045)));
  // reflective bands round the chest and the shins
  add(mats.band ?? mats.skin, [new THREE.CylinderGeometry(0.189, 0.184, 0.06, 18, 1, true).scale(1.13, 1, 0.74).translate(0, 1.17, 0), ...[-0.1, 0.1].map((x) => new THREE.CylinderGeometry(0.096, 0.094, 0.05, 12, 1, true).translate(x * 0.95, 0.34, 0))]);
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

/** a footprint's area (x, y pairs, m²) */
function planArea(p: number[]): number {
  let area2 = 0;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) area2 += p[j] * p[i + 1] - p[i] * p[j + 1];
  return Math.abs(area2) / 2;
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
