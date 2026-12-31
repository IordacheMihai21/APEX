/**
 * Dev page (dev/bake-trees.html): bakes the games' trees into impostor atlases. A scanned tree from Poly Haven (CC0,
 * hundreds of MB, millions of triangles) is lit as the circuit lights it (the day sun, the sky, its own shadows inside
 * the crown) and photographed with an orthographic camera from N x N directions over the upper hemisphere (a
 * hemi-octahedral grid). The frames go into one atlas, colour and alpha, that game3d/treeImpostors.ts draws on a
 * billboard turned to the camera: a forest that looks like the scanned trees from any side for two triangles a tree.
 *
 * window.bake(name, url, alphaUrl, alphaMaterial, frames, px, node?) resolves to { png, size, height, centreY }.
 * The models live outside the app (marketing/models/polyhaven, not in git); the runner serves them by routing
 * /ph/* to that folder (marketing/trailer-src/bake-trees.mjs).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/** the circuit's day light (dev/circuit3d.ts): the sun's direction and colours */
export const BAKE_SUN = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 38), THREE.MathUtils.degToRad(215));

const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.setClearColor(0x000000, 0);
document.body.append(renderer.domElement);

/** The direction (y up) at a point of the hemi-octahedral square, u and v in 0..1. */
export function hemiOctDir(u: number, v: number): THREE.Vector3 {
  const x = u * 2 - 1;
  const z = v * 2 - 1;
  const px = (x + z) / 2;
  const pz = (x - z) / 2;
  return new THREE.Vector3(px, 1 - Math.abs(px) - Math.abs(pz), pz).normalize();
}

async function bake(name: string, url: string, alphaUrl: string, alphaMaterial: string, frames: number, px: number, nodeName?: string) {
  const ktx2 = new KTX2Loader().setTranscoderPath(new URL("/basis/", url).href).detectSupport(renderer);
  const gltf = await new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  // a model whose leaves are cut out already comes without an alpha picture
  const alpha = alphaUrl ? await new THREE.TextureLoader().loadAsync(alphaUrl) : null;
  if (alpha) {
    alpha.colorSpace = THREE.NoColorSpace;
    alpha.flipY = false;
  }
  const tree = new THREE.Group();
  gltf.scene.updateMatrixWorld(true);
  gltf.scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    if (nodeName && !o.name.startsWith(nodeName) && !(o.parent && o.parent.name.startsWith(nodeName))) return;
    const m = o.clone();
    m.matrix.copy(o.matrixWorld);
    m.matrixAutoUpdate = false;
    // each variant stands at its own origin: the file lines them up 6 m apart along x
    if (nodeName) m.matrix.premultiply(new THREE.Matrix4().makeTranslation(-o.getWorldPosition(new THREE.Vector3()).x, 0, 0));
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    for (const mat of mats as THREE.MeshStandardMaterial[]) {
      if (mat.name.includes("autumn")) return;
      if (alpha && mat.name === alphaMaterial) {
        mat.alphaMap = alpha;
        mat.transparent = false;
        mat.alphaTest = 0.5;
        mat.side = THREE.DoubleSide;
      }
      // leaves are smaller than a pixel here: a lower cut keeps the crown as full as it is up close
      if (!alpha && mat.alphaTest) mat.alphaTest = 0.22;
      mat.envMapIntensity = 0.6;
    }
    m.castShadow = true;
    m.receiveShadow = true;
    tree.add(m);
  });
  const box = new THREE.Box3().setFromObject(tree);
  const centre = box.getCenter(new THREE.Vector3());
  const height = box.max.y - Math.max(0, box.min.y);
  // the billboard's half-size: the furthest point of the tree from its centre, so it fits every view and no more
  let r2 = 0;
  const v = new THREE.Vector3();
  tree.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const p = o.geometry.getAttribute("position");
    for (let k = 0; k < p.count; k += 3) {
      v.fromBufferAttribute(p, k).applyMatrix4(o.matrix);
      r2 = Math.max(r2, v.distanceToSquared(centre));
    }
  });
  const radius = Math.sqrt(r2) * 1.01;

  const scene = new THREE.Scene();
  scene.add(tree);
  scene.add(new THREE.HemisphereLight("#dce9f7", "#55603f", alpha ? 1.1 : 2.4));
  const sun = new THREE.DirectionalLight("#fff1dc", alpha ? 3.2 : 2.2);
  sun.position.copy(centre).addScaledVector(BAKE_SUN, radius * 3);
  sun.target.position.copy(centre);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -radius, right: radius, top: radius, bottom: -radius, near: 0.1, far: radius * 6 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const size = frames * px;
  // photographed four times as large and shrunk, for soft leaf edges
  renderer.setSize(px * 4, px * 4);
  const atlas = document.createElement("canvas");
  atlas.width = atlas.height = size;
  const ctx = atlas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  const cam = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.1, radius * 4);
  for (let j = 0; j < frames; j++)
    for (let i = 0; i < frames; i++) {
      const d = hemiOctDir(i / (frames - 1), j / (frames - 1));
      cam.position.copy(centre).addScaledVector(d, radius * 2);
      // up: the world's up, or north when looking straight down
      cam.up.set(0, 1, 0);
      if (Math.abs(d.y) > 0.999) cam.up.set(0, 0, -1);
      cam.lookAt(centre);
      renderer.render(scene, cam);
      ctx.drawImage(renderer.domElement, i * px, j * px, px, px);
    }
  return { name, png: atlas.toDataURL("image/png"), size, frames, height, centreY: centre.y - Math.max(0, box.min.y), radius };
}

(window as unknown as { bake: typeof bake }).bake = bake;
(window as unknown as { bakeReady: boolean }).bakeReady = true;

/**
 * The same tree as a light mesh, for the few standing next to the camera (game3d/nearTrees.ts): the leaf cards thinned
 * to `leafTris` and the ones left made larger, so the crown stays as full. Resolves to the parts (a quantised geometry
 * and its picture each), leaves and wood.
 */
async function near(url: string, leafTris: number, px: number) {
  const ktx2 = new KTX2Loader().setTranscoderPath(new URL("/basis/", url).href).detectSupport(renderer);
  const gltf = await new GLTFLoader().setKTX2Loader(ktx2).setMeshoptDecoder(MeshoptDecoder).loadAsync(url);
  gltf.scene.updateMatrixWorld(true);
  const byMat = new Map<THREE.MeshStandardMaterial, THREE.Mesh[]>();
  gltf.scene.traverse((o) => {
    if (o instanceof THREE.Mesh && !o.material.name.includes("autumn") && !/deadwood|twig/.test(o.material.name)) byMat.set(o.material, [...(byMat.get(o.material) ?? []), o]);
  });
  const parts = [];
  for (const [mat, meshes] of byMat) {
    const leaves = mat.alphaTest > 0;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    const v = new THREE.Vector3();
    for (const m of meshes) {
      const g = m.geometry;
      const base = pos.length / 3;
      const n3 = new THREE.Matrix3().getNormalMatrix(m.matrixWorld);
      for (let i = 0; i < g.attributes.position.count; i++) {
        pos.push(...v.fromBufferAttribute(g.attributes.position, i).applyMatrix4(m.matrixWorld).toArray());
        nor.push(...v.fromBufferAttribute(g.attributes.normal, i).applyMatrix3(n3).normalize().toArray());
        const t = new THREE.Vector2(g.attributes.uv.getX(i), g.attributes.uv.getY(i));
        if (mat.map) t.applyMatrix3(mat.map.matrix);
        uv.push(t.x, t.y);
      }
      for (let i = 0; i < g.index!.count; i++) idx.push(g.index!.getX(i) + base);
    }
    let kept = idx;
    if (leaves && idx.length / 3 > leafTris) {
      // the leaf cards: the triangles joined to each other
      const root = Array.from({ length: pos.length / 3 }, (_, i) => i);
      const find = (i: number): number => {
        while (root[i] !== i) i = root[i] = root[root[i]];
        return i;
      };
      for (let i = 0; i < idx.length; i += 3) {
        root[find(idx[i])] = find(idx[i + 1]);
        root[find(idx[i + 1])] = find(idx[i + 2]);
      }
      const keep = leafTris / (idx.length / 3);
      const stays = (r: number) => (Math.sin(r * 12.9898) * 43758.5453) % 1 < keep * 2 - 1;
      kept = [];
      for (let i = 0; i < idx.length; i += 3) if (stays(find(idx[i]))) kept.push(idx[i], idx[i + 1], idx[i + 2]);
      const mid = new Map<number, [number, number, number, number]>();
      const used = new Set(kept);
      for (const i of used) {
        const c = mid.get(find(i)) ?? [0, 0, 0, 0];
        for (let k = 0; k < 3; k++) c[k] += pos[i * 3 + k];
        c[3]++;
        mid.set(find(i), c);
      }
      const grow = Math.min(1.6, Math.sqrt(1 / keep));
      for (const i of used) {
        const c = mid.get(find(i))!;
        for (let k = 0; k < 3; k++) pos[i * 3 + k] = c[k] / c[3] + (pos[i * 3 + k] - c[k] / c[3]) * grow;
      }
    }
    const to = new Map<number, number>();
    const order: number[] = [];
    const index = kept.map((i) => to.get(i) ?? (to.set(i, order.length), order.push(i) - 1));
    // the picture, drawn flat
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const s = new THREE.Scene();
    const map = mat.map!;
    map.matrixAutoUpdate = false;
    map.matrix.identity();
    s.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map, transparent: true, blending: THREE.NoBlending })));
    renderer.setSize(px, px);
    renderer.render(s, cam);
    parts.push({ name: mat.name, leaves, tris: index.length / 3, all: idx.length / 3, colour: mat.color.toArray(), flipY: map.flipY, size: [(map.image as { width: number }).width, (map.image as { height: number }).height], position: order.flatMap((i) => pos.slice(i * 3, i * 3 + 3)), normal: order.flatMap((i) => nor.slice(i * 3, i * 3 + 3)), uv: order.flatMap((i) => uv.slice(i * 2, i * 2 + 2)), index, png: renderer.domElement.toDataURL("image/png") });
  }
  return parts;
}
(window as unknown as { near: typeof near }).near = near;
