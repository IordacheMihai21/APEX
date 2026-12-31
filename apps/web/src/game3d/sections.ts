import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/** the side of a section, metres; copies of one thing (posts, blocks) are cut finer, they cost more and cut for free */
const CELL = 400;
const COPIES_CELL = 200;
/** lighter meshes, and ones that fit in a few sections anyway, aren't worth more draw calls (triangles, metres) */
const MIN_TRIANGLES = 6000;
const MIN_RADIUS = 300;

/**
 * Cuts what runs round the whole lap as one mesh (rails, fence posts, the ground, a machine at every corner) into 400 m
 * squares, so a frame, and the shadows with it, draws only the ones in sight: as one mesh all of it is always in sight,
 * and at Spa that was two thirds of what a phone drew. Solid meshes directly in `group` only: see-through ones are
 * sorted whole, and moving them apart would change what shows through what.
 */
export function cutIntoSections(group: THREE.Group, keep: <T extends { dispose(): void }>(x: T) => T) {
  for (const m of [...group.children]) {
    if (!(m instanceof THREE.Mesh) || Array.isArray(m.material) || m.material.transparent || !m.frustumCulled) continue;
    const g = m.geometry as THREE.BufferGeometry;
    const corners = (g.index ?? g.getAttribute("position")).count;
    const inst = m instanceof THREE.InstancedMesh ? m : null;
    if (Object.values(g.attributes).some((a) => a instanceof THREE.InstancedBufferAttribute) || g.drawRange.count !== Infinity || (corners / 3) * (inst?.count ?? 1) < MIN_TRIANGLES) continue;
    m.updateMatrix();
    (inst ?? g).computeBoundingSphere();
    if ((inst ?? g).boundingSphere!.radius < MIN_RADIUS) continue;
    const side = inst ? COPIES_CELL : CELL;
    const cells = new Map<string, number[]>();
    const put = (x: number, z: number, k: number) => {
      const key = `${Math.floor(x / side)},${Math.floor(z / side)}`;
      const cell = cells.get(key);
      if (cell) cell.push(k);
      else cells.set(key, [k]);
    };
    const parts: THREE.Mesh[] = [];
    if (inst) {
      const at = new THREE.Matrix4();
      for (let k = 0; k < inst.count; k++) {
        inst.getMatrixAt(k, at);
        put(at.elements[12], at.elements[14], k);
      }
      const colour = new THREE.Color();
      for (const list of cells.values()) {
        const part = new THREE.InstancedMesh(g, m.material, list.length);
        list.forEach((k, n) => {
          inst.getMatrixAt(k, at);
          part.setMatrixAt(n, at);
          if (!inst.instanceColor) return;
          inst.getColorAt(k, colour);
          part.setColorAt(n, colour);
        });
        parts.push(part);
      }
      inst.dispose();
    } else {
      const pos = g.getAttribute("position");
      const vertex = (c: number) => (g.index ? g.index.getX(c) : c);
      for (let c = 0; c < corners; c += 3) {
        const [a, b, d] = [vertex(c), vertex(c + 1), vertex(c + 2)];
        put((pos.getX(a) + pos.getX(b) + pos.getX(d)) / 3, (pos.getZ(a) + pos.getZ(b) + pos.getZ(d)) / 3, c);
      }
      const p = new THREE.Vector3();
      for (const list of cells.values()) {
        // the vertices are shared, each section has its own triangles
        const part = keep(new THREE.BufferGeometry());
        for (const [name, attribute] of Object.entries(g.attributes)) part.setAttribute(name, attribute);
        const index = new Uint32Array(list.length * 3);
        const box = (part.boundingBox = new THREE.Box3());
        list.forEach((c, n) => {
          for (let k = 0; k < 3; k++) box.expandByPoint(p.fromBufferAttribute(pos, (index[n * 3 + k] = vertex(c + k))));
        });
        part.setIndex(new THREE.BufferAttribute(index, 1));
        part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
        parts.push(new THREE.Mesh(part, m.material));
      }
    }
    for (const part of parts) {
      part.name = m.name;
      part.castShadow = m.castShadow;
      part.receiveShadow = m.receiveShadow;
      part.renderOrder = m.renderOrder;
      part.matrixAutoUpdate = m.matrixAutoUpdate;
      part.position.copy(m.position);
      part.quaternion.copy(m.quaternion);
      part.scale.copy(m.scale);
      part.userData = m.userData;
      if (m.customDepthMaterial) part.customDepthMaterial = m.customDepthMaterial;
    }
    group.remove(m);
    group.add(...parts);
  }
}

/** heavier meshes are a fair draw call on their own (corners) */
const MAX_JOINED = 9000;

/**
 * Joins the still parts of `holder` that share a material into one mesh each: a scaffold of thirteen bars was thirteen
 * draws, and thirteen more for its shadow. `deep`: the parts of its groups too, moved into the holder's frame (not those
 * whose shader reads their own position, like a flag's cloth).
 */
export function joinStill(holder: THREE.Object3D, keep: <T extends { dispose(): void }>(x: T) => T, deep = true) {
  const alike = new Map<string, THREE.Mesh[]>();
  const look = (o: THREE.Object3D) => {
    for (const m of o.children) {
      if (!m.visible || m instanceof THREE.LOD) continue;
      if (m instanceof THREE.Mesh && !(m instanceof THREE.InstancedMesh) && !Array.isArray(m.material) && !m.material.transparent && m.frustumCulled && !m.children.length) {
        const g = m.geometry as THREE.BufferGeometry;
        const own = m.material.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile;
        if ((deep && own) || (g.index ?? g.getAttribute("position")).count > MAX_JOINED || m.customDepthMaterial) continue;
        const key = [m.material.uuid, m.castShadow, m.receiveShadow, m.renderOrder, !!g.index, ...Object.entries(g.attributes).map(([n, a]) => `${n}${a.itemSize}${a.array.constructor.name}${a.normalized}`).sort()].join();
        const list = alike.get(key);
        if (list) list.push(m);
        else alike.set(key, [m]);
      } else if (deep) look(m);
    }
  };
  look(holder);
  holder.updateWorldMatrix(true, true);
  const back = holder.matrixWorld.clone().invert();
  for (const list of alike.values()) {
    if (list.length < 2) continue;
    const moved = list.map((m) => (m.geometry as THREE.BufferGeometry).clone().applyMatrix4(m.matrixWorld.clone().premultiply(back)));
    const all = new THREE.Mesh(keep(mergeGeometries(moved)), list[0].material);
    all.castShadow = list[0].castShadow;
    all.receiveShadow = list[0].receiveShadow;
    all.renderOrder = list[0].renderOrder;
    for (const m of list) m.removeFromParent();
    holder.add(all);
  }
}
