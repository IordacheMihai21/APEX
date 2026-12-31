import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { SOFT_RED, buildCarF1 } from "./carF1";
import { type Garage, isChampion, lookOf, numberToday } from "./garage";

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

const NOTHING = new THREE.MeshBasicMaterial({ visible: false });

/** the car in a photographer's light, for as long as `draw` takes */
async function inStudio<T>(g: Garage, detail: "lite" | undefined, w: number, h: number, draw: (o: { canvas: HTMLCanvasElement; renderer: THREE.WebGLRenderer; built: ReturnType<typeof buildCarF1>; ground: THREE.Mesh; render: (c: THREE.Camera) => Promise<void> }) => Promise<T>): Promise<T> {
  const canvas = document.createElement("canvas");
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  const built = buildCarF1(detail, { ...lookOf(g), tyreBand: SOFT_RED });
  try {
    renderer.setSize(w, h, false);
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
    await built.setNumber(numberToday(g, champion));
    return await draw({ canvas, renderer, built, ground, render: async (c) => {
      // the shaders first, off the page's thread where the browser can: a first visit held it for over two seconds
      await renderer.compileAsync(scene, c);
      renderer.render(scene, c);
    } });
  } finally {
    built.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

export const drawStoryCar = (g: Garage) =>
  inStudio(g, undefined, W, H, async ({ canvas, built, ground, render }) => {
    const middle = new THREE.Box3().setFromObject(built.car).getCenter(new THREE.Vector3());
    const out = {} as Record<StoryView, StoryPicture>;
    for (const view of ["front", "rear", "top"] as const) {
      const { at, fov, width } = VIEWS[view];
      const camera = new THREE.PerspectiveCamera(fov, W / H, 0.1, 60);
      camera.position.set(at[0], at[1], at[2] + middle.z);
      if (view === "top") camera.up.set(0, 0, -1);
      camera.lookAt(0, view === "top" ? 0 : 0.4, middle.z);
      ground.visible = view !== "top";
      await render(camera);
      out[view] = await cut(canvas, width);
    }
    return out;
  });

/** the ground the pit box's pictures hold, metres, the middle of the wheelbase at its centre */
export const PIT_W = 3;
export const PIT_H = 6.6;
export interface PitCar {
  /** the car without its wheels, and the four wheels alone, from straight above, nose up, on the same frame */
  body: string;
  tyres: string;
  /** where each wheel is from the centre (y down the picture) and its size, metres */
  wheels: Record<"fl" | "fr" | "rl" | "rr", { x: number; y: number; w: number; l: number }>;
}

const drawPitCar = (g: Garage): Promise<PitCar> =>
  inStudio(g, "lite", PIT_W * 180, PIT_H * 180, async ({ canvas, renderer, built, ground, render }) => {
    renderer.toneMappingExposure = 0.6; // in the pit lane at night, not on a white page
    const camera = new THREE.OrthographicCamera(-PIT_W / 2, PIT_W / 2, PIT_H / 2, -PIT_H / 2, 0.1, 30);
    camera.up.set(0, 0, -1);
    camera.position.set(0, 10, 0);
    camera.lookAt(0, 0, 0);
    const picture = async () => {
      await render(camera);
      return new Promise<string>((ok, no) =>
        canvas.toBlob(
          (b) => {
            if (!b) return no(new Error("no picture"));
            const r = new FileReader();
            r.onload = () => ok(r.result as string);
            r.onerror = () => no(r.error);
            r.readAsDataURL(b);
          },
          "image/webp",
          0.92,
        ),
      );
    };
    const wheels = {} as PitCar["wheels"];
    built.car.updateMatrixWorld(true);
    for (const o of built.wheels) {
      const box = new THREE.Box3().setFromObject(o);
      const c = box.getCenter(new THREE.Vector3());
      const size = box.getSize(new THREE.Vector3());
      wheels[o.name.slice(-2).toLowerCase() as keyof typeof wheels] = { x: c.x, y: c.z, w: size.x, l: size.z };
      o.visible = false;
    }
    const body = await picture();
    // the wheels alone (what a wheel already hides, its old rim, stays hidden)
    ground.visible = false;
    const hide = (o: THREE.Object3D) => {
      if (built.wheels.includes(o)) return void (o.visible = true);
      if (o instanceof THREE.Mesh) o.material = NOTHING;
      o.children.forEach(hide);
    };
    hide(built.car);
    return { body, tyres: await picture(), wheels };
  });

const PIT_KEY = "lapdle.pitcar.v1";
/**
 * The garage's car for Pit stop, from straight above. Drawing it holds the page up for a second or two, so the picture is
 * kept on the device until the car or its number changes.
 */
export async function pitCar(g: Garage): Promise<PitCar> {
  const key = JSON.stringify([g, numberToday(g, await isChampion().catch(() => false))]);
  try {
    const kept = JSON.parse(localStorage.getItem(PIT_KEY) ?? "null") as { key: string; car: PitCar } | null;
    if (kept?.key === key) return kept.car;
  } catch {
    /* drawn again */
  }
  const car = await drawPitCar(g);
  try {
    localStorage.setItem(PIT_KEY, JSON.stringify({ key, car }));
  } catch {
    /* no room: it's drawn again next time */
  }
  return car;
}
