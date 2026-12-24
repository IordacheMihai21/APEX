import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SOFT_RED, buildCarF1 } from "./carF1";
import { type Garage, isChampion, numberToday } from "./garage";

/**
 * The garage's car as cut-out pictures for Lapdle Wrapped (ui/Wrapped.tsx), drawn once on the player's device: from the
 * front, from behind and from straight above, as public/cars/story-*.webp show the car as it comes.
 */
export type StoryView = "front" | "rear" | "top";
export interface StoryPicture {
  src: string;
  width: number;
  height: number;
}
/** the camera's place and what it looks at (the car's frame: metres, the nose along -z), and the picture's width */
const VIEWS: Record<StoryView, { at: [number, number, number]; fov: number; width: number }> = {
  front: { at: [2.9, 0.95, -5.6], fov: 50, width: 1200 },
  rear: { at: [-2.7, 1.35, 4.6], fov: 58, width: 1200 },
  top: { at: [0, 30, 0.001], fov: 12, width: 110 },
};
const W = 1600;
const H = 1200;

/** the picture cut to what's drawn in it, `width` pixels wide */
function cut(from: HTMLCanvasElement, width: number): Promise<StoryPicture> {
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(from, 0, 0, W, H);
  const { data } = x.getImageData(0, 0, W, H);
  let [x0, y0, x1, y1] = [W, H, -1, -1];
  for (let j = 0; j < H; j++)
    for (let i = 0; i < W; i++)
      if (data[(j * W + i) * 4 + 3] > 12) {
        x0 = Math.min(x0, i);
        x1 = Math.max(x1, i);
        y0 = Math.min(y0, j);
        y1 = j;
      }
  if (x1 < 0) throw new Error("the car wasn't drawn");
  const height = Math.round((width * (y1 - y0 + 1)) / (x1 - x0 + 1));
  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  const o = out.getContext("2d")!;
  o.imageSmoothingQuality = "high";
  o.drawImage(c, x0, y0, x1 - x0 + 1, y1 - y0 + 1, 0, 0, width, height);
  return new Promise((ok, no) => out.toBlob((b) => (b ? ok({ src: URL.createObjectURL(b), width, height }) : no(new Error("no picture"))), "image/png"));
}

export async function drawStoryCar(g: Garage): Promise<Record<StoryView, StoryPicture>> {
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  const built = buildCarF1(undefined, { paint: g.paint, paint2: g.paint2, paint3: g.paint3, pattern: g.pattern, ink: g.ink, accent: "#f2f2ee", tyreBand: SOFT_RED, parts: g.parts, model: g.model });
  try {
    renderer.setSize(W, H, false);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.shadowMap.enabled = true;
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    const key = new THREE.DirectionalLight("#fff6ea", 1.7);
    key.position.set(-3, 9, -1);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.radius = 6;
    key.shadow.normalBias = 0.03;
    Object.assign(key.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.ShadowMaterial({ opacity: 0.5 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(built.car, key, ground, new THREE.HemisphereLight("#f4f6fa", "#8a8f96", 0.5));

    const [champion] = await Promise.all([isChampion().catch(() => false), built.ready]);
    built.setNumber(numberToday(g, champion));
    await built.ready;
    const middle = new THREE.Box3().setFromObject(built.car).getCenter(new THREE.Vector3());

    const out = {} as Record<StoryView, StoryPicture>;
    for (const view of ["front", "rear", "top"] as const) {
      const { at, fov, width } = VIEWS[view];
      const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 60);
      camera.position.set(at[0], at[1], at[2] + middle.z);
      if (view === "top") camera.up.set(0, 0, -1);
      camera.lookAt(0, view === "top" ? 0 : 0.4, middle.z);
      ground.visible = view !== "top";
      renderer.render(scene, camera);
      out[view] = await cut(canvas, width);
    }
    return out;
  } finally {
    built.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}
