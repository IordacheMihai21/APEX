import * as THREE from "three";
import type { CarParts } from "./garage";

/**
 * The wings the garage can fit instead of the 2026 car's own (game3d/carF1.ts hides those): our own geometry, drawn
 * from the shapes of F1 wings of each era, with no team's design copied. In the car's frame: metres, nose along -z, x
 * across, the ground at y = 0, the front axle at z -1.70 and the rear at +1.70.
 *
 * Front: "1990s", a straight main plane and one flap between tall flat endplates; "2000s", the main plane dipped under
 * the nose (the "spoon") and two flaps stacked steeper outboard.
 * Rear: "high", the steep three-element stack of a Monaco car with a beam wing under it and big endplates; "low", the
 * thin, almost flat plane of a Monza car.
 */

/** a station across the span: the element's leading edge at (x, y, z), its chord, its angle (rad, trailing edge up) */
interface Station {
  x: number;
  y: number;
  z: number;
  chord: number;
  aoa: number;
}

/** an inverted, cambered aerofoil (NACA-style thickness), as a closed loop of (along the chord, up) for a 1 m chord */
function aerofoil(thick: number, camber: number, n = 18): [number, number][] {
  const half = (u: number) => 5 * thick * (0.2969 * Math.sqrt(u) - 0.126 * u - 0.3516 * u * u + 0.2843 * u ** 3 - 0.1036 * u ** 4);
  // the camber line bows down: the suction side of a wing that pushes the car down is underneath
  const mean = (u: number) => -camber * 4 * u * (1 - u);
  const pts: [number, number][] = [];
  // the upper surface from the trailing edge to the leading edge, then the lower one back (cosine spacing: rounder nose)
  for (let k = n; k >= 0; k--) {
    const u = (1 - Math.cos((k / n) * Math.PI)) / 2;
    pts.push([u, mean(u) + half(u)]);
  }
  for (let k = 1; k < n; k++) {
    const u = (1 - Math.cos((k / n) * Math.PI)) / 2;
    pts.push([u, mean(u) - half(u)]);
  }
  return pts;
}

/** a wing element lofted through the stations (across the span, in order of x), closed at both tips */
export function wingElement(stations: Station[], thick = 0.12, camber = 0.05): THREE.BufferGeometry {
  const loop = aerofoil(thick, camber);
  const m = loop.length;
  const pos: number[] = [];
  for (const s of stations) {
    const c = Math.cos(s.aoa);
    const sn = Math.sin(s.aoa);
    for (const [u, v] of loop) {
      const a = u * s.chord;
      const b = v * s.chord;
      // about the leading edge: the trailing edge (+z, towards the back) rises with the angle
      pos.push(s.x, s.y + a * sn + b * c, s.z + a * c - b * sn);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i + 1 < stations.length; i++)
    for (let j = 0; j < m; j++) {
      const a = i * m + j;
      const b = i * m + ((j + 1) % m);
      const c = (i + 1) * m + j;
      const d = (i + 1) * m + ((j + 1) % m);
      idx.push(a, c, b, b, c, d);
    }
  // the tips: a fan from each end's first point
  const last = (stations.length - 1) * m;
  for (let j = 1; j + 1 < m; j++) {
    idx.push(0, j, j + 1);
    idx.push(last, last + j + 1, last + j);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  // a sharp trailing edge and tips: unshared vertices keep the faces flat there
  const flat = g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}

/** a straight element from x0 to x1 */
const straight = (x0: number, x1: number, y: number, z: number, chord: number, aoa: number): Station[] => [
  { x: x0, y, z, chord, aoa },
  { x: x1, y, z, chord, aoa },
];

/** a flat plate (an endplate, a pylon) at x, its outline as (z, y) points, `t` thick */
export function plate(x: number, outline: [number, number][], t = 0.012): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false });
  // the shape's (x, y) is the car's (z, y), extruded across the car: (X, Y, Z) -> (x + t/2 - Z, Y, X)
  g.applyMatrix4(new THREE.Matrix4().set(0, 0, -1, x + t / 2, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0, 1));
  return g;
}

export interface Built {
  group: THREE.Group;
  geos: THREE.BufferGeometry[];
}

/** the wing elements in `elements`, the endplates and pylons in `plates` */
function assemble(elements: THREE.BufferGeometry[], plates: THREE.BufferGeometry[], wing: THREE.Material, side: THREE.Material): Built {
  const group = new THREE.Group();
  for (const [list, mat] of [[elements, wing], [plates, side]] as const)
    for (const g of list) {
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
  return { group, geos: [...elements, ...plates] };
}

const mirror = (outline: [number, number][], xs: number[]) => xs.map((x) => plate(x, outline));

export function buildFrontWing(style: Exclude<CarParts["frontWing"], "2026">, wing: THREE.Material, side: THREE.Material): Built {
  const W = 0.7;
  if (style === "1990s") {
    const main = wingElement(straight(-W, W, 0.085, -2.88, 0.27, 0.07));
    // the flap over the outer part of each side, clear of the nose
    const flaps = [-1, 1].map((sd) => wingElement(straight(sd < 0 ? -W : 0.2, sd < 0 ? -0.2 : W, 0.125, -2.66, 0.17, 0.32), 0.1));
    const end: [number, number][] = [[-2.93, 0.05], [-2.43, 0.05], [-2.43, 0.29], [-2.6, 0.32], [-2.93, 0.21]];
    return assemble([main, ...flaps], mirror(end, [-W - 0.006, W + 0.006]), wing, side);
  }
  // 2000s: the main plane low under the nose and higher outboard, its flaps rising and steepening towards the endplates
  const xs = Array.from({ length: 15 }, (_, i) => -W + (2 * W * i) / 14);
  const lift = (x: number) => THREE.MathUtils.smoothstep(Math.abs(x), 0.2, 0.48);
  const main = wingElement(xs.map((x) => ({ x, y: 0.065 + 0.055 * lift(x), z: -2.9, chord: 0.28, aoa: 0.05 + 0.08 * lift(x) })));
  const flaps: THREE.BufferGeometry[] = [];
  for (const sd of [-1, 1]) {
    const out = Array.from({ length: 8 }, (_, i) => sd * (0.22 + ((W - 0.22) * i) / 7));
    const st = sd < 0 ? out.reverse() : out;
    const f = (x: number) => THREE.MathUtils.smoothstep(Math.abs(x), 0.22, W);
    flaps.push(wingElement(st.map((x) => ({ x, y: 0.135 + 0.04 * f(x), z: -2.68, chord: 0.16, aoa: 0.28 + 0.18 * f(x) })), 0.1));
    flaps.push(wingElement(st.map((x) => ({ x, y: 0.2 + 0.07 * f(x), z: -2.56, chord: 0.12, aoa: 0.5 + 0.2 * f(x) })), 0.1));
  }
  const end: [number, number][] = [[-2.96, 0.04], [-2.4, 0.04], [-2.4, 0.35], [-2.55, 0.37], [-2.8, 0.21], [-2.96, 0.12]];
  return assemble([main, ...flaps], mirror(end, [-W - 0.006, W + 0.006]), wing, side);
}

export function buildRearWing(style: Exclude<CarParts["rearWing"], "2026">, wing: THREE.Material, side: THREE.Material): Built {
  const W = 0.5;
  // the pylons from the gearbox up to the wing, a pair either side of the middle
  const pylon = (top: number): [number, number][] => [[2.08, 0.42], [2.3, 0.42], [2.3, top], [2.12, top]];
  if (style === "high") {
    const elements = [
      wingElement(straight(-W, W, 0.7, 2.03, 0.3, 0.18)),
      wingElement(straight(-W, W, 0.79, 2.25, 0.2, 0.48), 0.11),
      wingElement(straight(-W, W, 0.89, 2.37, 0.14, 0.72), 0.1),
      // the beam wing, low between the endplates
      wingElement(straight(-W, W, 0.44, 2.06, 0.18, 0.14)),
    ];
    const end: [number, number][] = [[1.95, 0.38], [2.56, 0.38], [2.56, 1.01], [2.0, 1.01], [1.95, 0.9]];
    return assemble(elements, [...mirror(end, [-W - 0.006, W + 0.006]), plate(-0.06, pylon(0.72)), plate(0.06, pylon(0.72))], wing, side);
  }
  const elements = [wingElement(straight(-W, W, 0.86, 2.1, 0.28, 0.03), 0.08, 0.03), wingElement(straight(-W, W, 0.885, 2.35, 0.1, 0.14), 0.08, 0.03)];
  const end: [number, number][] = [[2.02, 0.64], [2.47, 0.64], [2.47, 0.95], [2.06, 0.95]];
  return assemble(elements, [...mirror(end, [-W - 0.006, W + 0.006]), plate(-0.05, pylon(0.87)), plate(0.05, pylon(0.87))], wing, side);
}
