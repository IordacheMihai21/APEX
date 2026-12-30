import * as THREE from "three";
import type { Condition } from "@apex/engine";
import { CATALOG } from "../game/catalog";
import type { CornerData } from "../modes/makeCorner";
import { CornerScene } from "./cornerScene";
import { currentGround } from "./geometry";
import { isChampion, loadGarage, numberToday } from "./garage";
import { type LapCamera, LapScene, sessionHour } from "./lapScene";
import { Particles } from "./particles";
import { distanceBoards } from "./trackside";

/** What Make the corner draws with: the circuit of the 3D lap, or the older one-corner scene on a slow device. */
export interface CornerView {
  render(pose: { x: number; y: number; heading: number; kappa: number; s?: number }, speed: number, braking: boolean, dt?: number): void;
  resize(w: number, h: number): void;
  /** back to the start of a run */
  reset(): void;
  readonly crashed: boolean;
  /** null: this view has the one camera */
  setCamera: ((c: LapCamera) => void) | null;
  setLineVisible(on: boolean): void;
  /** The Speed Detective's own cameras and paint on the road; null: the light scene has neither */
  survey: Survey | null;
  /** how near the grandstands are (0..1), for the crowd's sound */
  readonly crowd: number;
  dispose(): void;
}

/** A place in the corner's own metres, and how high above the ground there. */
export type Spot = [x: number, y: number, up: number];
export interface Shot {
  eye: Spot;
  at: Spot;
  /** degrees from top to bottom, in a picture at least 1.3 times as wide as high (a narrower one opens up to match) */
  fov: number;
}
export interface Survey {
  setShot(shot: Shot | null): void;
  /** paint on the ground, as strips from one side to the other: each point is where its left and its right edge are */
  paint(name: string, strip: [lx: number, ly: number, rx: number, ry: number][], color: string, opacity?: number): void;
  /** the other car (it is on the circuit once this resolves) */
  addCar(): Promise<(x: number, y: number, heading: number, v: number) => void>;
  onScreen(p: Spot): [number, number] | null;
}

/** A device that ran the full circuit too slowly gets the light scene from then on. */
const LIGHT_KEY = "apex.corner3d.light";
const light = () => {
  try {
    return localStorage.getItem(LIGHT_KEY) === "1";
  } catch {
    return false;
  }
};
export function keepLightCorner() {
  try {
    localStorage.setItem(LIGHT_KEY, "1");
  } catch {
    // private mode: it tries the full circuit again next time
  }
}

const DUST = new THREE.Color("#9c8562");

export async function createCornerView(canvas: HTMLCanvasElement, c: CornerData, condition: Condition): Promise<CornerView> {
  if (!light()) {
    try {
      return await circuitView(canvas, c, condition);
    } catch (e) {
      console.warn("the circuit's 3D failed to build; the light corner instead", e);
    }
  }
  const s = await CornerScene.create(canvas, c, condition);
  return Object.assign(s, { reset() {}, setLineVisible() {}, setCamera: null, survey: null, crowd: 0 });
}

/** The corner on its whole circuit, as the Daily Quali's 3D lap draws it, in the player's own car. */
async function circuitView(canvas: HTMLCanvasElement, c: CornerData, condition: Condition): Promise<CornerView> {
  const garage = loadGarage();
  const s = await LapScene.create(canvas, c.trackId, condition, sessionHour(c.trackId), garage);
  let gone = false;
  s.setCarNumber(numberToday(garage, false));
  void isChampion().then((yes) => !gone && yes && s.setCarNumber(numberToday(garage, true)));
  s.hideBoards();
  // the boards' textures and materials: LapScene.dispose frees everything in its scene
  s.add(distanceBoards(c, CATALOG.find((t) => t.id === c.trackId)?.style === "street", (x) => x, c.origin));
  s.setLine({ x: c.x.map((x) => x + c.origin[0]), y: c.y.map((y) => y + c.origin[1]), s: c.s, v: c.conditions[condition].speed });
  const dust = new Particles(500);
  s.add(dust.points);
  s.resize(canvas.clientWidth || 1, canvas.clientHeight || 1);
  await s.warm(false);

  let clock = 0;
  let hit: { x: number; y: number; heading: number; at: number } | null = null;
  let spot = 0;
  // this circuit's ground: another scene opened later sets its own
  const ground = currentGround();
  const place = ([x, y, up]: Spot, clear = 0) => {
    const [wx, wy] = [x + c.origin[0], y + c.origin[1]];
    return new THREE.Vector3(wx, ground(wx, wy) + Math.max(up, clear), -wy);
  };
  const bands = new Map<string, THREE.Mesh>();
  const survey: Survey = {
    setShot(shot) {
      if (!shot) return void (s.shot = null);
      const at = place(shot.at);
      const eye = place(shot.eye, 0.4);
      // its height is over what it looks at too: a hill between them must not lift or bury the camera
      eye.y = Math.max(eye.y - shot.eye[2] + Math.min(2, shot.eye[2]), at.y - shot.at[2] + shot.eye[2]);
      const aspect = canvas.clientWidth / Math.max(1, canvas.clientHeight);
      s.shot = { eye, at, fov: (Math.atan(Math.tan((shot.fov * Math.PI) / 360) * Math.max(1, 1.3 / aspect)) * 360) / Math.PI };
    },
    paint(name, strip, color, opacity = 0.92) {
      const old = bands.get(name);
      if (old) {
        old.removeFromParent();
        old.geometry.dispose();
        (old.material as THREE.Material).dispose();
      }
      const pos: number[] = [];
      const idx: number[] = [];
      // a wide one bends with the ground, so it is laid in pieces
      const N = Math.ceil(Math.hypot(strip[0][2] - strip[0][0], strip[0][3] - strip[0][1]) / 1.2);
      strip.forEach(([lx, ly, rx, ry], i) => {
        for (let k = 0; k <= N; k++) {
          const u = k / N;
          const p = place([lx + (rx - lx) * u, ly + (ry - ly) * u, 0.06]);
          pos.push(p.x, p.y, p.z);
          const a = i * (N + 1) + k;
          if (i && k) idx.push(a - N - 2, a - 1, a - N - 1, a - N - 1, a - 1, a);
        }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(idx);
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
      mesh.renderOrder = 2;
      bands.set(name, mesh);
      s.add(mesh);
    },
    onScreen: (p) => s.onScreen(place(p)),
    async addCar() {
      const put = await s.addCar({ paint: "#e4e7ea", paint2: "#1f2226", accent: "#8b929b" });
      return (x, y, heading, v) => put(x + c.origin[0], y + c.origin[1], heading, v);
    },
  };
  // between the points of a barrier too: outside a bend they stand several metres apart
  const atBarrier = (x: number, y: number) =>
    s.barriers.some((line) =>
      line.some(([a, b], i) => {
        const [dx, dy] = i ? [line[i - 1][0] - a, line[i - 1][1] - b] : [0, 0];
        const u = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / (dx * dx + dy * dy || 1)));
        return (a + dx * u - x) ** 2 + (b + dy * u - y) ** 2 < 2.6 ** 2;
      }),
    );
  return {
    render(pose, speed, braking, dt = 1 / 60) {
      clock += dt;
      let at = { ...pose, x: pose.x + c.origin[0], y: pose.y + c.origin[1] };
      const off = pose.s === undefined;
      if (!off) {
        hit = null;
        spot = pose.s!;
      } else if (!hit && atBarrier(at.x, at.y)) hit = { x: at.x, y: at.y, heading: at.heading, at: clock };
      if (hit) {
        at = { ...at, ...hit };
        speed = 0;
      }
      const jolt = hit ? Math.max(0, 1 - (clock - hit.at) / 0.5) : 0;
      s.drive(at, speed, !braking && !off, dt, spot, (off && speed > 1 ? 0.05 * Math.min(1, speed / 30) : 0) + 0.18 * jolt * jolt);
      // off the road: dust and stones off the rear wheels, a cloud where it meets the barrier
      if (dt > 0 && off && (speed > 2 || jolt > 0.9)) {
        const back = new THREE.Vector3(-Math.cos(at.heading), 0, Math.sin(at.heading));
        for (const sx of [-0.83, 0.83]) {
          const wheel = s.carPoint(new THREE.Vector3(sx, 0.25, 1.6));
          for (let n = 0; n < 4; n++) {
            const v = back.clone().multiplyScalar(speed * (0.15 + Math.random() * 0.15)).add(new THREE.Vector3((Math.random() - 0.5) * 4, 2 + Math.random() * 3, (Math.random() - 0.5) * 4));
            dust.emit(wheel, v, 0.6 + Math.random() * 0.8, 2.8, 1.2 + Math.random() * 0.7, DUST, 0.6);
          }
        }
      }
      dust.update(dt);
    },
    resize(w, h) {
      s.resize(w, h);
      dust.setScale(h * s.renderer.getPixelRatio(), 74);
    },
    reset() {
      hit = null;
      s.resetDrive();
    },
    get crashed() {
      return hit !== null;
    },
    get crowd() {
      return s.telemetry.crowdNear;
    },
    setCamera: (m) => s.setCamera(m),
    setLineVisible: (on) => s.setLineVisible(on),
    survey,
    dispose() {
      gone = true;
      s.dispose();
    },
  };
}
