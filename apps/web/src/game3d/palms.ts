import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/**
 * Date palms: a ringed trunk and a crown of arching fronds, for the desert circuits (the scanned trees of
 * treeImpostors.ts have no palm). One model in two instanced meshes; each palm turned and sized its own way.
 */
export interface Palm {
  x: number;
  y: number;
  z: number;
  /** ground to crown (m) */
  height: number;
  /** 0..1, for its turn and tone */
  tint: number;
  /** too far from the road to tell the simpler model */
  far?: boolean;
}

/** palms are drawn in squares this wide (m), so those behind the camera cost nothing */
const CELL = 300;

const TRUNK = 8;

/** One frond: a ribbon folded along its rib, rising from the crown and bending down under its own weight. */
function frond(turn: number, lift: number, length: number, segments: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  let [r, h, pitch] = [0.12, TRUNK, lift];
  for (let k = 0; k <= segments; k++) {
    const t = k / segments;
    const w = 0.62 * Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.86)) ** 0.6;
    for (const side of [-1, 0, 1]) {
      // the leaflets hang a little either side of the rib
      pos.push(r, h - Math.abs(side) * w * 0.42, side * w);
      uv.push(t, 0.5 + side * 0.5);
      nor.push(0.25, 1, side * 0.5);
    }
    if (k) for (const c of [0, 1]) {
      const a = (k - 1) * 3 + c;
      idx.push(a, a + 1, a + 3, a + 1, a + 4, a + 3);
    }
    const step = length / segments;
    r += Math.cos(pitch) * step;
    h += Math.sin(pitch) * step;
    pitch -= (1.5 + lift * 0.35) / segments;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g.rotateY(turn);
}

/** a pinnate leaf: narrow leaflets swept towards the tip, either side of a pale rib */
function leafTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  [c.width, c.height] = [512, 128];
  const g = c.getContext("2d")!;
  for (const side of [-1, 1])
    for (let x = 6; x < 506; x += 7) {
      const tone = 0.8 + 0.2 * Math.sin(x * 12.9);
      g.strokeStyle = `rgb(${Math.round(104 * tone)},${Math.round(122 * tone)},${Math.round(62 * tone)})`;
      g.lineWidth = 4.6;
      g.beginPath();
      g.moveTo(x, 64);
      g.quadraticCurveTo(x + 12, 64 + side * 30, x + 34, 64 + side * 63);
      g.stroke();
    }
  g.fillStyle = "#a8a56c";
  g.fillRect(0, 61, 512, 6);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** One palm: its crown and its trunk. */
function model(full: boolean): [THREE.BufferGeometry, THREE.BufferGeometry] {
  const [count, segments] = full ? [34, 7] : [18, 4];
  const crown = mergeGeometries(
    Array.from({ length: count }, (_, k) => {
      const ring = k / count;
      // the youngest stand up in the middle, the oldest hang down round the trunk
      return frond(k * 2.39996, 1.25 - ring * 1.75, 3.3 - 0.7 * Math.abs(ring - 0.4), segments);
    }),
  );
  // the trunk, ringed by the stumps of old fronds and thicker under the crown
  const sides = full ? 9 : 6;
  const rings = full ? 22 : 5;
  const trunk = new THREE.CylinderGeometry(1, 1, TRUNK, sides, rings).translate(0, TRUNK / 2, 0);
  const p = trunk.getAttribute("position");
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const r = 0.2 + 0.09 * Math.max(0, 1 - y / 1.2) + 0.1 * Math.max(0, 1 - (TRUNK - y) / 1.4) + (full && Math.round((y / TRUNK) * rings) % 2 ? 0.035 : 0);
    p.setXYZ(i, p.getX(i) * r, y, p.getZ(i) * r);
  }
  trunk.computeVertexNormals();
  return [crown, trunk];
}

export function buildPalms(palms: Palm[], detail: "full" | "lite", cast: boolean): { group: THREE.Group; dispose(): void } {
  const models = [model(detail === "full"), model(false)];
  const leaf = leafTexture();
  const leafMat = new THREE.MeshStandardMaterial({ map: leaf, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.75 });
  const barkMat = new THREE.MeshStandardMaterial({ color: "#7d6a53", roughness: 1 });
  const group = new THREE.Group();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const col = new THREE.Color();
  const cells = new Map<string, Palm[]>();
  for (const t of palms) {
    const key = `${Math.floor(t.x / CELL)},${Math.floor(t.z / CELL)},${t.far ? 1 : 0}`;
    cells.set(key, [...(cells.get(key) ?? []), t]);
  }
  for (const list of cells.values()) {
    const [crown, trunk] = models[list[0].far ? 1 : 0];
    for (const [geo, mat] of [[crown, leafMat], [trunk, barkMat]] as const) {
      const inst = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((t, k) => {
        const s = t.height / TRUNK;
        q.setFromEuler(new THREE.Euler((t.tint - 0.5) * 0.08, t.tint * 40, ((t.tint * 7) % 1 - 0.5) * 0.08));
        inst.setMatrixAt(k, m.compose(new THREE.Vector3(t.x, t.y, t.z), q, new THREE.Vector3(0.7 + s * 0.3, s, 0.7 + s * 0.3)));
        inst.setColorAt(k, col.setScalar(0.85 + 0.3 * ((t.tint * 13) % 1)));
      });
      inst.castShadow = cast;
      inst.receiveShadow = true;
      group.add(inst);
    }
  }
  return {
    group,
    dispose() {
      for (const x of [...models.flat(), leaf, leafMat, barkMat]) x.dispose();
      for (const c of group.children) (c as THREE.InstancedMesh).dispose();
    },
  };
}
