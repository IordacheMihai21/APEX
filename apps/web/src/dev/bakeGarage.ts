/**
 * Dev page (dev/bake-garage.html): the garage's cars from the side, for the car picker (public/cars/garage-*.webp).
 * window.shoot(model) draws one on a clear background, 1200 x 330.
 */
import * as THREE from "three";
import { SOFT_RED, buildCarF1 } from "../game3d/carF1";
import { type CarModel, CLASSIC_LOOKS, DEFAULT_GARAGE, DEFAULT_PARTS } from "../game3d/garage";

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
  const built = buildCarF1("full", { paint: DEFAULT_GARAGE.paint, paint2: DEFAULT_GARAGE.paint2, ...CLASSIC_LOOKS[model], accent: "#f2f2ee", tyreBand: SOFT_RED, parts: DEFAULT_PARTS, model });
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
