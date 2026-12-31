import * as THREE from "three";
import { groundAt } from "./geometry";

/**
 * The Rock of Monaco. The height map (about 30 m fine) turns its cliffs into gentle hillsides, so the drop is pulled
 * together onto the cliff lines OpenStreetMap maps, and a rugged rock face is laid over it.
 */
type P = [number, number];
/** cliff lines (track metres; OSM ways 690653926 and 104864936), the high ground on their left */
const NORTH: P[] = [[-19.5, -537], [-58.5, -538.9], [-90.6, -546.7], [-141.3, -547.7], [-201.7, -556.5], [-229, -559.4], [-268, -565.2], [-311.9, -573]];
const SOUTH: P[] = [
  [-500.9, -655.9], [-467.8, -671.5], [-451.2, -687.1], [-436.6, -703.6], [-430.8, -725.1], [-415.2, -736.8], [-404.4, -757.2], [-392.7, -783.5], [-370.3, -790.4], [-347.9, -772.8], [-327.5, -762.1], [-295.3, -778.7],
  [-278.7, -789.4], [-254.4, -834.2], [-243.6, -843], [-205.6, -850.8], [-160.8, -855.7], [-108.2, -856.6], [-80.9, -846.9], [-54.6, -807.9], [-34.1, -800.1], [-10.7, -767], [15.6, -747.5], [40, -728], [62.4, -704.6], [83.8, -722.1], [119.9, -731.9],
];
const LINES = [NORTH, SOUTH];
const LENGTHS = LINES.map((l) => l.slice(1).reduce((t, [x, y], i) => t + Math.hypot(x - l[i][0], y - l[i][1]), 0));
/** how far the pull reaches on the low and the high side, m */
const LOW = 25;
const HIGH = 60;

const BOXES = LINES.map((l) => [Math.min(...l.map((p) => p[0])) - HIGH, Math.max(...l.map((p) => p[0])) + HIGH, Math.min(...l.map((p) => p[1])) - HIGH, Math.max(...l.map((p) => p[1])) + HIGH]);

interface Hit {
  /** signed distance from the line: + on the high side */
  d: number;
  nx: number;
  ny: number;
  /** 0 at the line's ends to 1 from 40 m in */
  end: number;
}

function hit(x: number, y: number): Hit | null {
  let best: Hit | null = null;
  let bd = HIGH;
  for (let k = 0; k < LINES.length; k++) {
    const line = LINES[k];
    const box = BOXES[k];
    if (x < box[0] || x > box[1] || y < box[2] || y > box[3]) continue;
    let along = 0;
    const total = LENGTHS[k];
    for (let i = 1; i < line.length; i++) {
      const [ax, ay] = line[i - 1];
      const [dx, dy] = [line[i][0] - ax, line[i][1] - ay];
      const len = Math.hypot(dx, dy);
      // asked for every point of the town, nearly all of them far from every cliff
      if (Math.abs(x - ax - dx / 2) > bd + Math.abs(dx) / 2 || Math.abs(y - ay - dy / 2) > bd + Math.abs(dy) / 2) {
        along += len;
        continue;
      }
      const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (len * len)));
      const [ex, ey] = [x - ax - dx * u, y - ay - dy * u];
      const dist = Math.hypot(ex, ey);
      if (dist < bd) {
        bd = dist;
        const side = dx * ey - dy * ex >= 0 ? 1 : -1;
        // away from the line, towards the high side
        const [nx, ny] = dist > 0.5 ? [(ex / dist) * side, (ey / dist) * side] : [-dy / len, dx / len];
        const s = along + u * len;
        best = { d: dist * side, nx, ny, end: Math.min(1, Math.min(s, total - s) / 40) };
      }
      along += len;
    }
  }
  return best && best.d > -LOW ? best : null;
}

/** Distance from a cliff line, for meshing the ground finely there; Infinity away from them. */
export const rockDistance = (x: number, y: number) => {
  const h = hit(x, y);
  return h ? Math.abs(h.d) : Infinity;
};

/** Where to read the smooth ground for (x, y) so that the hillside becomes a cliff on the line. @param room 0 beside the track to 1 clear of it */
export function pullToCliff(x: number, y: number, room: number): P {
  const h = room > 0 ? hit(x, y) : null;
  if (!h) return [x, y];
  const reach = h.d < 0 ? LOW : HIGH;
  const pulled = Math.sign(h.d) * reach * (1 - (1 - Math.abs(h.d) / reach) ** 4);
  const by = (pulled - h.d) * h.end * room;
  return [x + h.nx * by, y + h.ny * by];
}

/** smooth value noise, 0..1 */
function noise(x: number, y: number): number {
  const hash = (i: number, j: number) => {
    const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const [i, j] = [Math.floor(x), Math.floor(y)];
  const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
  return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
}

/** The rock faces: a skin over the pulled ground, its rows even in height, broken into buttresses and ledges. */
export function rockFaces(fine: boolean): THREE.BufferGeometry[] {
  const every = fine ? 2 : 5;
  const rows = fine ? 26 : 12;
  return LINES.map((line) => {
    // the line rounded off and resampled evenly
    const pts: P[] = [];
    for (let i = 1; i < line.length; i++) {
      const [a, b] = [line[i - 1], line[i]];
      const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / every));
      for (let k = 0; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
    }
    const w = Math.round(12 / every);
    const mean = (i: number, c: 0 | 1) => {
      let s = 0;
      const r = Math.min(w, i, pts.length - 1 - i);
      for (let k = i - r; k <= i + r; k++) s += pts[k][c];
      return s / (2 * r + 1);
    };
    const round = pts.map((_, i): P => [mean(i, 0), mean(i, 1)]);
    const pos: number[] = [];
    const uv: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    round.forEach(([x, y], i) => {
      const a = round[Math.max(0, i - 2)];
      const b = round[Math.min(round.length - 1, i + 2)];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
      // the profile across the cliff, cut into rows of equal length along the ground
      const prof: [number, number, number][] = [];
      let run = 0;
      for (let d = -14; d <= 24; d += 1) {
        const h = groundAt(x + nx * d, y + ny * d);
        const last = prof[prof.length - 1];
        if (last) run += Math.hypot(1, h - last[1]);
        prof.push([d, h, run]);
      }
      const s = i * every;
      for (let r = 0; r <= rows; r++) {
        const at = (run * r) / rows;
        let k = 1;
        while (k < prof.length - 1 && prof[k][2] < at) k++;
        const [p, q] = [prof[k - 1], prof[k]];
        const u = (at - p[2]) / (q[2] - p[2] || 1);
        const d = p[0] + (q[0] - p[0]) * u;
        const h = p[1] + (q[1] - p[1]) * u;
        const steep = Math.min(1, Math.max(0, ((q[1] - p[1]) / (q[0] - p[0]) - 0.35) / 0.8));
        // nothing at the edges, so the skin runs into the ground there
        const env = Math.min(1, Math.min(r, rows - r) / 4) * Math.min(1, Math.min(i, round.length - 1 - i) / 6);
        // buttresses with sharp gullies between them, ledges leaning across them, crags on top
        const buttress = 1 - Math.abs(2 * noise(s / 19, h / 45) - 1);
        const ledge = noise(s / 26 + 7, h / 3.2 + s / 30);
        const crag = noise(s / 4.5 + 40, h / 3.5);
        const out = env * (1.1 + steep * (5.5 * buttress + 2.4 * ledge + 1.8 * crag));
        const sunk = env ? 0 : 0.8;
        pos.push(x + nx * (d - out), h + env * 0.35 - sunk, -(y + ny * (d - out)));
        // one tile over 24 m and bent by the noise, so its repeat does not show
        uv.push(s / 24 + 0.16 * noise(s / 31, at / 23), at / 24 + 0.16 * noise(s / 27 + 5, at / 19));
        // scrub on the ledges and the easier ground, bare pale rock on the steep
        const green = Math.min(1, Math.max(0, (0.6 * noise(s / 13 + 9, h / 6 + 3) + 0.4 * noise(s / 3 + 2, h / 2) - 0.42 - 0.16 * steep) * 6));
        const tone = 0.62 + 0.34 * crag + 0.22 * buttress;
        const rock = [1.0, 1.0, 1.0];
        const scrub = [0.36, 0.5, 0.25];
        for (let c = 0; c < 3; c++) col.push(tone * (rock[c] * (1 - green) + scrub[c] * green));
      }
      if (i) {
        const n = rows + 1;
        for (let r = 0; r < rows; r++) {
          const [p, q] = [(i - 1) * n + r, i * n + r];
          idx.push(p, q, p + 1, q, q + 1, p + 1);
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}
