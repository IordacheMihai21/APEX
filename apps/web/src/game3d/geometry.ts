import * as THREE from "three";
import { mergeGeometries, mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Geometry builders for the 3D corner. The track's (x, y) plane is three's
 * (x, -z), y up; every builder writes UVs in metres, so textures tile by
 * their own size (textures.ts).
 */

/** The ground's height at a point (track metres), set by the scene while it builds a corner; flat until then. */
let ground: (x: number, y: number) => number = () => 0;
export function setGround(fn: (x: number, y: number) => number, hollow: (x: number, y: number) => boolean = () => false) {
  ground = fn;
  hollowAt = hollow;
}
/** where the road is a bowl across (Hugenholtz): one flat piece from edge to edge would lie over it, so strips go in lanes there */
let hollowAt: (x: number, y: number) => boolean = () => false;
export const groundAt = (x: number, y: number) => ground(x, y);
/** The ground function in force now: a scene that outlives its build keeps its own (another scene may set a new one). */
export const currentGround = () => ground;

/** A point on a bridge carries its height over the ground as a third number (circuitWorld's `at`). */
const liftOf = (p: number[]) => p[2] ?? 0;

/** A point `h` metres above the ground. */
export const toWorld = (x: number, y: number, h = 0) => new THREE.Vector3(x, h + ground(x, y), -y);

/**
 * How far along the road (x, y) is: the cross-section before it (from edge L to edge R) and the share of the way to the
 * next, searched from `near`. Level across the road and without a step along it; the nearest place on the centre line
 * jumps ahead inside a tight bend, and on Monaco's descent the car hopped 5 cm there.
 */
export function stationAt(L: ArrayLike<number>[], R: ArrayLike<number>[], near: number, x: number, y: number): [number, number] {
  const N = L.length;
  const along = (i: number) => {
    const [tx, ty] = [L[i][1] - R[i][1], R[i][0] - L[i][0]];
    return ((x - (L[i][0] + R[i][0]) / 2) * tx + (y - (L[i][1] + R[i][1]) / 2) * ty) / (Math.hypot(tx, ty) || 1);
  };
  let i = near;
  let from = along(i);
  for (let k = 0; k < 4 && from < 0; k++) from = along((i = (i - 1 + N) % N));
  let to = along((i + 1) % N);
  for (let k = 0; k < 4 && to > 0; k++) {
    i = (i + 1) % N;
    from = to;
    to = along((i + 1) % N);
  }
  return [i, from >= 0 && to <= 0 && from > to ? from / (from - to) : from < 0 ? 0 : 1];
}

/** A pair of points across a strip at one station: (x, y, height) each, and how far along it is (m). */
export interface Station {
  a: [number, number, number];
  b: [number, number, number];
  v: number;
}

/**
 * A strip through stations, split wherever `keep` is false. u runs across
 * (0 at a, its width in metres at b), v along. Triangles face up.
 */
export function strip(stations: (Station | null)[], uAcross = true): THREE.BufferGeometry {
  const bowl = stations.map((s) => !!s && hollowAt((s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2));
  if (!bowl.includes(true)) return lane(stations, uAcross);
  const width = (s: Station) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
  const rows = stations.filter((s, i): s is Station => !!s && bowl[i]);
  const n = Math.ceil(Math.max(...rows.map(width)));
  const mid = (s: Station, f: number) => s.a.map((c, k) => c + (s.b[k] - c) * f) as Station["a"];
  // the rest in one piece, up to and including the bowl's first and last stations
  const parts = [lane(stations.map((s, i) => (bowl[i] && bowl[i - 1] && bowl[i + 1] ? null : s)), uAcross)];
  for (let k = 0; k < n; k++) {
    const g = lane(stations.map((s, i) => (s && bowl[i] ? { a: mid(s, k / n), b: mid(s, (k + 1) / n), v: s.v } : null)), uAcross);
    const uv = g.getAttribute("uv");
    rows.forEach((s, r) => {
      for (const e of [0, 1]) uAcross ? uv.setX(2 * r + e, (width(s) * (k + e)) / n) : uv.setY(2 * r + e, (k + e) / n);
    });
    parts.push(g);
  }
  for (const g of parts) g.deleteAttribute("normal");
  const whole = mergeVertices(mergeGeometries(parts)!, 1e-4);
  whole.computeVertexNormals();
  return whole;
}

function lane(stations: (Station | null)[], uAcross: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let prev = -1;
  for (const st of stations) {
    if (!st) {
      prev = -1;
      continue;
    }
    const width = Math.hypot(st.b[0] - st.a[0], st.b[1] - st.a[1]);
    const base = pos.length / 3;
    pos.push(st.a[0], st.a[2] + ground(st.a[0], st.a[1]), -st.a[1], st.b[0], st.b[2] + ground(st.b[0], st.b[1]), -st.b[1]);
    if (uAcross) uv.push(0, st.v, width, st.v);
    else uv.push(st.v, 0, st.v, 1);
    if (prev >= 0) {
      // wind each quad so it faces up
      const [ax, , az] = [pos[prev * 3], 0, pos[prev * 3 + 2]];
      const [bx, , bz] = [pos[prev * 3 + 3], 0, pos[prev * 3 + 5]];
      const [cx, , cz] = [pos[base * 3], 0, pos[base * 3 + 2]];
      const up = (bz - az) * (cx - ax) - (bx - ax) * (cz - az);
      // (inside a tight corner a wide strip folds over: the quad's other half then turns the other way)
      const [dx, dz] = [pos[base * 3 + 3], pos[base * 3 + 5]];
      const far = (dz - bz) * (cx - bx) - (dx - bx) * (cz - bz);
      if (up >= 0) idx.push(prev, prev + 1, base);
      else idx.push(prev, base, prev + 1);
      if (up * far <= 0 && Math.abs(far) > 0.02 ? far >= 0 : up >= 0) idx.push(prev + 1, base + 1, base);
      else idx.push(prev + 1, base, base + 1);
    }
    prev = base;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A vertical wall along a line of points (x, y), from h0 to h1, split where a
 * point is null. u runs along it in metres, v up it (0..1 for a texture across
 * the height, or metres with `vMetres`). Seen from both sides with a DoubleSide material.
 */
export function wall(line: ([number, number] | null)[], h0: number, h1: number, vMetres = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let prev = -1;
  let u = 0;
  let last: [number, number] | null = null;
  for (const p of line) {
    if (!p) {
      prev = -1;
      last = null;
      continue;
    }
    if (last) u += Math.hypot(p[0] - last[0], p[1] - last[1]);
    last = p;
    const base = pos.length / 3;
    const g = ground(p[0], p[1]) + liftOf(p);
    pos.push(p[0], h0 + g, -p[1], p[0], h1 + g, -p[1]);
    uv.push(u, vMetres ? h0 : 0, u, vMetres ? h1 : 1);
    if (prev >= 0) idx.push(prev, base, prev + 1, prev + 1, base, base + 1);
    prev = base;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A pressed steel section run along a wall: `lines` are the same stations at different distances out, each at its own
 * height `h`, joined into one bent sheet with smooth shading. Split where a point is null.
 */
export function pressed(lines: ([number, number] | null)[][], h: number[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const row = lines.length;
  let prev = -1;
  lines[0].forEach((p, i) => {
    if (!p) return void (prev = -1);
    const base = pos.length / 3;
    const g = ground(p[0], p[1]) + liftOf(p);
    lines.forEach((l, k) => pos.push(l[i]![0], h[k] + g, -l[i]![1]));
    if (prev >= 0) for (let k = 0; k < row - 1; k++) idx.push(prev + k, base + k, prev + k + 1, prev + k + 1, base + k, base + k + 1);
    prev = base;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A retaining wall along a road cut into a hillside: upright from the ground at `foot` to the height `top` (three's y),
 * then level back to `back`, where the hillside takes over. Split where a station is null. UVs in metres.
 */
export function retainingWall(stations: ({ foot: [number, number]; back: [number, number]; top: number } | null)[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  let u = 0;
  let last: (typeof stations)[number] = null;
  for (const s of stations) {
    if (s) {
      if (last) u += Math.hypot(s.foot[0] - last.foot[0], s.foot[1] - last.foot[1]);
      const [fx, fy] = s.foot;
      const [bx, by] = s.back;
      const g = ground(fx, fy);
      const deep = Math.hypot(bx - fx, by - fy);
      const n = pos.length / 3;
      pos.push(fx, g - 0.3, -fy, fx, s.top, -fy, fx, s.top, -fy, bx, s.top, -by);
      uv.push(u, -0.3, u, s.top - g, u, 0, u, deep);
      if (last) for (const k of [0, 2]) idx.push(n - 4 + k, n + k, n - 3 + k, n - 3 + k, n + k, n + 1 + k);
    }
    last = s;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * Advertising boards along stretches of a wall, printed every 6 m or so: a whole number of prints on each stretch
 * (u in metres of print), so none is cut where the next brand starts.
 */
export function boardWall(runs: [number, number][][]): THREE.BufferGeometry {
  const parts = runs.map((run) => {
    const g = wall(run, 0.12, 1.02);
    const uv = g.getAttribute("uv");
    const len = uv.getX(uv.count - 1) || 1;
    for (let n = 0; n < uv.count; n++) uv.setX(n, (uv.getX(n) / len) * Math.max(1, Math.round(len / 6)) * 6);
    return g;
  });
  const all = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return all;
}

/**
 * A polygon (x, y pairs) h metres above the ground, UVs in metres. `level` lays it flat at its lowest ground point
 * instead of draping it over the slope (water).
 */
export function polygon(flat: number[], h: number, level = false): THREE.BufferGeometry | null {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i < flat.length; i += 2) pts.push(new THREE.Vector2(flat[i], flat[i + 1]));
  if (pts.length > 2 && pts[0].equals(pts[pts.length - 1])) pts.pop();
  if (pts.length < 3) return null;
  const tris = THREE.ShapeUtils.triangulateShape(pts, []);
  if (!tris.length) return null;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const lowest = level ? Math.min(...pts.map((p) => ground(p.x, p.y))) : 0;
  const vertex = (x: number, y: number) => {
    pos.push(x, h + (level ? lowest : ground(x, y)), -y);
    uv.push(x, y);
    return pos.length / 3 - 1;
  };
  type Corner = { x: number; y: number; i: number };
  // the same point is the same vertex, so the light runs smoothly across the cuts
  const seen = new Map<string, Corner>();
  const corner = (x: number, y: number) => {
    const key = `${x},${y}`;
    let v = seen.get(key);
    if (!v) seen.set(key, (v = { x, y, i: vertex(x, y) }));
    return v;
  };
  for (const [a0, b0, c0] of tris) {
    // face up: counter-clockwise seen from above
    const cross = (pts[b0].x - pts[a0].x) * (pts[c0].y - pts[a0].y) - (pts[b0].y - pts[a0].y) * (pts[c0].x - pts[a0].x);
    const [a, b, c] = cross >= 0 ? [pts[a0], pts[b0], pts[c0]] : [pts[a0], pts[c0], pts[b0]];
    if (level) {
      idx.push(vertex(a.x, a.y), vertex(b.x, b.y), vertex(c.x, c.y));
      continue;
    }
    // draped on the ground, a big area is cut into triangles of about 8 m so it follows a slope instead of spanning it
    // as one flat slab: halved across their longest side until it's short enough, so a thin one makes only a few
    const most = Math.max(8, Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 40);
    const cut = (p: Corner, q: Corner, r: Corner) => {
      const pq = Math.hypot(p.x - q.x, p.y - q.y);
      const qr = Math.hypot(q.x - r.x, q.y - r.y);
      const rp = Math.hypot(r.x - p.x, r.y - p.y);
      const long = Math.max(pq, qr, rp);
      if (long <= most) idx.push(p.i, q.i, r.i);
      else if (long === pq) halve(p, q, r);
      else if (long === qr) halve(q, r, p);
      else halve(r, p, q);
    };
    const halve = (p: Corner, q: Corner, r: Corner) => {
      const m = corner((p.x + q.x) / 2, (p.y + q.y) / 2);
      cut(p, m, r);
      cut(m, q, r);
    };
    cut(corner(a.x, a.y), corner(b.x, b.y), corner(c.x, c.y));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * A building: walls up from the ground and a roof, from its footprint. The
 * roof height can vary per corner (`heightAt`), which makes a grandstand's
 * raked seating. Returns the walls and the roof separately (two materials). On a slope it stands on its lowest
 * ground point, the walls going a metre below it so no gap shows.
 */
export function extrude(flat: number[], heightAt: (x: number, y: number) => number): { walls: THREE.BufferGeometry; roof: THREE.BufferGeometry } | null {
  const pts: [number, number][] = [];
  for (let i = 0; i < flat.length; i += 2) pts.push([flat[i], flat[i + 1]]);
  if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return null;
  const roofFlat = pts.flat();
  const roof = polygon(roofFlat, 0, true);
  if (!roof) return null;
  const base = Math.min(...pts.map(([x, y]) => ground(x, y)));
  const rp = roof.getAttribute("position");
  for (let i = 0; i < rp.count; i++) rp.setY(i, base + heightAt(rp.getX(i), -rp.getZ(i)));
  roof.computeVertexNormals();
  // walls: one quad per footprint edge, from the ground to the roof's edge
  const pos: number[] = [];
  const uv: number[] = [];
  let u = 0;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const len = Math.hypot(bx - ax, by - ay);
    const ha = heightAt(ax, ay);
    const hb = heightAt(bx, by);
    const quad = [
      [ax, base - 1, ay, u, 0],
      [bx, base - 1, by, u + len, 0],
      [bx, base + hb, by, u + len, hb + 1],
      [ax, base + ha, ay, u, ha + 1],
    ];
    for (const k of [0, 1, 2, 0, 2, 3]) {
      const [x, h, y, uu, vv] = quad[k];
      pos.push(x, h, -y);
      uv.push(uu, vv);
    }
    u += len;
  }
  const walls = new THREE.BufferGeometry();
  walls.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  walls.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  walls.computeVertexNormals();
  return { walls, roof };
}

/** Moving average of a series over ±w samples. */
export function smooth(a: number[], w: number): number[] {
  return a.map((_, i) => {
    let s = 0;
    let n = 0;
    for (let k = Math.max(0, i - w); k <= Math.min(a.length - 1, i + w); k++) {
      s += a[k];
      n++;
    }
    return s / n;
  });
}

/** Even-odd test: is (x, y) inside the polygon (flat x, y pairs)? */
export function inside(flat: number[], x: number, y: number): boolean {
  let hit = false;
  for (let i = 0, j = flat.length - 2; i < flat.length; j = i, i += 2) {
    const yi = flat[i + 1];
    const yj = flat[j + 1];
    if (yi > y !== yj > y && x < ((flat[j] - flat[i]) * (y - yi)) / (yj - yi) + flat[i]) hit = !hit;
  }
  return hit;
}
