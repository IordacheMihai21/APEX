import * as THREE from "three";
import type { CarModel } from "../game3d/garage";

/**
 * Trial: one garage car's nose and front wing on another (dev/noses.html; not used by the game). Both cars stand in the
 * same frame (metres, nose towards -Z, ground at y = 0). Each is cut across the nose just ahead of its front suspension,
 * where every car is one plain tube. The donor's tube is then eased, from its wing back to the cut, into the shape and
 * height the other car has there, so the two meet; the wing itself stays as it was, at its own height off the road.
 */
export interface Seam {
  /** where the tube is cut, when this car gives its nose, and when it takes another's */
  give: number;
  take: number;
  /** where the easing of a given nose starts */
  ease: number;
  /** what's left of this car's own wing behind its cut: anything further out than x, ahead of z and below y */
  clear?: { x: number; z: number; y: number };
}
export const SEAMS: Partial<Record<CarModel, Seam>> = {
  "1988": { give: -1.7, take: -1.7, ease: -2.3 },
  "1992": { give: -1.78, take: -1.78, ease: -2.4 },
  "2004": { give: -1.99, take: -1.99, ease: -2.3, clear: { x: 0.25, z: -1.9, y: 1 } },
  "2023": { give: -2.16, take: -2.16, ease: -2.75 },
  "2026": { give: -2.2, take: -2.16, ease: -2.75, clear: { x: 0.25, z: -1.93, y: 0.33 } },
};

type Tri = [THREE.Vector3, THREE.Vector3, THREE.Vector3];
const RAYS = 180;

function meshesOf(car: THREE.Object3D) {
  car.updateMatrixWorld(true);
  const inv = car.matrixWorld.clone().invert();
  const out: { mesh: THREE.Mesh; toCar: THREE.Matrix4 }[] = [];
  car.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    for (let p: THREE.Object3D | null = o; p; p = p.parent) if (p.name.startsWith("wheel-")) return;
    out.push({ mesh: o, toCar: inv.clone().multiply(o.matrixWorld) });
  });
  return out;
}
function* triangles(car: THREE.Object3D): Generator<Tri> {
  for (const { mesh, toCar } of meshesOf(car)) {
    const pos = mesh.geometry.getAttribute("position");
    const ix = mesh.geometry.index;
    const n = ix ? ix.count : pos.count;
    for (let i = 0; i < n; i += 3) yield [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(pos, ix ? ix.getX(i + k) : i + k).applyMatrix4(toCar)) as Tri;
  }
}

/** the tube cut across at z: its middle height, and how far out its skin is at every angle about that */
interface Section {
  y: number;
  r: Float64Array;
}
function sections(car: THREE.Object3D, zs: number[], half: number): Section[] {
  const cuts = zs.map(() => [] as [number, number, number, number][]);
  for (const t of triangles(car)) {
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

/** a mesh's triangles kept on one side of z (cut clean along it), fine enough to bend where `fine` says so */
function cut(mesh: THREE.Mesh, toCar: THREE.Matrix4, z: number, front: boolean, drop: (c: THREE.Vector3) => boolean, fine: (p: THREE.Vector3) => boolean): THREE.BufferGeometry {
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
  const keep = (a: number[], b: number[], c: number[], depth = 0) => {
    const p = [place(a), place(b), place(c)];
    const l = [p[0].distanceTo(p[1]), p[1].distanceTo(p[2]), p[2].distanceTo(p[0])];
    const m = Math.max(...l);
    if (depth < 14 && m > 0.03 && p.some(fine)) {
      const [x, y, w] = m === l[0] ? [a, b, c] : m === l[1] ? [b, c, a] : [c, a, b];
      const h = mix(x, y, 0.5);
      keep(x, h, w, depth + 1);
      keep(h, y, w, depth + 1);
    } else out.push(...a, ...b, ...c);
  };
  const ix = src.index, n = ix ? ix.count : src.getAttribute("position").count;
  for (let i = 0; i < n; i += 3) {
    const v = [0, 1, 2].map((k) => read(ix ? ix.getX(i + k) : i + k));
    const p = v.map(place);
    if (drop(new THREE.Vector3().add(p[0]).add(p[1]).add(p[2]).divideScalar(3))) continue;
    const poly: number[][] = [];
    for (let k = 0; k < 3; k++) {
      const a = p[k].z < z === front, b = p[(k + 1) % 3].z < z === front;
      if (a) poly.push(v[k]);
      if (a !== b) poly.push(mix(v[k], v[(k + 1) % 3], (z - p[k].z) / (p[(k + 1) % 3].z - p[k].z)));
    }
    for (let k = 2; k < poly.length; k++) keep(poly[0], poly[k - 1], poly[k]);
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

/** `colour`: the bodywork's at the cut, for what is bare carbon on the donor's tube (its own body was carbon there).
 * Take the nose off `car` and put `donor`'s on. Both must be loaded; the donor's other parts are thrown away. */
export function swapNose(car: THREE.Object3D, carModel: CarModel, donor: THREE.Object3D, donorModel: CarModel, colour: string) {
  const take = SEAMS[carModel]!, give = SEAMS[donorModel]!;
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

  for (const { mesh, toCar } of meshesOf(car)) {
    if ((mesh.material as THREE.Material).transparent) continue;
    mesh.geometry = cut(mesh, toCar, take.take, false, (c) => !!take.clear && c.z < take.clear.z && Math.abs(c.x) > take.clear.x && c.y < take.clear.y, () => false);
  }
  const nose = new THREE.Group();
  nose.name = "swapped-nose";
  const skin = new THREE.MeshPhysicalMaterial({ color: colour, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
  const onTube = (c: THREE.Vector3) => c.z > give.ease && Math.abs(c.x) < 0.17 && c.y > along(c.z).low - 0.015;
  const parts = meshesOf(donor).flatMap((m): { mesh: THREE.Mesh; toCar: THREE.Matrix4; tube: boolean | null }[] =>
    // (the 2023 paint draws bare carbon panels of its own)
    donorModel === "2023" || /carbon/.test((m.mesh.material as THREE.Material).name + m.mesh.name) ? [{ ...m, tube: true }, { ...m, tube: false }] : [{ ...m, tube: null }]);
  for (const { mesh, toCar, tube } of parts) {
    if ((mesh.material as THREE.Material).transparent || !mesh.visible) continue;
    const g = cut(mesh, toCar, give.give, true, (c) => tube !== null && onTube(c) !== tube, (p) => p.z > give.ease - 0.03 && Math.abs(p.x) < 0.27);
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
  for (const t of triangles(car))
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
