/**
 * Dev page (dev/noses.html): a garage car with another's nose and front wing, or rear wing (pieceSwap.ts).
 * ?car=1992&nose=2023&wing=2009&detail=lite &paint=hex&paint2=hex (no #). window.view(name) sets a view.
 */
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SOFT_RED, buildCarF1 } from "../game3d/carF1";
import { type CarModel, DEFAULT_PARTS } from "../game3d/garage";
import { swapNose, swapRearWing } from "../game3d/pieceSwap";

const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById("c") as HTMLCanvasElement, antialias: true, preserveDrawingBuffer: true });
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
scene.background = new THREE.Color("#c9ccd0");
scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.03).texture;
scene.environmentIntensity = 0.75;
const sun = new THREE.DirectionalLight("#ffffff", 2.4);
sun.position.set(4, 7, -5);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
sun.shadow.bias = -0.0004;
scene.add(sun);
const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 64), new THREE.MeshStandardMaterial({ color: "#8b8f94", roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const camera = new THREE.PerspectiveCamera(30, 1, 0.05, 200);
const controls = new OrbitControls(camera, renderer.domElement);
const q = new URLSearchParams(location.search);
const hex = (k: string, d: string) => (/^[0-9a-f]{6}$/i.test(q.get(k) ?? "") ? `#${q.get(k)}` : d);
const PAINT = hex("paint", "#ff6a13"), PAINT2 = hex("paint2", "#1b2f6b");
const build = (model: CarModel, paint = PAINT) => buildCarF1(q.get("detail") === "lite" ? "lite" : "full", { paint, paint2: PAINT2, accent: "#f2f2ee", tyreBand: SOFT_RED, parts: DEFAULT_PARTS, model });
const car = (q.get("car") ?? "1992") as CarModel;
const nose = q.get("nose") as CarModel | null;
const built = build(car);
scene.add(built.car);
// the nose takes the colour the bodywork has where they meet: the 1992 car's front is in the second colour
const joint = car === "1992" ? PAINT2 : PAINT;
const donor = nose && nose !== car ? build(nose, joint) : null;
const wing = q.get("wing") as Exclude<CarModel, "2026"> | null;
const rear = wing && wing !== car ? build(wing) : null;
void Promise.all([built.ready, donor?.ready, rear?.ready]).then(() => {
  const t = performance.now();
  if (rear && wing && car === "2026") for (const n of ["rear-wing", "rear-flap"]) built.car.getObjectByName(n)?.removeFromParent();
  if (rear && wing) swapRearWing(built.car, car, rear.car, wing, new THREE.MeshStandardMaterial({ color: "#2a2d32" }), () => {});
  if (donor && nose) swapNose(built.car, car, donor.car, nose, new THREE.MeshPhysicalMaterial({ color: joint, roughness: 0.32, clearcoat: 1, side: THREE.DoubleSide }), () => {});
  Object.assign(window, { swapMs: Math.round(performance.now() - t) });
  (window as unknown as { carReady: boolean }).carReady = true;
});
(document.getElementById("stats") as HTMLElement).textContent = donor ? `${car} with the ${nose} nose` : car;

const VIEWS: Record<string, [number[], number[], number]> = {
  front: [[0, 1.0, -9], [0, 0.45, 0], 16],
  side: [[11, 0.7, -0.3], [0, 0.45, -0.3], 27],
  top: [[0, 12, -0.31], [0, 0, -0.3], 27],
  angle: [[4.2, 1.7, -6.4], [0, 0.4, -0.9], 28],
  rear: [[3.4, 1.5, 6.2], [0, 0.45, 0.8], 27],
  seam: [[1.9, 1.25, -3.6], [0, 0.42, -2.0], 34],
};
const view = (n: string) => {
  const [p, t, fov] = VIEWS[n];
  camera.position.set(p[0], p[1], p[2]);
  // (from above, the nose points up the page)
  controls.target.set(t[0], t[1], t[2]);
  // (a narrow phone sees the same width)
  camera.fov = 2 * THREE.MathUtils.RAD2DEG * Math.atan(Math.tan((fov * THREE.MathUtils.DEG2RAD) / 2) * Math.max(1, 1.6 / camera.aspect));
  camera.updateProjectionMatrix();
  controls.update();
  renderer.render(scene, camera);
};
(window as unknown as { view: typeof view }).view = view;
for (const n of Object.keys(VIEWS)) {
  const b = document.createElement("button");
  b.textContent = n;
  b.onclick = () => view(n);
  document.getElementById("ui")!.append(b);
}
const resize = () => {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
};
addEventListener("resize", resize);
resize();
view("angle");
renderer.setAnimationLoop(() => {
  controls.update();
  renderer.render(scene, camera);
});
