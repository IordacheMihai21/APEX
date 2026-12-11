import * as THREE from "three";
import type { Condition } from "@apex/engine";
import { CATALOG } from "../game/catalog";
import type { CornerData } from "../modes/makeCorner";
import { NIGHT_CIRCUITS } from "./available";
import { CornerScene } from "./cornerScene";
import { isChampion, loadGarage, numberToday } from "./garage";
import { type LapCamera, LapScene } from "./lapScene";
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
  /** how near the grandstands are (0..1), for the crowd's sound */
  readonly crowd: number;
  dispose(): void;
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
  return Object.assign(s, { reset() {}, setLineVisible() {}, setCamera: null, crowd: 0 });
}

/** The corner on its whole circuit, as the Daily Quali's 3D lap draws it, in the player's own car. */
async function circuitView(canvas: HTMLCanvasElement, c: CornerData, condition: Condition): Promise<CornerView> {
  const garage = loadGarage();
  const day = Math.floor(Date.now() / 86400000);
  // the session's hour, as the 3D lap has it: the same for everyone on a day
  const hour = NIGHT_CIRCUITS.has(c.trackId) ? 20 : [12, 15, 16.8, 18.6][day % 4];
  const s = await LapScene.create(canvas, c.trackId, condition, hour, garage);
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
  const atBarrier = (x: number, y: number) => s.barriers.some((line) => line.some(([a, b]) => (a - x) ** 2 + (b - y) ** 2 < 2.6 ** 2));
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
    dispose() {
      gone = true;
      s.dispose();
    },
  };
}
