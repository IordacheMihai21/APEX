import * as THREE from "three";

export type V3 = [number, number, number];
/** cladding: 6 m by 3 m of panels, their joints and a little weather, near white so the vertex colours tint it. Its middle panel is plain. */
export function panelTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  [c.width, c.height] = [512, 256];
  const g = c.getContext("2d")!;
  g.fillStyle = "#f4f4f3";
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 4; i++) {
    g.fillStyle = `rgba(60,66,72,${[0.05, 0, 0.07, 0.03][i]})`;
    g.fillRect((i % 2) * 256, i > 1 ? 128 : 0, 256, 128);
  }
  g.fillStyle = "rgba(40,44,48,0.32)";
  for (const x of [0, 256]) g.fillRect(x, 0, 3, 256);
  for (const y of [0, 128]) g.fillRect(0, y, 512, 3);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}
/** a spot of that texture without a joint, for what isn't clad */
const PLAIN = [0.75, 0.75];

/**
 * Draws a building face by face in its own axes (s along it, r across, height), gathered into one geometry per part.
 * `lift`: colours drawn brighter than they are, by how much (what lamps or bounced light would do for them).
 * The part "matt" takes its colours from the faces, so all that isn't glass or lit is one material.
 */
export function solids<P extends string>(world: (p: V3) => V3, lift: Record<string, number> = {}) {
  const parts = new Map<P | "matt", { pos: number[]; uv: number[]; colours: number[] }>();
  const tint = new THREE.Color();
  /** a flat polygon with its corners in order, its texture coordinates if it has any */
  const face = (part: P | "matt", colour: string, pts: V3[], uv?: number[][]) => {
    if (!parts.has(part)) parts.set(part, { pos: [], uv: [], colours: [] });
    const to = parts.get(part)!;
    const w = pts.map(world);
    for (let k = 1; k + 1 < w.length; k++)
      for (const i of [0, k, k + 1]) {
        to.pos.push(...w[i]);
        to.uv.push(...(uv?.[i] ?? PLAIN));
        if (part === "matt") to.colours.push(...tint.set(colour).multiplyScalar(lift[colour] ?? 1).toArray());
      }
  };
  /** an upright wall from a to b (s, r), clad if `clad`; its top may slope */
  const wall = (colour: string, a: [number, number], b: [number, number], h0: number, h1: number, h2 = h1, clad = false) => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    face("matt", colour, [[...a, h0], [...b, h0], [...b, h2], [...a, h1]], clad ? [[a[0] / 6, h0 / 3], [(a[0] + len) / 6, h0 / 3], [(a[0] + len) / 6, h2 / 3], [a[0] / 6, h1 / 3]] : undefined);
  };
  const box = (part: P | "matt", colour: string, s0: number, s1: number, r0: number, r1: number, h0: number, h1: number) => {
    const c = (i: number): V3 => [i & 1 ? s1 : s0, i & 2 ? r1 : r0, i & 4 ? h1 : h0];
    for (const f of [[0, 1, 5, 4], [2, 3, 7, 6], [0, 2, 6, 4], [1, 3, 7, 5], [0, 1, 3, 2], [4, 5, 7, 6]]) face(part, colour, f.map(c));
  };
  /** a thin upright or leaning post: two crossed strips */
  const post = (a: V3, b: V3, w: number, colour = "#767d83") => {
    for (const [x, y] of [[w, 0], [0, w]]) face("matt", colour, [[a[0] - x, a[1] - y, a[2]], [b[0] - x, b[1] - y, b[2]], [b[0] + x, b[1] + y, b[2]], [a[0] + x, a[1] + y, a[2]]]);
  };
  /** level, its corners anticlockwise from above (where r is to the right of s) */
  const flat = (colour: string, s0: number, s1: number, r0: number, r1: number, h: number) => face("matt", colour, [[s0, r0, h], [s0, r1, h], [s1, r1, h], [s1, r0, h]]);
  /** a skin along s between two points of the section [r, h] */
  const skin = (part: P | "matt", colour: string, s0: number, s1: number, a: [number, number], b: [number, number], clad = false) =>
    face(part, colour, [[s0, ...a], [s1, ...a], [s1, ...b], [s0, ...b]], clad ? [[s0 / 6, 0], [s1 / 6, 0], [s1 / 6, 0.8], [s0 / 6, 0.8]] : undefined);
  /** glass between two points of the section, in panes `pitch` wide, `rows` the bars across it */
  const glazing = (glass: P, bars: string, s0: number, s1: number, a: [number, number], b: [number, number], pitch: number, rows: number[]) => {
    skin(glass, "", s0, s1, a, b);
    const n = Math.max(1, Math.round((s1 - s0) / pitch));
    for (let k = 0; k <= n; k++) {
      const s = s0 + ((s1 - s0) * k) / n;
      face("matt", bars, [[s - 0.05, a[0] - 0.04, a[1]], [s + 0.05, a[0] - 0.04, a[1]], [s + 0.05, b[0] - 0.04, b[1]], [s - 0.05, b[0] - 0.04, b[1]]]);
    }
    for (const t of rows) {
      const p = (u: number): [number, number] => [a[0] + (b[0] - a[0]) * u - 0.05, a[1] + (b[1] - a[1]) * u];
      skin("matt", bars, s0, s1, p(t - 0.012), p(t + 0.012));
    }
  };
  const flush = (put: (part: P | "matt", g: THREE.BufferGeometry) => void) => {
    for (const [part, { pos, uv, colours }] of parts) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      if (part === "matt") g.setAttribute("color", new THREE.Float32BufferAttribute(colours, 3));
      g.computeVertexNormals();
      put(part, g);
    }
  };
  return { face, wall, box, post, flat, skin, glazing, flush };
}
