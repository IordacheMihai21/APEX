import * as THREE from "three";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { groundAt } from "./geometry";

/**
 * Monza's old high-speed oval (1955): its two banked curves, disused concrete, beside the road course and, at the
 * north curve, over it (the Serraglio straight runs through an underpass under the banking). Built from the map's
 * other raceway (track metres; three's world is (x, h, -y)).
 */

type P = [number, number];

/** the longest chain of raceway pieces joined end to end, carrying on the straightest way at each joint */
export function ovalChain(pieces: number[][]): P[] {
  const segs = pieces.filter((p) => p.length >= 4).map((p) => Array.from({ length: p.length / 2 }, (_, i): P => [p[2 * i], p[2 * i + 1]]));
  if (!segs.length) return [];
  const used = new Set<number>();
  const close = (a: P, b: P) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1.5;
  // start from the piece that reaches furthest south: on the oval, never one of the infield's old roads
  let first = 0;
  segs.forEach((s, i) => {
    if (Math.min(...s.map((p) => p[1])) < Math.min(...segs[first].map((p) => p[1]))) first = i;
  });
  used.add(first);
  let chain = segs[first].slice();
  const grow = () => {
    for (;;) {
      const end = chain[chain.length - 1];
      const prev = chain[chain.length - 2];
      let best = -1;
      let bestTurn = Infinity;
      let flip = false;
      segs.forEach((s, i) => {
        if (used.has(i)) return;
        for (const rev of [false, true]) {
          const t = rev ? [...s].reverse() : s;
          // the map leaves a gap where the oval crosses the road course (nothing is kept on the racing surface):
          // jumped when the piece beyond carries straight on
          const gap = Math.hypot(t[0][0] - end[0], t[0][1] - end[1]);
          if (gap > 50) continue;
          const next = t.find((p) => !close(p, t[0]));
          if (!next) continue;
          const ang = (p: P, q: P) => Math.atan2(q[1] - p[1], q[0] - p[0]);
          const diff = (x: number, y: number) => Math.abs(Math.atan2(Math.sin(y - x), Math.cos(y - x)));
          const a = ang(prev, end);
          if (gap > 1.5 && diff(a, ang(end, t[0])) > 0.35) continue;
          const turn = diff(a, ang(t[0], next)) + (gap > 1.5 ? 0.2 : 0);
          if (turn < bestTurn) [best, bestTurn, flip] = [i, turn, rev];
        }
      });
      // a joint sharper than 50 degrees is a side road, not the oval going on
      if (best < 0 || bestTurn > 0.9) return;
      used.add(best);
      const t = flip ? [...segs[best]].reverse() : segs[best];
      chain = chain.concat(t.slice(1));
    }
  };
  grow();
  chain.reverse();
  grow();
  // even steps of 4 m
  const out: P[] = [chain[0]];
  let carry = 0;
  for (let i = 1; i < chain.length; i++) {
    const [ax, ay] = chain[i - 1];
    const [bx, by] = chain[i];
    const l = Math.hypot(bx - ax, by - ay);
    for (let d = 4 - carry; d <= l; d += 4) out.push([ax + ((bx - ax) * d) / l, ay + ((by - ay) * d) / l]);
    carry = (carry + l) % 4;
  }
  return out;
}

export interface BankingTrack {
  /** distance from the road course's centre line, and the course's direction there (unit) */
  near(x: number, y: number): { d: number; dir: P } | null;
  halfWidth: number;
}

const W = 12; // the oval's width
const RISE = 7.5; // how high the outer edge of the steepest banking stands over the inner
const R_CURVE = 320; // the curves' radius: banked fully at this curvature
const CLEAR = 7; // the deck over the road course

/** the banking's geometry: the running surface, the walls down to the ground, the underpass deck; and its footprint */
export function buildBanking(chain: P[], t: BankingTrack): { surface: THREE.BufferGeometry; walls: THREE.BufferGeometry; rail: THREE.BufferGeometry; footprint: P[] } | null {
  const n = chain.length;
  if (n < 20) return null;
  const dir = chain.map((_, i) => {
    const a = chain[Math.max(0, i - 2)];
    const b = chain[Math.min(n - 1, i + 2)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l] as P;
  });
  // signed curvature over +-20 m, smoothed: + turning left
  const raw = chain.map((_, i) => {
    const a = dir[Math.max(0, i - 5)];
    const b = dir[Math.min(n - 1, i + 5)];
    const span = (Math.min(n - 1, i + 5) - Math.max(0, i - 5)) * 4 || 1;
    return Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) / span;
  });
  const curv = raw.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = -8; k <= 8; k++) if (raw[i + k] !== undefined) [s, c] = [s + raw[i + k], c + 1];
    return s / c;
  });
  // where the oval meets the road course: running alongside it (the shared main straight: left out), or across it
  const over: boolean[] = [];
  const skip: boolean[] = [];
  for (let i = 0; i < n; i++) {
    const q = t.near(chain[i][0], chain[i][1]);
    const touching = !!q && q.d < t.halfWidth + W / 2 + 4;
    const across = !!q && Math.abs(q.dir[0] * dir[i][0] + q.dir[1] * dir[i][1]) < 0.6;
    over.push(touching && across);
    skip.push(touching && !across);
  }
  // the ground under the oval, smoothed along it; lifted over the road course with ramps 140 m long
  const g0 = chain.map(([x, y]) => groundAt(x, y));
  const lift = chain.map((_, i) => {
    let m = 0;
    for (let k = 0; k < n; k++) if (over[k]) m = Math.max(m, 1 - Math.abs(i - k) / 35);
    return CLEAR * (m * m * (3 - 2 * m));
  });
  const base = chain.map((_, i) => {
    let s = 0;
    let c = 0;
    for (let k = -8; k <= 8; k++) if (g0[i + k] !== undefined) [s, c] = [s + g0[i + k], c + 1];
    return s / c + 0.06 + lift[i];
  });

  const surf: number[] = [];
  const suv: number[] = [];
  const wall: number[] = [];
  const wuv: number[] = [];
  const rail: number[] = [];
  const footprint: P[] = [];
  const U = [0, 0.2, 0.38, 0.55, 0.7, 0.85, 1];
  // a cross-section: inner edge to outer, the outer part steeper (the banking's curved face)
  const section = (i: number) => {
    const bank = Math.min(1, (Math.abs(curv[i]) * R_CURVE));
    const out = curv[i] >= 0 ? -1 : 1; // the outside of a left-hander is on the right
    const nx = dir[i][1] * out;
    const ny = -dir[i][0] * out;
    return U.map((u): [number, number, number] => {
      const off = (u - 0.5) * W;
      return [chain[i][0] + nx * off, chain[i][1] + ny * off, base[i] + bank * RISE * Math.pow(u, 1.7)];
    });
  };
  const quad = (arr: number[], uvs: number[], a: number[], b: number[], c: number[], d: number[], ua: number[], ub: number[], uc: number[], ud: number[]) => {
    arr.push(...a, ...b, ...c, ...a, ...c, ...d);
    uvs.push(...ua, ...ub, ...uc, ...ua, ...uc, ...ud);
  };
  const w3 = (p: [number, number, number]) => [p[0], p[2], -p[1]];
  let prev: ReturnType<typeof section> | null = null;
  for (let i = 0; i < n; i++) {
    if (skip[i]) {
      prev = null;
      continue;
    }
    const s = section(i);
    if (i % 3 === 0) footprint.push(chain[i]);
    if (prev) {
      const v0 = ((i - 1) * 4) / 6;
      const v1 = (i * 4) / 6;
      for (let k = 0; k < U.length - 1; k++)
        quad(surf, suv, w3(prev[k]), w3(prev[k + 1]), w3(s[k + 1]), w3(s[k]), [(U[k] * W) / 6, v0], [(U[k + 1] * W) / 6, v0], [(U[k + 1] * W) / 6, v1], [(U[k] * W) / 6, v1]);
      // the walls from both edges down to the ground: an embankment, opened where the road course runs under it
      for (const k of [0, U.length - 1]) {
        const a = prev[k];
        const b = s[k];
        if (over[i] || over[i - 1]) {
          // the deck's edge and its underside, 1.2 m thick
          quad(wall, wuv, w3(a), w3(b), w3([b[0], b[1], b[2] - 1.2]), w3([a[0], a[1], a[2] - 1.2]), [v0, 0], [v1, 0], [v1, 0.3], [v0, 0.3]);
        } else {
          const ga = groundAt(a[0], a[1]) - 0.4;
          const gb = groundAt(b[0], b[1]) - 0.4;
          quad(wall, wuv, w3(a), w3(b), w3([b[0], b[1], gb]), w3([a[0], a[1], ga]), [v0, 0], [v1, 0], [v1, (b[2] - gb) / 4], [v0, (a[2] - ga) / 4]);
        }
      }
      if (over[i] || over[i - 1]) {
        const a0 = prev[0], a1 = prev[U.length - 1], b0 = s[0], b1 = s[U.length - 1];
        quad(wall, wuv, w3([a0[0], a0[1], a0[2] - 1.2]), w3([b0[0], b0[1], b0[2] - 1.2]), w3([b1[0], b1[1], b1[2] - 1.2]), w3([a1[0], a1[1], a1[2] - 1.2]), [0, v0], [0, v1], [2, v1], [2, v0]);
      }
      // the rail along the top of the outer edge (the curves' guard wall), and the low kerb wall inside
      const ao = prev[U.length - 1], bo = s[U.length - 1];
      quad(rail, [], w3(ao), w3(bo), w3([bo[0], bo[1], bo[2] + 1.1]), w3([ao[0], ao[1], ao[2] + 1.1]), [], [], [], []);
    }
    prev = s;
  }
  const geo = (pos: number[], uv?: number[]) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv && uv.length ? uv : new Array((pos.length / 3) * 2).fill(0), 2));
    g.computeVertexNormals();
    return g;
  };
  // (one curved face, not a stair of flat ones)
  const surface = mergeVertices(geo(surf, suv).deleteAttribute("normal"), 1e-3);
  surface.computeVertexNormals();
  return { surface, walls: geo(wall, wuv), rail: geo(rail), footprint };
}
