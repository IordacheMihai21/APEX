import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { box } from "./monacoFurniture";

/**
 * What stands still around a race: the spectators' cars in the car parks the map has, and the teams' trucks side by side
 * behind the pits. One geometry a vehicle (metres, x forwards, y up), its paint left white so that each instance brings its own.
 */
const GLASS = "#151a1f", RUBBER = "#0d0e10", TRIM = "#1d1f22", CHROME = "#9a9fa4";

function painted(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const flat = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(color);
  const n = flat.getAttribute("position").count;
  flat.setAttribute("color", new THREE.BufferAttribute(Float32Array.from({ length: n * 3 }, (_, k) => [c.r, c.g, c.b][k % 3]), 3));
  return flat;
}
/** takes its colour from its corners alone: the drawing's white spot */
const plain = (g: THREE.BufferGeometry, color: string) => {
  const p = painted(g, color);
  p.setAttribute("uv", new THREE.BufferAttribute(Float32Array.from({ length: p.getAttribute("position").count * 2 }, (_, k) => (k % 2 ? 1 - WHITE[1] / ATLAS_H : WHITE[0] / ATLAS_W)), 2));
  return p;
};

/** a side view, bottom edge first, drawn out across the vehicle with rounded edges */
function hull(pts: [number, number][], width: number, bevel: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(shape, { depth: width - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 4, curveSegments: 1 }).translate(0, 0, -width / 2 + bevel);
}

const wheel = (x: number, z: number, r: number, w: number) => [
  plain(new THREE.CylinderGeometry(r, r, w, 12).rotateX(Math.PI / 2).translate(x, r, z), RUBBER),
  plain(new THREE.CylinderGeometry(r * 0.62, r * 0.62, w + 0.02, 8).rotateX(Math.PI / 2).translate(x, r, z), CHROME),
];

/** a car's sections from nose to tail: x, half width, the height of its shoulder, of its roof (or bonnet), and the half width up there */
const SALOON = [[2.27, 0.62, 0.6, 0.62, 0.5], [2.22, 0.74, 0.65, 0.68, 0.62], [2.05, 0.84, 0.71, 0.75, 0.7], [1.5, 0.9, 0.82, 0.86, 0.76], [0.98, 0.9, 0.9, 0.93, 0.76], [0.55, 0.9, 0.91, 1.17, 0.67], [0.18, 0.9, 0.92, 1.34, 0.6], [-0.1, 0.9, 0.93, 1.41, 0.59], [-0.5, 0.9, 0.94, 1.43, 0.59], [-0.95, 0.9, 0.95, 1.38, 0.59], [-1.35, 0.9, 0.96, 1.2, 0.63], [-1.7, 0.9, 0.97, 1.02, 0.72], [-2.08, 0.86, 0.95, 0.99, 0.72], [-2.22, 0.8, 0.88, 0.93, 0.66], [-2.28, 0.72, 0.8, 0.84, 0.58]];
const SUV = [[2.25, 0.66, 0.78, 0.8, 0.55], [2.2, 0.78, 0.85, 0.88, 0.66], [2.02, 0.87, 0.93, 0.97, 0.74], [1.5, 0.92, 1, 1.05, 0.78], [1.12, 0.92, 1.04, 1.09, 0.78], [0.75, 0.92, 1.05, 1.36, 0.7], [0.45, 0.92, 1.06, 1.57, 0.65], [0.15, 0.92, 1.07, 1.65, 0.63], [-0.6, 0.92, 1.08, 1.68, 0.63], [-1.5, 0.92, 1.1, 1.64, 0.62], [-1.85, 0.91, 1.11, 1.52, 0.63], [-2.08, 0.88, 1.1, 1.26, 0.7], [-2.2, 0.83, 1, 1.08, 0.7], [-2.26, 0.76, 0.86, 0.92, 0.64]];
/** the drawing of both cars (vehiclePaint): 1024 x 512, a column each; side and roof views 105 px a metre, nose and tail 48 */
const [ATLAS_W, ATLAS_H, PX, FACE] = [1024, 512, 105, 48];
const WHITE: [number, number] = [300, 460];
const sideAt = (x: number, y: number): [number, number] => [256 + x * PX, 202 - y * PX];
const roofAt = (x: number, z: number): [number, number] => [256 + x * PX, 312 + z * PX];
const faceAt = (z: number, y: number, tail: boolean): [number, number] => [(tail ? 150 : 50) + z * FACE, 508 - y * FACE];

/** `tall`: an SUV, otherwise a saloon: a body drawn through its sections, smooth all over, with everything on it from vehiclePaint */
export function parkedCar(tall: boolean, fine = true): THREE.BufferGeometry {
  const from = tall ? SUV : SALOON;
  // halfway sections too, so that the bonnet and the roof are round (not on a phone)
  const sections = !fine ? from : from.flatMap((s, i) => (i + 1 < from.length ? [s, s.map((v, k) => (v + from[i + 1][k]) / 2)] : [s]));
  const low = tall ? 0.3 : 0.22;
  const ring = ([x, w, shoulder, top, up]: number[]): [number, number, [number, number]][] => {
    const half: [number, number][] = [[0.9 * w, low], [0.985 * w, low + 0.1], [w, low + 0.32], [0.985 * w, shoulder - 0.08], [0.94 * w, shoulder], [(0.94 * w + up) / 2 + 0.02, (shoulder + top) / 2], [up, top - 0.05]];
    const over: [number, number][] = [[up, top - 0.05], [0.88 * up, top - 0.01], [0.45 * up, top + 0.02], [0, top + 0.03]];
    const side = (m: number) => half.map(([z, y]): [number, number, [number, number]] => [m * z, y, sideAt(x, y)]);
    const roof = [...over, ...over.slice(0, 3).reverse().map(([z, y]): [number, number] => [-z, y])];
    return [...side(1), ...roof.map(([z, y]): [number, number, [number, number]] => [z, y, roofAt(x, z)]), ...side(-1).reverse()];
  };
  const at: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const shift = tall ? ATLAS_W / 2 : 0;
  const push = (x: number, y: number, z: number, [u, v]: [number, number]) => {
    at.push(x, y, z);
    uv.push((u + shift) / ATLAS_W, 1 - v / ATLAS_H);
  };
  const rings = sections.map(ring);
  const n = rings[0].length;
  rings.forEach((r, i) => {
    r.forEach(([z, y, p]) => push(sections[i][0], y, z, p));
    if (i) for (let k = 1; k < n; k++) {
      const [a, b] = [(i - 1) * n + k, i * n + k];
      index.push(a - 1, a, b - 1, a, b, b - 1);
    }
  });
  const g = new THREE.BufferGeometry();
  // the nose and the tail, flat
  for (const [i, tail] of [[0, false], [rings.length - 1, true]] as const) {
    const base = at.length / 3;
    rings[i].forEach(([z, y]) => push(sections[i][0], y, z, faceAt(z, y, tail)));
    for (let k = 1; k + 1 < n; k++) index.push(base, tail ? base + k : base + k + 1, tail ? base + k + 1 : base + k);
  }
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  // the edge of the roof is there twice, for its two drawings: one normal for both
  const normal = g.getAttribute("normal");
  const v = new THREE.Vector3();
  for (let i = 0; i < rings.length; i++) for (const k of [6, n - 8]) {
    const [a, b] = [i * n + k, i * n + k + 1];
    v.set(normal.getX(a) + normal.getX(b), normal.getY(a) + normal.getY(b), normal.getZ(a) + normal.getZ(b)).normalize();
    for (const q of [a, b]) normal.setXYZ(q, v.x, v.y, v.z);
  }
  const parts = [painted(g, "#ffffff"), plain(new THREE.PlaneGeometry(4.4, 1.75).rotateX(-Math.PI / 2).translate(0, 0.03, 0), "#08090a")];
  for (const z of [-0.93, 0.93]) parts.push(plain(new THREE.SphereGeometry(0.1, 8, 6).scale(0.7, 0.75, 1.1).translate(tall ? 0.85 : 0.68, tall ? 1.12 : 0.98, z), "#ffffff"));
  for (const x of [-1.36, 1.36]) for (const z of [-0.81, 0.81]) parts.push(...wheel(x, z, tall ? 0.36 : 0.32, 0.22).slice(0, fine ? 2 : 1));
  return merge(parts);
}

/** What is on the cars: windows, doors, lamps, wheel arches, in black and grey on white, so that the paint is each car's own. */
export function vehiclePaint(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  [c.width, c.height] = [ATLAS_W, ATLAS_H];
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, ATLAS_W, ATLAS_H);
  const shape = (color: string, pts: [number, number][]) => {
    g.fillStyle = color;
    g.beginPath();
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.fill();
  };
  const line = (...pts: [number, number][]) => {
    g.beginPath();
    pts.forEach(([x, y]) => g.lineTo(x, y));
    g.stroke();
  };
  for (const tall of [false, true]) {
    g.save();
    if (tall) g.translate(ATLAS_W / 2, 0);
    const S = sideAt;
    // the side: sills, arches, windows with a pillar between them, doors and their handles, lamps
    shape("#1b1d20", [S(2, 0), S(2, tall ? 0.42 : 0.3), S(-2, tall ? 0.42 : 0.3), S(-2, 0)]);
    for (const x of [-1.36, 1.36]) {
      g.fillStyle = "#050506";
      g.beginPath();
      g.arc(...S(x, tall ? 0.36 : 0.32), (tall ? 0.44 : 0.39) * PX, 0, 7);
      g.fill();
    }
    const windows: [number, number][][] = tall
      ? [[[0.78, 1.13], [0.36, 1.48], [-0.36, 1.57], [-0.36, 1.14]], [[-0.44, 1.14], [-0.44, 1.57], [-1.3, 1.56], [-1.3, 1.16]], [[-1.38, 1.17], [-1.38, 1.55], [-1.72, 1.5], [-1.92, 1.2]]]
      : [[[0.6, 0.99], [0.14, 1.25], [-0.32, 1.33], [-0.32, 1]], [[-0.4, 1], [-0.4, 1.33], [-0.9, 1.3], [-1.32, 1.07], [-1.32, 1.02]]];
    for (const w of windows) shape("#0c0f12", w.map(([x, y]) => S(x, y)));
    g.strokeStyle = "#6d7074";
    g.lineWidth = 2;
    const [sill, belt] = tall ? [0.42, 1.1] : [0.3, 0.96];
    line(S(0.72, belt), S(0.8, sill + 0.15), S(0.72, sill), S(-0.36, sill), S(-0.36, belt));
    line(S(-0.36, sill), S(-0.95, sill), S(-1.1, sill + 0.35), S(-1.28, belt));
    for (const x of [-0.18, -1.02]) shape("#55585c", [S(x, belt - 0.1), S(x + 0.17, belt - 0.1), S(x + 0.17, belt - 0.13), S(x, belt - 0.13)]);
    shape("#c8d2d8", [S(2.27, belt - 0.32), S(1.88, belt - 0.22), S(1.84, belt - 0.3), S(2.27, belt - 0.42)]);
    shape("#5e0e0c", [S(-2.28, belt - 0.05), S(-1.95, belt - 0.06), S(-1.98, belt - 0.2), S(-2.28, belt - 0.22)]);
    // from above: the windscreen, the rear window, the shut lines of bonnet and boot
    const R = roofAt;
    const glass: [number, number, number, number][] = tall ? [[1.06, 0.72, 0.4, 0.6], [-1.8, 0.56, -2.1, 0.66]] : [[0.92, 0.72, 0.2, 0.55], [-0.98, 0.54, -1.6, 0.66]];
    for (const [x0, w0, x1, w1] of glass) shape("#0c0f12", [R(x0, -w0), R(x1, -w1), R(x1, w1), R(x0, w0)]);
    line(R(2.02, -0.66), R(tall ? 1.14 : 1, -0.7), R(tall ? 1.14 : 1, 0.7), R(2.02, 0.66));
    if (!tall) line(R(-1.68, -0.68), R(-2.1, -0.66), R(-2.1, 0.66), R(-1.68, 0.68));
    // the nose and the tail: grille, lamps, number plate
    for (const tail of [false, true]) {
      const F = (z: number, y: number) => faceAt(z, y, tail);
      const bar = (color: string, z0: number, z1: number, y0: number, y1: number) => shape(color, [F(z0, y0), F(z1, y0), F(z1, y1), F(z0, y1)]);
      bar("#141618", -0.7, 0.7, 0.1, 0.36);
      if (!tail) bar("#141618", -0.36, 0.36, 0.42, belt - 0.36);
      for (const m of [-1, 1]) bar(tail ? "#5e0e0c" : "#d3dce1", m * 0.42, m * 0.8, belt - 0.42, belt - 0.24);
      bar("#d9d9d2", -0.26, 0.26, 0.4, 0.5);
    }
    g.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** A team's truck: a tractor and its 13.6 m trailer, 16.5 m in all, the nose at +x. */
export function teamTruck(): THREE.BufferGeometry {
  const parts = [
    plain(box(13.4, 2.85, 2.5, -1.55, 2.6, 0, 0.06), "#ffffff"),
    plain(box(9.6, 0.62, 2.44, -1.9, 0.82, 0, 0.04), "#ffffff"),
    plain(box(13.44, 0.1, 2.52, -1.55, 1.32, 0), TRIM),
    plain(hull([[5.95, 0.7], [7.85, 0.65], [7.95, 1.7], [7.58, 3.2], [7, 3.55], [5.95, 3.6]], 2.46, 0.24), "#ffffff"),
    // the windscreen, the side windows, the grille
    plain(new THREE.PlaneGeometry(1.2, 1.95).rotateX(-Math.PI / 2).rotateZ(-1.33).translate(8.03, 2.5, 0), GLASS),
    // mirrors, the dark join behind the cab, a coloured band and the shut lines along the trailer
    ...[-1.36, 1.36].map((z) => plain(box(0.14, 0.7, 0.22, 7.75, 2.5, z, 0.04), TRIM)),
    plain(box(0.75, 2.3, 2, 5.35, 2.2, 0), TRIM),
    ...[-1.255, 1.255].flatMap((z) => [plain(box(13.2, 0.5, 0.01, -1.55, 1.75, z), "#9ea3a8"), ...[-5.5, -2.8, -0.1, 2.6].map((x) => plain(box(0.05, 2.7, 0.012, x, 2.6, z), "#7d8185"))]),
    ...[-1.25, 1.25].map((z) => plain(box(1, 0.85, 0.03, 7.1, 2.35, z), GLASS)),
    plain(box(0.08, 0.7, 1.7, 8.2, 1.05, 0), TRIM),
    // the cab: bumper with its lights, sun visor, the fairing up to the trailer's roof, door lines, steps, and the tanks behind
    plain(box(0.3, 0.42, 2.44, 7.98, 0.55, 0, 0.05), TRIM),
    ...[-0.92, 0.92].map((z) => plain(box(0.06, 0.2, 0.42, 8.13, 0.95, z), "#e9eef2")),
    plain(box(0.34, 0.12, 2.2, 7.72, 3.36, 0, 0.03), TRIM),
    plain(hull([[5.6, 3.5], [6.9, 3.5], [6.2, 3.95], [5.6, 4.02]], 2.2, 0.1), "#ffffff"),
    ...[-1.24, 1.24].flatMap((z) => [
      ...[6.45, 7.62].map((x) => plain(box(0.03, 2.1, 0.02, x, 1.95, z), "#7d8185")),
      plain(box(0.75, 0.08, 0.1, 7.0, 0.62, z), TRIM),
      plain(box(1.5, 0.6, 0.5, 5.25, 0.72, z * 0.78, 0.08), "#aeb3b8"),
    ]),
    plain(new THREE.PlaneGeometry(16.4, 2.6).rotateX(-Math.PI / 2).translate(0, 0.03, 0), "#08090a"),
  ];
  for (const x of [7.05, 4.2, -4.6, -5.95, -7.3]) for (const z of [-1.05, 1.05]) parts.push(...wheel(x, z, 0.5, 0.34));
  return merge(parts);
}

function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  for (const g of parts) for (const a of Object.keys(g.attributes)) if (!["position", "normal", "color", "uv"].includes(a)) g.deleteAttribute(a);
  const all = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return all;
}

/** Bays in rows along a car park's longest side, nose to nose with a lane either side: [x, y, heading]. */
export function parkingBays(area: number[], inside: (p: number[], x: number, y: number) => boolean): [number, number, number][] {
  let [long, angle] = [0, 0];
  for (let i = 0; i + 3 < area.length; i += 2) {
    const [dx, dy] = [area[i + 2] - area[i], area[i + 3] - area[i + 1]];
    if (Math.hypot(dx, dy) > long) [long, angle] = [Math.hypot(dx, dy), Math.atan2(dy, dx)];
  }
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  let [u0, u1, v0, v1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < area.length; i += 2) {
    const [u, v] = [area[i] * c + area[i + 1] * s, area[i + 1] * c - area[i] * s];
    [u0, u1, v0, v1] = [Math.min(u0, u), Math.max(u1, u), Math.min(v0, v), Math.max(v1, v)];
  }
  const out: [number, number, number][] = [];
  for (let v = v0 + 3; v < v1; v += 16)
    for (const [d, turn] of [[0, -1], [5, 1]])
      for (let u = u0 + 2; u < u1; u += 2.65) {
        const [x, y] = [u * c - (v + d) * s, u * s + (v + d) * c];
        const free = [-2.6, 2.6].every((e) => [-1.2, 1.2].every((w) => inside(area, x + w * c - e * s, y + w * s + e * c)));
        if (free) out.push([x, y, angle + (turn * Math.PI) / 2]);
      }
  return out;
}

const CARS = ["#e9e9e6", "#e9e9e6", "#c3c6c8", "#8d9296", "#5b6065", "#26282b", "#17181a", "#1f3558", "#7d1f1c", "#3f5f86", "#b9b09c", "#33443a"];
/** from the middle of a square, whose nearest cars may stand 110 m closer (m) */
const FAR = 220;
const TRUCKS = ["#e8e8e4", "#16181b", "#17274a", "#9d1f1b", "#c9cccf", "#0f4a43", "#e8e8e4", "#2f5fa8"];

/**
 * The vehicles as instanced meshes, one for each 160 m square so that those out of sight are not drawn, and the cars of a
 * square further off than FAR in their simpler shape.
 * @param heightAt the ground's height at a point
 */
export function buildVehicles(cars: [number, number, number][], trucks: [number, number, number][], heightAt: (x: number, y: number) => number, map?: THREE.Texture, fine = true): { group: THREE.Group; dispose(): void } {
  const group = new THREE.Group();
  group.name = "parked-vehicles";
  const paint = new THREE.MeshPhysicalMaterial({ map, vertexColors: true, roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2 });
  const shapes = [parkedCar(false, fine), parkedCar(true, fine), teamTruck()];
  const simple = fine ? [parkedCar(false, false), parkedCar(true, false)] : [];
  const cells = new Map<string, { shape: number; list: [number, number, number][] }>();
  const add = (shape: number, v: [number, number, number]) => {
    const key = `${shape},${Math.floor(v[0] / 160)},${Math.floor(v[1] / 160)}`;
    const cell = cells.get(key) ?? { shape, list: [] };
    cell.list.push(v);
    cells.set(key, cell);
  };
  const hash = (x: number, y: number) => Math.abs(Math.sin(x * 12.9898 + y * 78.233) * 43758.5453) % 1;
  for (const v of cars) add(hash(v[1], v[0]) < 0.45 ? 1 : 0, v);
  for (const v of trucks) add(2, v);
  const [m, ahead, up, left, color] = [new THREE.Matrix4(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Color()];
  const meshes: THREE.InstancedMesh[] = [];
  for (const { shape, list } of cells.values()) {
    const mesh = new THREE.InstancedMesh(shapes[shape], paint, list.length);
    const [reach, half] = shape === 2 ? [6, 1.1] : [1.4, 0.8];
    list.forEach(([x, y, a], k) => {
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [front, back] = [heightAt(x + c * reach, y + s * reach), heightAt(x - c * reach, y - s * reach)];
      const [l, r] = [heightAt(x - s * half, y + c * half), heightAt(x + s * half, y - c * half)];
      ahead.set(c * 2 * reach, front - back, -s * 2 * reach).normalize();
      left.set(s * 2 * half, r - l, c * 2 * half);
      up.crossVectors(left, ahead).normalize();
      left.crossVectors(ahead, up);
      m.makeBasis(ahead, up, left).setPosition(x, (front + back) / 2 + 0.02, -y);
      mesh.setMatrixAt(k, m);
      const all = shape === 2 ? TRUCKS : CARS;
      // (the trucks of a team stand together, three and three)
      mesh.setColorAt(k, color.set(all[shape === 2 ? Math.floor(k / 3) % all.length : Math.floor(hash(x, y) * all.length)]));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = shape === 2;
    mesh.receiveShadow = true;
    meshes.push(mesh);
    if (!simple[shape]) {
      group.add(mesh);
      continue;
    }
    const far = new THREE.InstancedMesh(simple[shape], paint, 0);
    far.count = mesh.count;
    [far.instanceMatrix, far.instanceColor, far.boundingSphere] = [mesh.instanceMatrix, mesh.instanceColor, mesh.boundingSphere];
    far.receiveShadow = true;
    meshes.push(far);
    // the level is picked from the middle of the cars, the meshes stay in the world's own axes
    const lod = new THREE.LOD();
    lod.position.copy(mesh.boundingSphere!.center);
    for (const x of [mesh, far]) x.position.copy(lod.position).negate();
    lod.addLevel(mesh, 0).addLevel(far, FAR);
    group.add(lod);
  }
  return {
    group,
    dispose() {
      for (const x of meshes) x.dispose();
      for (const g of [...shapes, ...simple]) g.dispose();
      paint.dispose();
    },
  };
}
