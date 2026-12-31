import * as THREE from "three";

/**
 * Several meshes as one light one, for something drawn small: every vertex goes to the middle of its cell (a cube
 * `cell` metres wide), and triangles that shrink to nothing are left out. The two faces of a thin plate stay apart.
 * `place` puts each mesh into the frame they share.
 */
export function lowPoly(parts: { mesh: THREE.Mesh; place: THREE.Matrix4 }[], cell: number): THREE.BufferGeometry {
  const at = new Map<number, number>();
  const pos: number[] = [];
  const nrm: number[] = [];
  const many: number[] = [];
  const index: number[] = [];
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const turn = new THREE.Matrix3();
  for (const { mesh, place } of parts) {
    const from = mesh.geometry.getAttribute("position");
    const faces = mesh.geometry.getAttribute("normal");
    if (!faces) continue;
    turn.getNormalMatrix(place);
    const to = new Uint32Array(from.count);
    for (let i = 0; i < from.count; i++) {
      p.fromBufferAttribute(from, i).applyMatrix4(place);
      n.fromBufferAttribute(faces, i).applyMatrix3(turn).normalize();
      const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
      const face = ax > ay && ax > az ? (n.x > 0 ? 0 : 1) : ay > az ? (n.y > 0 ? 2 : 3) : n.z > 0 ? 4 : 5;
      const key = (((Math.round(p.x / cell) + 512) * 1024 + Math.round(p.y / cell) + 512) * 1024 + Math.round(p.z / cell) + 512) * 6 + face;
      let k = at.get(key);
      if (k === undefined) {
        at.set(key, (k = many.length));
        many.push(0);
        pos.push(0, 0, 0);
        nrm.push(0, 0, 0);
      }
      many[k]++;
      pos[3 * k] += p.x;
      pos[3 * k + 1] += p.y;
      pos[3 * k + 2] += p.z;
      nrm[3 * k] += n.x;
      nrm[3 * k + 1] += n.y;
      nrm[3 * k + 2] += n.z;
      to[i] = k;
    }
    const idx = mesh.geometry.index;
    const count = idx ? idx.count : from.count;
    const flip = place.determinant() < 0;
    for (let t = 0; t + 2 < count; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => to[idx ? idx.getX(t + k) : t + k]);
      if (a === b || b === c || a === c) continue;
      if (flip) index.push(a, c, b);
      else index.push(a, b, c);
    }
  }
  many.forEach((m, k) => {
    for (let c = 0; c < 3; c++) pos[3 * k + c] /= m;
    const l = Math.hypot(nrm[3 * k], nrm[3 * k + 1], nrm[3 * k + 2]) || 1;
    for (let c = 0; c < 3; c++) nrm[3 * k + c] /= l;
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nrm, 3));
  g.setIndex(index);
  return g;
}
