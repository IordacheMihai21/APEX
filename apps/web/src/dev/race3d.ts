/**
 * Dev page (dev/race3d.html): "Lap one", part 3, at Spa, for a marketing reel. You (#7, orange) on cold hards against
 * a real grid in its liveries, drawn with the Daily Quali's own 3D scene (game3d/lapScene.ts).
 *   ?lap=0  the standing restart from the grid boxes: Hamilton up the inside, Alonso round the outside, you to fifth
 *   ?lap=1  lap 20, La Source: Alonso defends the inside, you go round and cut back under him on the exit (switchback)
 *   ?lap=2  lap 26, Kemmel straight: Hamilton covers the left, you go right and pass him into Les Combes
 *   ?lap=3  the last lap: in Verstappen's slipstream down the Kemmel straight
 * Every car drives a smooth line of its own (a monotone curve through a few points across the road), at the speed its
 * own line allows: cornering and braking grip that grows with downforce, power and drag down the straights, a tow
 * behind another car, and never closer to the car ahead in its lane than it can stop behind. window.demoFrame(t, cam)
 * draws one frame, window.renderSound(...) renders the engines offline (the same API as dev/crash3d.html, so
 * marketing/trailer-src/rec-crash.mjs records both). Dev only: not part of the build.
 */
import * as THREE from "three";
import type { SimulationResult } from "@apex/engine";
import { loadTrack } from "../game/catalog";
import { buildCarF1 } from "../game3d/carF1";
import { LapScene } from "../game3d/lapScene";
import { LapSound } from "../game3d/lapSound";

const params = new URLSearchParams(location.search);
const LAP = Number(params.get("lap") ?? 0);
const canvas = document.getElementById("c") as HTMLCanvasElement;
const scene = await LapScene.create(canvas, "spa", "dry", Number(params.get("hour") ?? 15.2));
// recordings: no racing line painted on the road (?line=1 shows it)
scene.setLineVisible(new URLSearchParams(location.search).get("line") === "1");
scene.adaptive = false;
const S = scene as unknown as {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  ground: (x: number, y: number) => number;
  composer: { render(dt: number): void };
  blur: { reset(): void } | null;
  sun: THREE.DirectionalLight;
  car: ReturnType<typeof buildCarF1>;
};
Object.assign(S.sun.shadow.camera, { left: -110, right: 110, top: 110, bottom: -110 });
S.sun.shadow.camera.updateProjectionMatrix();
S.sun.shadow.autoUpdate = true; // every car here moves

const LAUNCH = 3; // lights out (s of the scene's clock), restart only
const lamps: THREE.Mesh[] = [];
S.scene.traverse((o) => {
  const m = o as THREE.Mesh;
  const mat = m.material as THREE.MeshStandardMaterial | undefined;
  if (m.isMesh && m.geometry?.type === "CircleGeometry" && mat?.emissive?.getHex() === 0x5a0a08) lamps.push(m);
});
lamps.sort((p, q) => p.position.x - q.position.x);
const lampOff = lamps[0]?.material as THREE.Material;
const lampOn = new THREE.MeshStandardMaterial({ color: "#ff2a1a", emissive: "#ff1808", emissiveIntensity: 9, roughness: 0.3 });
const LIGHTS_ON = [-2.2, -1.2, -0.2, 0.8, 1.8];
function setLights(t: number) {
  lamps.forEach((m, i) => {
    m.material = LAP === 0 && t >= LIGHTS_ON[Math.floor(i / 2)] && t < LAUNCH ? lampOn : lampOff;
  });
}

// ---- the track: centre line, distance along it, points across it
const track = await loadTrack("spa");
const cl = track.centerline;
const N = cl.length;
const cum = new Float64Array(N + 1);
for (let i = 1; i <= N; i++) cum[i] = cum[i - 1] + Math.hypot(cl[i % N][0] - cl[i - 1][0], cl[i % N][1] - cl[i - 1][1]);
const L = cum[N];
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
const trackPt = (s: number, lat: number, up: number) => {
  const [x, y] = at(s, lat);
  return world(x, y, up);
};
const smooth = (a: number, b: number, x: number) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/** a grid box as circuitWorld paints it (its front bar on the nearest centre-line point to 8 m a place), and the car's
 * middle 3 m behind the bar (front wing just short of it) */
const STEP = track.lengthMeters / N;
function box(p: number) {
  const k = (N - Math.round((8 + (p - 1) * 8) / STEP)) % N;
  return { s: cum[k] - L - 3.0, lat: (p % 2 ? 1 : -1) * (track.widthMeters / 2) * 0.45 };
}

/** a smooth line across the road through (s, lat) points: monotone cubic (Fritsch-Carlson), so it never overshoots */
function curve(pts: [number, number][]) {
  const n = pts.length;
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
  const m = new Array<number>(n);
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0;
      continue;
    }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const h = a * a + b * b;
    if (h > 9) {
      const tau = 3 / Math.sqrt(h);
      m[i] = tau * a * d[i];
      m[i + 1] = tau * b * d[i];
    }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0];
    if (x >= xs[n - 1]) return ys[n - 1];
    let i = 0;
    while (xs[i + 1] < x) i++;
    const h = xs[i + 1] - xs[i];
    const t = (x - xs[i]) / h;
    const t2 = t * t;
    const t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}

// ---- the cars
type Look = { paint: string; paint2: string; accent: string };
const TEAM: Record<string, Look> = {
  redbull: { paint: "#1b2552", paint2: "#d71920", accent: "#ffcc00" },
  mercedes: { paint: "#c3c8cd", paint2: "#111214", accent: "#00d2be" },
  ferrari: { paint: "#d4001a", paint2: "#151515", accent: "#f2f2ee" },
  aston: { paint: "#005a4f", paint2: "#0c2a25", accent: "#cedc00" },
  williams: { paint: "#0b2a6e", paint2: "#00a3e0", accent: "#f2f2ee" },
  alpine: { paint: "#0a5cb8", paint2: "#ff86c0", accent: "#f2f2ee" },
  haas: { paint: "#ececec", paint2: "#1a1a1a", accent: "#e10600" },
  audi: { paint: "#a2a6ab", paint2: "#151515", accent: "#e2001a" },
};
interface Car {
  code: string;
  num: number;
  look?: Look;
  /** where it starts (s along the lap) and how fast */
  s0: number;
  v0: number;
  /** the line it drives: lat (m, + left) at s */
  path: (s: number) => number;
  react: number;
  /** power and grip (1 = a fresh car), and how much of its grip it can put down off the line, t s after it goes */
  k: number;
  grip: number;
  launch?: (t: number) => number;
  /** grip it can put down under power at s (worn tyres spinning up out of a slow corner) */
  traction?: (s: number) => number;
  /** extra electric power at s (2026's overtake mode: a car within a second of the one ahead gets it on the straight) */
  boost?: (s: number) => number;
  model?: ReturnType<typeof buildCarF1>;
  sound?: LapSound;
  // the run, every DT
  s?: Float64Array;
  lat?: Float64Array;
  v?: Float64Array;
  a?: Float64Array;
}
const DT = 1 / 240;
const T = LAP === 0 ? 18 : LAP === 3 ? 16.5 : 15.5;
const NT = Math.ceil(T / DT) + 1;
const g = 9.81;

const cars: Car[] = [];
const add = (c: Car) => (cars.push(c), c);
const jit = (seed: number) => ((Math.sin(seed * 91.7) * 43758.5453) % 1) * 0.5;
let ME: Car;
if (LAP === 0) {
  // the restart. Grid: VER, RUS, you, HAM, ALO, LEC, ALB, GAS, OCO, HUL. You hold the middle on cold hards with no grip
  // off the line; Hamilton comes up the inside (right), Alonso round the outside (left); you tuck in behind them.
  const b = (p: number) => box(p);
  // into La Source the pack splits into two lanes that never cross: the inside line (tight, early apex, short exit) and
  // the outside line (wide, late apex, out to the kerb); a car keeps to its lane and queues in it
  const IN: [number, number][] = [[150, -3.9], [205, -4.4], [240, -5.3], [286, -2.4], [330, 1.2], [410, 0.9], [700, 0]];
  const OUT: [number, number][] = [[150, 4.6], [212, 4.6], [234, 2.4], [260, -1.7], [288, 1.6], [322, 5.0], [410, 2.4], [700, 0.6]];
  const lane = (l: [number, number][], j: number) => l.map(([x, y]) => [x, Math.max(-5.6, Math.min(5.6, y + j))] as [number, number]);
  const go = (p: number, pts: [number, number][], l: [number, number][], j = 0) => curve([[b(p).s, b(p).lat], [b(p).s + 3, b(p).lat], ...pts, ...lane(l, j)]);
  const others = (t: number) => 0.9 + 0.1 * smooth(0, 1.6, t);
  add({ code: "VER", num: 3, look: TEAM.redbull, s0: b(1).s, v0: 0, react: 0.17, k: 1.0, grip: 1.0, launch: others, path: curve([[b(1).s, b(1).lat], [b(1).s + 3, b(1).lat], [60, 2.2], [150, 3.7], [198, 3.5], [246, -5.0], [300, 4.6], [390, 1.2], [700, 0.5]]) });
  add({ code: "RUS", num: 63, look: TEAM.mercedes, s0: b(2).s, v0: 0, react: 0.2, k: 0.99, grip: 1.0, launch: others, path: go(2, [[60, -1.6]], IN, 0.1) });
  ME = add({ code: "YOU", num: 7, s0: b(3).s, v0: 0, react: 0.23, k: 1.0, grip: 0.93, launch: (t) => 0.7 + 0.28 * smooth(0, 2.2, t), path: curve([[b(3).s, b(3).lat], [b(3).s + 10, b(3).lat], [b(3).s + 34, 0.6], [100, -1.4], ...lane(IN, 0.35)]) });
  add({ code: "HAM", num: 44, look: TEAM.ferrari, s0: b(4).s, v0: 0, react: 0.16, k: 1.05, grip: 1.0, launch: others, path: go(4, [[b(4).s + 18, -3.9]], IN) });
  add({ code: "ALO", num: 14, look: TEAM.aston, s0: b(5).s, v0: 0, react: 0.15, k: 1.04, grip: 1.0, launch: others, path: go(5, [[b(5).s + 16, 4.4]], OUT) });
  add({ code: "LEC", num: 16, look: TEAM.ferrari, s0: b(6).s, v0: 0, react: 0.36, k: 0.92, grip: 0.93, launch: others, path: go(6, [[b(6).s + 12, -2.6]], IN, 0.25) });
  add({ code: "ALB", num: 23, look: TEAM.williams, s0: b(7).s, v0: 0, react: 0.34, k: 0.9, grip: 0.93, launch: others, path: go(7, [[b(7).s + 12, 3.0]], OUT, -0.3) });
  add({ code: "GAS", num: 10, look: TEAM.alpine, s0: b(8).s, v0: 0, react: 0.29, k: 0.95, grip: 1.0, launch: others, path: go(8, [[b(8).s + 12, -0.4], [120, -1.2]], IN, 0.35) });
  add({ code: "OCO", num: 31, look: TEAM.haas, s0: b(9).s, v0: 0, react: 0.32, k: 0.94, grip: 1.0, launch: others, path: go(9, [[b(9).s + 12, 2.2]], OUT, 0.2) });
  add({ code: "HUL", num: 27, look: TEAM.audi, s0: b(10).s, v0: 0, react: 0.3, k: 0.94, grip: 1.0, launch: others, path: go(10, [[b(10).s + 12, -2.8]], IN, 0.1) });
} else if (LAP === 1) {
  // lap 20, La Source: Hamilton (dead softs) moves to the inside early to defend, brakes early, apexes early and runs
  // wide on the way out; you stay outside, turn in late, apex late and come back under him on the exit (switchback)
  add({ code: "RUS", num: 63, look: TEAM.mercedes, s0: -95, v0: 66, react: 0, k: 1.0, grip: 0.9, path: curve([[-95, 0.5], [60, 2.6], [150, 3.7], [198, 3.5], [246, -5.0], [300, 4.6], [390, 1.2], [700, 0.5]]) });
  add({ code: "HAM", num: 44, look: TEAM.ferrari, s0: -168, v0: 64, react: 0, k: 1.0, grip: 0.9, traction: (s) => 1 - 0.36 * smooth(236, 252, s) * (1 - smooth(330, 380, s)), path: curve([[-168, 0.4], [-40, -1.6], [110, -3.9], [196, -4.4], [234, -5.3], [290, 3.4], [330, 5.5], [420, 3.8], [600, 1.6], [800, 0.6]]) });
  ME = add({ code: "YOU", num: 7, s0: -222, v0: 65, react: 0, k: 1.0, grip: 1.0, path: curve([[-244, 0.4], [-40, 1.8], [120, 3.9], [216, 3.9], [268, -4.5], [312, -2.8], [380, -1.6], [480, -0.9], [800, 0.3]]) });
  add({ code: "OCO", num: 31, look: TEAM.haas, s0: -330, v0: 64, react: 0, k: 0.98, grip: 0.92, path: curve([[-330, 0], [60, 2.6], [150, 3.6], [200, 3.4], [248, -4.9], [302, 4.5], [400, 1.2], [700, 0.5]]) });
} else if (LAP === 2) {
  // lap 26, the Kemmel straight: you pull out to the left, Russell moves across to cover it (you lift), you go right,
  // the tow carries you alongside and past by the braking point, inside him into Les Combes
  add({ code: "RUS", num: 63, look: TEAM.mercedes, s0: 1335, v0: 76, react: 0, k: 0.98, grip: 0.86, path: curve([[1335, 0.2], [1598, 0.2], [1636, 2.4], [2120, 2.5], [2212, 3.6], [2292, -0.2], [2322, 1.8], [2356, 4.4], [2410, 1.0]]) });
  ME = add({ code: "YOU", num: 7, s0: 1323, v0: 79.5, react: 0, k: 1.0, grip: 1.0, boost: (s) => 1 + 0.12 * smooth(1700, 1740, s) * (1 - smooth(2180, 2200, s)), path: curve([[1312, 0.2], [1565, 0.2], [1612, 3.0], [1645, 3.1], [1700, 0.2], [1765, -3.4], [2150, -3.6], [2218, -4.1], [2260, -5.3], [2302, 0.6], [2338, 4.5], [2390, 0.6], [2460, -2.0]]) });
  add({ code: "HAM", num: 44, look: TEAM.ferrari, s0: 1150, v0: 70, react: 0, k: 0.95, grip: 0.86, path: curve([[1150, 0], [2100, 0.4], [2215, 3.2], [2270, -4.8], [2310, 0.6], [2345, 4.4], [2400, 0.6]]) });
  add({ code: "ALO", num: 14, look: TEAM.aston, s0: 1640, v0: 80, react: 0, k: 1.0, grip: 0.95, path: curve([[1640, 0], [2100, 0.6], [2212, 3.4], [2266, -5.0], [2308, 0.4], [2344, 4.5], [2400, 0.6]]) });
} else {
  // the last lap: Verstappen just ahead, you in his slipstream down the Kemmel straight; a look to the right, no more
  add({ code: "VER", num: 3, look: TEAM.redbull, s0: 1338, v0: 77, react: 0, k: 1.0, grip: 0.86, path: curve([[1338, 0.1], [2400, 0.1]]) });
  ME = add({ code: "YOU", num: 7, s0: 1318, v0: 77.6, react: 0, k: 1.0, grip: 1.0, path: curve([[1318, 0.1], [1880, 0.1], [1960, -0.9], [2030, -0.5], [2400, -0.4]]) });
}
const OTHERS = cars.filter((c) => c !== ME);

// ---- the physics: grip and power against speed
const aLat = (v: number, grip: number) => g * grip * (2.7 + 0.00045 * v * v);
const aBrake = (v: number, grip: number) => g * grip * (1.6 + 0.0005 * v * v);
const drag = (v: number) => 0.00125 * v * v;
const power = (v: number) => 950 / Math.max(v, 4);

/** each car's own line: its curvature, and the fastest it can be at each metre (corner speed, then braking back from it) */
const DS = 0.5;
interface Prof { s0: number; kappa: Float64Array; vmax: Float64Array }
function profile(c: Car): Prof {
  const s0 = c.s0 - 10;
  const n = Math.ceil(1500 / DS);
  const kappa = new Float64Array(n);
  const vmax = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const s = s0 + i * DS;
    // over 5 m either side: the centre line's 2.5 m segments would read as kinks
    const p0 = at(s - 5, c.path(s - 5));
    const p1 = at(s, c.path(s));
    const p2 = at(s + 5, c.path(s + 5));
    const h1 = Math.atan2(p1[1] - p0[1], p1[0] - p0[0]);
    const h2 = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
    const k = Math.atan2(Math.sin(h2 - h1), Math.cos(h2 - h1)) / Math.max(0.5, (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + Math.hypot(p2[0] - p1[0], p2[1] - p1[1])) / 2);
    kappa[i] = k;
    const ak = Math.abs(k);
    const lim = g * c.grip * 0.00045;
    vmax[i] = ak <= lim ? 120 : Math.min(120, Math.sqrt((2.7 * g * c.grip) / (ak - lim)));
  }
  // smooth the curvature noise (4 m either way: the centre line's segments would make the speed, yaw and steering shake),
  // then the speed each metre allows, then brake back from every corner
  const raw = kappa.slice();
  const W = 8;
  for (let i = 0; i < n; i++) {
    let sum = 0;
    let cnt = 0;
    for (let q = Math.max(0, i - W); q <= Math.min(n - 1, i + W); q++) (sum += raw[q]), cnt++;
    kappa[i] = sum / cnt;
    const ak = Math.abs(kappa[i]);
    const lim = g * c.grip * 0.00045;
    vmax[i] = ak <= lim ? 120 : Math.min(120, Math.sqrt((2.7 * g * c.grip) / (ak - lim)));
  }
  for (let i = n - 2; i >= 0; i--) vmax[i] = Math.min(vmax[i], Math.sqrt(vmax[i + 1] ** 2 + 2 * aBrake(vmax[i + 1], c.grip) * DS));
  return { s0, kappa, vmax };
}
const PROF = new Map<Car, Prof>();
for (const c of cars) PROF.set(c, profile(c));
const profAt = (c: Car, s: number, key: "kappa" | "vmax") => {
  const p = PROF.get(c)!;
  const i = Math.min(p[key].length - 1, Math.max(0, Math.round((s - p.s0) / DS)));
  return p[key][i];
};

// ---- the run: every car at once. Each gives way to the car ahead in its lane, and two cars that come together side
// by side ease apart (the one behind moves more), never quicker across the road than a car really moves
for (const c of cars) {
  c.s = new Float64Array(NT);
  c.lat = new Float64Array(NT);
  c.v = new Float64Array(NT);
  c.a = new Float64Array(NT);
}
const EDGE = track.widthMeters / 2 - 1.05;
const LANE = 2.7; // two cars closer than this across the road are in the same lane
{
  const s = cars.map((c) => c.s0);
  const v = cars.map((c) => c.v0);
  const off = cars.map(() => 0);
  const offV = cars.map(() => 0);
  for (let i = 0; i < NT; i++) {
    const t = i * DT;
    const lat = cars.map((c, j) => Math.max(-EDGE, Math.min(EDGE, c.path(s[j]) + off[j])));
    // real distances on the ground: round the inside of a hairpin a metre along the centre line is much less
    const P = cars.map((_, j) => at(s[j], lat[j]));
    const dist = (j: number, q: number) => Math.hypot(P[q][0] - P[j][0], P[q][1] - P[j][1]);
    cars.forEach((c, j) => {
      c.s![i] = s[j];
      c.lat![i] = lat[j];
      c.v![i] = v[j];
    });
    // side by side and too close: ease apart
    const push = cars.map(() => 0);
    for (let j = 0; j < cars.length; j++)
      for (let q = j + 1; q < cars.length; q++) {
        const ds = s[q] - s[j];
        const dl = lat[q] - lat[j];
        const d = dist(j, q);
        if (d > 7.5 || Math.abs(dl) >= LANE + 0.4) continue;
        // how much they overlap: none at the edge of the zone, full when side by side and close (no on/off jolts)
        const w = (1 - smooth(5.5, 7.5, d)) * (1 - smooth(LANE - 0.3, LANE + 0.4, Math.abs(dl)));
        const dir = dl === 0 ? 1 : Math.sign(dl);
        const behindJ = ds > 0 ? 0.7 : 0.3;
        push[j] -= dir * behindJ * w;
        push[q] += dir * (1 - behindJ) * w;
      }
    cars.forEach((c, j) => {
      // a sideways speed that builds and fades like a car's (up to 2.6 m/s, about 5 m/s² to change it): no twitching
      const target = Math.max(-2.6, Math.min(2.6, push[j] * 3.2)) + (push[j] ? 0 : -Math.sign(off[j]) * Math.min(0.7, Math.abs(off[j]) * 1.5));
      offV[j] += Math.max(-5 * DT, Math.min(5 * DT, target - offV[j]));
      off[j] += offV[j] * DT;
      // not off the road: what can't go one way goes back
      const want = c.path(s[j]) + off[j];
      if (want > EDGE) off[j] = EDGE - c.path(s[j]);
      if (want < -EDGE) off[j] = -EDGE - c.path(s[j]);
    });
    const nv = v.slice();
    cars.forEach((c, j) => {
      const go = LAP === 0 ? LAUNCH + c.react : 0;
      if (t < go) {
        nv[j] = 0;
        return;
      }
      // a tow from a car up to 40 m ahead, nearly in line
      let tow = 1;
      for (let q = 0; q < cars.length; q++) {
        const ds = s[q] - s[j];
        if (q !== j && ds > 3 && ds < 40 && Math.abs(lat[q] - lat[j]) < 1.6) tow = Math.min(tow, 0.55 + 0.45 * (ds / 40));
      }
      const trac = (c.launch ? c.launch(t - go) : 1) * (c.traction ? c.traction(s[j]) : 1) * g * 1.3 * c.grip;
      const acc = Math.min(trac, power(v[j]) * c.k * (c.boost ? c.boost(s[j]) : 1)) - drag(v[j]) * tow;
      let want = Math.min(v[j] + acc * DT, profAt(c, s[j], "vmax"));
      // the car ahead in its lane: never closer than it could stop behind (a short gap, it's racing)
      for (let q = 0; q < cars.length; q++) {
        const ds = s[q] - s[j];
        if (q === j || ds <= 0 || ds > 45 || Math.abs(lat[q] - lat[j]) >= LANE) continue;
        const gap = Math.min(ds, dist(j, q)) - 5.9;
        // a short racing gap (a few hundredths of a second, slipstreaming close), and brake in time: no faster than it
        // could still slow to the car ahead's speed in the room left
        const keep = 0.8 + 0.035 * v[j];
        const cap = gap > keep ? Math.sqrt(v[q] * v[q] + 2 * aBrake(v[j], c.grip) * 0.75 * (gap - keep)) : Math.max(0, v[q] + (gap - keep) * 1.6);
        want = Math.min(want, cap);
      }
      nv[j] = Math.max(want, v[j] - aBrake(v[j], c.grip) * 1.15 * DT);
    });
    cars.forEach((c, j) => {
      c.a![i] = (nv[j] - v[j]) / DT;
      v[j] = nv[j];
      // v is the car's speed over the ground; round a bend a metre of the centre line is shorter on the inside and longer
      // on the outside, and crossing the road adds to it
      const h = 0.75;
      const l0 = c.path(s[j] - h) + off[j];
      const l1 = c.path(s[j] + h) + off[j];
      const a0 = at(s[j] - h, l0);
      const a1 = at(s[j] + h, l1);
      const ground = Math.max(0.3, Math.hypot(a1[0] - a0[0], a1[1] - a0[1]) / (2 * h));
      s[j] += (v[j] / ground) * DT;
    });
    // last resort, as real cars do it: two cars whose footprints (5.6 by 2.0 m, turned along their lines) would touch
    // don't. If one is clearly behind it drops back and matches the speed of the one ahead (it lifts); if they're side
    // by side they edge apart
    {
      const foot = (j: number) => {
        const lj = Math.max(-EDGE, Math.min(EDGE, cars[j].path(s[j]) + off[j]));
        const [x, y] = at(s[j], lj);
        const [hx, hy] = heading(s[j]);
        const yaw = Math.atan((cars[j].path(s[j] + 1) - cars[j].path(s[j] - 1)) / 2);
        const c = Math.cos(yaw);
        const sn = Math.sin(yaw);
        const f = [hx * c - hy * sn, hx * sn + hy * c];
        return { x, y, f, r: [-f[1], f[0]], lat: lj };
      };
      const touch = (A: ReturnType<typeof foot>, B: ReturnType<typeof foot>) => {
        const half = (o: typeof A, ax: number[]) => 3.0 * Math.abs(o.f[0] * ax[0] + o.f[1] * ax[1]) + 1.15 * Math.abs(o.r[0] * ax[0] + o.r[1] * ax[1]);
        for (const ax of [A.f, A.r, B.f, B.r]) if (Math.abs((B.x - A.x) * ax[0] + (B.y - A.y) * ax[1]) > half(A, ax) + half(B, ax)) return false;
        return true;
      };
      for (let pass = 0; pass < 4; pass++)
        for (let j = 0; j < cars.length; j++)
          for (let q = 0; q < cars.length; q++) {
            if (q === j || s[q] < s[j]) continue; // q is ahead of j
            const A = foot(j);
            const B = foot(q);
            if (!touch(A, B)) continue;
            const along = (B.x - A.x) * B.f[0] + (B.y - A.y) * B.f[1];
            if (along > 1.8) {
              s[j] -= 0.03;
              v[j] = Math.max(Math.min(v[j], v[q]), v[j] - aBrake(v[j], cars[j].grip) * 1.3 * DT);
            } else {
              const dir = B.lat === A.lat ? 1 : Math.sign(B.lat - A.lat);
              off[j] -= dir * 0.01;
              off[q] += dir * 0.01;
            }
          }
    }
  }
}
// where each car is drawn (along and across the road), smoothed over a sixth of a second: the step-by-step easing and the last-resort
// nudges are right in sum but would twitch the car frame to frame
for (const c of cars) {
  for (const key of ["lat", "s"] as const) {
    const raw = c[key]!.slice();
    const W = 20;
    for (let i = 0; i < NT; i++) {
      let sum = 0;
      let n = 0;
      for (let q = Math.max(0, i - W); q <= Math.min(NT - 1, i + W); q++) (sum += raw[q]), n++;
      c[key]![i] = sum / n;
    }
  }
}
const kAt = (k: Float64Array, t: number) => {
  const f = Math.min(NT - 1.001, Math.max(0, t / DT));
  const i = Math.floor(f);
  return k[i] + (k[i + 1] - k[i]) * (f - i);
};
/** where a car is at t: s, lat, yaw off the track's direction (from its line's slope), speed, acceleration, curvature */
function pose(c: Car, t: number) {
  const s = kAt(c.s!, t);
  const lat = kAt(c.lat!, t);
  const ds = kAt(c.s!, t + 0.12) - kAt(c.s!, t - 0.12);
  const slope = ds > 0.05 ? (kAt(c.lat!, t + 0.12) - kAt(c.lat!, t - 0.12)) / ds : 0;
  // a touch of slip angle in slow corners: the rear steps out a degree or two under power
  const k = profAt(c, s, "kappa");
  const v = kAt(c.v!, t);
  // acceleration over a quarter second, for the pitch: the step-by-step value jumps
  const a = (kAt(c.v!, t + 0.12) - kAt(c.v!, t - 0.12)) / 0.24;
  return { s, lat, yaw: Math.atan(slope) + k * Math.min(1, 14 / Math.max(v, 1)) * 0.6, v, a, k };
}

// ---- drawing the cars
const ORIGIN = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
function placeModel(m: ReturnType<typeof buildCarF1>, p: ReturnType<typeof pose>) {
  const [x, y] = at(p.s, p.lat);
  const [hx, hy] = heading(p.s);
  const pos = world(x, y, -0.012);
  const ahead = at(p.s + 1.7, p.lat);
  const behind = at(p.s - 1.7, p.lat);
  const pitch = Math.atan2(S.ground(ahead[0], ahead[1]) - S.ground(behind[0], behind[1]), 3.4);
  const flat = new THREE.Vector3(hx, 0, -hy).applyAxisAngle(UP, p.yaw);
  const dir = flat.clone().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
  m.car.position.copy(pos);
  m.car.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(ORIGIN, dir, UP));
  // the nose dips under braking and lifts a little under power; the body leans out of the corner
  m.car.rotateX(Math.max(-0.035, Math.min(0.012, p.a * 0.0007)));
  m.car.rotateZ(Math.max(-0.03, Math.min(0.03, p.k * p.v * p.v * 0.00006)));
  for (const w of m.wheels) w.rotation.x = -((p.s / 0.36) % (Math.PI * 2));
  m.setSpinBlur(Math.min(0.72, p.v / 30 / 0.36) * 0.5);
  m.setSteer(Math.atan(3.6 * p.k) * 1.15);
}
await Promise.all(
  OTHERS.map(async (c) => {
    c.model = buildCarF1("full", { ...c.look!, tyreBand: "#e8121b" });
    S.scene.add(c.model.car);
    await c.model.ready;
    c.model.setNumber(c.num);
  }),
);
scene.setCarNumber(7);
// you on hards: white bands
S.car.setLook({ paint: "#ff6a13", tyreBand: "#f2f2ee" });

// your run, as a lap for the scene: a short run-in, then the run
const T0 = 400;
{
  const xs: number[] = [];
  const ys: number[] = [];
  const sp: number[] = [];
  const el: number[] = [];
  for (let k = 0; k <= 10; k++) {
    // standing on the grid: still 10 m of straight road behind, or the scene, which looks 6 m back along the lap to
    // turn the car, wraps round to the end of the run and parks it sideways
    const s = ME.s0 - (10 - k) * (ME.v0 > 0 ? ME.v0 * 0.04 : 1.0);
    const p = at(s, ME.path(s));
    xs.push(p[0]);
    ys.push(p[1]);
    sp.push(ME.v0);
    el.push(k * 40);
  }
  for (let i = 1; i < NT; i += 4) {
    const s = ME.s![i];
    const p = at(s, ME.lat![i]);
    xs.push(p[0]);
    ys.push(p[1]);
    sp.push(ME.v![i]);
    el.push(T0 + i * DT * 1000);
  }
  const dist = [0];
  for (let i = 1; i < xs.length; i++) dist.push(dist[i - 1] + Math.max(1e-4, Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1])));
  const curv = xs.map((_, i) => (i < 11 ? 0 : profAt(ME, ME.s![Math.min(NT - 1, (i - 11) * 4 + 1)], "kappa")));
  const sim = {
    rawLapTimeMs: el[el.length - 1],
    lapTimeMs: Math.round(el[el.length - 1]),
    samples: { x: Float64Array.from(xs), y: Float64Array.from(ys), speed: Float64Array.from(sp), elapsedMs: Float64Array.from(el), distance: Float64Array.from(dist), curvature: Float64Array.from(curv) },
  } as unknown as SimulationResult;
  scene.setLap(sim, null);
}

// ---- cameras: the scene's own (chase, tcam, cockpit), or one of these
type Cam = "chase" | "tcam" | "cockpit" | "grid" | "nose" | "helmet" | "rear" | "launch" | "start" | "heli" | "hairpin" | "pack" | "heliside" | "kemmel" | "combes" | "switch" | "duel" | "spec";
let custom: ((cam: THREE.PerspectiveCamera) => void) | null = null;
const realRender = S.composer.render.bind(S.composer);
S.composer.render = (dt: number) => {
  if (custom) {
    custom(S.camera);
    S.camera.updateProjectionMatrix();
  }
  realRender(dt);
};
const byCode = (code: string) => cars.find((c) => c.code === code)!;
let lastCam = "";
function cameraFor(cam: Cam, t: number): ((c: THREE.PerspectiveCamera) => void) | null {
  const me = S.car.car;
  const sMe = kAt(ME.s!, t);
  const look = (c: THREE.PerspectiveCamera, fov: number, near = 0.3) => {
    c.fov = fov;
    c.near = near;
  };
  switch (cam) {
    case "grid":
      // a crane past the line, looking back down the grid
      return (c) => {
        c.position.copy(trackPt(14, -4, 5.2));
        c.lookAt(trackPt(-40, 0.6, 0.3));
        look(c, 38, 0.5);
      };
    case "nose":
      // low, a few metres ahead of your car on the grid, looking back at it
      return (c) => {
        c.position.copy(trackPt(ME.s0 + 6.5, box(3).lat - 1.8, 0.55));
        c.lookAt(me.position.clone().add(new THREE.Vector3(0, 0.45, 0)));
        look(c, 38, 0.1);
      };
    case "helmet":
      return (c) => {
        me.updateMatrixWorld();
        const eye = S.car.cameras.cockpit ?? [0, 0.74, -0.2];
        const bob = Math.sin(t * 2.1) * 0.004;
        c.position.copy(new THREE.Vector3(eye[0], eye[1] + 0.02 + bob, eye[2]).applyMatrix4(me.matrixWorld));
        c.lookAt(new THREE.Vector3(eye[0], eye[1] + 0.3, eye[2] - 10).applyMatrix4(me.matrixWorld));
        look(c, 62, 0.05);
      };
    case "rear":
      return (c) => {
        me.updateMatrixWorld();
        c.position.copy(new THREE.Vector3(0, 1.0, 2.75).applyMatrix4(me.matrixWorld));
        c.lookAt(new THREE.Vector3(0, 0.55, 22).applyMatrix4(me.matrixWorld));
        look(c, 56, 0.05);
      };
    case "launch":
      // low by the pit wall on the right, ahead of your box, as the grid comes past
      return (c) => {
        c.position.copy(trackPt(ME.s0 + 34, -8.6, 0.9));
        c.lookAt(trackPt(ME.s0 + 2, 0.4, 0.5).lerp(me.position.clone().add(new THREE.Vector3(0, 0.5, 0)), smooth(LAUNCH, LAUNCH + 2.2, t)));
        look(c, 36);
      };
    case "start":
      // high on the left of the run to La Source, the whole grid getting away
      return (c) => {
        c.position.copy(trackPt(40, 30, 16));
        c.lookAt(trackPt(Math.max(-30, sMe - 4), 0, 0.3));
        look(c, 42, 0.5);
      };
    case "heli":
      // high behind the braking zone, the field into La Source
      return (c) => {
        c.position.copy(trackPt(170, -10, 28));
        c.lookAt(trackPt(232, 0, 0.4));
        look(c, 44, 1);
      };
    case "hairpin":
      // low on the inside of La Source, the cars turning in over the kerb
      return (c) => {
        c.position.copy(trackPt(250, -13, 2.0));
        c.lookAt(me.position.clone().add(new THREE.Vector3(0, 0.6, 0)).lerp(trackPt(232, 0, 0.5), 0.35));
        look(c, 40);
      };
    case "switch": {
      // high on the outside of La Source, framing you and Hamilton through the hairpin
      const alo = byCode("HAM");
      return (c) => {
        const pa = pose(alo, t);
        const mid = trackPt((pa.s + sMe) / 2, (pa.lat + kAt(ME.lat!, t)) / 2, 0.4);
        c.position.copy(trackPt(275, 18, 11));
        c.lookAt(mid);
        look(c, 40, 0.5);
      };
    }
    case "pack":
      return (c) => {
        c.position.copy(trackPt(sMe - 20, kAt(ME.lat!, t) * 0.5, 6.5));
        c.lookAt(trackPt(sMe + 26, kAt(ME.lat!, t + 0.5) * 0.5, 0));
        look(c, 38, 0.5);
      };
    case "heliside":
      return (c) => {
        c.position.copy(trackPt(sMe - 9, 13, 8));
        c.lookAt(trackPt(sMe + 12, -0.5, 0.3).lerp(me.position.clone(), 0.8));
        look(c, 46, 0.5);
      };
    case "kemmel": {
      const K = Number(params.get("kem") ?? (LAP === 2 ? 1990 : 1900));
      return (c) => {
        c.position.copy(trackPt(K, -11, 1.3));
        c.lookAt(me.position.clone().add(new THREE.Vector3(0, 0.6, 0)));
        look(c, 22, 0.5);
      };
    }
    case "combes":
      // high on the outside of Les Combes, looking back up the end of the straight
      return (c) => {
        c.position.copy(trackPt(2300, 20, 10));
        c.lookAt(trackPt(Math.min(2270, sMe + 10), -1, 0.4));
        look(c, 38, 0.5);
      };
    case "duel": {
      // a helicopter behind and above the fight, framing you and the car you're racing
      const rival = byCode(LAP === 1 ? "HAM" : LAP === 2 ? "RUS" : LAP === 3 ? "VER" : "HAM");
      return (c) => {
        const pr = pose(rival, t);
        const ms = (pr.s + sMe) / 2;
        const ml = (pr.lat + kAt(ME.lat!, t)) / 2;
        c.position.copy(trackPt(ms - 30, ml, 9));
        c.lookAt(trackPt(ms + 4, ml, 0.4));
        look(c, 44, 0.5);
      };
    }
    case "spec": {
      const sp = (window as unknown as { camSpec: { s: number; lat: number; h: number; ls: number; ll: number; fov: number } }).camSpec;
      return (c) => {
        c.position.copy(trackPt(sp.s, sp.lat, sp.h));
        c.lookAt(trackPt(sp.ls, sp.ll, 0.4));
        look(c, sp.fov, 0.5);
      };
    }
    default:
      return null;
  }
}

function demoFrame(t: number, cam: Cam = "chase") {
  const builtIn = cam === "chase" || cam === "tcam" || cam === "cockpit";
  scene.setCamera(builtIn ? cam : "chase");
  custom = cameraFor(cam, t);
  if (cam !== lastCam || !(cam === "chase" || cam === "tcam")) S.blur?.reset();
  lastCam = cam;
  setLights(t);
  for (const c of OTHERS) {
    const p = pose(c, t);
    placeModel(c.model!, p);
    c.model!.setRearLights(p.a < -5 ? "harvest" : "off");
    c.model!.updateLights(t);
    c.model!.setDriverVisible(true);
  }
  scene.frame(T0 + Math.max(0, t) * 1000);
}

/** before lights out the revs are held up under the lights; the clutch slips them up as the car goes */
const heard = (v: number, t: number) => (LAP === 0 && t >= LIGHTS_ON[3] && v < 40 ? Math.max(v, 18 + 0.55 * v) : v);
async function renderSound(tSim: number, seconds: number, cam: Cam, rate = 1) {
  const sr = 44100;
  const off = new OfflineAudioContext(2, Math.ceil(seconds * sr), sr);
  const mine = new LapSound();
  await mine.start(off);
  const theirs = await Promise.all(OTHERS.map(async () => {
    const s = new LapSound();
    await s.start(off);
    return s;
  }));
  const onboard = cam === "tcam" || cam === "cockpit" || cam === "rear" || cam === "helmet";
  for (let f = 0; f <= seconds * 30; f++) {
    const t = tSim + (f / 30) * rate;
    demoFrame(t, cam);
    const camPos = S.camera.position;
    mine.update(heard(kAt(ME.v!, t), t), kAt(ME.a!, t), { distance: camPos.distanceTo(S.car.car.position), onboard }, 0.6, f / 30);
    OTHERS.forEach((c, i) => theirs[i].update(heard(kAt(c.v!, t), t), kAt(c.a!, t), { distance: Math.max(3, c.model!.car.position.distanceTo(camPos)), onboard: false }, 0, f / 30));
  }
  const buf = await off.startRendering();
  const n = buf.length;
  const Lc = buf.getChannelData(0);
  const Rc = buf.getChannelData(1);
  const gain = 0.3;
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const w = (o: number, str: string) => [...str].forEach((ch, i) => out.setUint8(o + i, ch.charCodeAt(0)));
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
    out.setInt16(44 + i * 4, Math.tanh(Lc[i] * gain) * 32767, true);
    out.setInt16(46 + i * 4, Math.tanh(Rc[i] * gain) * 32767, true);
  }
  let bin = "";
  const bytes = new Uint8Array(out.buffer);
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return { wav: btoa(bin), gain };
}

const resize = () => scene.resize(innerWidth, innerHeight);
addEventListener("resize", resize);
resize();
const all = (t: number) => cars.map((c) => ({ n: c.code, ...pose(c, t) }));
/** two cars' footprints (5.6 m by 2.0 m, turned as drawn) overlapping on the ground: separating-axis test */
function hit(p: ReturnType<typeof pose>, q: ReturnType<typeof pose>) {
  const box = (o: ReturnType<typeof pose>) => {
    const [x, y] = at(o.s, o.lat);
    const [hx, hy] = heading(o.s);
    const c = Math.cos(o.yaw);
    const sn = Math.sin(o.yaw);
    const fx = hx * c - hy * sn;
    const fy = hx * sn + hy * c;
    return { x, y, f: [fx, fy], r: [-fy, fx] };
  };
  const A = box(p);
  const B = box(q);
  const half = (o: typeof A, ax: number[]) => 2.8 * Math.abs(o.f[0] * ax[0] + o.f[1] * ax[1]) + 1.0 * Math.abs(o.r[0] * ax[0] + o.r[1] * ax[1]);
  for (const ax of [A.f, A.r, B.f, B.r]) {
    const d = Math.abs((B.x - A.x) * ax[0] + (B.y - A.y) * ax[1]);
    if (d > half(A, ax) + half(B, ax)) return false;
  }
  return true;
}
Object.assign(window, {
  demoFrame,
  renderSound,
  crashInfo: {
    launch: LAUNCH,
    me: (t: number) => ({ s: kAt(ME.s!, t), v: kAt(ME.v!, t), kmh: Math.round(kAt(ME.v!, t) * 3.6) }),
    who: all,
    /** the running order at t */
    order: (t: number) => all(t).sort((a, b) => b.s - a.s).map((x) => x.n).join(" "),
    /** pairs of cars that come closer than a car's length and width (ds, dlat) between t0 and t1 */
    overlaps: (t0: number, t1: number) => {
      const out: string[] = [];
      const seen = new Set<string>();
      for (let t = t0; t <= t1; t += 0.02) {
        const cs = all(t);
        for (let i = 0; i < cs.length; i++)
          for (let j = i + 1; j < cs.length; j++) {
            const k = cs[i].n + "/" + cs[j].n;
            if (!seen.has(k) && hit(cs[i], cs[j])) {
              seen.add(k);
              out.push(`${k} at ${t.toFixed(2)}: ds ${(cs[i].s - cs[j].s).toFixed(1)} dlat ${(cs[i].lat - cs[j].lat).toFixed(1)}`);
            }
          }
      }
      return out;
    },
    /** the closest two cars ever get (side by side counts by lateral gap) */
    speeds: (t: number) => all(t).map((c) => `${c.n} ${Math.round(c.v * 3.6)}`).join(" "),
  },
  demoReady: true,
});
if (!params.has("still")) {
  const t0 = performance.now();
  const cam = (params.get("cam") as Cam) ?? "chase";
  const loop = () => {
    demoFrame(((performance.now() - t0) / 1000) % T, cam);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}
