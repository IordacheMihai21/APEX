import * as THREE from "three";
import { type Parts, bar, box, push, v } from "./monacoFurniture";

/**
 * What crosses or overlooks a circuit in one known place: the bridges over each lap, Monza's two footbridges and
 * Spa's footbridge to the white tower at the old pits, where OpenStreetMap has them. Spa's shapes are from the circuit's
 * own photos (2026), without the sponsor's name; the map says of Monza's only "metal" and which one is roofed.
 */
export interface Crossing {
  /** the deck's ends (track metres) */
  a: [number, number];
  b: [number, number];
  /** the way to it: stairs in line with the deck at both ends (metres out), or none */
  stairs: number;
  /** a steel truss, roofed or open; Spa's white girder; a road on concrete beams; a city's concrete footbridge with a stair tower at each end */
  kind: "roofed" | "open" | "girder" | "road" | "walk";
  /** the deck's width for the concrete ones (m) */
  width?: number;
  /** columns, metres from a */
  legs: number[];
}
export const CROSSINGS: Record<string, Crossing[]> = {
  // (these from OpenStreetMap's bridges over each lap: their ends as mapped, the columns' places estimated)
  silverstone: [
    { a: [193.2, -470.5], b: [235.7, -493.5], stairs: 0, kind: "road", legs: [0.8, 15.0, 35.5, 47.5], width: 5 },
    { a: [59.3, 378.2], b: [78.0, 398.8], stairs: 0, kind: "road", legs: [0.8, 6.5, 27.0], width: 9 },
  ],
  hungaroring: [
    { a: [-337.7, -123.3], b: [-361.8, -152.8], stairs: 0, kind: "road", legs: [0.8, 7.5, 26.0, 37.3], width: 7 },
    { a: [-388.6, -293.9], b: [-362.6, -262.1], stairs: 6.5, kind: "open", legs: [0.8, 10.5, 29.0, 40.3] },
  ],
  zandvoort: [
    { a: [-421.3, -61.6], b: [-398.9, -70.9], stairs: 0, kind: "road", legs: [6.0, 23.5], width: 9 },
  ],
  austin: [
    { a: [-264.1, -47.3], b: [-162.8, -14.4], stairs: 6.5, kind: "open", legs: [0.8, 10.5, 32.5, 54.5, 75.5, 97.5, 105.7] },
    { a: [-83.7, -160.2], b: [-35.5, -241.4], stairs: 6.5, kind: "open", legs: [0.8, 11.5, 33.5, 54.0, 76.0, 93.6] },
    { a: [739.9, 118.0], b: [725.2, 167.8], stairs: 6.5, kind: "open", legs: [0.8, 17.5, 38.5, 51.1] },
  ],
  imola: [
    { a: [821.8, 271.4], b: [841.5, 245.2], stairs: 0, kind: "road", legs: [2.5, 21.0, 32.0], width: 8 },
  ],
  barcelona: [
    { a: [-113.6, -331.2], b: [-92.5, -374.8], stairs: 6.5, kind: "open", legs: [0.8, 12.5, 32.0, 47.6] },
    { a: [-272.0, -136.1], b: [-327.8, -102.5], stairs: 6.5, kind: "open", legs: [0.8, 20.0, 39.5, 64.3] },
  ],
  interlagos: [
    { a: [-150.4, -575.6], b: [-103.0, -563.4], stairs: 6.5, kind: "open", legs: [0.8, 15.5, 35.0, 48.1] },
  ],
  "yas-marina": [
    { a: [-256.6, -241.3], b: [-323.4, -290.3], stairs: 0, kind: "road", legs: [0.8, 26.0, 46.5, 68.5, 82.0], width: 9 },
    { a: [-82.3, -187.8], b: [-88.8, -141.5], stairs: 6.5, kind: "girder", legs: [4.5, 25.0, 46.0] },
  ],
  monaco: [
    { a: [-255.3, -496.0], b: [-235.8, -477.0], stairs: 6.5, kind: "open", legs: [0.8, 10.0, 26.0] },
  ],
  "las-vegas": [
    { a: [-686.9, -249.7], b: [-615.7, -249.9], stairs: 0, kind: "walk", legs: [0.8, 5.5, 27.5, 47.0, 70.4], width: 4 },
    { a: [-622.1, -146.4], b: [-658.8, -118.9], stairs: 0, kind: "walk", legs: [0.8, 20.5, 45.0], width: 4 },
    { a: [-684.2, -794.5], b: [-621.5, -832.4], stairs: 0, kind: "walk", legs: [0.8, 12.0, 34.5, 56.5, 72.5], width: 4 },
    { a: [-492.9, 737.6], b: [-445.7, 716.6], stairs: 0, kind: "walk", legs: [0.8, 13.0, 33.0, 50.9], width: 4 },
    { a: [-262.2, 961.3], b: [-230.9, 1003.9], stairs: 0, kind: "walk", legs: [0.8, 22.5, 43.5, 52.1], width: 4 },
    { a: [-583.3, -944.6], b: [-575.7, -889.4], stairs: 0, kind: "walk", legs: [2.0, 23.5, 45.5, 54.9], width: 4 },
    { a: [177.2, 631.7], b: [173.5, 683.6], stairs: 0, kind: "walk", legs: [5.5, 25.5, 47.5, 51.2], width: 4 },
  ],
  monza: [
    { a: [-171.4, -538.9], b: [-140.2, -542.3], stairs: 6.5, kind: "roofed", legs: [0.6, 30.8] },
    { a: [-201.7, -831.7], b: [-169.6, -835.6], stairs: 6.5, kind: "open", legs: [0.6, 31.7] },
  ],
  spa: [{ a: [10.1, 1065.3], b: [-34.1, 1040.4], stairs: 0, kind: "girder", legs: [1, 20, 38.5] }],
};
/** Spa's tower at the end of the footbridge, and the way its clock looks (towards La Source) */
export const TOWERS: Record<string, { x: number; y: number; face: [number, number] }> = { spa: { x: -40, y: 1032.5, face: [0.17, 0.98] } };

/** Spa's marshal posts as mapped: metres into the lap, the side of the track (-1 left) and the number they carry */
export const MARSHAL_POSTS: Record<string, [number, -1 | 1, string][]> = {
  spa: [
    [212, 1, "1"], [332, -1, "1B"], [900, 1, "2"], [1247, 1, "4"], [1507, -1, "4B"], [1822, 1, "4C"], [2252, -1, "5"], [2485, -1, "7"], [2657, 1, "7B"],
    [2972, -1, "8B"], [3132, 1, "9"], [3414, 1, "9B"], [3632, 1, "10"], [4299, 1, "12"], [4427, -1, "12B"], [4579, 1, "13"], [4802, -1, "14"], [5452, -1, "15C"],
    [5752, 1, "16"], [6102, 1, "17"], [6546, -1, "18"], [6664, 1, "19"], [6781, -1, "19B"],
  ],
};

export const DECK = 6.2;
/**
 * A footbridge in its own frame: x from a (0) to b (span), y above the road under it, z across the deck. `ground(x)` is
 * the height of the ground at x from the road's, for the columns and the foot of the stairs.
 */
/** Lapdle's own boards on both faces of a bridge, whole prints centred on the widest gap between its columns: the road. */
function banners(p: Parts, c: Crossing, half: number, y: number, high: number) {
  const print = high * 6.4;
  let [from, to] = [0, 0];
  c.legs.forEach((l, k) => {
    if (k && l - c.legs[k - 1] > to - from) [from, to] = [c.legs[k - 1], l];
  });
  const n = Math.max(1, Math.floor((to - from) / print));
  for (const side of [-1, 1]) {
    const face = new THREE.PlaneGeometry(n * print, high);
    // (the boards' texture repeats every 6)
    const uv = face.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * n * 6);
    if (side < 0) face.rotateY(Math.PI);
    push(p, "banner", face.translate((from + to) / 2, y + high / 2, side * (half + 0.13)));
    push(p, "dark", box(n * print + 0.1, high + 0.1, 0.08, (from + to) / 2, y + high / 2, side * (half + 0.07)));
  }
}

/** `ground` gives the height (m, over the road's) x metres along from a and z to the side; `grass` puts long grass on the banks. */
export function footbridge(c: Crossing, ground: (x: number, z?: number) => number, grass = false): Parts {
  const p: Parts = {};
  const span = Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]);
  if (c.kind === "road" || c.kind === "walk") return concreteBridge(c, span, ground, grass);
  const half = c.kind === "girder" ? 1.6 : 1.25;
  if (c.kind === "girder") {
    // white panelled plate girders with a flange top and bottom, a railing of thin bars over them
    push(p, "white", box(span, 0.3, half * 2, span / 2, DECK + 0.15, 0));
    for (const z of [-half, half]) {
      push(p, "white", box(span, 1.35, 0.1, span / 2, DECK + 0.675, z), box(span, 0.08, 0.34, span / 2, DECK + 1.39, z), box(span, 0.08, 0.34, span / 2, DECK + 0.02, z));
      for (let x = 0; x <= span; x += 2.6) push(p, "white", box(0.09, 1.3, 0.24, x, DECK + 0.7, z), box(0.07, 1.05, 0.07, x, DECK + 1.9, z));
      for (const y of [1.68, 1.94, 2.2]) push(p, "steel", bar(v(0, DECK + y, z), v(span, DECK + y, z), 0.022, 5));
      push(p, "white", box(span, 0.07, 0.1, span / 2, DECK + 2.45, z));
    }
  } else {
    const top = DECK + 2.5;
    const bays = Math.round(span / 2.5);
    push(p, "dark", box(span, 0.12, half * 2, span / 2, DECK + 0.1, 0));
    for (let k = 0; k <= bays; k++) push(p, "steel", bar(v((k * span) / bays, DECK, -half), v((k * span) / bays, DECK, half), 0.06, 6), bar(v((k * span) / bays, top, -half), v((k * span) / bays, top, half), 0.05, 6));
    for (const z of [-half, half]) {
      for (const y of [DECK, top]) push(p, "steel", box(span, 0.18, 0.18, span / 2, y, z));
      for (const y of [0.45, 0.8, 1.15]) push(p, "steel", bar(v(0, DECK + y, z), v(span, DECK + y, z), 0.025, 5));
      for (let k = 0; k <= bays; k++) {
        const x = (k * span) / bays;
        push(p, "steel", box(0.12, top - DECK, 0.12, x, (DECK + top) / 2, z));
        if (k < bays) push(p, "steel", bar(v(x, k % 2 ? top : DECK, z), v(x + span / bays, k % 2 ? DECK : top, z), 0.05, 6));
      }
    }
    // wire mesh over the railings, and the boards below it
    for (const z of [-half, half]) push(p, "mesh", mesh(0, span, DECK + 0.1, top, z));
    banners(p, c, half, DECK + 0.05, 1.15);
    if (c.kind === "roofed") {
      // corrugated sheet, bowed over the truss
      const roof = new THREE.CylinderGeometry(3.2, 3.2, span + 0.6, 14, 1, true, -0.47, 0.94).rotateZ(Math.PI / 2).rotateX(-Math.PI / 2).translate(span / 2, top + 0.6 - 3.2, 0);
      push(p, "canvas", roof);
    }
  }
  for (const x of c.legs) {
    const foot = ground(x) - 0.4;
    for (const z of [-half + 0.1, half - 0.1]) push(p, c.kind === "girder" ? "white" : "steel", box(0.36, DECK - foot, 0.36, x, (DECK + foot) / 2, z));
    push(p, c.kind === "girder" ? "white" : "steel", box(0.4, 0.3, half * 2, x, DECK - 0.2, 0));
  }
  if (c.stairs)
    for (const [x0, way] of [[0, -1], [span, 1]] as const) {
      const foot = ground(x0 + way * c.stairs);
      // (where the bank is as high as the deck you walk straight on)
      if (DECK - foot < 0.8) continue;
      const steps = Math.round((DECK - foot) / 0.19);
      for (let k = 0; k < steps; k++) push(p, "dark", box(c.stairs / steps + 0.04, 0.05, 2, x0 + (way * c.stairs * (k + 0.5)) / steps, DECK - ((DECK - foot) * (k + 0.5)) / steps, 0));
      for (const z of [-1.05, 1.05]) {
        const at = (up: number, t: number) => v(x0 + way * c.stairs * t, DECK + (foot - DECK) * t + up, z);
        push(p, "steel", bar(at(-0.05, 0), at(-0.05, 1), 0.11, 6));
        for (const up of [0.55, 1.05]) push(p, "steel", bar(at(up, 0), at(up, 1), 0.028, 5));
        for (const t of [0.05, 0.28, 0.51, 0.74, 0.97]) push(p, "steel", bar(at(0, t), at(1.05, t), 0.028, 5));
      }
    }
  return p;
}

/** Clumps of long grass over a bank: thin blades, seen from both sides and lit like the ground they stand on. */
function longGrass(at: (t: number, s: number) => THREE.Vector3, clumps: number): THREE.BufferGeometry {
  let seed = 7919;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pos: number[] = [];
  const uv: number[] = [];
  const tint: number[] = [];
  for (let k = 0; k < clumps; k++) {
    // (on the flanks, off the road along the top)
    const root = at(rnd(), (rnd() < 0.5 ? -1 : 1) * (0.24 + rnd() * 0.74));
    const tall = 0.18 + rnd() * rnd() * 0.5;
    const tone = 0.85 + rnd() * 0.4;
    for (let b = 0; b < 4; b++) {
      const [x, z] = [root.x + (rnd() - 0.5) * 0.5, root.z + (rnd() - 0.5) * 0.5];
      const turn = rnd() * Math.PI;
      const [wx, wz] = [Math.cos(turn) * 0.045, Math.sin(turn) * 0.045];
      const foot = root.y - 0.2;
      const tip = [x + (rnd() - 0.5) * tall, root.y + tall * (0.7 + rnd() * 0.5), z + (rnd() - 0.5) * tall];
      const [l, r] = [[x - wx, foot, z - wz], [x + wx, foot, z + wz]];
      pos.push(...l, ...r, ...tip, ...r, ...l, ...tip);
      for (let q = 0; q < 6; q++) {
        uv.push(root.x, root.z);
        const lit = tone * (q % 3 === 2 ? 1.25 : 0.7);
        tint.push(lit, lit, lit);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  return g;
}

/** wire mesh from x0 to x1, its uv in metres */
function mesh(x0: number, x1: number, y0: number, y1: number, z: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (x1 - x0), uv.getY(i) * (y1 - y0));
  return g.translate((x0 + x1) / 2, (y0 + y1) / 2, z);
}

/** A concrete deck on beams and square piers: a road's with solid parapets and ramps, a footbridge's with railings and stair towers. */
function concreteBridge(c: Crossing, span: number, ground: (x: number, z?: number) => number, grass: boolean): Parts {
  const p: Parts = {};
  const half = (c.width ?? 4) / 2;
  const road = c.kind === "road";
  push(p, "concrete", box(span, 0.35, half * 2, span / 2, DECK + 0.95, 0));
  // the beams under it, the outer ones flush with the sides
  for (const z of road ? [-half + 0.25, -half / 3, half / 3, half - 0.25] : [-half + 0.25, half - 0.25]) push(p, "concrete", box(span, 0.8, 0.45, span / 2, DECK + 0.4, z));
  const top = DECK + 1.12;
  if (road) push(p, "dark", box(span, 0.03, half * 2 - 0.8, span / 2, top + 0.015, 0));
  for (const z of [-half + 0.14, half - 0.14]) {
    push(p, "concrete", box(span, road ? 0.75 : 0.25, 0.28, span / 2, top + (road ? 0.375 : 0.125), z));
    for (const y of road ? [1.1] : [0.55, 0.85, 1.15]) push(p, "steel", bar(v(0, top + y, z), v(span, top + y, z), 0.035, 6));
    for (let x = 0; x <= span; x += 2) push(p, "steel", box(0.07, road ? 0.4 : 0.95, 0.07, x, top + (road ? 0.92 : 0.7), z));
  }
  for (const x of c.legs) {
    const foot = ground(x) - 0.4;
    push(p, "concrete", box(0.95, 0.7, half * 2 - 0.3, x, DECK - 0.35, 0, 0.05));
    // the bearings the beams rest on
    for (const z of road ? [-half + 0.25, -half / 3, half / 3, half - 0.25] : [-half + 0.25, half - 0.25]) push(p, "dark", box(0.5, 0.06, 0.4, x, DECK + 0.02, z));
    for (const z of half > 3 ? [-half + 1.2, half - 1.2] : [0]) push(p, "concrete", box(0.8, DECK - 0.7 - foot, 0.8, x, (DECK - 0.7 + foot) / 2, z, 0.08));
    // a drain from the deck down the outer column
    push(p, "steel", bar(v(x + 0.5, foot, half - 0.9), v(x + 0.5, DECK + 0.6, half - 0.9), 0.055, 6));
  }
  banners(p, c, half, DECK + 0.12, road ? 1.55 : 1.45);
  if (!road) for (const z of [-half + 0.14, half - 0.14]) push(p, "mesh", mesh(0, span, top + 0.25, top + 2.1, z));
  for (const [x0, way] of [[0, -1], [span, 1]] as const) {
    if (!road) {
      const foot = ground(x0 + way * 2.4) - 0.4;
      const h = top + 3.2 - foot;
      push(p, "concrete", box(4.8, h, half * 2 + 1.2, x0 + way * 2.4, foot + h / 2, 0));
      for (const z of [-1, 1]) push(p, "glass", box(3.4, h - 1.6, 0.06, x0 + way * 2.4, foot + h / 2 + 0.3, z * (half + 0.62)));
      continue;
    }
    // the ramp up to it, on the ground's own line further out
    const reach = Math.min(30, Math.max(0, (top - ground(x0 + way * 15)) * 4));
    if (reach < 3) continue;
    // an earth bank: level across the top, a rounded shoulder, its flanks easing out on to the ground
    const wide = half + 0.5;
    const bump = (x: number, z: number) => Math.sin(x * 0.9 + z * 0.4) * Math.sin(z * 0.7 - x * 0.3) * 0.5 + Math.sin(x * 2.3 + 1) * Math.sin(z * 1.9) * 0.25;
    /** the bank `t` of the way down the ramp and `s` across it (-1..1, the level part within 0.2) */
    const at = (t: number, s: number) => {
      const x = x0 + way * reach * t;
      const high = top + (ground(x0 + way * reach) - top) * t;
      const e = Math.max(0, (Math.abs(s) - 0.2) / 0.8);
      const z = Math.sign(s) * (e ? wide + e * Math.max(1, high - ground(x)) * 1.6 : (Math.abs(s) / 0.2) * wide);
      const low = ground(x, z);
      const fall = 1 - (0.6 * e + 0.4 * e * e * (3 - 2 * e));
      return v(x, low + Math.max(0, high - low) * fall + bump(x, z) * e * (1 - e) * 1.4 - 0.25 * e * e, z);
    };
    const [LONG, WIDE] = [Math.ceil(reach / 1.5), 26];
    const pos: number[] = [];
    const uv: number[] = [];
    const tint: number[] = [];
    for (let k = 0; k <= LONG; k++) {
      let along = 0;
      let last: THREE.Vector3 | undefined;
      for (let e = 0; e <= WIDE; e++) {
        const q = at(k / LONG, (e / WIDE) * 2 - 1);
        along += last ? last.distanceTo(q) : 0;
        last = q;
        pos.push(q.x, q.y, q.z);
        uv.push(q.x, along);
        const shade = 0.92 + 0.16 * bump(q.x * 0.6, q.z * 0.6);
        tint.push(shade, shade, shade);
      }
    }
    const faces: number[] = [];
    for (let k = 0; k < LONG; k++)
      for (let e = 0; e < WIDE; e++) {
        const [a, b] = [k * (WIDE + 1) + e, (k + 1) * (WIDE + 1) + e];
        faces.push(...(way > 0 ? [a, a + 1, b + 1, a, b + 1, b] : [a, b + 1, a + 1, a, b, b + 1]));
      }
    const bank = new THREE.BufferGeometry();
    bank.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    bank.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    bank.setAttribute("color", new THREE.Float32BufferAttribute(tint, 3));
    bank.setIndex(faces);
    bank.computeVertexNormals();
    push(p, "bank", bank);
    if (grass) push(p, "bank", longGrass((t, s) => at(t, s), Math.round(reach * 55)));
    // the wall that holds it at the road's side, its wings coming down with the flanks
    const line = Array.from({ length: 21 }, (_, k) => at(0, k / 10 - 1));
    const wing = new THREE.Shape([...line.map((q) => new THREE.Vector2(-q.z, q.y + 0.35)), new THREE.Vector2(-line[20].z, line[20].y - 0.6), new THREE.Vector2(-line[0].z, line[0].y - 0.6)]);
    push(p, "concrete", new THREE.ExtrudeGeometry(wing, { depth: 0.5, bevelEnabled: false }).rotateY(Math.PI / 2).translate(x0 - 0.25, 0, 0));
    push(p, "dark", box(Math.hypot(reach, top - ground(x0 + way * reach)), 0.04, half * 2 - 0.8, 0, 0, 0).rotateZ(way * Math.atan2(ground(x0 + way * reach) - top, reach)).translate(x0 + (way * reach) / 2, (top + ground(x0 + way * reach)) / 2 + 0.05, 0));
  }
  return p;
}

/** Spa's white tower: a drum cut off at a slant, curved terraces round it, a clock face of plain bars. +z is the clock's way. */
export function spaTower(): Parts {
  const p: Parts = {};
  const R = 6.4;
  const drum = new THREE.CylinderGeometry(R, R, 26, 64, 1, true).translate(0, 13, 0);
  const pos = drum.getAttribute("position");
  const slant = (x: number) => 26 - x * 0.28;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 20) pos.setY(i, slant(pos.getX(i)));
  const lid = new THREE.CircleGeometry(R, 64).rotateX(-Math.PI / 2);
  const lp = lid.getAttribute("position");
  for (let i = 0; i < lp.count; i++) lp.setY(i, slant(lp.getX(i)) - 1);
  push(p, "canvas", drum);
  push(p, "dark", lid);
  /** a piece of a drum's wall: angles from +z towards +x */
  const wall = (r: number, y0: number, y1: number, a0: number, a1: number) => new THREE.CylinderGeometry(r, r, y1 - y0, Math.max(3, Math.ceil((a1 - a0) * 10)), 1, true, a0, a1 - a0).translate(0, (y0 + y1) / 2, 0);
  const terrace = (y: number, out: number, a0: number, a1: number) => {
    const r = R + out;
    const n = Math.ceil((a1 - a0) * 10);
    const slab = (yy: number) => new THREE.RingGeometry(R - 0.1, r, n, 1, a0 - Math.PI / 2, a1 - a0).rotateX(-Math.PI / 2).translate(0, yy, 0);
    push(p, "canvas", slab(y), slab(y + 0.4), wall(r, y, y + 0.75, a0, a1));
    push(p, "steel", new THREE.TorusGeometry(r, 0.035, 5, n, a1 - a0).rotateZ(a0 - Math.PI / 2).rotateX(-Math.PI / 2).translate(0, y + 1.5, 0));
    for (let a = a0; a <= a1; a += 0.2) push(p, "steel", bar(v(Math.sin(a) * r, y + 0.7, Math.cos(a) * r), v(Math.sin(a) * r, y + 1.5, Math.cos(a) * r), 0.022, 4));
    // the rooms behind it: dark glass between white piers
    for (let a = a0 + 0.12; a + 0.34 < a1; a += 0.5) push(p, "glass", wall(R + 0.04, y + 0.5, y + 3, a, a + 0.34));
  };
  terrace(6.2, 2.1, -1.5, 2.6);
  terrace(10.2, 2.9, -2.2, 2.4);
  terrace(14.2, 2.1, 0.45, 2.6);
  terrace(14.2, 2.4, -2.4, -0.75);
  // the clock, bent to the drum: twelve bars and two hands
  const face = (dx: number, dy: number, w: number, h: number, turn: number) => push(p, "dark", box(w, h, 0.06, 0, 0, 0).rotateZ(turn).translate(dx, 20.6 + dy, Math.sqrt(R * R - dx * dx) + 0.05));
  for (let k = 0; k < 12; k++) {
    const a = (k / 12) * Math.PI * 2;
    face(Math.sin(a) * 1.75, Math.cos(a) * 1.75, 0.13, 0.5, -a);
  }
  face(0, 0.6, 0.12, 1.3, 0);
  face(0.33, 0.2, 0.15, 0.85, -1.03);
  return p;
}
