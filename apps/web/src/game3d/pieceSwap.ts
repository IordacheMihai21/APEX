import * as THREE from "three";
import type { CarModel, PieceYear } from "./garage";

/**
 * One garage car's nose with its front wing, or its rear wing, on another. Both cars stand in the same frame (metres, nose
 * towards -Z, ground at y = 0).
 *
 * The nose: each car is cut across it just ahead of its front suspension, where every car is one plain tube. The donor's
 * tube is then eased, from its wing back to the cut, into the shape and height the other car has there, so the two meet;
 * the wing itself stays as it was, at its own height off the road. The rear wing: what is behind and above REARS.
 */
export interface Seam {
  /** where the tube is cut, when this car gives its nose, and when it takes another's */
  give: number;
  take: number;
  /** where the easing of a given nose starts */
  ease: number;
  /** what's left of this car's own wing behind its cut: anything further out than x, ahead of z and below y */
  clear?: { x: number; z: number; y: number };
  /** when it gives its nose: behind this only the tube goes along (what is further out belongs to the wheels) */
  tube?: number;
}
export const SEAMS: Record<CarModel, Seam> = {
  "1988": { give: -1.7, take: -1.7, ease: -2.3 },
  "1992": { give: -1.78, take: -1.78, ease: -2.4 },
  "2004": { give: -1.99, take: -1.99, ease: -2.3, clear: { x: 0.25, z: -1.9, y: 1 } },
  "2009": { give: -1.95, take: -1.95, ease: -2.3, clear: { x: 0.25, z: -1.85, y: 1 } },
  "2020": { give: -2.1, take: -2.1, ease: -2.6, tube: -2.45, clear: { x: 0.25, z: -1.95, y: 0.33 } },
  "2023": { give: -2.16, take: -2.16, ease: -2.75 },
  "2026": { give: -2.2, take: -2.16, ease: -2.75, clear: { x: 0.25, z: -1.93, y: 0.33 } },
};

/** told of each of the car's meshes that is cut, with the shape it had */
type Was = (mesh: THREE.Mesh, was: THREE.BufferGeometry) => void;
const keep = (mesh: THREE.Mesh, next: THREE.BufferGeometry, was: Was) => {
  if (next === mesh.geometry) return;
  was(mesh, mesh.geometry);
  mesh.geometry = next;
};

type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];
const RAYS = 180;

function meshesOf(car: THREE.Object3D) {
  car.updateMatrixWorld(true);
  const inv = car.matrixWorld.clone().invert();
  const out: { mesh: THREE.Mesh; toCar: THREE.Matrix4 }[] = [];
  car.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name.startsWith("wheel-") || p.userData.fitted) return;
    out.push({ mesh: o, toCar: inv.clone().multiply(o.matrixWorld) });
  });
  return out;
}
/** the car's triangles that reach between two heights along it */
function* triangles(car: THREE.Object3D, from = -Infinity, to = Infinity): Generator<Tri> {
  for (const { mesh, toCar } of meshesOf(car)) {
    const pos = mesh.geometry.getAttribute("position");
    const ix = mesh.geometry.index;
    const n = ix ? ix.count : pos.count;
    const p = new THREE.Vector3();
    const z = Float32Array.from({ length: pos.count }, (_, i) => p.fromBufferAttribute(pos, i).applyMatrix4(toCar).z);
    for (let i = 0; i < n; i += 3) {
      const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
      if (t.every((k) => z[k] < from) || t.every((k) => z[k] > to)) continue;
      yield t.map((k) => new THREE.Vector3().fromBufferAttribute(pos, k).applyMatrix4(toCar)) as Tri;
    }
  }
}

/** the tube cut across at z: its middle height, and how far out its skin is at every angle about that */
interface Section {
  y: number;
  r: Float64Array;
}
function sections(car: THREE.Object3D, zs: number[], half: number): Section[] {
  const cuts = zs.map(() => [] as [number, number, number, number][]);
  for (const t of triangles(car, Math.min(...zs), Math.max(...zs))) {
    const lo = Math.min(t[0].z, t[1].z, t[2].z), hi = Math.max(t[0].z, t[1].z, t[2].z);
    zs.forEach((z, k) => {
      if (lo >= z || hi < z) return;
      const p: number[] = [];
      for (let i = 0; i < 3; i++) {
        const a = t[i], b = t[(i + 1) % 3];
        if (a.z < z === b.z < z) continue;
        const s = (z - a.z) / (b.z - a.z);
        p.push(a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s);
      }
      if (p.length === 4 && Math.max(Math.abs(p[0]), Math.abs(p[2])) < half) cuts[k].push(p as [number, number, number, number]);
    });
  }
  return cuts.map((segs) => {
    // (the wing's planes run under some tubes: the middle is taken from the top piece, down to its first gap)
    const across: number[] = [];
    for (const [x0, y0, x1, y1] of segs) if (x0 < 0.001 !== x1 < 0.001) across.push(y0 + ((0.001 - x0) / (x1 - x0)) * (y1 - y0));
    const top = Math.max(...across), low = Math.min(...across);
    const y = (top + low) / 2;
    const r = new Float64Array(RAYS);
    for (let i = 0; i < RAYS; i++) {
      const dx = Math.cos((i / RAYS) * 2 * Math.PI), dy = Math.sin((i / RAYS) * 2 * Math.PI);
      for (const [x0, y0, x1, y1] of segs) {
        const ex = x1 - x0, ey = y1 - y0, d = dx * ey - dy * ex;
        if (Math.abs(d) < 1e-12) continue;
        const u = (x0 * ey - (y0 - y) * ex) / d, v = (x0 * dy - (y0 - y) * dx) / d;
        if (u > 0 && v >= -1e-4 && v <= 1 + 1e-4) r[i] = Math.max(r[i], u);
      }
    }
    for (let i = 0; i < RAYS; i++) if (!r[i]) r[i] = r[(i + RAYS - 1) % RAYS] || r[(i + 1) % RAYS];
    return { y, r };
  });
}
const at = (s: Section, angle: number) => {
  const a = ((((angle / (2 * Math.PI)) % 1) + 1) % 1) * RAYS, i = Math.floor(a);
  return s.r[i % RAYS] + (s.r[(i + 1) % RAYS] - s.r[i % RAYS]) * (a - i);
};

/** a mesh's triangles ahead of z (cut clean along it), fine enough to bend where `fine` says so */
function cut(mesh: THREE.Mesh, toCar: THREE.Matrix4, z: number, drop: (c: THREE.Vector3) => boolean, fine: (p: THREE.Vector3) => boolean): THREE.BufferGeometry {
  const src = mesh.geometry;
  const names = Object.keys(src.attributes);
  const sizes = names.map((n) => src.getAttribute(n).itemSize);
  const width = sizes.reduce((a, b) => a + b, 0);
  const pAt = sizes.slice(0, names.indexOf("position")).reduce((a, b) => a + b, 0);
  const read = (i: number) => {
    const v: number[] = [];
    names.forEach((n, k) => { for (let c = 0; c < sizes[k]; c++) v.push(src.getAttribute(n).getComponent(i, c)); });
    return v;
  };
  const place = (v: number[]) => new THREE.Vector3(v[pAt], v[pAt + 1], v[pAt + 2]).applyMatrix4(toCar);
  const mix = (a: number[], b: number[], t: number) => a.map((x, i) => x + (b[i] - x) * t);
  const out: number[] = [];
  const split = (a: number[], b: number[], c: number[], depth = 0) => {
    const p = [place(a), place(b), place(c)];
    const l = [p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0])];
    const m = Math.max(...l);
    if (depth < 14 && m > 0.03 && p.some(fine)) {
      const [x, y, w] = m === l[0] ? [a, b, c] : m === l[1] ? [b, c, a] : [c, a, b];
      const h = mix(x, y, 0.5);
      split(x, h, w, depth + 1);
      split(h, y, w, depth + 1);
    } else out.push(...a, ...b, ...c);
  };
  const pos = src.getAttribute("position");
  const ix = src.index, n = ix ? ix.count : pos.count;
  const at = new THREE.Vector3();
  const ahead = Array.from({ length: pos.count }, (_, i) => at.fromBufferAttribute(pos, i).applyMatrix4(toCar).z < z);
  for (let i = 0; i < n; i += 3) {
    const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
    if (!t.some((k) => ahead[k])) continue;
    const v = t.map(read);
    const p = v.map(place);
    if (drop(new THREE.Vector3().add(p[0]).add(p[1]).add(p[2]).divideScalar(3))) continue;
    const poly: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const a = p[k].z < z, b = p[(k + 1) % 3].z < z;
      if (a) poly.push(v[k]);
      if (a !== b) poly.push(mix(v[k], v[(k + 1) % 3], (z - p[k].z) / (p[(k + 1) % 3].z - p[k].z)));
    }
    for (let k = 2; k < poly.length; k++) split(poly[0], poly[k - 1], poly[k]);
  }
  const g = new THREE.BufferGeometry();
  let offset = 0;
  names.forEach((name, k) => {
    const a = new Float32Array((out.length / width) * sizes[k]);
    for (let i = 0; i < out.length / width; i++) for (let c = 0; c < sizes[k]; c++) a[i * sizes[k] + c] = out[i * width + offset + c];
    g.setAttribute(name, new THREE.BufferAttribute(a, sizes[k]));
    offset += sizes[k];
  });
  return g;
}

/**
 * Take the nose off `car` and put `donor`'s on; both must be loaded. `skin`: painted as the bodywork at the cut, for what is
 * bare carbon on the donor's tube (its own body was carbon there).
 */
export function swapNose(car: THREE.Object3D, carModel: CarModel, donor: THREE.Object3D, donorModel: CarModel, skin: THREE.Material, was: Was) {
  const take = SEAMS[carModel], give = SEAMS[donorModel];
  const STEPS = 24;
  const zs = Array.from({ length: STEPS + 1 }, (_, i) => give.ease + ((give.give - give.ease) * i) / STEPS);
  const HALF = 0.24;
  const [target] = sections(car, [take.take], HALF);
  const [own] = sections(donor, [give.give], HALF);
  const line = spine(donor, zs);
  const along = (z: number) => {
    const i = THREE.MathUtils.clamp((z - give.ease) / (give.give - give.ease), 0, 1) * (STEPS - 1e-6), k = Math.floor(i);
    return { top: THREE.MathUtils.lerp(line[k].top, line[k + 1].top, i - k), low: THREE.MathUtils.lerp(line[k].low, line[k + 1].low, i - k) };
  };
  const drop = target.y - own.y;
  const shift = take.take - give.give;
  const bend = (p: THREE.Vector3) => {
    if (p.z <= give.ease) return p.clone();
    const s = Math.min(1, (p.z - give.ease) / (give.give - give.ease));
    const w = s * s * (3 - 2 * s) * (1 - THREE.MathUtils.smoothstep(Math.abs(p.x), 0.19, 0.27));
    if (!w) return p.clone();
    const { top, low } = along(p.z);
    const mid = own.y + top - line[STEPS].top;
    // under the tube there is only the wing: it stays
    const under = THREE.MathUtils.smoothstep(p.y, low - 0.05, low - 0.015);
    const angle = Math.atan2(p.y - mid, p.x);
    const grow = 1 + (at(target, angle) / at(own, angle) - 1) * w * under;
    return new THREE.Vector3(p.x * grow, mid + (p.y - mid) * grow + drop * w * under, p.z);
  };

  const { clear } = take;
  const gone: Plane[][] = [[[2, -1, -take.take]], ...(clear ? ([1, -1] as const).map((side): Plane[] => [[2, -1, -clear.z], [0, side, clear.x], [1, -1, -clear.y]]) : [])];
  for (const { mesh, toCar } of meshesOf(car)) {
    if ((mesh.material as THREE.Material).transparent) continue;
    keep(mesh, boxed(mesh, toCar, gone, false), was);
  }
  const nose = new THREE.Group();
  nose.name = "swapped-nose";
  const onTube = (c: THREE.Vector3) => c.z > give.ease && Math.abs(c.x) < 0.17 && c.y > along(c.z).low - 0.015;
  const parts = meshesOf(donor).flatMap((m): { mesh: THREE.Mesh; toCar: THREE.Matrix4; tube: boolean | null }[] =>
    // (the 2023 paint draws bare carbon panels of its own)
    donorModel === "2023" || /carbon/.test((m.mesh.material as THREE.Material).name + m.mesh.name) ? [{ ...m, tube: true }, { ...m, tube: false }] : [{ ...m, tube: null }]);
  for (const { mesh, toCar, tube } of parts) {
    if ((mesh.material as THREE.Material).transparent || !mesh.visible) continue;
    const g = cut(mesh, toCar, give.give, (c) => (!!give.tube && c.z > give.tube && Math.abs(c.x) > 0.3) || (tube !== null && onTube(c) !== tube), (p) => p.z > give.ease - 0.03 && Math.abs(p.x) < 0.27);
    const pos = g.getAttribute("position"), nrm = g.getAttribute("normal");
    if (!pos.count) continue;
    const back = toCar.clone().invert(), turn = new THREE.Matrix3().getNormalMatrix(toCar), unturn = new THREE.Matrix3().getNormalMatrix(back);
    const p = new THREE.Vector3(), n = new THREE.Vector3(), E = 1e-3;
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(toCar);
      if (p.z <= give.ease) continue;
      const q = bend(p);
      if (nrm) {
        // two directions along the skin, bent with it, give the new normal
        n.fromBufferAttribute(nrm, i).applyMatrix3(turn).normalize();
        const u = new THREE.Vector3(Math.abs(n.x) < 0.8 ? 1 : 0, Math.abs(n.x) < 0.8 ? 0 : 1, 0).cross(n).normalize(), v = n.clone().cross(u);
        const bu = bend(p.clone().addScaledVector(u, E)).sub(bend(p.clone().addScaledVector(u, -E))), bv = bend(p.clone().addScaledVector(v, E)).sub(bend(p.clone().addScaledVector(v, -E)));
        n.copy(bu.cross(bv)).normalize().applyMatrix3(unturn).normalize();
        nrm.setXYZ(i, n.x, n.y, n.z);
      }
      q.applyMatrix4(back);
      pos.setXYZ(i, q.x, q.y, q.z);
    }
    const m = new THREE.Mesh(g, tube ? skin : mesh.material);
    m.applyMatrix4(toCar);
    m.castShadow = m.receiveShadow = true;
    nose.add(m);
  }
  nose.position.z = shift;
  car.add(nose);
  return nose;
}

/** the tube's top and bottom along the middle: the two highest skins there (what is lower still is the wing) */
function spine(car: THREE.Object3D, zs: number[]): { top: number; low: number }[] {
  const hits = zs.map(() => [] as number[]);
  for (const t of triangles(car, zs[0], zs[zs.length - 1]))
    zs.forEach((z, k) => {
      if (Math.min(t[0].z, t[1].z, t[2].z) >= z || Math.max(t[0].z, t[1].z, t[2].z) < z) return;
      const p: number[] = [];
      for (let i = 0; i < 3; i++) {
        const a = t[i], b = t[(i + 1) % 3];
        if (a.z < z === b.z < z) continue;
        const s = (z - a.z) / (b.z - a.z);
        p.push(a.x + (b.x - a.x) * s, a.y + (b.y - a.y) * s);
      }
      if (p.length === 4 && p[0] < 0.001 !== p[2] < 0.001) hits[k].push(p[1] + ((0.001 - p[0]) / (p[2] - p[0])) * (p[3] - p[1]));
    });
  return hits.map((h) => {
    const top = Math.max(...h);
    return { top, low: Math.max(...h.filter((y) => y < top - 0.05)) };
  });
}

/**
 * Where each car's rear wing is, as boxes: behind z, above y, and between x and `to` from the middle (both sides). The first
 * is the planes and what holds them up, the rest the endplates. The 2026 car's comes off whole (carF1.ts).
 */
type Box = { z: number; y: number; x?: number; to?: number };
const REARS: Record<PieceYear, Box[]> = {
  "1988": [{ z: 1.6, y: 0.5 }, { z: 1.5, y: 0.245, x: 0.44 }],
  "1992": [{ z: 1.6, y: 0.455 }, { z: 1.57, y: 0.41, x: 0.42 }],
  "2004": [{ z: 1.77, y: 0.5, to: 0.46 }, { z: 1.77, y: 0.39, x: 0.38, to: 0.46 }],
  "2009": [{ z: 1.8, y: 0.55 }, { z: 1.65, y: 0.3, x: 0.32 }],
  "2020": [{ z: 1.69, y: 0.74, to: 0.52 }, { z: 1.84, y: 0.72, x: 0.38, to: 0.52 }],
  "2023": [{ z: 1.69, y: 0.62, to: 0.35 }, { z: 1.86, y: 0.62, x: 0.35 }, { z: 1.99, y: 0.4, x: 0.36 }],
};
/** the half-spaces of each box: an axis, which way, and from where */
type Plane = [0 | 1 | 2, 1 | -1, number];
const planesOf = (boxes: Box[]): Plane[][] =>
  boxes.flatMap(({ z, y, x = 0, to = 9 }): Plane[][] =>
    (x ? ([1, -1] as const) : ([0] as const)).map((side): Plane[] => [[2, 1, z], [1, 1, y], ...(side ? ([[0, side, x], [0, -side as 1 | -1, -to]] as Plane[]) : ([[0, 1, -to], [0, -1, -to]] as Plane[]))]));

/** a mesh's triangles inside the boxes, or outside them, cut clean along their sides */
function boxed(mesh: THREE.Mesh, toCar: THREE.Matrix4, boxes: Plane[][], inside: boolean): THREE.BufferGeometry {
  const src = mesh.geometry;
  const attrs = Object.entries(src.attributes) as [string, THREE.BufferAttribute][];
  const width = attrs.reduce((n, [, a]) => n + a.itemSize, 0);
  const ix = src.index, count = attrs[0][1].count, n = ix ? ix.count : count;
  const at = new Float32Array(count * 3);
  const pos = src.getAttribute("position");
  const p = new THREE.Vector3();
  for (let i = 0; i < count; i++) p.fromBufferAttribute(pos, i).applyMatrix4(toCar).toArray(at, i * 3);
  // each corner of a polygon: where it is on the car, then its attributes
  const read = (i: number) => {
    const v = [at[i * 3], at[i * 3 + 1], at[i * 3 + 2]];
    for (const [, a] of attrs) for (let c = 0; c < a.itemSize; c++) v.push(a.getComponent(i, c));
    return v;
  };
  const half = (poly: number[][], [axis, way, from]: Plane, flip: 1 | -1) =>
    poly.flatMap((a, i) => {
      const b = poly[(i + 1) % poly.length];
      const [d, e] = [a, b].map((v) => (v[axis] * way - from) * flip);
      const out = d >= 0 ? [a] : [];
      if (d >= 0 !== e >= 0) out.push(a.map((x, m) => x + ((b[m] - x) * d) / (d - e)));
      return out;
    });
  /** the corners that are new, and the triangles: by the mesh's own corners first, the new ones after them */
  const fresh: number[] = [];
  const index: number[] = [];
  const own = inside ? 0 : count;
  const add = (poly: number[][]) => {
    for (let k = 2; k < poly.length; k++) for (const v of [poly[0], poly[k - 1], poly[k]]) {
      index.push(own + fresh.length / width);
      for (let c = 3; c < width + 3; c++) fresh.push(v[c]);
    }
  };
  for (let i = 0; i < n; i += 3) {
    const t = [0, 1, 2].map((k) => (ix ? ix.getX(i + k) : i + k));
    // (most of the car is clear of them)
    if (boxes.every((box) => box.some(([axis, way, from]) => t.every((k) => at[k * 3 + axis] * way <= from)))) {
      if (!inside) index.push(...t);
      continue;
    }
    let rest = [t.map(read)];
    for (const box of boxes) {
      const left: number[][][] = [];
      for (let poly of rest) {
        for (const plane of box) {
          const off = half(poly, plane, -1);
          if (off.length > 2) left.push(off);
          poly = half(poly, plane, 1);
          if (poly.length < 3) break;
        }
        if (inside) add(poly);
      }
      rest = left;
    }
    if (!inside) rest.forEach(add);
  }
  if (!inside && index.length === n && !fresh.length) return src;
  const g = new THREE.BufferGeometry();
  let offset = 0;
  const more = fresh.length / width;
  for (const [name, a] of attrs) {
    const { itemSize } = a;
    const all = new Float32Array((own + more) * itemSize);
    for (let i = 0; i < own; i++) for (let c = 0; c < itemSize; c++) all[i * itemSize + c] = a.getComponent(i, c);
    for (let i = 0; i < more; i++) for (let c = 0; c < itemSize; c++) all[(own + i) * itemSize + c] = fresh[i * width + offset + c];
    g.setAttribute(name, new THREE.BufferAttribute(all, itemSize));
    offset += itemSize;
  }
  g.setIndex(index);
  return g;
}
/** how far back the 2026 car's own wing reaches */
const BACK_2026 = 2.45;

export function swapRearWing(car: THREE.Object3D, carModel: CarModel, donor: THREE.Object3D, donorModel: PieceYear, carbon: THREE.Material, was: Was) {
  let end = carModel === "2026" ? BACK_2026 : -Infinity;
  const reach = (g: THREE.BufferGeometry, toCar: THREE.Matrix4) => new THREE.Box3().setFromBufferAttribute(g.getAttribute("position") as THREE.BufferAttribute).applyMatrix4(toCar).max.z;
  if (carModel !== "2026") {
    const own = planesOf(REARS[carModel]);
    for (const { mesh, toCar } of meshesOf(car)) {
      if ((mesh.material as THREE.Material).transparent) continue;
      const g = boxed(mesh, toCar, own, true);
      if (!g.getAttribute("position").count) continue;
      end = Math.max(end, reach(g, toCar));
      g.dispose();
      keep(mesh, boxed(mesh, toCar, own, false), was);
    }
  }
  const wing = new THREE.Group();
  wing.name = "swapped-rear-wing";
  const boxes = planesOf(REARS[donorModel]);
  let back = -Infinity;
  /** its lowest point over the middle of the car: where it is held up */
  const foot = new THREE.Vector3(0, 9, 0);
  const p = new THREE.Vector3();
  for (const { mesh, toCar } of meshesOf(donor)) {
    if ((mesh.material as THREE.Material).transparent || !mesh.visible) continue;
    const g = boxed(mesh, toCar, boxes, true);
    const pos = g.getAttribute("position");
    if (!pos.count) continue;
    back = Math.max(back, reach(g, toCar));
    for (let i = 0; i < pos.count; i++) if (Math.abs(p.fromBufferAttribute(pos, i).applyMatrix4(toCar).x) < 0.09 && p.y < foot.y) foot.copy(p);
    const m = new THREE.Mesh(g, mesh.material);
    m.applyMatrix4(toCar);
    m.castShadow = m.receiveShadow = true;
    wing.add(m);
  }
  wing.position.z = end - back;
  // a carbon post from the gearbox up to it
  const LOW = 0.3, high = foot.y + 0.03 - LOW;
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.028, high, 0.13).translate(0, LOW + high / 2, foot.z), carbon);
  post.castShadow = true;
  wing.add(post);
  car.add(wing);
  return wing;
}
