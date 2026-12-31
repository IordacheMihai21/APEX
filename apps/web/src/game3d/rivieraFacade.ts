import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** a floor's height on Monaco's flats (m); a texture covers 4 bays of 3 m by 4 floors */
export const FLOOR = 3.2;
const BAY = 3;
const SIZE = 1024;

type Kind = "classic" | "modern" | "terrace";
export const FACADES: Kind[] = ["classic", "modern", "terrace"];
const SHUTTERS = ["#7f8f86", "#8c948f", "#9aa39a"];
const AWNINGS = ["#b98d5e", "#4f6d63", "#c9b893", "#8a4f45"];

/** A window painted on a facade texture: its bay and floor there (floors counted up from the ground), its size and foot (m). */
export interface Opening {
  bay: number;
  floor: number;
  w: number;
  h: number;
  foot: number;
  /** shutters folded back or closed, an awning over it, or nothing */
  dress: "open" | "closed" | "awning" | "";
  tint: number;
}

/**
 * A block of flats' wall, 12 m by four floors, no two windows alike (with `relief`, no painted awnings: see dressFronts): classic (shuttered French windows, stone surrounds
 * and cornices), modern (wide sliding panes between plain piers) or terrace (glass from wall to wall in the shade of the
 * balcony over it). Near-white, so the material's colour tints the plaster. With it, where the wall is smooth (glass).
 */
export function facadeTextures(kind: Kind, relief = false): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; openings: Opening[] } {
  const openings: Opening[] = [];
  let seed = { classic: 977, modern: 4211, terrace: 7919 }[kind];
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canvas = () => {
    const c = document.createElement("canvas");
    c.width = c.height = SIZE;
    return [c, c.getContext("2d")!] as const;
  };
  const [cc, g] = canvas();
  const [rc, r] = canvas();
  const mx = SIZE / (BAY * 4);
  const my = SIZE / (FLOOR * 4);
  /** in metres: x along, y down from the top */
  const box = (x: number, y: number, w: number, h: number, fill: string | CanvasGradient) => {
    g.fillStyle = fill;
    g.fillRect(x * mx, y * my, w * mx, h * my);
  };
  const shade = (x: number, y: number, w: number, h: number, a: number) => {
    const s = g.createLinearGradient(0, y * my, 0, (y + h) * my);
    s.addColorStop(0, `rgba(25,24,30,${a})`);
    s.addColorStop(1, "rgba(25,24,30,0)");
    box(x, y, w, h, s);
  };
  g.fillStyle = "#efece5";
  g.fillRect(0, 0, SIZE, SIZE);
  r.fillStyle = "#00e000";
  r.fillRect(0, 0, SIZE, SIZE);
  // weathered plaster: broad blotches, a fine grain, rain streaks
  for (let i = 0; i < 90; i++) {
    const [x, y, q] = [rnd() * SIZE, rnd() * SIZE, 40 + rnd() * 120];
    const b = g.createRadialGradient(x, y, 0, x, y, q);
    b.addColorStop(0, `rgba(${rnd() < 0.5 ? "120,105,85" : "255,255,250"},${0.03 + rnd() * 0.05})`);
    b.addColorStop(1, "rgba(120,105,85,0)");
    g.fillStyle = b;
    g.fillRect(x - q, y - q, q * 2, q * 2);
  }
  for (let i = 0; i < 9000; i++) {
    g.fillStyle = `rgba(80,68,52,${rnd() * 0.07})`;
    g.fillRect(rnd() * SIZE, rnd() * SIZE, 1 + rnd() * 2, 1 + rnd() * 2);
  }
  const pane = (x: number, y: number, w: number, h: number) => {
    // the wall's thickness round the opening, then the frame, then the room behind the glass
    box(x - 0.05, y - 0.05, w + 0.1, h + 0.05, "#8d877c");
    box(x, y, w, h, "#e9e8e4");
    const leaves = w > 1.7 ? 3 : 2;
    const lw = (w - 0.06) / leaves;
    const lit = rnd();
    for (let k = 0; k < leaves; k++) {
      const [gx, gy, gw, gh] = [x + 0.06 + k * lw, y + 0.07, lw - 0.06, h - 0.13];
      const sky = g.createLinearGradient(gx * mx, gy * my, (gx + gw) * mx, (gy + gh) * my);
      sky.addColorStop(0, lit < 0.5 ? "#7d95a5" : "#566773");
      sky.addColorStop(0.45, "#33404a");
      sky.addColorStop(1, "#1c2329");
      box(gx, gy, gw, gh, sky);
      r.fillStyle = "#002600";
      r.fillRect(gx * mx, gy * my, gw * mx, gh * my);
      if (rnd() < 0.4) box(gx + (rnd() < 0.5 ? 0 : gw * 0.55), gy, gw * 0.45, gh, `rgba(225,218,204,${0.35 + rnd() * 0.4})`);
    }
    // a roller blind part of the way down
    if (rnd() < 0.35) {
      const down = h * (0.15 + rnd() * 0.65);
      box(x + 0.03, y + 0.03, w - 0.06, down, "#d9d5ca");
      r.fillStyle = "#00c800";
      r.fillRect(x * mx, y * my, w * mx, down * my);
      for (let s = 0.08; s < down; s += 0.08) box(x + 0.03, y + s, w - 0.06, 0.018, "rgba(70,65,58,0.35)");
    }
    shade(x, y, w, 0.5, 0.65);
  };
  for (let f = 0; f < 4; f++) {
    const top = f * FLOOR;
    if (kind === "terrace") {
      box(0, top, 12, FLOOR, "rgba(40,38,40,0.16)");
      for (let b = 0; b < 4; b++) {
        pane(b * BAY + 0.18, top + 0.55, BAY - 0.36, 2.5);
        openings.push({ bay: b, floor: 3 - f, w: BAY - 0.36, h: 2.5, foot: FLOOR - 3.05, dress: "", tint: 0 });
      }
      // the wall is in the shade of the balcony over it
      shade(0, top, 12, 2.2, 0.55);
      box(0, top, 12, 0.28, "#f2efe8");
      continue;
    }
    for (let b = 0; b < 4; b++) {
      const mid = (b + 0.5) * BAY;
      if (kind === "modern") {
        // a bathroom's small window now and then between the wide ones
        const [x, y, w, h] = rnd() < 0.16 ? [0.35, 0.9, 0.7, 0.9] : [1.05, 0.75, 2.1, rnd() < 0.5 ? 2.2 : 1.5];
        pane(mid - x, top + y, w, h);
        const opening: Opening = { bay: b, floor: 3 - f, w, h, foot: FLOOR - y - h, dress: "", tint: 0 };
        openings.push(opening);
        if (rnd() < 0.22) {
          // an awning, out over the window
          opening.tint = Math.floor(rnd() * 4);
          opening.dress = "awning";
          const c = AWNINGS[opening.tint];
          if (relief) continue;
          shade(mid - 1.2, top + 1.35, 2.4, 0.7, 0.4);
          for (let k = 0; k < 12; k++) box(mid - 1.2 + k * 0.2, top + 0.6, 0.2, 0.75, k % 2 ? "#ece6d8" : c);
        }
        continue;
      }
      const [x, y, w, h] = [mid - 0.55, top + 0.7, 1.1, 2.3];
      box(x - 0.14, y - 0.14, w + 0.28, h + 0.14, "#f8f5ee");
      box(x - 0.24, y - 0.27, w + 0.48, 0.13, "#fbf8f2");
      shade(x - 0.24, y - 0.14, w + 0.48, 0.18, 0.35);
      pane(x, y, w, h);
      // louvred shutters, folded back or closed
      const tint = Math.floor(rnd() * 3);
      const green = SHUTTERS[tint];
      const leaf = (lx: number) => {
        box(lx + 0.05, y + 0.05, 0.52, h, "rgba(30,28,30,0.28)");
        box(lx, y, 0.5, h, green);
        for (let s = 0.1; s < h - 0.08; s += 0.075) box(lx + 0.06, y + s, 0.38, 0.028, "rgba(20,26,22,0.4)");
      };
      const closed = rnd() < 0.24;
      openings.push({ bay: b, floor: 3 - f, w, h, foot: FLOOR - 3, dress: closed ? "closed" : "open", tint });
      if (closed) [x, x + 0.55].forEach(leaf);
      else [x - 0.62, x + w + 0.12].forEach(leaf);
      // a wrought-iron rail across the foot of the window
      box(x - 0.1, y + 1.35, w + 0.2, 0.045, "#33363a");
      for (let k = 0; k <= 11; k++) box(x - 0.08 + (k * (w + 0.14)) / 11, y + 1.35, 0.022, h - 1.35, "#3a3d41");
    }
    // the string course between the floors, with its shadow and the dirt that runs from it
    box(0, top, 12, 0.2, "#f7f4ed");
    shade(0, top + 0.2, 12, 0.22, 0.4);
    for (let k = 0; k < 14; k++) shade(rnd() * 12, top + 0.2, 0.04 + rnd() * 0.12, 0.5 + rnd() * 1.6, 0.12 + rnd() * 0.12);
  }
  const finish = (c: HTMLCanvasElement, colour: boolean) => {
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(1 / (BAY * 4), 1 / (FLOOR * 4));
    // walls start 1 m under the ground (see extrude): the floors are counted from the ground
    t.offset.y = -1 / (FLOOR * 4);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  };
  return { map: finish(cc, true), roughnessMap: finish(rc, false), openings };
}

/** A shop front, 6 m by one floor: tall glass between stone piers under a sign board, its awning's shade across the top. */
export function shopTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 768;
  c.height = 384;
  const g = c.getContext("2d")!;
  g.fillStyle = "#cfc8ba";
  g.fillRect(0, 0, 768, 384);
  for (const [x, sign, warm] of [[0, "#23282d", "#b89a6c"], [384, "#4a2f2a", "#8fa0a8"]] as const) {
    g.fillStyle = sign;
    g.fillRect(x + 34, 26, 316, 46);
    const s = g.createLinearGradient(0, 80, 0, 360);
    s.addColorStop(0, "#15191d");
    s.addColorStop(0.55, "#2c343a");
    s.addColorStop(1, warm);
    g.fillStyle = s;
    g.fillRect(x + 34, 82, 316, 278);
    g.fillStyle = "#1a1d20";
    for (const k of [34, 136, 242, 344]) g.fillRect(x + k, 82, 6, 278);
    g.fillRect(x + 34, 150, 316, 5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(1 / 6, 1 / FLOOR);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A balcony rail's thin uprights (alpha), 1 m by 1 m. */
export function railAlpha(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 128, 9);
  g.fillRect(0, 112, 128, 6);
  for (let x = 4; x < 128; x += 16) g.fillRect(x, 0, 4, 128);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** A footprint (x, y pairs) grown `out` metres outwards, each corner along its two walls' normals. */
export function grow(flat: number[], out: number): number[] {
  const n = flat.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) area += flat[2 * i] * flat[(2 * i + 3) % (2 * n)] - flat[(2 * i + 2) % (2 * n)] * flat[2 * i + 1];
  const s = Math.sign(area) * out;
  const normal = (i: number): [number, number] => {
    const [dx, dy] = [flat[(2 * i + 2) % (2 * n)] - flat[2 * i], flat[(2 * i + 3) % (2 * n)] - flat[2 * i + 1]];
    const l = Math.hypot(dx, dy) || 1;
    return [dy / l, -dx / l];
  };
  return Array.from({ length: n }, (_, i) => {
    const [a, b] = [normal((i + n - 1) % n), normal(i)];
    // a sharp corner reaches no further than twice as far out
    const k = s / Math.max(0.5, 1 + a[0] * b[0] + a[1] * b[1]);
    return [flat[2 * i] + (a[0] + b[0]) * k, flat[2 * i + 1] + (a[1] + b[1]) * k];
  }).flat();
}

/** A balcony slab right round a building, from its wall `a` out to `b` (same corners), its underside at y0 and top at y1. */
export function slab(a: number[], b: number[], y0: number, y1: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const n = a.length / 2;
  const quad = (p: number[][]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(p[k][0], p[k][2], -p[k][1]);
      uv.push(p[k][0], p[k][1]);
    }
  };
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [a0, a1, b0, b1] = [[a[2 * i], a[2 * i + 1]], [a[2 * j], a[2 * j + 1]], [b[2 * i], b[2 * i + 1]], [b[2 * j], b[2 * j + 1]]];
    quad([[...b0, y0], [...b1, y0], [...b1, y1], [...b0, y1]]);
    quad([[...a0, y1], [...b0, y1], [...b1, y1], [...a1, y1]]);
    quad([[...a0, y0], [...a1, y0], [...b1, y0], [...b0, y0]]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

/** One side of a building: from `a` along (tx, ty) for `len`, (ox, oy) outwards, holding a whole number of bays (0: too short for a window). */
export interface Side {
  a: [number, number];
  tx: number;
  ty: number;
  ox: number;
  oy: number;
  len: number;
  bays: number;
  /** which bay of the texture its first one is */
  from: number;
  /** a bay's width on the texture (m) */
  bay: number;
}

export function sidesOf(ring: number[], bay = BAY): Side[] {
  const n = ring.length / 2;
  let area = 0;
  for (let i = 0; i < n; i++) area += ring[2 * i] * ring[(2 * i + 3) % (2 * n)] - ring[(2 * i + 2) % (2 * n)] * ring[2 * i + 1];
  const s = Math.sign(area) || 1;
  return Array.from({ length: n }, (_, i): Side => {
    const a: [number, number] = [ring[2 * i], ring[2 * i + 1]];
    const [dx, dy] = [ring[(2 * i + 2) % (2 * n)] - a[0], ring[(2 * i + 3) % (2 * n)] - a[1]];
    const len = Math.hypot(dx, dy) || 1e-6;
    const [tx, ty] = [dx / len, dy / len];
    return { a, tx, ty, ox: s * ty, oy: -s * tx, len, bays: len < bay * 0.72 ? 0 : Math.max(1, Math.round(len / bay)), from: i % 4, bay };
  });
}

/** Walls whose windows never run round a corner: each side's bays stretched to fit it. `v0`: the texture's height (m) at y0. */
export function fittedWalls(sides: Side[], y0: number, y1: number, v0: number, out = 0, plain = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  for (const { a, tx, ty, ox, oy, len, bays, from, bay } of sides) {
    // (a side too short for a window, and the band over the top floor: the bare plaster beside a window)
    const [u0, u1] = plain || !bays ? [from * bay + 0.02, from * bay + 0.14] : [from * bay, (from + bays) * bay];
    const [va, vb] = plain ? [v0, v0 + 0.4] : [v0, v0 + y1 - y0];
    const p = (t: number): [number, number] => [a[0] + tx * t + ox * out, a[1] + ty * t + oy * out];
    const [b, c] = [p(-out), p(len + out)];
    const quad = [[b[0], y0, -b[1], u0, va], [c[0], y0, -c[1], u1, va], [c[0], y1, -c[1], u1, vb], [b[0], y1, -b[1], u0, vb]];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      pos.push(quad[k][0], quad[k][1], quad[k][2]);
      uv.push(quad[k][3], quad[k][4]);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

const solid = (w: number, h: number, d: number, x: number, y: number, z: number, turn = 0) => new THREE.BoxGeometry(w, h, d).rotateY(turn).translate(x, y, z);

/** The parts that stand out from a front, each about the middle of its window's foot, z outwards from the wall (m). */
const PARTS = {
  /** stone round the opening, a sill, and on an old front the cornice over it */
  frame: (kind: Kind, w: number, h: number) => {
    const [j, d] = kind === "classic" ? [0.14, 0.13] : [0.07, 0.11];
    const list = [solid(j, h, d, -(w + j) / 2, h / 2, d / 2), solid(j, h, d, (w + j) / 2, h / 2, d / 2), solid(w + 2 * j, j, d, 0, h + j / 2, d / 2)];
    if (kind !== "terrace") list.push(solid(w + 2 * j + 0.12, 0.08, d + 0.08, 0, -0.04, (d + 0.08) / 2));
    if (kind === "classic") list.push(solid(w + 0.5, 0.1, 0.27, 0, h + 0.2, 0.135), solid(w + 0.36, 0.05, 0.2, 0, h + 0.13, 0.1));
    return mergeGeometries(list);
  },
  shutters: (closed: boolean, w: number, h: number) =>
    mergeGeometries([-1, 1].map((s) => (closed ? solid(w / 2 - 0.01, h, 0.045, (s * w) / 4, h / 2, 0.1) : solid(0.5, h, 0.045, s * (w / 2 + 0.38), h / 2, 0.11, -s * 0.13)))),
  /** cloth let down over the window, with its hanging edge; one of four colours in the texture's rows */
  awning: (w: number, drop: number, out: number, tint: number) => {
    const pos: number[] = [];
    const uv: number[] = [];
    const [v0, v1] = [(tint + 0.2) / 4, (tint + 0.8) / 4];
    const quad = (p: number[][], u: number[]) => {
      for (const k of [0, 1, 2, 0, 2, 3]) pos.push(...p[k]), uv.push(u[k], k < 2 ? v0 : v1);
    };
    const across = [0, w / 0.4, w / 0.4, 0];
    quad([[-w / 2, -drop, out], [w / 2, -drop, out], [w / 2, 0, 0.03], [-w / 2, 0, 0.03]], across);
    quad([[-w / 2, -drop - 0.2, out], [w / 2, -drop - 0.2, out], [w / 2, -drop, out], [-w / 2, -drop, out]], across);
    for (const s of [-1, 1]) {
      const x = (s * w) / 2;
      for (const p of [[x, -drop, out], [x, 0, 0.03], [x, -drop, 0.03]]) pos.push(...p), uv.push(0.25, v0);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    return g;
  },
  rail: (w: number) => {
    const g = new THREE.PlaneGeometry(w + 0.3, 0.95).translate(0, 0.48, 0.17);
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * (w + 0.3));
    return g;
  },
  /** between two flats' terraces, wall to rail */
  fin: () => solid(0.09, FLOOR - 0.2, 1.1, 0, (FLOOR - 0.2) / 2 + 0.08, 0.55),
};

/** Louvred shutters, and awnings' striped cloth (four colours, one a row). */
function louvres(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 256;
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, 64, 256);
  for (let y = 12; y < 244; y += 8) {
    if (Math.abs(y - 128) < 8) continue;
    g.fillStyle = "rgba(10,14,12,0.55)";
    g.fillRect(8, y, 48, 3);
    g.fillStyle = "rgba(10,14,12,0.2)";
    g.fillRect(8, y + 3, 48, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
function cloth(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  AWNINGS.forEach((colour, k) => {
    g.fillStyle = "#e6dfcf";
    g.fillRect(0, (3 - k) * 16, 64, 16);
    g.fillStyle = colour;
    g.fillRect(0, (3 - k) * 16, 32, 16);
  });
  const t = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** A building's sides that face the circuit, to be dressed: its kind of front, floors, foot, and the floors that have a balcony. */
export interface Front {
  kind: Kind;
  sides: Side[];
  base: number;
  floors: number;
  balcony: (floor: number) => boolean;
}

/**
 * Real depth for the fronts beside the road, over the windows painted on their walls: stone surrounds and sills,
 * shutters, awnings, window rails, walls between terraces and shop blinds. Instanced by 90 m cell, so only the
 * streets in view are drawn, and left out from 280 m away, where the painted ones are enough.
 */
export function dressFronts(fronts: Front[], openings: Record<Kind, Opening[]>, rail: THREE.Material): { group: THREE.Group; dispose: () => void } {
  const CELL = 90;
  const stone = new THREE.MeshStandardMaterial({ color: "#ece5d8", roughness: 0.9 });
  const louvre = louvres();
  const stripes = cloth();
  const shutter = new THREE.MeshStandardMaterial({ map: louvre, roughness: 0.75 });
  const fabric = new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.95, side: THREE.DoubleSide });
  const parts = new Map<string, { geo: THREE.BufferGeometry; mat: THREE.Material; cast: boolean }>();
  const cells = new Map<string, Map<string, { m: THREE.Matrix4; tint?: string }[]>>();
  const [ex, ey, ez] = [new THREE.Vector3(), new THREE.Vector3(0, 1, 0), new THREE.Vector3()];
  for (const { kind, sides, base, floors, balcony } of fronts) {
    for (const side of sides) {
      const stretch = side.len / (side.bays * BAY);
      const put = (key: string, make: () => THREE.BufferGeometry, mat: THREE.Material, cast: boolean, t: number, y: number, tint?: string) => {
        if (!parts.has(key)) parts.set(key, { geo: make(), mat, cast });
        const [x, z] = [side.a[0] + side.tx * t, side.a[1] + side.ty * t];
        ez.set(side.ox, 0, -side.oy);
        // (across, always the way that keeps the part right side out: every part is the same left and right)
        ex.crossVectors(ey, ez).multiplyScalar(stretch);
        const m = new THREE.Matrix4().makeBasis(ex, ey, ez).setPosition(x, y, -z);
        const cell = `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
        if (!cells.has(cell)) cells.set(cell, new Map());
        const byPart = cells.get(cell)!;
        if (!byPart.has(key)) byPart.set(key, []);
        byPart.get(key)!.push({ m, tint });
      };
      for (let b = 0; b < side.bays; b++) {
        const mid = ((b + 0.5) * side.len) / side.bays;
        const shop = (Math.abs(Math.round(side.a[0] * 7 + side.a[1] * 13)) + b * 5) % 7;
        if (shop < 4) put(`shop${shop}`, () => PARTS.awning(2.7, 0.55, 1.25, shop), fabric, true, mid, base + 2.62);
        for (let f = 1; f < floors; f++) {
          const o = openings[kind].find((q) => q.bay === (side.from + b) % 4 && q.floor === f % 4);
          if (!o) continue;
          const y = base + f * FLOOR + o.foot;
          put(`frame ${kind} ${o.w} ${o.h}`, () => PARTS.frame(kind, o.w, o.h), stone, false, mid, y);
          if (o.dress === "open" || o.dress === "closed") put(o.dress, () => PARTS.shutters(o.dress === "closed", o.w, o.h), shutter, true, mid, y, SHUTTERS[o.tint]);
          if (o.dress === "awning") put(`awning${o.tint}`, () => PARTS.awning(2.4, 0.6, 0.85, o.tint), fabric, true, mid, base + (f + 1) * FLOOR - 0.6);
          if (kind === "classic" && !balcony(f)) put("rail", () => PARTS.rail(o.w), rail, false, mid, y);
          if (kind === "terrace" && b % 2 === 0 && f > 1) put("fin", PARTS.fin, stone, true, (b * side.len) / side.bays + 0.05, base + f * FLOOR);
        }
      }
    }
  }
  const group = new THREE.Group();
  const meshes: THREE.InstancedMesh[] = [];
  const colour = new THREE.Color();
  for (const [cell, byPart] of cells) {
    const [cx, cy] = cell.split(",").map((v) => (+v + 0.5) * CELL);
    const lod = new THREE.LOD();
    const near = new THREE.Group();
    for (const [key, list] of byPart) {
      const { geo, mat, cast } = parts.get(key)!;
      const mesh = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach(({ m, tint }, i) => {
        // about the cell's middle, which the LOD measures its distance from
        m.elements[12] -= cx;
        m.elements[14] += cy;
        mesh.setMatrixAt(i, m);
        if (tint) mesh.setColorAt(i, colour.set(tint));
      });
      mesh.castShadow = cast;
      mesh.receiveShadow = true;
      near.add(mesh);
      meshes.push(mesh);
    }
    lod.position.set(cx, 0, -cy);
    lod.addLevel(near, 0);
    lod.addLevel(new THREE.Group(), 280);
    group.add(lod);
  }
  return {
    group,
    dispose: () => {
      for (const m of meshes) m.dispose();
      for (const p of parts.values()) p.geo.dispose();
      for (const x of [stone, shutter, fabric, louvre, stripes]) x.dispose();
    },
  };
}
