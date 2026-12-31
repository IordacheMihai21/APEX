import * as THREE from "three";
import { yieldIfLong } from "./quiet";
import { groundAt, inside, polygon } from "./geometry";
import { fittedWalls, sidesOf } from "./rivieraFacade";

/**
 * Monaco's famous buildings, dressed on their real OpenStreetMap footprints: the Casino with its two turrets and clock,
 * the Hotel de Paris under its slate mansard, the Cafe de Paris, the Prince's Palace with its battlements, the
 * Oceanographic Museum and the cathedral. The map gives most of them no height, so the heights here are estimates.
 */
export interface MonacoLandmark {
  id: "casino" | "hotel" | "cafe" | "palace" | "museum" | "cathedral";
  /** a point inside the footprint */
  at: [number, number];
  h: number;
  facade: "tall" | "floors" | "plain";
  /** a sloped roof set back from the walls: its rise, and what it's covered in */
  mansard?: { rise: number; cover: "copper" | "slate" };
}
const LANDMARKS: MonacoLandmark[] = [
  { id: "casino", at: [255.3, 224.1], h: 16, facade: "tall", mansard: { rise: 4.5, cover: "copper" } },
  { id: "hotel", at: [146.2, 185.2], h: 20, facade: "floors", mansard: { rise: 5, cover: "slate" } },
  { id: "cafe", at: [216.4, 302.1], h: 9, facade: "tall", mansard: { rise: 2.5, cover: "slate" } },
  { id: "palace", at: [-416.1, -644.2], h: 15, facade: "plain" },
  { id: "museum", at: [19.5, -709.5], h: 24, facade: "tall" },
  { id: "cathedral", at: [-205.6, -746.5], h: 20, facade: "tall", mansard: { rise: 5, cover: "slate" } },
];
export const monacoLandmark = (flat: number[]) => LANDMARKS.find((l) => inside(flat, l.at[0], l.at[1])) ?? null;

export type LandmarkMaterials = Record<"tall" | "floors" | "plain" | "stone" | "copper" | "slate" | "glass" | "gold" | "clock" | "roof" | "rampart", THREE.Material>;

export function landmarkMaterials(plainFacade: THREE.Texture, keep: <T extends { dispose(): void }>(x: T) => T): LandmarkMaterials {
  const facade = (w: number, h: number) => {
    const t = keep(belleEpoque());
    t.repeat.set(1 / w, 1 / h);
    return t;
  };
  const std = (p: THREE.MeshStandardMaterialParameters) => keep(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, ...p }));
  return {
    tall: std({ map: facade(5, 7.5), color: "#f3e6c8", roughness: 0.85 }),
    floors: std({ map: facade(4, 3.8), color: "#f6efdf", roughness: 0.85 }),
    plain: std({ map: plainFacade, color: "#efd9b4", roughness: 0.9 }),
    stone: std({ color: "#e9dcc0", roughness: 0.85 }),
    copper: std({ color: "#7fa596", roughness: 0.6, metalness: 0.15 }),
    slate: std({ color: "#565c63", roughness: 0.6, metalness: 0.1 }),
    rampart: std({ color: "#dcc391", roughness: 0.95 }),
    roof: std({ color: "#a9a59c", roughness: 0.95 }),
    glass: std({ color: "#20272d", roughness: 0.15, metalness: 0.4 }),
    gold: std({ color: "#c9a24a", roughness: 0.3, metalness: 0.9 }),
    clock: std({ map: keep(clockFace()), roughness: 0.5 }),
  };
}

/** How far the walls rise above the footprint's lowest ground: these stand on slopes, their height counted from the square */
export function landmarkHeight(l: MonacoLandmark, flat: number[]): number {
  const g = Array.from({ length: flat.length / 2 }, (_, i) => groundAt(flat[2 * i], flat[2 * i + 1]));
  return Math.max(...g) - Math.min(...g) + l.h;
}

type Put = (m: THREE.Material, g: THREE.BufferGeometry) => void;

/** the size of one painted bay (m), see landmarkMaterials */
const BAYS = { tall: [5, 7.5], floors: [4, 3.8] } as const;

/**
 * The walls of a landmark beside the circuit, every side a whole number of its painted bays counted down from the
 * cornice, with the mouldings standing out over the paint: pilasters, a cornice on each floor, arches and balustrades.
 */
export async function landmarkFront(l: MonacoLandmark, flat: number[], mats: LandmarkMaterials, put: Put): Promise<void> {
  if (l.facade === "plain") return;
  const [w, h] = BAYS[l.facade];
  const ring = flat[0] === flat[flat.length - 2] && flat[1] === flat[flat.length - 1] ? flat.slice(0, -2) : flat;
  const heights = Array.from({ length: ring.length / 2 }, (_, i) => groundAt(ring[2 * i], ring[2 * i + 1]));
  const [low, top] = [Math.min(...heights), Math.max(...heights) + l.h];
  const sides = sidesOf(ring, w);
  put(mats[l.facade], fittedWalls(sides, low - 1, top, low - 1 - top));
  // the painted bay is 256 by 384
  const [px, py] = [w / 256, h / 384];
  const y = (v: number) => (384 - v) * py;
  const arch = (r: number, path: THREE.Path) => {
    path.moveTo(-r * px, y(336));
    path.lineTo(-r * px, y(132));
    for (let k = 1; k <= 10; k++) path.lineTo(-Math.cos((k * Math.PI) / 10) * r * px, y(132) + Math.sin((k * Math.PI) / 10) * r * py);
    path.lineTo(r * px, y(336));
    path.closePath();
  };
  const moulding = new THREE.Shape();
  arch(74, moulding);
  const hole = new THREE.Path();
  arch(57, hole);
  // (open at its foot, behind the balustrade)
  moulding.holes.push(hole);
  const parts: THREE.BufferGeometry[] = [new THREE.ExtrudeGeometry(moulding, { depth: 0.2, bevelEnabled: false })];
  const bar = (wide: number, high: number, deep: number, x: number, up: number, out: number) => parts.push(new THREE.BoxGeometry(wide, high, deep).translate(x, up + high / 2, out));
  bar(28 * px, 34 * py, 0.32, 0, y(84), 0.16);
  bar(168 * px, 10 * py, 0.2, 0, y(305), 0.42);
  bar(168 * px, 14 * py, 0.5, 0, y(352), 0.27);
  for (let k = 0; k < 8; k++) bar(7 * px, 38 * py, 0.1, (-73 + k * 21) * px, y(342), 0.42);
  for (const s of sides) {
    const turn = Math.atan2(s.ox, -s.oy);
    const stand = (g: THREE.BufferGeometry, t: number, up: number) => {
      g.rotateY(turn).translate(s.a[0] + s.tx * t, up, -(s.a[1] + s.ty * t));
      put(mats.stone, g);
    };
    for (let f = 0; top - (f + 1) * h > low - h; f++) {
      await yieldIfLong();
      const foot = top - (f + 1) * h;
      if (f) stand(new THREE.BoxGeometry(s.len + 0.6, 26 * py, 0.6).translate(0, y(26) + 13 * py, 0), s.len / 2, foot);
      // (a window needs its foot out of the ground)
      if (foot + y(352) < low) continue;
      for (let b = 0; b < s.bays; b++) for (const p of parts) stand(p.clone(), ((b + 0.5) * s.len) / s.bays, foot);
    }
    for (let b = 0; s.bays && b <= s.bays; b++) stand(new THREE.BoxGeometry(48 * px, top - low, 0.4), (b * s.len) / s.bays, (top + low) / 2);
  }
  for (const p of parts) p.dispose();
}

/** Everything above the walls: cornice, mansard, dormers, turrets, battlements. */
export function dressLandmark(l: MonacoLandmark, flat: number[], mats: LandmarkMaterials, put: Put): void {
  const pts: [number, number][] = [];
  for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  const top = Math.max(...pts.map(([x, y]) => groundAt(x, y))) + l.h;
  // outward is to the right of an anticlockwise ring's edges
  const ccw = pts.reduce((a, p, i) => a + p[0] * pts[(i + 1) % pts.length][1] - pts[(i + 1) % pts.length][0] * p[1], 0) > 0 ? 1 : -1;
  /** a box on the plan: centre, size along and across the heading, bottom and height */
  const box = (m: THREE.Material, x: number, y: number, a: number, along: number, across: number, y0: number, h: number) => {
    const g = new THREE.BoxGeometry(along, h, across);
    g.rotateY(a);
    g.translate(x, y0 + h / 2, -y);
    put(m, g);
  };
  const edges = pts.map((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
    const dir: [number, number] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    return { p, len, dir, out: [dir[1] * ccw, -dir[0] * ccw] as [number, number], a: Math.atan2(dir[1], dir[0]) };
  });

  // a cornice all round, a little proud of the wall
  for (const e of edges) box(mats.stone, e.p[0] + (e.dir[0] * e.len) / 2 + e.out[0] * 0.2, e.p[1] + (e.dir[1] * e.len) / 2 + e.out[1] * 0.2, e.a, e.len + 0.4, 0.8, top - 0.5, 0.7);

  if (l.mansard) {
    const { rise, cover } = l.mansard;
    const inset = rise * 0.55;
    const ring = pts.map(([x, y], i): [number, number] => {
      const a = edges[(i + pts.length - 1) % pts.length].out;
      const b = edges[i].out;
      const n = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1;
      return [x - ((a[0] + b[0]) / n) * inset, y - ((a[1] + b[1]) / n) * inset];
    });
    const pos: number[] = [];
    pts.forEach(([ax, ay], i) => {
      const k = (i + 1) % pts.length;
      const [bx, by] = pts[k];
      const [cx, cy] = ring[k];
      const [dx, dy] = ring[i];
      pos.push(ax, top, -ay, bx, top, -by, cx, top + rise, -cy, ax, top, -ay, cx, top + rise, -cy, dx, top + rise, -dy);
    });
    const slope = new THREE.BufferGeometry();
    slope.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    slope.setAttribute("uv", new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
    slope.computeVertexNormals();
    put(mats[cover], slope);
    const lid = polygon(ring.flat(), 0);
    if (lid) {
      const p = lid.getAttribute("position");
      for (let i = 0; i < p.count; i++) p.setY(i, top + rise);
      put(mats.roof, lid);
    }
    // dormer windows along the slope
    for (const e of edges)
      for (let d = 3; d < e.len - 2; d += 6) {
        const x = e.p[0] + e.dir[0] * d - e.out[0] * 1;
        const y = e.p[1] + e.dir[1] * d - e.out[1] * 1;
        const h = Math.min(2.4, rise * 0.7);
        box(mats.stone, x, y, e.a, 1.7, 1.8, top + 0.2, h);
        box(mats.glass, x + e.out[0] * 0.92, y + e.out[1] * 0.92, e.a, 1.05, 0.06, top + 0.5, h - 0.6);
      }
  }

  /** a bell-shaped cap on a turret, with a gilt finial */
  const cap = (x: number, y: number, r: number, y0: number, h: number, cover: THREE.Material) => {
    const g = new THREE.LatheGeometry([[1, 0], [0.98, 0.12], [0.8, 0.38], [0.5, 0.62], [0.24, 0.8], [0.1, 0.92], [0, 1]].map(([a, b]) => new THREE.Vector2(a * r, b * h)), 16);
    g.translate(x, y0, -y);
    put(cover, g);
    const f = new THREE.CylinderGeometry(0.05, 0.16, 2.2, 8);
    f.translate(x, y0 + h + 0.9, -y);
    put(mats.gold, f);
  };

  if (l.id === "casino") {
    // the entrance front on the square: two turrets with green copper caps, the clock on its pediment between them
    const [a, b] = [[205.6, 215.4], [225.1, 240.2]];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dir = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    const out = [-dir[1], dir[0]];
    const heading = Math.atan2(dir[1], dir[0]);
    const on = (d: number, off: number): [number, number] => [a[0] + dir[0] * d + out[0] * off, a[1] + dir[1] * d + out[1] * off];
    for (const d of [5, len - 5]) {
      const [x, y] = on(d, -2.4);
      box(mats.stone, x, y, heading, 5.4, 5.4, top - 1, 9);
      for (const [u, v] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {
        const [px, py] = [x + dir[0] * u * 2.7 + out[0] * v * 2.7, y + dir[1] * u * 2.7 + out[1] * v * 2.7];
        box(mats.glass, px, py, heading, v ? 1.7 : 0.12, v ? 0.12 : 1.7, top + 2.6, 3.8);
      }
      box(mats.stone, x, y, heading, 6.4, 6.4, top + 8, 0.7);
      cap(x, y, 2.9, top + 8.7, 6.5, mats.copper);
    }
    const [x, y] = on(len / 2, -0.4);
    box(mats.stone, x, y, heading, 7, 2.4, top - 0.5, 5.4);
    box(mats.stone, x, y, heading, 8, 3, top + 4.9, 0.6);
    const face = new THREE.CircleGeometry(1.5, 32);
    face.rotateY(Math.atan2(out[0], -out[1]));
    const [fx, fy] = on(len / 2, 0.86);
    face.translate(fx, top + 2.4, -fy);
    put(mats.clock, face);
    // the glass canopy over the doors
    const [mx, my] = on(len / 2, 1.2);
    box(mats.glass, mx, my, heading, 12, 3.2, top - l.h + 4.6, 0.18);
  } else if (l.id === "hotel") {
    // the round corner on the square, under its dome
    const drum = new THREE.CylinderGeometry(6.4, 6.4, 7, 24);
    drum.translate(184, top + 3, -160);
    put(mats.stone, drum);
    cap(179.3, 155.9, 7, top + 6.5, 8, mats.slate);
  } else if (l.id === "palace") {
    // battlements round the walls, and the square towers
    for (const e of edges)
      for (let d = 1; d < e.len; d += 2.6) box(mats.rampart, e.p[0] + e.dir[0] * d, e.p[1] + e.dir[1] * d, e.a, 1.4, 0.7, top + 0.2, 1.5);
    const xs = pts.map((p) => p[0] + p[1]);
    const ys = pts.map((p) => p[0] - p[1]);
    for (const k of [xs.indexOf(Math.max(...xs)), xs.indexOf(Math.min(...xs)), ys.indexOf(Math.max(...ys)), ys.indexOf(Math.min(...ys))]) {
      const [x, y] = pts[k];
      const a = edges[k].a;
      box(mats.rampart, x, y, a, 9, 9, top - l.h - 25, l.h + 33);
      for (const u of [-3.8, -1.3, 1.3, 3.8]) for (const v of [-3.8, 3.8]) {
        const c = Math.cos(a), s = Math.sin(a);
        box(mats.rampart, x + u * c - v * s, y + u * s + v * c, a, 1.3, 0.7, top + 8, 1.4);
        box(mats.rampart, x - v * c - u * s, y - v * s + u * c, a, 0.7, 1.3, top + 8, 1.4);
      }
    }
  }
}

/** One bay of a Belle Epoque facade: pilasters, a tall arched window with a keystone and a balustrade, a cornice. */
function belleEpoque(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 384;
  const g = c.getContext("2d")!;
  g.fillStyle = "#f6f1e6";
  g.fillRect(0, 0, 256, 384);
  // rusticated joints
  g.fillStyle = "rgba(90,70,40,0.10)";
  for (let y = 40; y < 384; y += 24) g.fillRect(0, y, 256, 2);
  const shade = (x: number, y: number, w: number, h: number, a: number) => {
    g.fillStyle = `rgba(80,60,35,${a})`;
    g.fillRect(x, y, w, h);
  };
  // the cornice, its shadow under it
  g.fillStyle = "#fffaf0";
  g.fillRect(0, 0, 256, 26);
  shade(0, 26, 256, 10, 0.35);
  for (let x = 4; x < 256; x += 16) shade(x, 12, 8, 10, 0.22);
  // pilasters at the bay's edges
  g.fillStyle = "#fffaf0";
  for (const x of [0, 232]) g.fillRect(x, 36, 24, 348);
  shade(24, 36, 5, 348, 0.22);
  shade(227, 36, 5, 348, 0.12);
  // the arched window in its moulded frame
  const arch = (r: number, bottom: number, fill: string) => {
    g.fillStyle = fill;
    g.beginPath();
    g.moveTo(128 - r, bottom);
    g.lineTo(128 - r, 132);
    g.arc(128, 132, r, Math.PI, 0);
    g.lineTo(128 + r, bottom);
    g.fill();
  };
  arch(72, 336, "#fffaf0");
  arch(62, 336, "rgba(80,60,35,0.35)");
  arch(56, 336, "#26313a");
  const sky = g.createLinearGradient(0, 80, 0, 330);
  sky.addColorStop(0, "rgba(190,215,235,0.55)");
  sky.addColorStop(1, "rgba(120,140,150,0.05)");
  arch(56, 336, "#26313a");
  g.save();
  g.clip();
  g.fillStyle = sky;
  g.fillRect(72, 76, 112, 260);
  g.restore();
  g.fillStyle = "#e9e2d2";
  g.fillRect(125, 78, 6, 258);
  for (const y of [132, 200, 268]) g.fillRect(72, y, 112, 5);
  g.fillStyle = "#fffaf0";
  g.beginPath();
  g.moveTo(114, 52);
  g.lineTo(142, 52);
  g.lineTo(137, 84);
  g.lineTo(119, 84);
  g.fill();
  // the balustrade
  g.fillRect(48, 296, 160, 9);
  g.fillRect(48, 340, 160, 10);
  for (let x = 54; x < 204; x += 14) g.fillRect(x, 304, 7, 38);
  shade(44, 350, 168, 9, 0.3);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function clockFace(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c9a24a";
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#f8f5ea";
  g.beginPath();
  g.arc(64, 64, 55, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = "#1c1c1c";
  g.lineWidth = 4;
  for (let h = 0; h < 12; h++) {
    const a = (h * Math.PI) / 6;
    g.beginPath();
    g.moveTo(64 + Math.sin(a) * 44, 64 - Math.cos(a) * 44);
    g.lineTo(64 + Math.sin(a) * 52, 64 - Math.cos(a) * 52);
    g.stroke();
  }
  // three o'clock: when the race starts
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(64, 26);
  g.lineTo(64, 64);
  g.lineTo(90, 64);
  g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
