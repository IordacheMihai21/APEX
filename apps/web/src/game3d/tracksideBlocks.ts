import * as THREE from "three";
import { type Side, fittedWalls, grow, sidesOf, slab } from "./rivieraFacade";

/** The big flat-roofed buildings beside a circuit: hospitality, team offices, halls and garages. */

/** metres to a window, and the texture's storeys: doors at ground level, then two floors of offices */
const BAY = 3;
const HALL_BAY = 5;
const SIZE = 1024;
const [COLS, ROWS] = [8, 4];

export type BlockPart = "glass" | "white" | "grey" | "frame" | "rail" | "sheet" | "door" | "accent";

const canvas = () => {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  return [c, c.getContext("2d")!] as const;
};
const texture = (c: HTMLCanvasElement, colour: boolean) => {
  const t = new THREE.CanvasTexture(c);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
};

/**
 * Rooms seen through the glass, no two alike: 8 windows by 4 storeys, the lowest with doors. Lit ceilings, blinds at
 * their own heights, furniture against the back wall. `lit` is the same rooms on black, for after dark.
 */
export function roomTextures(): { map: THREE.CanvasTexture; lit: THREE.CanvasTexture } {
  const [c, g] = canvas();
  const [lc, l] = canvas();
  let seed = 5231;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const [w, h] = [SIZE / COLS, SIZE / ROWS];
  l.fillStyle = "#000";
  l.fillRect(0, 0, SIZE, SIZE);
  for (let row = 0; row < ROWS; row++)
    for (let k = 0; k < COLS; k++) {
      const [x, y] = [k * w, row * h];
      const ground = row === ROWS - 1;
      const on = rnd() < 0.55;
      const room = g.createLinearGradient(0, y, 0, y + h);
      const warm = rnd() < 0.3 ? [56, 52, 47] : [44, 53, 61];
      const tone = (m: number) => `rgb(${warm.map((v) => Math.round(v * m * (on ? 1.35 : 0.75))).join(",")})`;
      room.addColorStop(0, tone(1.25));
      room.addColorStop(0.55, tone(0.85));
      room.addColorStop(1, tone(0.5));
      g.fillStyle = room;
      g.fillRect(x, y, w, h);
      if (on) {
        const glow = l.createLinearGradient(0, y, 0, y + h);
        glow.addColorStop(0, rnd() < 0.7 ? "#d9b070" : "#b9c6cf");
        glow.addColorStop(1, "#3a2c1a");
        l.fillStyle = glow;
        l.fillRect(x + 3, y + 8, w - 6, h - 12);
      }
      // ceiling lights running away from the window
      g.fillStyle = on ? "rgba(255,240,208,0.95)" : "rgba(150,156,158,0.35)";
      for (const f of [0.25, 0.7]) {
        g.beginPath();
        g.moveTo(x + w * f, y + h * 0.05);
        g.lineTo(x + w * (f + 0.1), y + h * 0.05);
        g.lineTo(x + w * (0.52 + (f - 0.5) * 0.4), y + h * 0.17);
        g.lineTo(x + w * (0.48 + (f - 0.5) * 0.4), y + h * 0.17);
        g.fill();
      }
      // what stands in the room
      for (let n = 0; n < 4; n++) {
        const fh = h * (0.12 + rnd() * 0.24);
        g.fillStyle = `rgba(${rnd() < 0.3 ? "150,146,138" : "18,20,23"},${0.4 + rnd() * 0.4})`;
        g.fillRect(x + rnd() * w * 0.8, y + h - fh, w * (0.1 + rnd() * 0.25), fh);
      }
      if (!ground && rnd() < 0.45) {
        const drawn = h * (0.12 + rnd() * 0.5);
        g.fillStyle = "#b9bab4";
        g.fillRect(x + 4, y, w - 8, drawn);
        g.fillStyle = "rgba(70,72,72,0.35)";
        for (let s = 5; s < drawn; s += 7) g.fillRect(x + 4, y + s, w - 8, 1.5);
        l.fillStyle = "rgba(0,0,0,0.6)";
        l.fillRect(x, y, w, drawn);
      }
      // the sky in the upper panes
      const sky = g.createLinearGradient(x, y, x + w, y + h);
      sky.addColorStop(0, `rgba(190,212,226,${0.1 + rnd() * 0.2})`);
      sky.addColorStop(0.6, "rgba(190,212,226,0)");
      g.fillStyle = sky;
      g.fillRect(x, y, w, h);
      if (ground && k % 4 === 1) {
        // a pair of doors
        g.strokeStyle = "#1a1d20";
        g.lineWidth = 6;
        g.strokeRect(x + w * 0.12, y + h * 0.3, w * 0.38, h * 0.7);
        g.strokeRect(x + w * 0.5, y + h * 0.3, w * 0.38, h * 0.7);
        g.fillStyle = "#c9ccce";
        g.fillRect(x + w * 0.44, y + h * 0.6, 4, h * 0.14);
        g.fillRect(x + w * 0.54, y + h * 0.6, 4, h * 0.14);
      }
    }
  return { map: texture(c, true), lit: texture(lc, true) };
}

/** Upright-ribbed metal sheet, 5 m of it, near-white so the material tints it: dirt at its foot, streaks from its edge. */
export function sheetTexture(): THREE.CanvasTexture {
  const [c, g] = canvas();
  let seed = 811;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  g.fillStyle = "#eceeed";
  g.fillRect(0, 0, SIZE, SIZE);
  const rib = SIZE / 20;
  for (let k = 0; k < 20; k++) {
    g.fillStyle = "rgba(40,46,52,0.34)";
    g.fillRect(k * rib, 0, rib * 0.16, SIZE);
    g.fillStyle = "rgba(255,255,255,0.8)";
    g.fillRect(k * rib + rib * 0.16, 0, rib * 0.1, SIZE);
    g.fillStyle = "rgba(40,46,52,0.12)";
    g.fillRect(k * rib + rib * 0.55, 0, rib * 0.1, SIZE);
  }
  for (let n = 0; n < 70; n++) {
    const len = SIZE * (0.1 + rnd() * 0.5);
    const s = g.createLinearGradient(0, 0, 0, len);
    s.addColorStop(0, `rgba(72,66,56,${rnd() * 0.16})`);
    s.addColorStop(1, "rgba(72,66,56,0)");
    g.fillStyle = s;
    g.fillRect(rnd() * SIZE, 0, 3 + rnd() * 14, len);
  }
  const foot = g.createLinearGradient(0, SIZE * 0.8, 0, SIZE);
  foot.addColorStop(0, "rgba(84,76,62,0)");
  foot.addColorStop(1, "rgba(84,76,62,0.34)");
  g.fillStyle = foot;
  g.fillRect(0, SIZE * 0.8, SIZE, SIZE * 0.2);
  return texture(c, true);
}

/** upright bars or panels standing out from the sides, `w` wide and from `d0` to `d1` out, at each of `places` (m along a side) */
export function uprights(sides: Side[], places: (s: Side) => number[], w: number, d0: number, d1: number, y0: number, y1: number): THREE.BufferGeometry | null {
  const pos: number[] = [];
  const uv: number[] = [];
  for (const s of sides)
    for (const t of places(s)) {
      const p = (along: number, out: number): [number, number] => [s.a[0] + s.tx * along + s.ox * out, s.a[1] + s.ty * along + s.oy * out];
      const [a0, a1, b0, b1] = [p(t - w / 2, d0), p(t - w / 2, d1), p(t + w / 2, d0), p(t + w / 2, d1)];
      for (const [q, r] of [[a0, a1], [a1, b1], [b1, b0]]) {
        const len = Math.hypot(r[0] - q[0], r[1] - q[1]);
        const c = [[...q, y0, 0, 0], [...r, y0, len, 0], [...r, y1, len, y1 - y0], [...q, y1, 0, y1 - y0]];
        for (const k of [0, 1, 2, 0, 2, 3]) pos.push(c[k][0], c[k][2], -c[k][1]), uv.push(c[k][3], c[k][4]);
      }
    }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** walls whose texture runs once round per `across` windows and `up` storeys, storey `floor` counted from the ground */
function storey(sides: Side[], y0: number, y1: number, floor: number): THREE.BufferGeometry {
  const g = fittedWalls(sides, y0, y1, 0);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  const row = floor === 0 ? 0 : 1 + ((floor - 1) % (ROWS - 1));
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / (BAY * COLS), (row + uv.getY(i) / (y1 - y0)) / ROWS);
  return g;
}

export interface Block {
  /** the footprint, closed or not */
  flat: number[];
  /** its lowest corner's height, and how tall it stands over it */
  base: number;
  h: number;
  /** 0..1, its own: chooses between looks */
  pick: number;
  /** near enough to be seen in relief */
  fine: boolean;
}

/**
 * Hospitality or offices: storeys of glass, each floor's edge standing out from it. One in two has a terrace round every
 * floor with a rail and slim columns, the others bands of white panels with the windows set back between them.
 */
export function glassBlock({ flat, base, h, pick, fine }: Block, put: (part: BlockPart, g: THREE.BufferGeometry) => void): void {
  const ring = open(flat);
  const sides = sidesOf(ring, BAY);
  const storeys = Math.max(1, Math.round(h / 3.5));
  const H = h / storeys;
  const terraces = pick < 0.5;
  const windows = sides.filter((s) => s.bays);
  for (let f = 0; f < storeys; f++) put("glass", storey(windows, base + f * H, base + (f + 1) * H, f));
  const blind = sides.filter((s) => !s.bays);
  if (blind.length) put("white", fittedWalls(blind, base, base + h, 0));
  // (the ground falls away under it: a plinth down to the lowest corner)
  put("grey", slab(ring, grow(ring, 0.12), base - 1.5, base + 0.18));
  const every = (n: number, from = 0) => (s: Side) => Array.from({ length: Math.floor((s.bays * n) / 2) + 1 }, (_, k) => from + (k * 2 * s.len) / (s.bays * n)).filter((t) => t <= s.len + 0.01);
  const deep = terraces ? 1.3 : 0.24;
  for (let f = 1; f <= storeys; f++) {
    const y = base + f * H;
    const top = f === storeys;
    if (terraces) {
      const edge = grow(ring, top ? deep + 0.5 : deep);
      put("white", slab(ring, edge, y - 0.32, top ? y + 0.12 : y));
      if (fine && !top) put("rail", railing(grow(ring, deep - 0.08), y, y + 1.05));
    } else put("white", slab(ring, grow(ring, deep), y - 0.45, top ? y + 0.55 : y + 0.75));
  }
  if (!terraces) put(pick < 0.75 ? "accent" : "grey", slab(ring, grow(ring, deep + 0.05), base + H - 0.62, base + H - 0.45));
  if (!fine) return;
  put("frame", uprights(windows, every(2), 0.09, -0.02, 0.1, base, base + h)!);
  if (terraces) put("grey", uprights(windows, every(1), 0.2, deep - 0.45, deep - 0.25, base - 1, base + h)!);
  // the stair tower: a blank panel over the roof line, by the end of the longest side
  const long = windows.reduce((a, b) => (b.len > a.len ? b : a));
  if (long.len > 14) {
    const t = pick * 97 % 1 < 0.5 ? 2.6 : long.len - 2.6;
    const p = (along: number, out: number) => [long.a[0] + long.tx * along + long.ox * out, long.a[1] + long.ty * along + long.oy * out];
    const tower = [p(t - 2, -4), p(t + 2, -4), p(t + 2, deep + 0.35), p(t - 2, deep + 0.35)].flat();
    put("white", slab(grow(tower, -1.9), tower, base - 1, base + h + 1.6));
    put("grey", uprights([long], () => [t], 1.1, deep + 0.3, deep + 0.4, base + 0.6, base + h + 0.9)!);
  }
}

/** A hall, a store or a row of garages: ribbed sheet on a concrete foot, a strip of windows under the eaves, roller doors. */
export function hallBlock({ flat, base, h, pick, fine }: Block, garages: boolean, put: (part: BlockPart, g: THREE.BufferGeometry) => void): void {
  const ring = open(flat);
  const sides = sidesOf(ring, HALL_BAY);
  const walls = fittedWalls(sides, base, base + h, 0);
  const uv = walls.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) / HALL_BAY, uv.getY(i) / h);
  put("sheet", walls);
  put("grey", slab(ring, grow(ring, 0.1), base - 1.5, base + 0.7));
  put("accent", slab(ring, grow(ring, 0.14), base + h - 0.5, base + h + 0.25));
  const long = sides.filter((s) => s.len > 12);
  // the strip of windows, set in a frame
  const mid = (s: Side) => [s.len / 2];
  if (!garages) for (const s of long) put("frame", uprights([s], mid, s.len - 3, 0, 0.05, base + h - 1.9, base + h - 0.8)!);
  const doorway = (s: Side) => Array.from({ length: s.bays }, (_, k) => ((k + 0.5) * s.len) / s.bays).filter((_, k) => garages || k % 4 === Math.floor(pick * 4));
  const tall = Math.min(garages ? 3 : 4.2, h - 2.3);
  const doors = uprights(long, doorway, 3.6, 0, 0.12, base, base + tall);
  if (doors) put("door", doors);
  if (!fine) return;
  for (const side of [-1.92, 1.92]) {
    const jamb = uprights(long, (s) => doorway(s).map((t) => t + side), 0.22, 0, 0.22, base, base + tall + 0.2);
    if (jamb) put("grey", jamb);
  }
  // the frame behind the sheet shows as a downpipe at every other bay
  const pipes = uprights(long, (s) => Array.from({ length: Math.floor(s.bays / 2) + 1 }, (_, k) => Math.min(s.len - 0.2, 0.2 + (k * 2 * s.len) / s.bays)), 0.14, 0, 0.2, base, base + h);
  if (pipes) put("grey", pipes);
}

const open = (flat: number[]) => (flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1] ? flat.slice(0, -2) : flat);

/** a rail round the edge, u in metres along it and v from 0 to 1 up it */
function railing(ring: number[], y0: number, y1: number): THREE.BufferGeometry {
  const g = fittedWalls(sidesOf(ring, 1), y0, y1, 0);
  const uv = g.getAttribute("uv") as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) / (y1 - y0));
  return g;
}
