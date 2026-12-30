import * as THREE from "three";
import { inside } from "./geometry";
import { fittedWalls, grow, sidesOf, slab } from "./rivieraFacade";

/**
 * The buildings that make Monaco's way from Portier to the harbour chicane recognisable, from photos of the place: the
 * Fairmont over the mouth of the tunnel with the white sail beside it, the ship-like Yacht Club outside the exit, and
 * Quai Kennedy's striped stone arcade beside the chicane. Heights and the hotel's outline are estimates (the map has
 * only its rooftop pool, its restaurant and its lobby as points).
 */
export type WaterfrontPart = "plaster" | "rooms" | "white" | "glass" | "stone" | "dark" | "teal" | "awning" | "rail" | "water" | "roof";
export type WaterfrontPut = (part: WaterfrontPart, g: THREE.BufferGeometry) => void;
type P = [number, number];

/** buildings the map gives no height, where the guess from their size is far off (m) */
const HEIGHTS: { at: P; h: number }[] = [
  { at: [99.4, 35.1], h: 13.4 }, // the terraces under the cliff, right of the tunnel's exit
  { at: [-19.5, -2.9], h: 3.4 }, // the kiosk inside the chicane
];
export const waterfrontHeight = (flat: number[]) => HEIGHTS.find((b) => inside(flat, ...b.at))?.h ?? null;
export type Waterfront = "yacht" | "kennedy";
const SITES: { id: Waterfront; at: P }[] = [
  { id: "yacht", at: [209.5, 38] },
  { id: "kennedy", at: [11.7, 24.4] },
];
export const waterfront = (flat: number[]) => SITES.find((s) => inside(flat, ...s.at))?.id ?? null;

const open = (flat: number[]) => (flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1] ? flat.slice(0, -2) : flat);

/** a solid block on a footprint between two heights, capped top and bottom */
export function prism(flat: number[], y0: number, y1: number): THREE.BufferGeometry {
  const ring = open(flat);
  const shape = new THREE.Shape(Array.from({ length: ring.length / 2 }, (_, i) => new THREE.Vector2(ring[2 * i], ring[2 * i + 1])));
  const g = new THREE.ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false });
  return g.rotateX(-Math.PI / 2).translate(0, y0, 0);
}
const post = (x: number, y: number, r: number, y0: number, y1: number) => new THREE.CylinderGeometry(r, r, y1 - y0, 10).translate(x, (y0 + y1) / 2, -y);

/**
 * A building carried over the road (Silverstone's glass link between the stands, Barcelona's rooftop terrace, the blocks
 * over Monaco's tunnel): white edges, a glazed storey or more between them, on columns where `leg` gives the ground.
 */
export function overpass(flat: number[], y0: number, y1: number, put: WaterfrontPut, leg: (x: number, y: number) => number | null): void {
  const ring = open(flat);
  const floors = Math.max(1, Math.round((y1 - y0) / 3.6));
  const each = (y1 - y0) / floors;
  put("white", prism(ring, y0, y0 + 0.5));
  put("white", prism(ring, y1 - 0.45, y1));
  put("roof", prism(grow(ring, -0.6), y1 - 0.02, y1 + 0.06));
  put("glass", prism(grow(ring, -0.35), y0 + 0.5, y1 - 0.45));
  for (let f = 1; f < floors; f++) put("white", prism(ring, y0 + f * each - 0.2, y0 + f * each + 0.2));
  // mullions, and the columns
  for (const s of sidesOf(ring, 2.4)) for (let b = 0; b <= s.bays; b++) {
    const t = s.bays ? (b * s.len) / s.bays : 0;
    const [x, y] = [s.a[0] + s.tx * t, s.a[1] + s.ty * t];
    put("white", new THREE.BoxGeometry(0.12, y1 - y0 - 0.6, 0.12).translate(x - s.ox * 0.2, (y0 + y1) / 2, -(y - s.oy * 0.2)));
    if (b % 4) continue;
    const [px, py] = [x - s.ox * 1.2, y - s.oy * 1.2];
    const foot = leg(px, py);
    if (foot !== null) put("white", post(px, py, 0.45, foot - 0.5, y0 + 0.1));
  }
}

/**
 * The Fairmont, over the first stretch of the tunnel. `at(i, out)`: a point beside centre-line point i, `out` metres to
 * the landward side of the tunnel's landward wall (negative: over the road and out towards the sea); `sea(i)`: how far
 * out the seaward wall is; `level(i)`: the road's height; `roof`: the height of the tunnel's deck over the road.
 */
export function fairmont(o: { from: number; to: number; at: (i: number, out: number) => P; sea: (i: number) => number; level: (i: number) => number; foot: (x: number, y: number) => number; roof: number }, put: WaterfrontPut): void {
  const { from, to, at, sea, level, foot, roof } = o;
  const base = level(from) + roof;
  const steps = (a: number, b: number) => Array.from({ length: Math.max(2, Math.round((b - a) / 5) + 1) }, (_, k, all = Math.max(1, Math.round((b - a) / 5))) => Math.round(a + ((b - a) * k) / all));
  const band = (a: number, b: number, inner: (i: number) => number, outer: (i: number) => number) => {
    const s = steps(a, b);
    return [...s.map((i) => at(i, inner(i))), ...s.slice().reverse().map((i) => at(i, outer(i)))].flat();
  };
  // the rooms: three blocks stepping up away from the sea, bare plaster at the end over the mouth
  const blocks: [number, number, number, number, number][] = [
    // from, landward edge, seaward edge (from the seaward wall), bottom, top
    [from, 30, 1.5, 0, 9.6],
    [from + 2, 27, 5, 9.6, 16],
    [from + 4, 24, 8, 16, 22.4],
  ];
  for (const [a, land, back, y0, y1] of blocks) {
    // (the landward side runs off at an angle from the mouth, so its balconies are seen on the way in)
    const inland = (i: number) => 7 + (land - 7) * Math.min(1, (i - a) / 24);
    const ring = band(a, to, inland, (i) => sea(i) + back);
    const sides = sidesOf(ring);
    // the end wall over the road is plain panels, as on the real one, with one stack of windows near its edge
    const end = sides[sides.length - 1];
    const rows = sides.slice(0, -1);
    put("plaster", fittedWalls([end], base + y0, base + y1, 0));
    put("rooms", fittedWalls(rows, base + y0, base + y1, 0));
    put("plaster", prism(ring, base + y1 - 0.3, base + y1));
    put("plaster", slab(ring, grow(ring, 0.4), base + y1 - 0.5, base + y1 + 0.35));
    for (let y = y0 + 3.2; y < y1 - 0.1; y += 3.2)
      for (const s of rows) put("plaster", new THREE.BoxGeometry(s.len + 0.4, 0.3, 1.3).rotateY(Math.atan2(s.ty, s.tx)).translate(s.a[0] + (s.tx * s.len) / 2 + s.ox * 0.6, base + y, -(s.a[1] + (s.ty * s.len) / 2 + s.oy * 0.6)));
    for (let y = y0 + 0.9; y < y1 - 2; y += 3.2)
      for (const t of [0.12, 0.2]) put("dark", new THREE.BoxGeometry(1.5, 1.7, 0.14).rotateY(Math.atan2(end.ty, end.tx)).translate(end.a[0] + end.tx * end.len * t + end.ox * 0.03, base + y + 0.85, -(end.a[1] + end.ty * end.len * t + end.oy * 0.03)));
    // the landward part stands on the ground, not in the air
    if (!y0) put("plaster", prism(band(a, to, inland, () => 0.6), Math.min(level(a), level(to)) - 1, base + 0.05));
  }
  const top = base + 22.4;
  put("water", prism(band(from + 8, from + 14, () => 14, () => 6), top - 0.05, top + 0.12));
  put("white", slab(band(from + 8, from + 14, () => 14, () => 6), band(from + 7, from + 15, () => 15.5, () => 4.5), top, top + 0.14));
  // the terraces towards the sea, three decks on round columns
  const out = 11;
  for (let f = 0; f < 3; f++) {
    const y = base - 1.6 + f * 3.3;
    const ring = band(from + 1, to - 4, (i) => sea(i) + 0.4, (i) => sea(i) - out + f * 1.6);
    put("plaster", prism(ring, y, y + 0.9));
    if (f < 2) put("glass", prism(band(from + 2, to - 5, (i) => sea(i) + 0.4, (i) => sea(i) - out + f * 1.6 + 2.4), y + 0.9, y + 3.3));
    else put("rail", slab(ring, grow(ring, -0.05), y + 0.9, y + 1.9));
  }
  for (let i = from + 2; i < to - 4; i += 3) {
    const [x, y] = at(i, sea(i) - out + 1.3);
    put("plaster", post(x, y, 0.55, foot(x, y) - 3, base - 1.5));
  }
  // the white shell on the landward side of the mouth, curving up and back
  const pos: number[] = [];
  const idx: number[] = [];
  const [p, q] = [at(from - 1, 1.6), at(from - 11, 1.6)];
  const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
  const [tx, ty] = [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
  const [bx, by] = at(from, 2.6);
  const [ax, ay] = at(from, 1.6);
  const [nx, ny] = [bx - ax, by - ay];
  const [U, V] = [24, 14];
  for (let u = 0; u <= U; u++) for (let v = 0; v <= V; v++) {
    const t = (u / U) * 25;
    const high = t < 10 ? 13 * Math.sin(((t + 0.4) / 10.4) * (Math.PI / 2)) : 13 - 4 * Math.sin(((t - 10) / 15) * (Math.PI / 2));
    // round as an egg: it leans back over its height, and its ends curl away from the road
    const up = (v / V) * (Math.PI / 2);
    const back = 7 * (1 - Math.cos(up)) + 5 * ((t - 12.5) / 12.5) ** 4;
    pos.push(p[0] + tx * t + nx * back, level(from) - 0.3 + high * Math.sin(up), -(p[1] + ty * t + ny * back));
    if (u < U && v < V) {
      const k = u * (V + 1) + v;
      idx.push(k, k + V + 1, k + 1, k + 1, k + V + 1, k + V + 2);
    }
  }
  const shell = new THREE.BufferGeometry();
  shell.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  shell.setAttribute("uv", new THREE.Float32BufferAttribute(pos.flatMap((_, i) => (i % 3 ? [] : [0, 0])), 2));
  shell.setIndex(idx);
  shell.computeVertexNormals();
  put("white", shell);
}

/** The Yacht Club: five open decks one over the other like a liner's, glass set back under white overhangs, two masts. */
export function yachtClub(flat: number[], base: number, put: WaterfrontPut): void {
  const ring = open(flat);
  const F = 4;
  for (let f = 0; f < 5; f++) {
    const deck = grow(ring, -0.7 * f);
    put(f ? "glass" : "white", prism(grow(deck, -2.2), base - (f ? 0 : 1.5) + f * F, base + (f + 1) * F));
    const edge = grow(deck, 1.1);
    put("white", prism(edge, base + (f + 1) * F - 0.45, base + (f + 1) * F));
    if (f === 4) put("roof", prism(grow(edge, -0.4), base + 20 - 0.02, base + 20 + 0.06));
    if (f < 4) put("rail", slab(edge, grow(edge, -0.05), base + (f + 1) * F, base + (f + 1) * F + 1));
  }
  // the ground floor's glazing between white piers
  for (const s of sidesOf(grow(ring, -2.2), 5)) for (let b = 0; b < s.bays; b++) {
    const t = ((b + 0.5) * s.len) / s.bays;
    put("glass", new THREE.BoxGeometry(3.6, 3, 0.2).rotateY(Math.atan2(s.ty, s.tx)).translate(s.a[0] + s.tx * t + s.ox * 0.05, base + 1.8, -(s.a[1] + s.ty * t + s.oy * 0.05)));
  }
  const n = ring.length / 2;
  let [cx, cy] = [0, 0];
  for (let i = 0; i < n; i++) (cx += ring[2 * i] / n), (cy += ring[2 * i + 1] / n);
  const long = sidesOf(ring).reduce((a, b) => (b.len > a.len ? b : a));
  for (const d of [-7, 7]) {
    const [x, y] = [cx + long.tx * d, cy + long.ty * d];
    put("white", new THREE.CylinderGeometry(0.14, 0.32, 20, 8).translate(x, base + 5 * F + 10, -y));
    put("white", new THREE.BoxGeometry(5, 0.16, 0.16).rotateY(Math.atan2(long.ty, long.tx)).translate(x, base + 5 * F + 13, -y));
  }
}

/** Quai Kennedy: a tall base of grey striped stone with arches and portholes, seven floors of white balconies over it. */
export function quaiKennedy(flat: number[], base: number, put: WaterfrontPut): void {
  const ring = open(flat);
  const BASE = 8.4;
  const F = 3.3;
  const FLOORS = 7;
  put("stone", prism(ring, base - 1.5, base + BASE));
  put("white", slab(ring, grow(ring, 0.5), base + BASE - 0.35, base + BASE + 0.1));
  const arch = new THREE.Shape();
  arch.moveTo(-1.45, 0);
  arch.lineTo(-1.45, 4.7);
  arch.absarc(0, 4.7, 1.45, Math.PI, 0, true);
  arch.lineTo(1.45, 0);
  const glazing = new THREE.ExtrudeGeometry(arch, { depth: 0.12, bevelEnabled: false, curveSegments: 14 });
  const frame = arch.clone();
  const surround = new THREE.Shape();
  surround.moveTo(-1.8, 0);
  surround.lineTo(-1.8, 4.7);
  surround.absarc(0, 4.7, 1.8, Math.PI, 0, true);
  surround.lineTo(1.8, 0);
  surround.holes.push(frame);
  const stoneArch = new THREE.ExtrudeGeometry(surround, { depth: 0.35, bevelEnabled: false, curveSegments: 14 });
  const port = new THREE.CylinderGeometry(0.62, 0.62, 0.16, 20).rotateX(Math.PI / 2);
  const portRim = new THREE.TorusGeometry(0.68, 0.1, 6, 20);
  for (const s of sidesOf(ring, 6.4)) {
    const a = Math.atan2(s.ox, -s.oy);
    const stand = (part: WaterfrontPart, g: THREE.BufferGeometry, t: number, up: number, out = 0) => put(part, g.clone().rotateY(a).translate(s.a[0] + s.tx * t + s.ox * out, base + up, -(s.a[1] + s.ty * t + s.oy * out)));
    for (let b = 0; b < s.bays; b++) {
      const t = ((b + 0.5) * s.len) / s.bays;
      stand("dark", glazing, t, 0.4);
      stand("white", stoneArch, t, 0.4);
      const cross = new THREE.BoxGeometry(2.9, 0.1, 0.2);
      for (const h of [2.4, 4.9]) stand("white", cross, t, h, 0.12);
      if (b) {
        stand("dark", port, (b * s.len) / s.bays, 5.9);
        stand("white", portRim, (b * s.len) / s.bays, 5.9, 0.08);
      }
      // the turquoise bays, every other window all the way up
      if (b % 2 === 0) for (let f = 0; f < FLOORS; f++) stand("teal", new THREE.CylinderGeometry(1.35, 1.35, F - 0.9, 14, 1, false, -Math.PI / 2, Math.PI), t, BASE + f * F + 0.45 + (F - 0.9) / 2 + 0.1);
    }
  }
  const body = grow(ring, -0.2);
  put("white", prism(body, base + BASE, base + BASE + FLOORS * F));
  for (let f = 0; f <= FLOORS; f++) {
    const y = base + BASE + f * F;
    const edge = grow(ring, f === FLOORS ? 0.5 : 1.2);
    put("white", slab(body, edge, y - 0.15, y + 0.12));
    if (f === FLOORS) continue;
    // a solid white front to every balcony, dark glass behind it, brown blinds over it
    put("white", slab(grow(edge, -0.14), edge, y + 0.1, y + 0.85));
    put("dark", slab(body, grow(body, 0.04), y + 0.3, y + F - 0.75));
    put("awning", slab(body, grow(body, 0.8), y + F - 0.75, y + F - 0.55));
  }
}

/** courses of pale and darker grey stone, 4 m square */
export function stripedStone(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  for (let k = 0; k < 16; k++) {
    g.fillStyle = k % 2 ? "#b9bcbd" : "#8f9598";
    g.fillRect(0, k * 16, 256, 16);
    g.fillStyle = "rgba(40,44,48,0.35)";
    g.fillRect(0, k * 16, 256, 1);
    for (let i = 0; i < 40; i++) {
      g.fillStyle = `rgba(${(k * 7 + i) % 2 ? "255,255,255" : "50,55,60"},${0.03 + ((i * 37) % 10) / 160})`;
      g.fillRect((i * 97 + k * 31) % 256, k * 16 + 1, 20 + ((i * 53) % 60), 14);
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 4, 1 / 4);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** the Fairmont's beige cladding: panels 4 m by 3.2 m, their joints and a little weather */
export function panels(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f1ec";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(90,70,50,${0.015 + ((i * 29) % 10) / 400})`;
    g.fillRect((i * 83) % 256, (i * 47) % 256, 6 + ((i * 13) % 30), 40 + ((i * 31) % 120));
  }
  g.fillStyle = "rgba(70,55,42,0.55)";
  for (const k of [0, 128]) g.fillRect(k, 0, 2, 256), g.fillRect(0, k, 256, 2);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / 8, 1 / 6.4);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
