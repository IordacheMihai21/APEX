import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** A motor yacht one unit long: stern at x = 0, bow at x = 1, the water at y = 0. Scaled by its length in metres. */
export type YachtParts = { hull: THREE.BufferGeometry; upper: THREE.BufferGeometry; glass: THREE.BufferGeometry };

type P = [number, number, number];

/** closed rings of the same number of points joined into a skin, with a lid on the last one */
function loft(rings: P[][], lid: boolean) {
  const pos: number[] = [];
  const tri = (...p: P[]) => p.forEach((q) => pos.push(...q));
  for (let r = 0; r + 1 < rings.length; r++) {
    const [a, b] = [rings[r], rings[r + 1]];
    a.forEach((_, i) => {
      const j = (i + 1) % a.length;
      tri(a[i], a[j], b[j]);
      tri(a[i], b[j], b[i]);
    });
  }
  const top = rings[rings.length - 1];
  if (lid) for (let i = 1; i + 1 < top.length; i++) tri(top[0], top[i], top[i + 1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const painted = (g: THREE.BufferGeometry, color: string) => {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  g.setAttribute("color", new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3));
  return g;
};
const only = (g: THREE.BufferGeometry) => {
  const f = g.index ? g.toNonIndexed() : g;
  f.deleteAttribute("uv");
  return f;
};

/** plan of a deck house, counter-clockwise from above: square at the back, drawn in to a rounded front */
const house = (y: number, x0: number, x1: number, w: number): P[] => {
  const l = x1 - x0;
  const half: [number, number][] = [[x0, w], [x0 + l * 0.6, w], [x0 + l * 0.82, w * 0.82], [x0 + l * 0.95, w * 0.5], [x1, w * 0.16]];
  return [...half.map(([x, z]): P => [x, y, z]), ...half.reverse().map(([x, z]): P => [x, y, -z])];
};

// along the hull: where, half beam and height at the deck, half beam at the water (the bow leans out over it)
const STATIONS = [
  [0, 0.094, 0.05, 0.086],
  [0.2, 0.104, 0.052, 0.097],
  [0.45, 0.106, 0.058, 0.096],
  [0.65, 0.096, 0.066, 0.076],
  [0.8, 0.073, 0.074, 0.046],
  [0.91, 0.041, 0.081, 0.017],
  [1, 0.003, 0.087, 0.001],
];

export function yacht(decks: 1 | 2 | 3): YachtParts {
  const ring = (f: number, rise = 0, inset = 0): P[] => {
    const at = STATIONS.map(([x, b, h, w]): P => [x - (1 - f) * 0.09 * x ** 3, -0.01 + (h + 0.01) * f + rise, Math.max(0.001, w + (b - w) * f ** 0.7 - inset)]);
    return [...at, ...at.map(([x, y, z]): P => [x, y, -z]).reverse()];
  };
  const upper: THREE.BufferGeometry[] = [painted(loft([ring(0, 0, -0.0012), ring(0.22, 0, -0.0012)], false), "#20262c"), painted(loft([ring(0.97), ring(0.97)], true), "#b08a5e")];
  const glass: THREE.BufferGeometry[] = [];
  // each deck: a sill, a band of windows set back and leaning in, and a roof that reaches out over the deck behind it
  const DECKS = [
    [0.052, 0.16, 0.7, 0.082],
    [0.093, 0.2, 0.58, 0.07],
    [0.13, 0.27, 0.47, 0.054],
  ].slice(0, decks);
  for (const [y, x0, x1, w] of DECKS) {
    upper.push(painted(loft([house(y, x0, x1, w), house(y + 0.012, x0, x1 - 0.008, w * 0.99)], true), "#f3f3ef"));
    glass.push(loft([house(y + 0.012, x0 + 0.004, x1 - 0.012, w * 0.96), house(y + 0.034, x0 + 0.004, x1 - 0.045, w * 0.88)], false));
    upper.push(painted(loft([house(y + 0.034, x0 - 0.07, x1 - 0.035, w * 0.95), house(y + 0.041, x0 - 0.065, x1 - 0.045, w * 0.92)], true), "#f6f6f2"));
    upper.push(painted(loft([house(y + 0.034, x0 - 0.07, x1 - 0.035, w * 0.95).reverse()], true), "#c9c9c4"));
  }
  // the mast: an arch leaning back, its bar, and the two radar domes
  const [ty, tx] = [DECKS[decks - 1][0] + 0.041, (DECKS[decks - 1][1] + DECKS[decks - 1][2]) / 2 - 0.04];
  for (const s of [-1, 1]) {
    const leg = new THREE.BoxGeometry(0.016, 0.036, 0.004);
    leg.rotateZ(0.45);
    leg.translate(tx, ty + 0.014, s * 0.026);
    const dome = new THREE.SphereGeometry(0.0085, 8, 6);
    dome.translate(tx - 0.008, ty + 0.04, s * 0.017);
    upper.push(painted(only(leg), "#f3f3ef"), painted(only(dome), "#ffffff"));
  }
  const bar = new THREE.BoxGeometry(0.02, 0.004, 0.06);
  bar.translate(tx - 0.008, ty + 0.031, 0);
  const pole = new THREE.CylinderGeometry(0.0012, 0.0018, 0.05, 5);
  pole.translate(tx - 0.008, ty + 0.056, 0);
  upper.push(painted(only(bar), "#f3f3ef"), painted(only(pole), "#e4e4e0"));
  return { hull: loft([ring(0.2), ring(0.5), ring(0.8), ring(1), ring(1, 0, 0.004), ring(0.95, 0, 0.004)], false), upper: mergeGeometries(upper)!, glass: mergeGeometries(glass)! };
}
