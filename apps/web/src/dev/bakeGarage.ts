/**
 * Dev page (dev/bake-garage.html): the garage's cars from the side, for the car picker (public/cars/garage-*.webp).
 * window.shoot(model) draws one on a clear background, 1200 x 330.
 */
import * as THREE from "three";
import { SOFT_RED, buildCarF1 } from "../game3d/carF1";
import { type CarModel, OWN_LOOKS, DEFAULT_PARTS } from "../game3d/garage";

const [W, H] = [1200, 330];
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.NeutralToneMapping;
document.body.append(renderer.domElement);
const studio = new THREE.Scene();
studio.background = new THREE.Color("#23262c");
for (const [y, z, w, h, k] of [[6, 0, 14, 1.2, 9], [5, 4, 14, 0.8, 5], [1.6, 7, 14, 2.6, 3.4], [2.6, -9, 14, 1.2, 5]] as const) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k), side: THREE.DoubleSide }));
  m.position.set(0, y, z);
  m.lookAt(0, 0, 0);
  const turned = new THREE.Group();
  turned.rotation.y = Math.PI / 2;
  turned.add(m);
  studio.add(turned);
}
const env = new THREE.PMREMGenerator(renderer).fromScene(studio, 0.02).texture;

(window as unknown as { shoot: unknown }).shoot = async (model: CarModel) => {
  const scene = new THREE.Scene();
  scene.environment = env;
  const key = new THREE.DirectionalLight("#fff6ea", 2.6);
  key.position.set(-6, 7, -2);
  scene.add(key, new THREE.HemisphereLight("#f4f6fa", "#8a8f96", 1.4));
  const built = buildCarF1("full", { ...OWN_LOOKS[model], accent: "#f2f2ee", tyreBand: SOFT_RED, parts: DEFAULT_PARTS, model });
  scene.add(built.car);
  await built.ready;
  built.setNumber(null);
  // the shadows under it are for a floor
  for (const o of built.car.children) if (o.renderOrder === 2) o.visible = false;
  const box = new THREE.Box3().setFromObject(built.car);
  // every car to one scale, standing on the bottom edge, nose to the left
  const half = 3;
  const camera = new THREE.OrthographicCamera(-half, half, (half * 2 * H) / W, 0, 0.1, 30);
  const mid = (box.min.z + box.max.z) / 2;
  camera.position.set(-10, 0, mid);
  camera.lookAt(0, 0, mid);
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  built.dispose();
  return url;
};

/** where each car is cut for its pack's pictures: its nose ahead of z `nose`; its rear wing behind z `wing` and above y `low` */
const CUTS: Record<Exclude<CarModel, "2026">, { nose: number; wing: number; low: number }> = {
  "1988": { nose: -1.7, wing: 1.75, low: 0.5 },
  "1992": { nose: -1.78, wing: 1.75, low: 0.5 },
  "2004": { nose: -1.99, wing: 1.8, low: 0.5 },
  "2009": { nose: -1.95, wing: 1.8, low: 0.54 },
  "2020": { nose: -2.45, wing: 2.12, low: 0.74 },
  "2023": { nose: -2.16, wing: 2.0, low: 0.55 },
};
/** a pack's nose, rear wing or rims on a clear background, 480 x 300 (public/cars/pack-*.webp) */
(window as unknown as { piece: unknown }).piece = async (model: Exclude<CarModel, "2026">, part: "nose" | "rearWing" | "rims") => {
  const [w, h] = [480, 300];
  renderer.setSize(w * 2, h * 2, false);
  const scene = new THREE.Scene();
  scene.environment = env;
  const key = new THREE.DirectionalLight("#fff6ea", 2.6);
  renderer.toneMappingExposure = part === "rearWing" ? 1.7 : 1;
  key.position.set(part === "rims" ? 5 : -5, part === "rearWing" ? 4 : 7, part === "rearWing" ? 6 : -6);
  scene.add(key, new THREE.HemisphereLight("#f4f6fa", "#8a8f96", 1.6));
  const built = buildCarF1("full", { ...OWN_LOOKS[model], accent: "#f2f2ee", tyreBand: SOFT_RED, parts: DEFAULT_PARTS, model });
  scene.add(built.car);
  await built.ready;
  built.setNumber(null);
  for (const o of built.car.children) if (o.renderOrder === 2) o.visible = false;
  const cut = CUTS[model];
  built.car.traverse((o) => {
    if (o.name.startsWith("wheel-")) o.visible = part === "rims" && o.name === "wheel-FR";
  });
  const isWheel = (o: THREE.Object3D | null): boolean => !!o && (o.name.startsWith("wheel-") || isWheel(o.parent));
  if (part === "rims") built.car.traverse((o) => { if (o instanceof THREE.Mesh && !isWheel(o)) o.visible = false; });
  const inside = (p: THREE.Vector3) => part === "rims" || (part === "nose" ? p.z < cut.nose : p.z > cut.wing && p.y > cut.low);
  renderer.clippingPlanes = part === "rims" ? [] : part === "nose" ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), cut.nose)] : [new THREE.Plane(new THREE.Vector3(0, 0, 1), -cut.wing), new THREE.Plane(new THREE.Vector3(0, 1, 0), -cut.low)];
  // from ahead, from behind, or from the side: the cut itself is always on the far side
  const from = part === "nose" ? new THREE.Vector3(-0.62, 0.5, -1) : part === "rearWing" ? new THREE.Vector3(-0.55, 0.3, 1) : new THREE.Vector3(1, 0.08, -0.35);
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  camera.position.copy(from.normalize().multiplyScalar(12));
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  built.car.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  built.car.traverseVisible((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const at = o.geometry.getAttribute("position");
    const ix = o.geometry.index;
    for (let i = 0, n = ix ? ix.count : at.count; i < n; i++) if (inside(p.fromBufferAttribute(at, ix ? ix.getX(i) : i).applyMatrix4(o.matrixWorld))) box.expandByPoint(p.applyMatrix4(camera.matrixWorldInverse));
  });
  const size = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3());
  const half = (Math.max(size.x, (size.y * w) / h) / 2) * 1.04;
  Object.assign(camera, { left: mid.x - half, right: mid.x + half, top: mid.y + (half * h) / w, bottom: mid.y - (half * h) / w });
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  const url = renderer.domElement.toDataURL("image/png");
  renderer.toneMappingExposure = 1;
  renderer.clippingPlanes = [];
  renderer.setSize(W, H, false);
  built.dispose();
  return url;
};
