/**
 * Dev page (dev/crash3d.html): a scripted lap-one start at Spa for a marketing reel. Ten cars on the grid, lights out,
 * the run to La Source, two cars touch under braking ahead of you and one spins across the road. Drawn with the
 * Daily Quali's own 3D scene (game3d/lapScene.ts): the player's car is the scene's car, on a path built here; the
 * other nine are the same model in other colours, placed by this file. window.demoFrame(tSim, cam) draws one frame,
 * window.renderSound(...) renders the engines offline. Dev only: not part of the build.
 */
import * as THREE from "three";
import type { SimulationResult } from "@apex/engine";
import { loadTrack } from "../game/catalog";
import { buildCarF1 } from "../game3d/carF1";
import { LapScene } from "../game3d/lapScene";
import { LapSound } from "../game3d/lapSound";

const params = new URLSearchParams(location.search);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const scene = await LapScene.create(canvas, "spa", "dry", Number(params.get("hour") ?? 15.2));
// recordings: no racing line painted on the road (?line=1 shows it)
scene.setLineVisible(new URLSearchParams(location.search).get("line") === "1");
scene.adaptive = false;
// the scene's private parts this page drives (dev only)
const S = scene as unknown as {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ground: (x: number, y: number) => number;
  composer: { render(dt: number): void };
  blur: { reset(): void } | null;
  sun: THREE.DirectionalLight;
  car: ReturnType<typeof buildCarF1>;
};
// shadows for the whole grid, not only round the player's car
Object.assign(S.sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110 });
S.sun.shadow.camera.updateProjectionMatrix();
S.sun.shadow.autoUpdate = true; // every car here moves

const LAUNCH = 3; // lights out (s of the scene's clock)
/** part 2: you take the gap on the right through the wreck, the cars behind file through after you; ?restart: the grid
 * for the standing restart after the red flag (you third, the two wrecked cars gone) */
const PART = Number(params.get("part") ?? 1);
/** part 3 (on hards): ?lap=0 the standing restart, the pack swarming past you; ?lap=1 later on, past two cars whose softs
 * are gone on the Kemmel straight; ?lap=2 the last lap, in the leader's slipstream down the same straight */
const LAP = PART === 3 ? Number(params.get("lap") ?? 0) : -1;
const RESTART = (PART === 2 && params.has("restart")) || PART === 3;
// the start lights: the gantry's ten lamps (five pods of two), lit pod by pod, out at LAUNCH
const lamps: THREE.Mesh[] = [];
S.scene.traverse((o) => {
  const m = o as THREE.Mesh;
  const mat = m.material as THREE.MeshStandardMaterial | undefined;
  if (m.isMesh && m.geometry?.type === "CircleGeometry" && mat?.emissive?.getHex() === 0x5a0a08) lamps.push(m);
});
lamps.sort((p, q) => p.position.x - q.position.x);
const lampOff = lamps[0]?.material as THREE.Material;
const lampOn = new THREE.MeshStandardMaterial({ color: "#ff2a1a", emissive: "#ff1808", emissiveIntensity: 9, roughness: 0.3 });
const LIGHTS_ON = [-0.6, 0, 0.6, 1.2, 1.8];
function setLights(t: number) {
  lamps.forEach((m, i) => {
    const pod = Math.floor(i / 2);
    m.material = t >= LIGHTS_ON[pod] && t < 3 ? lampOn : lampOff;
  });
}

const track = await loadTrack("spa");
const cl = track.centerline;
const N = cl.length;
const cum = new Float64Array(N + 1);
for (let i = 1; i <= N; i++) cum[i] = cum[i - 1] + Math.hypot(cl[i % N][0] - cl[i - 1][0], cl[i % N][1] - cl[i - 1][1]);
const L = cum[N];

/** a point on the centre line at s metres from the line (any s, wrapped round the lap) */
function centre(s: number): [number, number] {
  const w = ((s % L) + L) % L;
  let lo = 0;
  let hi = N;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (cum[m] <= w) lo = m;
    else hi = m;
  }
  const u = (w - cum[lo]) / (cum[hi] - cum[lo]);
  const a = cl[lo % N];
  const b = cl[hi % N];
  return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
}
/** the track's direction at s (unit, track coordinates) */
function heading(s: number): [number, number] {
  const a = centre(s - 3);
  const b = centre(s + 3);
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
}
/** a point lat metres left of the centre line (minus: right) */
function at(s: number, lat: number): [number, number] {
  const c = centre(s);
  const h = heading(s);
  return [c[0] - h[1] * lat, c[1] + h[0] * lat];
}
const world = (x: number, y: number, up = 0) => new THREE.Vector3(x, S.ground(x, y) + 0.03 + up, -y);

// ---- the race: who, where on the grid, and how they drive

const APEX = 248; // La Source's apex (m from the line)
const VC = 19; // through the hairpin (m/s)
const DEC = 25; // braking on lap one: cold tyres, a crowd round you (m/s²)
const DT = 1 / 240;
const T = 16;
const NT = Math.ceil(T / DT) + 1;
const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

interface Kin { s: Float64Array; v: Float64Array; a: Float64Array }
function drive(s0: number, react: number, k: number): Kin {
  const s = new Float64Array(NT);
  const v = new Float64Array(NT);
  const a = new Float64Array(NT);
  let x = s0;
  let u = 0;
  let phase: "go" | "brake" | "hold" | "out" = "go";
  for (let i = 0; i < NT; i++) {
    const t = i * DT;
    let acc = 0;
    if (t >= LAUNCH + react) {
      if (phase === "go" && x < APEX && u > VC && (u * u - VC * VC) / (2 * DEC) >= APEX - 4 - x) phase = "brake";
      if (phase === "brake" && u <= VC) phase = "hold";
      if (phase === "hold" && x >= APEX) phase = "out";
      acc = phase === "brake" ? -DEC : phase === "hold" ? 0 : k * (14 - 0.1 * u) * (u > 85 ? 0 : 1);
    }
    a[i] = acc;
    s[i] = x;
    v[i] = u;
    u = Math.max(0, u + acc * DT);
    x += u * DT;
  }
  return { s, v, a };
}
const kAt = (k: Float64Array, t: number) => {
  const f = Math.min(NT - 1.001, Math.max(0, t / DT));
  const i = Math.floor(f);
  return k[i] + (k[i + 1] - k[i]) * (f - i);
};

// in its box: the box's front bar is 8 m behind the line for P1 and 8 m further for each place after (circuitWorld),
// 0.45 of the half-width off the middle; the car's front wing just behind the bar
const slot = (p: number) => ({ s: -8 - (p - 1) * 8 - 3.05, lat: (p % 2 ? 1 : -1) * 7 * 0.45 });
/** the usual line: off the grid into a lane, out to the left for the hairpin, then into the apex on the right */
const line = (gridS: number, gridLat: number, lane: number, turnIn = 200) => (s: number) => {
  let lat = gridLat + (lane - gridLat) * smooth(gridS + 4, gridS + 70, s);
  lat += (lane + 1 - lat) * smooth(120, 185, s);
  lat += (-4.6 - lat) * smooth(turnIn, APEX, s);
  return lat;
};

interface Driver {
  name: string;
  pos: number;
  look: { paint: string; paint2: string; accent?: string };
  react: number;
  k: number;
  lane: number;
  turnIn?: number;
  kin?: Kin;
  latOf?: (s: number) => number;
  model?: ReturnType<typeof buildCarF1>;
  sound?: LapSound;
}
const DRIVERS: Driver[] = [
  { name: "P1", pos: 1, look: { paint: "#d8202a", paint2: "#f2f2ee" }, react: 0.16, k: 1.08, lane: 1.2 },
  { name: "P2", pos: 2, look: { paint: "#c8ccd0", paint2: "#0f8f86" }, react: 0.18, k: 1.07, lane: -1.6 },
  { name: "A", pos: 3, look: { paint: "#f2f2ee", paint2: "#1b3fae", accent: "#1b3fae" }, react: 0.2, k: 1.05, lane: 1.0, turnIn: 160 },
  { name: "B", pos: 4, look: { paint: "#f4c20d", paint2: "#141518" }, react: 0.12, k: 1.05, lane: -2.6, turnIn: 240 },
  { name: "P5", pos: 5, look: { paint: "#0f5132", paint2: "#c9a227", accent: "#c9a227" }, react: 0.6, k: 0.86, lane: 3.2 },
  { name: "P6", pos: 6, look: { paint: "#1f4fd1", paint2: "#f2f2ee" }, react: 0.55, k: 0.87, lane: -3.2 },
  { name: "P8", pos: 8, look: { paint: "#6a2bd1", paint2: "#141518", accent: "#c9b8ff" }, react: 0.2, k: 1.0, lane: 0 },
  { name: "P9", pos: 9, look: { paint: "#ff4fa3", paint2: "#141518" }, react: 0.3, k: 0.98, lane: 2.6 },
  { name: "P10", pos: 10, look: { paint: "#9bd11e", paint2: "#141518" }, react: 0.3, k: 0.97, lane: -2.6 },
];
/** at a steady speed from s0 (part 3, laps 1 and 2: flat out down the Kemmel straight) */
function cruise(s0: number, v0: number): Kin {
  const s = new Float64Array(NT);
  const v = new Float64Array(NT).fill(v0);
  for (let i = 0; i < NT; i++) s[i] = s0 + v0 * i * DT;
  return { s, v, a: new Float64Array(NT) };
}
const KS = 1380; // into the Kemmel straight (Les Combes at 2225 m)
const KV = LAP === 2 ? 83 : 86; // you, m/s
// you: seventh, left-hand side; through the gap between the two slow starters, then left of centre for the hairpin
// (part 3's restart: third, slow off the line on cold hards)
const ME = slot(RESTART ? 3 : 7);
const meKin = LAP >= 1 ? cruise(KS, KV) : PART === 3 ? drive(ME.s, 0.42, 0.78) : drive(ME.s, 0.2, 1.0);
const meLat = (s: number) => {
  let lat = ME.lat + (0.2 - ME.lat) * smooth(ME.s + 3, ME.s + 26, s);
  lat += (1.6 - lat) * smooth(40, 150, s);
  return lat;
};
// the order for the restart: the two in front, you, then the pack as it came through the wreck
if (RESTART) for (const d of DRIVERS) d.pos = ({ P8: 4, P9: 5, P5: 6, P10: 7, P6: 8, A: 20, B: 21 } as Record<string, number>)[d.name] ?? d.pos;
// part 3's restart: purple and pink get past you, one either side; the three behind them don't
const KRESTART: Record<string, [number, number, number?]> = { P8: [0.18, 1.04, -2.8], P9: [0.26, 1.0, 3.6], P5: [0.6, 0.8], P10: [0.66, 0.8], P6: [0.6, 0.78] };
for (const d of DRIVERS) {
  const g = slot(d.pos);
  const k = LAP === 0 ? KRESTART[d.name] : undefined;
  if (k) [d.react, d.k, d.lane] = [k[0], k[1], k[2] ?? d.lane];
  d.kin = drive(g.s, d.react, d.k);
  d.latOf = line(g.s, g.lat, d.lane, d.name === "P9" && LAP === 0 ? 228 : d.turnIn);
}
// laps 1 and 2: everyone at a steady speed down the straight. Lap 1: pink then purple ahead of you on dead softs, the
// leaders far up the road, the rest behind; lap 2: the leader (red) just ahead, everyone else gone
if (LAP >= 1) {
  const K: Record<string, [number, number, number]> =
    LAP === 1
      ? { P1: [700, 84, 0], P2: [520, 84, 0], P9: [34, 75.5, 0.3], P8: [66, 76.5, -0.4], P5: [-140, 82, 0], P10: [-175, 82, 1], P6: [-210, 82, -1] }
      : { P1: [14, 82.6, 0], P2: [-400, 80, 0], P9: [-460, 80, 0], P8: [-520, 80, 0], P5: [-580, 80, 0], P10: [-640, 80, 0], P6: [-700, 80, 0] };
  for (const d of DRIVERS) {
    const [ds, v, lat] = K[d.name] ?? [-2000, 0, 0];
    d.kin = cruise(KS + ds, v);
    d.latOf = () => lat;
  }
}
// the purple car: on your gearbox all the way, on your line
const purple = DRIVERS.find((d) => d.name === "P8")!;
if (PART < 3) {
  const g = slot(8);
  purple.latOf = (s: number) => g.lat + (meLat(s) - g.lat) * smooth(g.s + 6, g.s + 40, s);
}

// ---- the touch: B dives up the inside as A turns in; A is spun across the road, B goes on to the right, broken
const A = DRIVERS.find((d) => d.name === "A")!;
const B = DRIVERS.find((d) => d.name === "B")!;
// the touch: as A reaches 192 m under braking, turning in across B's nose
const TC = (A.kin!.s.findIndex((x) => x > 192) || 0) * DT;
const cA = { s: kAt(A.kin!.s, TC), v: kAt(A.kin!.v, TC), lat: A.latOf!(kAt(A.kin!.s, TC)) };
const cB = { s: kAt(B.kin!.s, TC), v: kAt(B.kin!.v, TC), lat: B.latOf!(kAt(B.kin!.s, TC)) };
/** a car after the touch: sliding to a stop at `dec`, drifting to `latEnd` and turning `yawEnd` (rad, + left) */
function wreck(c: { s: number; v: number; lat: number }, dec: number, latEnd: number, yawEnd: number, yawTau: number, flip = false) {
  return (t: number) => {
    const tau = Math.max(0, t - TC);
    const stop = c.v / dec;
    const q = Math.min(tau, stop);
    // tipped over the other car's wheel: it rolls about its length the whole way (lifting by its own width as it goes up
    // on its side, a short hop off the wheel), comes down on its roll hoop, rocks and settles on its back
    const u = smooth(0.06, 0.92, tau);
    const settle = tau > 0.92 ? Math.exp(-(tau - 0.92) * 5) * Math.sin((tau - 0.92) * 14) : 0;
    const hop = flip && tau > 0.12 && tau < 0.8 ? 0.55 * Math.sin((Math.PI * (tau - 0.12)) / 0.68) : 0;
    const rollNow = flip ? Math.PI * u + 0.16 * settle : 0;
    return {
      s: c.s + c.v * q - 0.5 * dec * q * q,
      v: Math.max(0, c.v - dec * tau),
      lat: c.lat + (latEnd - c.lat) * (1 - Math.exp(-tau / 0.75)),
      yaw: yawEnd * (1 - Math.exp(-tau / yawTau)),
      roll: rollNow,
      up: flip ? 0.42 * Math.max(0, Math.sin(rollNow)) + hop + 0.05 * Math.abs(settle) : 0,
      pitch: flip ? 0.22 * Math.sin(Math.PI * Math.min(1, tau / 0.8)) : 0,
    };
  };
}
const wreckA = wreck(cA, 34, 2.6, 1.7, 0.5, true);
const wreckB = wreck(cB, 26, -5.4, -2.6, 0.6);
/** when A comes down on its back (s of the scene's clock) */
const LANDS = TC + 0.92;

// ---- part 2: on the brakes a fifth of a second after the touch, as hard as the car will stop, down to a crawl through
// the gap: right of the upside-down car, left of the yellow one at the apex, wide round the hairpin, then away
const TB = TC + 0.2;
const CRAWL = 17; // m/s through the wreck
const CLEAR = 262; // past the yellow car: back on the power
if (PART === 2) {
  let x = kAt(meKin.s, TB);
  let u = kAt(meKin.v, TB);
  for (let i = Math.ceil(TB / DT); i < NT; i++) {
    const acc = x < CLEAR ? (u > CRAWL ? -42 : 0) : 0.9 * (14 - 0.1 * u);
    meKin.a[i] = acc;
    meKin.s[i] = x;
    meKin.v[i] = u;
    u = Math.max(0, u + acc * DT);
    x += u * DT;
  }
}
const meLatPart1 = meLat;
/** your line in part 2: into the gap (-1.2 m) as you brake, through it, then wide round the yellow car and away */
const meLatPart2 = (s: number) => {
  let lat = meLatPart1(Math.min(s, 168));
  lat += (-1.2 - lat) * smooth(168, 222, s);
  lat += (-3.4 - lat) * smooth(258, 300, s);
  return lat;
};
/** laps 1 and 2: your lateral place from where you are against the cars ahead (out of the slipstream to pass, back in) */
const gapTo = (name: string, t: number) => kAt(DRIVERS.find((d) => d.name === name)!.kin!.s, t) - kAt(meKin.s, t);
const meLatLap = (t: number) => {
  if (LAP === 2) return -0.25 * smooth(4.5, 6.5, t); // a look to the left at the end, still behind
  const win = (d: number) => smooth(26, 14, d) * smooth(-17, -7, d);
  return -3.3 * Math.max(win(gapTo("P9", t)), win(gapTo("P8", t)));
};
const meLatNow = (s: number) => (LAP >= 1 ? meLatLap((s - KS) / KV) : PART === 2 ? meLatPart2(s) : meLatPart1(s));
/** the cars behind in part 2: from the touch they follow your path, single file, dropping back as they brake */
// nearest first, so each drops back a little further than the one ahead and none passes another
const followers = PART === 2 ? DRIVERS.filter((d) => ["P8", "P9", "P5", "P10", "P6"].includes(d.name)).sort((a, b) => kAt(b.kin!.s, TC) - kAt(a.kin!.s, TC)) : [];
/**
 * Each follower drives itself: on the brakes a beat after the car in front (as hard as you, down to your crawl), and
 * never closer than 9 m behind it; one that is alongside another drops back until it can tuck in behind.
 */
const follow = new Map<Driver, { kin: Kin; lat0: number; tLat: number }>();
{
  let lead = { s: meKin.s, v: meKin.v };
  followers.forEach((d, k) => {
    const kin: Kin = { s: Float64Array.from(d.kin!.s), v: Float64Array.from(d.kin!.v), a: Float64Array.from(d.kin!.a) };
    const i0 = Math.ceil(TC / DT);
    const react = TC + 0.3 + 0.12 * k;
    let x = kin.s[i0];
    let u = kin.v[i0];
    for (let i = i0; i < NT; i++) {
      const t = i * DT;
      let want = t < react ? u : u > CRAWL ? u - 40 * DT : x > CLEAR ? u + 0.9 * (14 - 0.1 * u) * DT : Math.min(CRAWL, u + 6 * DT);
      const gap = lead.s[i] - x;
      if (gap < 9) want = Math.min(want, Math.max(0, lead.v[i] - (gap < 5 ? 6 : 2)));
      kin.a[i] = (want - u) / DT;
      kin.s[i] = x;
      kin.v[i] = u;
      u = Math.max(0, want);
      x += u * DT;
    }
    follow.set(d, { kin, lat0: d.latOf!(kin.s[i0]), tLat: 1.2 + 0.5 * k });
    lead = kin;
  });
}

/** where a driver is at t: s, lat, yaw (rad, off the track's direction), roll and height, speed and acceleration */
function pose(d: Driver, t: number) {
  if (TC > 0 && t > TC && (d === A || d === B)) {
    const w = (d === A ? wreckA : wreckB)(t);
    return { s: w.s, lat: w.lat, yaw: w.yaw, roll: w.roll, up: w.up, pitch: w.pitch, v: w.v, a: w.v > 0 ? -26 : 0 };
  }
  const f = follow.get(d);
  if (f && t > TC) {
    const s = kAt(f.kin.s, t);
    const lat = f.lat0 + (meLatNow(s) - f.lat0) * smooth(TC + 0.3, TC + 0.3 + f.tLat, t);
    return { s, lat, yaw: 0, roll: 0, up: 0, pitch: 0, v: kAt(f.kin.v, t), a: kAt(f.kin.a, t) };
  }
  const s = kAt(d.kin!.s, t);
  return { s, lat: d.latOf!(s), yaw: 0, roll: 0, up: 0, pitch: 0, v: kAt(d.kin!.v, t), a: kAt(d.kin!.a, t) };
}
const ORIGIN = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
function placeModel(m: ReturnType<typeof buildCarF1>, s: number, lat: number, yaw: number, v: number, steer = 0, roll = 0, up = 0, pitchX = 0) {
  const [x, y] = at(s, lat);
  const [hx, hy] = heading(s);
  const p = world(x, y, -0.012);
  const ahead = at(s + 1.7, lat);
  const behind = at(s - 1.7, lat);
  const pitch = Math.atan2(S.ground(ahead[0], ahead[1]) - S.ground(behind[0], behind[1]), 3.4);
  const flat = new THREE.Vector3(hx, 0, -hy).applyAxisAngle(UP, yaw);
  const dir = flat.clone().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
  m.car.position.copy(p);
  m.car.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(ORIGIN, dir, UP));
  if (roll) {
    // rolled about its length round a point half a metre up, so on its back it rests on the roll hoop, not in the road
    m.car.position.add(new THREE.Vector3(0.55 * Math.sin(roll), 0.55 * (1 - Math.cos(roll)), 0).applyQuaternion(m.car.quaternion));
    m.car.rotateZ(roll);
  }
  if (pitchX) m.car.rotateX(pitchX);
  m.car.position.y += up;
  for (const w of m.wheels) w.rotation.x = -((s / 0.36) % (Math.PI * 2));
  m.setSpinBlur(Math.min(0.72, (v / 30 / 0.36)) * 0.5);
  m.setSteer(steer);
  return p;
}

// the other nine cars
await Promise.all(
  DRIVERS.map(async (d) => {
    d.model = buildCarF1("full", { ...d.look, tyreBand: "#e8121b" });
    S.scene.add(d.model.car);
    await d.model.ready;
    d.model.setNumber([16, 81, 23, 44, 14, 27, 63, 22, 31][DRIVERS.indexOf(d)] ?? null);
  }),
);
scene.setCarNumber(7);
// part 3: you on hards (white bands), everyone else still on softs
if (PART === 3) S.car.setLook({ paint: "#ff6a13", tyreBand: "#f2f2ee" });

// ---- your car's path, as a lap for the scene: 20 m run-in, then still on the grid, then away
const LEAD = 20;
const xs: number[] = [];
const ys: number[] = [];
const sp: number[] = [];
const el: number[] = [];
for (let k = 0; k <= 10; k++) {
  const p = LAP >= 1 ? at(KS - LEAD + k * 2, meLatNow(KS)) : at(ME.s - LEAD + k * 2, ME.lat);
  xs.push(p[0]);
  ys.push(p[1]);
  sp.push(LAP >= 1 ? KV : 0);
  el.push(k * 40);
}
const T0 = 400; // ms of the run-in: the scene's clock is T0 + 1000 t
for (let i = 1; i < NT; i += 4) {
  const t = i * DT;
  const s = meKin.s[i];
  const p = at(s, meLatNow(s));
  xs.push(p[0]);
  ys.push(p[1]);
  sp.push(meKin.v[i]);
  el.push(T0 + t * 1000);
}
const dist = [0];
for (let i = 1; i < xs.length; i++) dist.push(dist[i - 1] + Math.max(1e-4, Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])));
const curv = xs.map((_, i) => {
  if (i < 2 || i > xs.length - 3) return 0;
  const s = meKin.s[Math.min(NT - 1, (i - 11) * 4 + 1)] ?? 0;
  const a = at(s - 2, meLatNow(s - 2));
  const b = at(s, meLatNow(s));
  const c = at(s + 2, meLatNow(s + 2));
  const h1 = Math.atan2(b[1] - a[1], b[0] - a[0]);
  const h2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
  return Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) / 2;
});
const sim = {
  rawLapTimeMs: el[el.length - 1],
  lapTimeMs: Math.round(el[el.length - 1]),
  samples: { x: Float64Array.from(xs), y: Float64Array.from(ys), speed: Float64Array.from(sp), elapsedMs: Float64Array.from(el), distance: Float64Array.from(dist), curvature: Float64Array.from(curv) },
} as unknown as SimulationResult;
scene.setLap(sim, null);

// ---- the bits of the crash: carbon flying, sparks, tyre smoke (all worked out from the time alone)
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const contactS = (cA.s + cB.s) / 2;
const contactLat = (cA.lat + cB.lat) / 2;
const [chx, chy] = heading(contactS);
const fwd3 = new THREE.Vector3(chx, 0, -chy);
const left3 = new THREE.Vector3(-chy, 0, -chx);
const cP = (() => {
  const [x, y] = at(contactS, contactLat);
  return world(x, y, 0.35);
})();
const groundY = cP.y - 0.35;
const carbon = new THREE.MeshStandardMaterial({ color: "#151619", roughness: 0.45, metalness: 0.2 });
const yellow = new THREE.MeshStandardMaterial({ color: "#f4c20d", roughness: 0.35, metalness: 0.1 });
const white = new THREE.MeshStandardMaterial({ color: "#e9e9e6", roughness: 0.35 });
const blue = new THREE.MeshStandardMaterial({ color: "#1b3fae", roughness: 0.35 });
const debris = Array.from({ length: 70 }, (_, i) => {
  const big = i < 4;
  const size = big ? [0.9 + rnd() * 0.5, 0.05, 0.35 + rnd() * 0.2] : [0.05 + rnd() * 0.3, 0.02 + rnd() * 0.05, 0.05 + rnd() * 0.25];
  const mat = i < 3 ? carbon : [carbon, carbon, carbon, yellow, white, blue][Math.floor(rnd() * 6)];
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), mat);
  mesh.castShadow = true;
  mesh.visible = false;
  S.scene.add(mesh);
  const v0 = fwd3.clone().multiplyScalar(cA.v * (0.45 + rnd() * 0.5)).addScaledVector(left3, (rnd() - 0.5) * (big ? 8 : 18));
  return { mesh, v0, vy: 1 + rnd() * (big ? 4 : 7), spin: new THREE.Vector3(rnd() * 20 - 10, rnd() * 20 - 10, rnd() * 20 - 10), off: new THREE.Vector3((rnd() - 0.5) * 1.2, rnd() * 0.3, (rnd() - 0.5) * 1.2), h: size[1] / 2 };
});
function updateDebris(t: number) {
  const tau = t - TC;
  for (const d of debris) {
    d.mesh.visible = TC > 0 && tau > 0;
    if (!d.mesh.visible) continue;
    const tLand = (d.vy + Math.sqrt(d.vy * d.vy + 2 * 9.81 * 0.35)) / 9.81;
    const tf = Math.min(tau, tLand);
    // airborne, then sliding and bouncing along the road to a stop
    const vh = d.v0.length();
    const slide = Math.max(0, tau - tLand);
    const stop = vh / 9;
    const q = Math.min(slide, stop);
    const run = vh * tf + (vh * q - 4.5 * q * q);
    const dir = d.v0.clone().normalize();
    d.mesh.position.copy(cP).add(d.off).addScaledVector(dir, run);
    d.mesh.position.y = tau < tLand ? cP.y + d.off.y + d.vy * tau - 4.9 * tau * tau : groundY + d.h + 0.01;
    const roll = Math.min(tau, tLand) + Math.min(slide, stop) * 0.4;
    d.mesh.rotation.set(d.spin.x * roll, d.spin.y * roll, d.spin.z * roll);
    if (tau >= tLand) d.mesh.rotation.x = d.mesh.rotation.z = 0;
  }
}
// sparks: hot points that streak and die in half a second
const sparkMat = new THREE.SpriteMaterial({ color: new THREE.Color(9, 4.5, 1.2), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
// and a shower as A's roll hoop hits the road
const landP = (() => {
  const w = wreckA(LANDS);
  const [x, y] = at(w.s, w.lat);
  return world(x, y, 0.2);
})();
const landV = Math.max(4, cA.v - 26 * 0.85);
const sparks = Array.from({ length: 140 }, (_, i) => {
  const sprite = new THREE.Sprite(sparkMat);
  sprite.scale.setScalar(0.07);
  sprite.visible = false;
  S.scene.add(sprite);
  const landing = i >= 60;
  const sp = landing ? landV : cA.v;
  return {
    sprite,
    o: landing ? landP : cP,
    start: landing ? LANDS : TC,
    v: fwd3.clone().multiplyScalar(sp * (0.6 + rnd() * 0.4)).addScaledVector(left3, (rnd() - 0.5) * 14).setY(rnd() * 5),
    life: 0.25 + rnd() * (landing ? 0.7 : 0.4),
    t0: rnd() * (landing ? 0.5 : 0.25),
  };
});
function updateSparks(t: number) {
  for (const k of sparks) {
    const tau = t - k.start - k.t0;
    k.sprite.visible = TC > 0 && tau > 0 && tau < k.life;
    if (!k.sprite.visible) continue;
    k.sprite.position.copy(k.o).addScaledVector(k.v, tau);
    k.sprite.position.y = Math.max(groundY + 0.03, k.o.y - 0.2 + k.v.y * tau - 4.9 * tau * tau);
    k.sprite.material.opacity = 1 - tau / k.life;
  }
}
// tyre smoke from the spinning car (A): a puff from each rear wheel every 1/40 s while it spins
const puffTex = (() => {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64);
  gr.addColorStop(0, "rgba(255,255,255,0.9)");
  gr.addColorStop(0.5, "rgba(255,255,255,0.35)");
  gr.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = gr;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
})();
const puffs: { sprite: THREE.Sprite; t0: number; p: THREE.Vector3; drift: THREE.Vector3 }[] = [];
for (let te = 0.02; te < 1.9; te += 1 / 40) {
  for (const side of [-0.8, 0.8]) {
    const w = wreckA(TC + te);
    const [x, y] = at(w.s, w.lat);
    const [hx, hy] = heading(w.s);
    const fwd = new THREE.Vector3(hx, 0, -hy).applyAxisAngle(UP, w.yaw);
    const lft = new THREE.Vector3(0, 1, 0).cross(fwd);
    const p = world(x, y, 0.35).addScaledVector(fwd, 1.8).addScaledVector(lft, side);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTex, color: "#c9c9c6", transparent: true, depthWrite: false, opacity: 0 }));
    sprite.visible = false;
    S.scene.add(sprite);
    puffs.push({ sprite, t0: te, p, drift: new THREE.Vector3((rnd() - 0.5) * 1.2, 0.35 + rnd() * 0.4, (rnd() - 0.5) * 1.2).addScaledVector(fwd, w.v * 0.08) });
  }
}
function updateSmoke(t: number) {
  for (const f of puffs) {
    const age = t - TC - f.t0;
    f.sprite.visible = TC > 0 && age > 0 && age < 4;
    if (!f.sprite.visible) continue;
    f.sprite.position.copy(f.p).addScaledVector(f.drift, age);
    f.sprite.scale.setScalar(0.8 + age * 0.9);
    f.sprite.material.opacity = 0.3 * Math.min(1, age * 8) * (1 - age / 4);
  }
}

const trackPt = (s: number, lat: number, up: number) => {
  const [x, y] = at(s, lat);
  return world(x, y, up);
};
// ---- parts that break off: wheels torn from their mounts, front wings sheared off (the nose cut away on the car)
scene.renderer.localClippingEnabled = true;
interface Part { obj: THREE.Object3D; t0: number; p: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; w: THREE.Vector3; r: number; bounce?: { t: number; v: THREE.Vector3; w: THREE.Vector3 } }
const parts: Part[] = [];
/** the car as it is at t, for taking a part's place from it */
function poseModel(d: Driver, t: number) {
  const p = pose(d, t);
  placeModel(d.model!, p.s, p.lat, p.yaw, p.v, 0, p.roll, p.up, p.pitch);
  d.model!.car.updateMatrixWorld(true);
  return p;
}
const carVel = (d: Driver, t: number) => {
  const a = pose(d, t - 0.02);
  const b = pose(d, t + 0.02);
  const pa = trackPt(a.s, a.lat, a.up);
  const pb = trackPt(b.s, b.lat, b.up);
  return pb.sub(pa).multiplyScalar(1 / 0.04);
};
/** a wheel off `d` at t: off its mount, thrown out to the side and up */
function loseWheel(d: Driver, name: string, t: number, side: number, up: number) {
  const wheel = d.model!.wheels.find((w) => w.name === name);
  if (!wheel) return;
  poseModel(d, t);
  const copy = wheel.clone(true);
  const p = new THREE.Vector3();
  const q = new THREE.Quaternion();
  wheel.getWorldPosition(p);
  wheel.getWorldQuaternion(q);
  copy.visible = false;
  S.scene.add(copy);
  const out = new THREE.Vector3(side, 0, 0).applyQuaternion(d.model!.car.quaternion).setY(0).normalize();
  const v = carVel(d, t).multiplyScalar(0.8).addScaledVector(out, 5 + rnd() * 3).setY(up);
  parts.push({ obj: copy, t0: t, p, q, v, w: new THREE.Vector3(rnd() * 16 - 8, rnd() * 6 - 3, rnd() * 16 - 8), r: 0.36 });
  (wheel.userData as { off?: number }).off = t;
}
/** the front wing off `d` at t: the car's nose cut away ahead of the front wheels, the wing tumbling down the road */
const clipOf = new Map<Driver, { plane: THREE.Plane; t: number }>();
function loseWing(d: Driver, t: number) {
  const plane = new THREE.Plane();
  clipOf.set(d, { plane, t });
  d.model!.car.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    let x: THREE.Object3D | null = o;
    while (x && x !== d.model!.car) {
      if (x.name.startsWith("wheel-")) return;
      x = x.parent;
    }
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.clippingPlanes = [plane];
  });
  poseModel(d, t);
  const g = new THREE.Group();
  const main = new THREE.MeshStandardMaterial({ color: d.look.paint2, roughness: 0.35, metalness: 0.2 });
  const flap = new THREE.MeshStandardMaterial({ color: d.look.paint, roughness: 0.35 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    g.add(m);
  };
  add(new THREE.BoxGeometry(1.8, 0.03, 0.32), main, 0, 0.1, 0);
  add(new THREE.BoxGeometry(1.7, 0.03, 0.2), flap, 0, 0.17, 0.12);
  add(new THREE.BoxGeometry(0.03, 0.26, 0.5), main, -0.9, 0.15, 0.03);
  add(new THREE.BoxGeometry(0.03, 0.26, 0.5), main, 0.9, 0.15, 0.03);
  add(new THREE.BoxGeometry(0.22, 0.12, 0.5), flap, 0, 0.2, -0.1);
  const p = new THREE.Vector3(0, 0, -2.55).applyMatrix4(d.model!.car.matrixWorld);
  const q = d.model!.car.quaternion.clone();
  g.visible = false;
  S.scene.add(g);
  parts.push({ obj: g, t0: t, p, q, v: carVel(d, t).multiplyScalar(0.9).setY(2.5 + rnd() * 2), w: new THREE.Vector3(rnd() * 8 - 4, rnd() * 10 - 5, rnd() * 8 - 4), r: 0.08 });
}
loseWheel(B, "wheel-FL", TC + 0.01, -1, 5);
loseWing(B, TC + 0.02);
loseWheel(A, "wheel-RR", TC + 0.03, 1, 6);
loseWheel(A, "wheel-FL", LANDS, -1, 3.5);
loseWing(A, LANDS + 0.01);
// part 2: a wheel shaken off the upside-down car as it rocks, bouncing back up the road at you, past your visor
if (PART === 2) {
  const t0 = LANDS + 0.3;
  const iHit = meKin.s.findIndex((x) => x >= 224);
  const tHit = iHit * DT;
  loseWheel(A, "wheel-FR", t0, -1, 0);
  const part = parts[parts.length - 1];
  const sHit = kAt(meKin.s, tHit);
  const target = trackPt(sHit + 1.15, meLatNow(sHit + 1.15) + 0.15, 1.05); // the top of the halo's pillar, just ahead of your eyes
  const T = tHit - t0;
  part.v = target.sub(part.p).multiplyScalar(1 / T);
  part.v.y += 0.5 * 9.81 * T;
  // it glances off the front of the halo: reflected off the halo's sloping face (half the speed kept), up and away to
  // the left, spinning the other way
  const tB = tHit - 0.02;
  const vIn = part.v.clone().setY(part.v.y - 9.81 * (tB - t0));
  const pa = trackPt(kAt(meKin.s, tB - 0.02), meLatNow(kAt(meKin.s, tB - 0.02)), 0);
  const pb = trackPt(kAt(meKin.s, tB + 0.02), meLatNow(kAt(meKin.s, tB + 0.02)), 0);
  const carV = pb.clone().sub(pa).multiplyScalar(1 / 0.04);
  const fwd = carV.clone().setY(0).normalize();
  const leftDir = new THREE.Vector3(0, 1, 0).cross(fwd);
  const n = fwd.clone().multiplyScalar(0.55).add(new THREE.Vector3(0, 0.85, 0)).normalize();
  const rel = vIn.clone().sub(carV);
  rel.addScaledVector(n, -1.55 * rel.dot(n));
  part.bounce = { t: tB, v: carV.add(rel).addScaledVector(leftDir, 3).add(new THREE.Vector3(0, 2.5, 0)), w: part.w.clone().multiplyScalar(-1.5) };
}
/** a part's flight to t: thrown, tumbling, bouncing and skittering along the road to a stop */
function flyParts(t: number) {
  for (const pt of parts) {
    pt.obj.visible = !RESTART && t >= pt.t0;
    if (!pt.obj.visible) continue;
    const p = pt.p.clone();
    const q = pt.q.clone();
    const v = pt.v.clone();
    const w = pt.w.clone();
    const dt = 1 / 240;
    for (let x = pt.t0; x < t; x += dt) {
      if (pt.bounce && x < pt.bounce.t && x + dt >= pt.bounce.t) {
        v.copy(pt.bounce.v);
        w.copy(pt.bounce.w);
      }
      v.y -= 9.81 * dt;
      p.addScaledVector(v, dt);
      const g = S.ground(p.x, -p.z) + pt.r;
      if (p.y < g) {
        p.y = g;
        if (v.y < -1) {
          v.y = -v.y * 0.38;
          v.x *= 0.75;
          v.z *= 0.75;
          w.multiplyScalar(0.7);
        } else {
          v.y = 0;
          v.x *= 1 - 2.5 * dt;
          v.z *= 1 - 2.5 * dt;
          w.multiplyScalar(1 - 3 * dt);
        }
      }
      const ang = w.length() * dt;
      if (ang > 1e-6) q.premultiply(new THREE.Quaternion().setFromAxisAngle(w.clone().normalize(), ang));
    }
    pt.obj.position.copy(p);
    pt.obj.quaternion.copy(q);
  }
}
/** after the cars are placed for this frame: the wheels gone from them, the noses cut where the wings broke */
function breakCars(t: number) {
  for (const d of [A, B]) {
    for (const w of d.model!.wheels) {
      const off = (w.userData as { off?: number }).off;
      w.visible = off === undefined || t < off;
    }
    const c = clipOf.get(d);
    if (c) {
      d.model!.car.updateMatrixWorld(true);
      // before the break the plane sits far ahead of the car (nothing cut)
      c.plane.set(new THREE.Vector3(0, 0, 1), t >= c.t ? 2.22 : 50).applyMatrix4(d.model!.car.matrixWorld);
    }
  }
  flyParts(t);
}

// ---- cameras: the scene's own (chase, tcam, cockpit), or one of these
type Cam = "chase" | "tcam" | "cockpit" | "grid" | "nose" | "rear" | "lasource" | "heli" | "pov" | "pack" | "spin" | "helmet" | "spec" | "thread" | "file" | "heliside" | "kemmel" | "launch";
let custom: ((cam: THREE.PerspectiveCamera) => void) | null = null;
const realRender = S.composer.render.bind(S.composer);
S.composer.render = (dt: number) => {
  if (custom) {
    custom(S.camera);
    S.camera.updateProjectionMatrix();
  }
  realRender(dt);
};
let lastCam = "";
function cameraFor(cam: Cam, t: number): ((c: THREE.PerspectiveCamera) => void) | null {
  const me = S.car.car;
  switch (cam) {
    case "grid":
      // a crane past the line, looking back down the grid
      return (c) => {
        c.position.copy(trackPt(16, -3.5, 4.6));
        c.lookAt(trackPt(-42, 0.8, 0.4));
        c.fov = 38;
        c.near = 0.5;
      };
    case "nose":
      // low, a few metres ahead of your car on the grid, looking back at it
      return (c) => {
        c.position.copy(trackPt(ME.s + 6.5, ME.lat + 1.6, 0.55));
        c.lookAt(me.position.clone().add(new THREE.Vector3(0, 0.45, 0)));
        c.fov = 38;
        c.near = 0.1;
      };
    case "rear":
      // the rear-facing camera on your car: the car behind in it
      return (c) => {
        me.updateMatrixWorld();
        c.position.copy(new THREE.Vector3(0.0, 1.0, 2.75).applyMatrix4(me.matrixWorld));
        c.lookAt(new THREE.Vector3(0, 0.55, 22).applyMatrix4(me.matrixWorld));
        c.fov = 52;
        c.near = 0.05;
      };
    case "lasource":
      // ahead of the braking zone, looking back up the road on a long lens, holding on the two cars as they touch
      return (c) => {
        c.position.copy(trackPt(232, 24, 9));
        const pa = pose(A, t);
        const pb = pose(B, t);
        c.lookAt(trackPt((pa.s + pb.s) / 2, (pa.lat + pb.lat) / 2, 0.5));
        c.fov = 24;
        c.near = 0.5;
      };
    case "heli":
      // high behind you over the braking zone: you, the car behind, the wreck, both ways out
      return (c) => {
        c.position.copy(trackPt(174, -9, 27));
        c.lookAt(trackPt(226, 0.5, 0.4));
        c.fov = 44;
        c.near = 1;
      };
    case "pov":
      // over your helmet (the T-cam's place), eyes on the spinning car
      return (c) => {
        me.updateMatrixWorld();
        const eye = S.car.cameras.tcam ?? [-0.09, 1.06, 0.16];
        c.position.copy(new THREE.Vector3(0, eye[1] + 0.16, eye[2] - 0.35).applyMatrix4(me.matrixWorld));
        const pa = pose(A, t);
        const ahead = new THREE.Vector3(0, eye[1] - 0.9, eye[2] - 30).applyMatrix4(me.matrixWorld);
        c.lookAt(ahead.lerp(trackPt(pa.s, pa.lat, 0.5), t > TC ? 0.85 : 0.4));
        c.fov = 34;
        c.near = 0.05;
      };
    case "helmet":
      // your eyes on the grid: the cockpit camera, breathing a little, eyes up on the lights
      return (c) => {
        me.updateMatrixWorld();
        const eye = S.car.cameras.cockpit ?? [0, 0.74, -0.2];
        const bob = Math.sin(t * 2.1) * 0.006;
        c.position.copy(new THREE.Vector3(eye[0], eye[1] + 0.02 + bob, eye[2]).applyMatrix4(me.matrixWorld));
        c.lookAt(new THREE.Vector3(eye[0] + Math.sin(t * 0.9) * 0.05, eye[1] + 0.35, eye[2] - 10).applyMatrix4(me.matrixWorld));
        c.fov = 62;
        c.near = 0.05;
      };
    case "spin":
      // low on the inside of the hairpin, looking back up the road at the spinning car
      return (c) => {
        c.position.copy(trackPt(240, -10, 2.6));
        const pa = pose(A, t);
        c.lookAt(trackPt(pa.s, pa.lat, 0.5));
        c.fov = 38;
        c.near = 0.3;
      };
    case "thread":
      // part 2: low on the outside of the hairpin, past the wreck, holding on you as you thread the gap
      return (c) => {
        c.position.copy(trackPt(266, 7, 1.6));
        c.lookAt(me.position.clone().add(new THREE.Vector3(0, 0.5, 0)));
        c.fov = 30;
        c.near = 0.3;
      };
    case "file":
      // part 2: high on the inside of the hairpin, looking back up the road: the pack filing through the gap after you
      return (c) => {
        c.position.copy(trackPt(274, 13, 7));
        c.lookAt(trackPt(234, -1, 0.5));
        c.fov = 40;
        c.near = 0.5;
      };
    case "pack":
      // a helicopter behind the pack, following you down to the hairpin
      return (c) => {
        const s = kAt(meKin.s, t);
        c.position.copy(trackPt(s - 19, -2.5, 6));
        c.lookAt(trackPt(s + 26, 0.8, 0));
        c.fov = 36;
        c.near = 0.5;
      };
    case "heliside":
      // part 3: a helicopter level with you, off to the right and high, the cars ahead in the frame
      return (c) => {
        const s = kAt(meKin.s, t);
        c.position.copy(trackPt(s - 9, 13, 8));
        c.lookAt(trackPt(s + 12, -0.5, 0.3).lerp(me.position.clone(), 0.8));
        c.fov = 46;
        c.near = 0.5;
      };
    case "kemmel":
      // part 3: low by the barrier on the left, near the end of the straight, panning with you on a long lens
      return (c) => {
        c.position.copy(trackPt(LAP === 1 ? 1985 : 1900, -11, 1.3));
        c.lookAt(me.position.clone().add(new THREE.Vector3(0, 0.6, 0)));
        c.fov = LAP === 1 ? 20 : 24;
        c.near = 0.5;
      };
    case "launch":
      // part 3: low on the left of the grid, just ahead of your box, as the pack comes past you
      return (c) => {
        c.position.copy(trackPt(ME.s + 30, -8.5, 0.9));
        c.lookAt(trackPt(ME.s - 4, 1, 0.5).lerp(me.position.clone().add(new THREE.Vector3(0, 0.5, 0)), smooth(LAUNCH, LAUNCH + 2.5, t)));
        c.fov = 34;
        c.near = 0.3;
      };
    case "spec": {
      const sp = (window as unknown as { camSpec: { s: number; lat: number; h: number; ls: number; ll: number; fov: number } }).camSpec;
      return (c) => {
        c.position.copy(trackPt(sp.s, sp.lat, sp.h));
        c.lookAt(trackPt(sp.ls, sp.ll, 0.4));
        c.fov = sp.fov;
        c.near = 0.5;
      };
    }
    default:
      return null;
  }
}

/** Draw the scene at t seconds of its clock (lights out at 3), through a camera. */
function demoFrame(t: number, cam: Cam = "chase") {
  const builtIn = cam === "chase" || cam === "tcam" || cam === "cockpit";
  scene.setCamera(builtIn ? cam : "chase");
  custom = cameraFor(cam, t);
  // the blur is the camera's own motion: on a camera that rides with the pack every other car smeared, so only the
  // chase and the T-cam keep it
  if (cam !== lastCam || !(cam === "chase" || cam === "tcam")) S.blur?.reset();
  lastCam = cam;
  setLights(t);
  for (const d of DRIVERS) {
    const p = pose(d, t);
    placeModel(d.model!, p.s, p.lat, p.yaw, p.v, 0, p.roll, p.up, p.pitch);
    const braking = p.a < -5;
    d.model!.setRearLights(braking ? "harvest" : "off");
    d.model!.updateLights(t);
    d.model!.setDriverVisible(true);
    if (RESTART && (d === A || d === B)) d.model!.car.visible = false;
  }
  if (PART < 3) {
    breakCars(t);
    updateDebris(t);
    updateSparks(t);
    updateSmoke(t);
  }
  scene.frame(T0 + Math.max(0, t) * 1000);
}

/** how far each car is from the camera that drew the last frame, its speed and acceleration */
function carsNow(t: number) {
  const cam = S.camera.position;
  const me = { v: kAt(meKin.v, t), a: kAt(meKin.a, t), d: cam.distanceTo(S.car.car.position) };
  return { me, others: DRIVERS.map((d) => ({ d: d.model!.car.position.distanceTo(cam), ...pose(d, t) })) };
}

/**
 * The speed the engine sound is given. The game's sound takes the revs from the speed, so on the grid it idles and
 * pulling away it sits on the idle until the car is past 50 km/h. On a real start the revs are held up under the lights
 * (about 8,000 from the fourth light) and the clutch slips them up as the car goes: so from the fourth light until
 * 140 km/h the sound hears a speed that gives those revs, the same as the real one from there on.
 */
const heard = (v: number, t: number) => (t >= LIGHTS_ON[3] && v < 40 ? Math.max(v, 18 + 0.55 * v) : v);

/**
 * The engines from `video0` to `video1` seconds of a shot (30 fps), the scene's clock running at `rate` from tSim:
 * every car its own V6 (the game's loops), heard from the shot's camera. Returns a WAV (base64), normalised.
 */
async function renderSound(tSim: number, seconds: number, cam: Cam, rate = 1) {
  const sr = 44100;
  const off = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const mine = new LapSound();
  await mine.start(off);
  const theirs = await Promise.all(DRIVERS.map(async () => {
    const s = new LapSound();
    await s.start(off);
    return s;
  }));
  const onboard = cam === "tcam" || cam === "cockpit" || cam === "rear" || cam === "pov" || cam === "helmet";
  for (let f = 0; f <= seconds * 30; f++) {
    const t = tSim + (f / 30) * rate;
    demoFrame(t, cam);
    const now = carsNow(t);
    mine.update(heard(now.me.v, t), now.me.a, { distance: now.me.d, onboard }, 0.6, f / 30);
    now.others.forEach((o, i) => theirs[i].update(heard(o.v, t), o.a, { distance: Math.max(3, o.d), onboard: false }, 0, f / 30));
  }
  const buf = await off.startRendering();
  const n = buf.length;
  const Lc = buf.getChannelData(0);
  const Rc = buf.getChannelData(1);
  // one fixed level for every shot (so the grid idles quieter than the run to the hairpin), softly limited
  const g = 0.3;
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o: number, str: string) => [...str].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF");
  out.setUint32(4, 36 + n * 4, true);
  w(8, "WAVEfmt ");
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, 2, true);
  out.setUint32(24, sr, true);
  out.setUint32(28, sr * 4, true);
  out.setUint16(32, 4, true);
  out.setUint16(34, 16, true);
  w(36, "data");
  out.setUint32(40, n * 4, true);
  for (let i = 0; i < n; i++) {
    out.setInt16(44 + i * 4, Math.tanh(Lc[i] * g) * 32767, true);
    out.setInt16(46 + i * 4, Math.tanh(Rc[i] * g) * 32767, true);
  }
  let bin = "";
  const bytes = new Uint8Array(out.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { wav: btoa(bin), gain: g };
}

const resize = () => scene.resize(innerWidth, innerHeight);
addEventListener("resize", resize);
resize();
const meAt = (t: number) => ({ s: kAt(meKin.s, t), v: kAt(meKin.v, t) });
Object.assign(window, {
  demoFrame,
  renderSound,
  crashInfo: {
    launch: LAUNCH,
    contact: TC,
    contactS,
    me: (t: number) => meAt(t),
    who: (t: number) => DRIVERS.map((d) => ({ n: d.name, ...pose(d, t) })),
    /** pairs of cars (you included) that come closer than a car's length and width, between t0 and t1 */
    overlaps: (t0: number, t1: number) => {
      const out: string[] = [];
      const seen = new Set<string>();
      for (let t = t0; t <= t1; t += 0.02) {
        const cars = [{ n: "ME", s: kAt(meKin.s, t), lat: meLatNow(kAt(meKin.s, t)) }, ...DRIVERS.filter((d) => !(RESTART && (d === A || d === B))).map((d) => ({ n: d.name, ...pose(d, t) }))];
        for (let i = 0; i < cars.length; i++)
          for (let j = i + 1; j < cars.length; j++) {
            const k = cars[i].n + "/" + cars[j].n;
            if (!seen.has(k) && Math.abs(cars[i].s - cars[j].s) < 5.6 && Math.abs(cars[i].lat - cars[j].lat) < 2.2) {
              seen.add(k);
              out.push(`${k} at ${t.toFixed(2)}: ds ${(cars[i].s - cars[j].s).toFixed(1)} dlat ${(cars[i].lat - cars[j].lat).toFixed(1)}`);
            }
          }
      }
      return out;
    },
    /** the order by distance at t (you as ME) */
    order: (t: number) => [{ n: "ME", s: kAt(meKin.s, t) }, ...DRIVERS.filter((d) => !(RESTART && (d === A || d === B))).map((d) => ({ n: d.name, s: pose(d, t).s }))].sort((a, b) => b.s - a.s).map((x) => x.n).join(" "),
    /** the last loose part and your car at t (world), for checking a flight */
    lastPart: (t: number) => {
      demoFrame(t, "chase");
      const p = parts[parts.length - 1].obj.position;
      const me = S.car.car.position;
      return { part: p.toArray().map((x) => +x.toFixed(2)), me: me.toArray().map((x) => +x.toFixed(2)) };
    },
  },
  demoReady: true,
});
if (!params.has("still")) {
  const t0 = performance.now();
  const cam = (params.get("cam") as Cam) ?? "chase";
  const loop = () => {
    demoFrame(((performance.now() - t0) / 1000) % 12, cam);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
