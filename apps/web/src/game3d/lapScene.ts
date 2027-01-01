import { newPace, pace } from "./pace";
import { buildVegasMonorail } from "./vegasMonorail";
import { buildVegasSphere } from "./vegasSphere";
import { yieldToPlayer } from "./quiet";
import * as THREE from "three";
import { BloomEffect, BrightnessContrastEffect, EffectComposer, EffectPass, HueSaturationEffect, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect } from "postprocessing";
import { N8AOPostPass } from "n8ao";
import type { Condition, SimulationResult } from "@apex/engine";
import { CATALOG, loadScenery, loadTrack } from "../game/catalog";
import { DEFAULT_PARTS, type Garage, engineOf, loadGarage, lookOf } from "./garage";
import { ENGINE_SPECS } from "./engines";
import { rush } from "./rush";
import { DEFAULT_LOOK, type RearLights, buildCarF1, carDetail } from "./carF1";
import { CITY_CIRCUITS, TRACK_LOOKS, buildCircuitWorld, loadCanopy, loadPaint, loadCircuitGround } from "./circuitWorld";
import { buildFloodlights } from "./floodlights";
import { loadGroundMap } from "./groundMap";
import { HOTEL_RING, buildYasHotel } from "./yasHotel";
import { HeatHazeEffect, LapEffects, LensFlareEffect, RainField } from "./lapEffects";
import { buildDaySky, buildNightSky } from "./daySky";
import overcastSkyUrl from "./assets/overcast-soil-puresky-polyhaven.jpg?url";
import { NIGHT_CIRCUITS } from "./available";
import { FarShadows, NearShadows, Surroundings, warmShadows } from "./lapLight";
import tunnelHdrUrl from "./assets/tunnel-concrete_tunnel_02-polyhaven.hdr?url";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
/** circuits whose dry days are grey, as they usually are */
const OVERCAST_CIRCUITS = new Set(["spa"]);
/** the circuits beside the sea, whose water mirrors what stands on the quays */
const HARBOURS = new Set(["monaco", "yas-marina"]);
import { bridged } from "./flyover";
import { currentGround } from "./geometry";
import { MotionBlurEffect } from "./motionBlur";
import { FilmEffect, SunAirEffect } from "./filmLight";
import { WetRoadEffect } from "./wetRoad";
import { type LinePoints, buildRaceLine } from "./raceLine";
import { buildSkyline, loadTrackSkyline } from "./skyline";
import { loadSurfaces } from "./textures";
import { loadTreeAtlases } from "./treeImpostors";
import { loadNearTrees } from "./nearTrees";


/**
 * The Daily Quali lap in 3D: the whole circuit (circuitWorld), a day sky, the player's car driving the lap the game
 * simulated (where the line runs, at the physics' speed, steering, the nose into the bends, the 2026 rear lights) and a
 * ghost car at the pace target. The game's own clock drives it (frame(tMs)), so the timing tower, the sectors and the
 * 3D view always agree. Cameras: chase (behind, on a boom that rides with the car), those mounted on the car, TV
 * (trackside cameras on long lenses that cut from one to the next as the car passes), and a helicopter's.
 */
export type LapCamera = "chase" | "tcam" | "cockpit" | "nose" | "low" | "rear" | "tv" | "aerial";
const ONBOARD: readonly LapCamera[] = ["tcam", "cockpit", "nose", "low", "rear"];

/** One simulated lap, laid on the 3D road: lookups by distance and by time. */
class LapPath {
  readonly n: number;
  readonly length: number;
  readonly lapMs: number;
  private readonly h: Float64Array;
  constructor(readonly sim: SimulationResult, ground: (x: number, y: number) => number) {
    const s = sim.samples;
    this.n = s.x.length;
    this.h = bridged(Float64Array.from(s.x, (x, i) => ground(x, s.y[i]) + 0.03), s.distance);
    this.length = s.distance[this.n - 1] + Math.hypot(s.x[0] - s.x[this.n - 1], s.y[0] - s.y[this.n - 1]);
    this.lapMs = sim.rawLapTimeMs;
  }
  private locate(d: number): [number, number, number] {
    const s = this.sim.samples;
    const n = this.n;
    const w = ((d % this.length) + this.length) % this.length;
    if (w >= s.distance[n - 1]) return [n - 1, 0, (w - s.distance[n - 1]) / Math.max(1e-6, this.length - s.distance[n - 1])];
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s.distance[mid] <= w) lo = mid;
      else hi = mid;
    }
    return [lo, hi, (w - s.distance[lo]) / Math.max(1e-6, s.distance[hi] - s.distance[lo])];
  }
  private lerp(arr: ArrayLike<number>, d: number) {
    const [i, j, u] = this.locate(d);
    return arr[i] + (arr[j] - arr[i]) * u;
  }
  point(d: number, out = new THREE.Vector3()) {
    const s = this.sim.samples;
    return out.set(this.lerp(s.x, d), this.lerp(this.h, d), -this.lerp(s.y, d));
  }
  speed(d: number) {
    return this.lerp(this.sim.samples.speed, d);
  }
  curvature(d: number) {
    return this.lerp(this.sim.samples.curvature, d);
  }
  /** ms into the lap at d metres along the line */
  timeAt(d: number) {
    return this.lerp(this.sim.samples.elapsedMs, Math.max(0, Math.min(this.length - 0.01, d)));
  }
  /** metres along the line at tMs into the lap (clamped to the lap) */
  at(tMs: number) {
    const s = this.sim.samples;
    const n = this.n;
    const ms = Math.max(0, Math.min(this.lapMs, tMs));
    if (ms >= s.elapsedMs[n - 1]) return s.distance[n - 1] + ((ms - s.elapsedMs[n - 1]) / Math.max(1, this.lapMs - s.elapsedMs[n - 1])) * (this.length - s.distance[n - 1]);
    let lo = 0;
    let hi = n - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s.elapsedMs[mid] <= ms) lo = mid;
      else hi = mid;
    }
    const u = (ms - s.elapsedMs[lo]) / Math.max(1e-6, s.elapsedMs[hi] - s.elapsedMs[lo]);
    return s.distance[lo] + (s.distance[hi] - s.distance[lo]) * u;
  }
}

export class LapScene {
  readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(56, 1, 0.3, 20000);
  private composer: EffectComposer | null = null;
  private blur: MotionBlurEffect | null = null;
  private readonly sunDir: THREE.Vector3;
  private readonly sunTint: THREE.Color;
  private readonly sunElevation: number;
  private flare: LensFlareEffect | null = null;
  private air: SunAirEffect | null = null;
  /** the track's middle and half its width, for the dirt off the line */
  private road: { cl: [number, number][]; half: number } | null = null;
  private readonly sun: THREE.DirectionalLight;
  private readonly sky: ReturnType<typeof buildDaySky>;
  private hills: THREE.Group | null = null;
  private readonly disposables: { dispose(): void }[] = [];
  private car!: ReturnType<typeof buildCarF1>;
  private ghost: ReturnType<typeof buildCarF1> | null = null;
  private ground: (x: number, y: number) => number = () => 0;
  private path: LapPath | null = null;
  private ghostPath: LapPath | null = null;
  private ghostScale = 1;
  private vMax = 90;
  private cameraMode: LapCamera = "chase";
  private boomDir = new THREE.Vector3(0, 0, -1);
  private boomPitch = 0;
  private steerNow = 0;
  /** the car's attitude on its suspension and its rear flap, eased */
  private att = { pitch: 0, roll: 0, heave: 0, aero: 0 };
  /** the chase camera's lag (m further back when the car pulls away, closer under braking) */
  private lag = 0;
  /** how near the barriers stand to the track at every centre-line point (0 open, 1 a wall at the edge), for the sound */
  wallNear: Float32Array | null = null;
  /** per centre-line point: 1 under a tunnel's roof (Monaco) */
  tunnelAt: Float32Array | null = null;
  /** how far the camera has adapted to a tunnel's dark (0 out in the open) */
  private dark = 0;
  private hemi!: THREE.HemisphereLight;
  /** the whole circuit's shadows and what the paint mirrors: computers only */
  private far?: FarShadows;
  private near?: NearShadows;
  private around?: Surroundings;
  private mirror?: { rt: THREE.WebGLRenderTarget; cam: THREE.PerspectiveCamera; odd: boolean };
  private lightBase = { hemi: 0, env: 0 };
  /** a tunnel's lamps, where the circuit has one */
  private lamps: THREE.PointLight | null = null;
  /** the light inside a real road tunnel (CC0 HDRI, Poly Haven's Concrete Tunnel 02), swapped in under the roof */
  private tunnelEnv: THREE.Texture | null = null;
  /** how far a place is under the tunnel's roof (0 to 1): no rain falls there */
  private roofAt: ((p: THREE.Vector3) => number) | null = null;
  private outsideEnv: THREE.Texture | null = null;
  private lastD = 0;
  private lastT = -1;
  private clock = 0;
  private tvCams: THREE.Vector3[] = [];
  private tvAt = -1;
  private size = { w: 1, h: 1 };
  private stands: THREE.Vector3[] = [];
  /** what the sound follows: the car's speed and acceleration, the camera's distance, how near the crowd is */
  readonly telemetry = { v: 0, along: 0, vertical: 0, decel: 0, cameraDistance: 0, onboard: false, crowdNear: 0, wallNear: 0, racing: false };

  static async create(canvas: HTMLCanvasElement, trackId: string, condition: Condition, hour = 16.8, mine: Garage | null = null): Promise<LapScene> {
    const debug = new URLSearchParams(location.search).has("perf") || (window as Window & { __lap3dDebug?: boolean }).__lap3dDebug === true;
    const mark = (stage: string) => { if (debug) performance.mark(`lap3d:${stage}`); };
    const detail = carDetail();
    const [track, osm, photo, ground, skyline, treeAtlases, nearTrees, canopy, paint] = await Promise.all([loadTrack(trackId), loadScenery(trackId), loadSurfaces(), loadCircuitGround(trackId), loadTrackSkyline(trackId), loadTreeAtlases(trackId), detail === "full" ? loadNearTrees(trackId) : undefined, loadCanopy(trackId), loadPaint(trackId)]);
    const groundMap = await loadGroundMap(trackId, ground, detail === "lite");
    mark("assets-ready");
    // the Ardennes on a grey day: a dry lap under a real photographed overcast sky (?sky=clear in the dev pages to compare)
    const skyParam = new URLSearchParams(location.search).get("sky");
    const overcast = condition !== "wet" && hour < NIGHT_FROM && (skyParam ? skyParam === "overcast" : OVERCAST_CIRCUITS.has(trackId));
    const street = CATALOG.find((c) => c.id === trackId)?.style === "street";
    const scene = new LapScene(canvas, detail, condition === "wet", hour, overcast, street, SUN_TURN[trackId], HARBOURS.has(trackId));
    if (overcast) await scene.photoSky();
    mark("renderer-ready");
    // the car first: its model comes in and unpacks while the world is being built
    // on a wet day the car is on full wets (the blue band)
    const look = { ...DEFAULT_LOOK, ...(mine ? lookOf(mine) : {}) };
    const wets = { tyre: "wet", band: "#2f8be6" } as const;
    scene.car = buildCarF1(detail, condition === "wet" ? { ...look, tyreBand: wets.band, parts: { ...DEFAULT_PARTS, ...mine?.parts, ...wets } } : look);
    // by day the lacquer mirrors the sky and its colour runs deep, as on a real car
    if (!scene.night) scene.car.setGloss(scene.wet || scene.overcast ? 1.4 : detail === "full" ? 1.3 : 1, scene.wet || scene.overcast ? 0.1 : 0.42);
    scene.car.setMarks();
    scene.scene.add(scene.car.car);
    scene.disposables.push(scene.car);
    scene.car.ready.catch(() => {}); // (awaited below, where a failure is dealt with)
    const world = await buildCircuitWorld(track, ground, osm, photo, { wet: condition === "wet", street, detail, treeAtlases, nearTrees, canopy, paint, groundMap, city: CITY_CIRCUITS.has(trackId), night: scene.night, look: TRACK_LOOKS[trackId], sun: scene.night || overcast || condition === "wet" ? undefined : scene.sunDir });
    mark("world-ready");
    scene.scene.add(world.group);
    // this circuit's ground, kept: the corner view sets the shared one to its own corner when it opens
    scene.ground = currentGround();
    scene.disposables.push(world, photo);
    if (groundMap) scene.disposables.push(groundMap);
    scene.stands = world.stands;
    scene.barriers = world.barriers;
    {
      const cl = track.centerline;
      const half = track.widthMeters / 2;
      scene.road = { cl: cl as [number, number][], half };
      scene.wallNear = Float32Array.from(cl, ([x, y], i) => {
        const gap = Math.min(...world.barriers.map((line) => Math.hypot(line[i][0] - x, line[i][1] - y))) - half;
        return THREE.MathUtils.clamp(1 - (gap - 1.5) / 10, 0, 1);
      });
    }
    scene.tunnelAt = world.tunnel;
    if (world.tunnel.some((v) => v > 0)) {
      const covered = (track.centerline as [number, number][]).filter((_, i) => world.tunnel[i] > 0);
      scene.roofAt = (p) => THREE.MathUtils.clamp((14 - Math.min(...covered.map(([x, y]) => Math.hypot(x - p.x, y + p.z)))) / 6, 0, 1);
      scene.lamps = new THREE.PointLight("#fff0d8", 0, 45, 1.3);
      scene.scene.add(scene.lamps);
      try {
        const hdr = await new HDRLoader().loadAsync(tunnelHdrUrl);
        hdr.mapping = THREE.EquirectangularReflectionMapping;
        const pmrem = new THREE.PMREMGenerator(scene.renderer);
        // through a scene, as the sky's is made, so both come out the same size: another size rebuilt every shader at the
        // tunnel's mouth, 0.7 s of a frozen lap on a phone
        const walls = new THREE.Scene();
        walls.background = hdr;
        scene.tunnelEnv = pmrem.fromScene(walls).texture;
        pmrem.dispose();
        hdr.dispose();
        scene.disposables.push(scene.tunnelEnv);
      } catch {
        // the sky's light stays, dimmed
      }
    }
    scene.worldUpdate = world.update;
    if (detail === "full") {
      const { x, y, h } = world.line;
      scene.far = new FarShadows(x.map((v, i) => new THREE.Vector3(v, h[i], -y[i])), scene.sunDir, scene.night || condition === "wet" ? 0 : overcast ? 0.7 : 0.68);
      scene.around = new Surroundings();
      scene.scene.add(scene.far.light, scene.far.light.target);
      scene.disposables.push(scene.far, scene.around);
    }
    // (after the far one: the shader knows them by their order)
    scene.near = new NearShadows(scene.sun, scene.sunDir, detail === "full" ? 1024 : 512);
    scene.scene.add(scene.near.light, scene.near.light.target);
    scene.disposables.push(scene.near);
    if (trackId === "yas-marina") {
      const hotel = buildYasHotel(scene.ground, track.centerline as [number, number][], scene.night);
      scene.scene.add(hotel.group);
      scene.disposables.push(hotel);
      const before = scene.worldUpdate;
      scene.worldUpdate = (t, camera) => {
        before?.(t, camera);
        hotel.update(t);
      };
    }
    if (trackId === "las-vegas") {
      const sphere = buildVegasSphere(scene.ground, scene.night);
      const monorail = buildVegasMonorail(scene.ground, (x, y) => Math.min(...track.centerline.map(([a, b]) => Math.hypot(a - x, b - y))), scene.night);
      scene.scene.add(sphere.group, monorail.group);
      scene.disposables.push(sphere, monorail);
      const before = scene.worldUpdate;
      scene.worldUpdate = (t, camera) => {
        before?.(t, camera);
        sphere.update(t);
        monorail.update(t);
      };
    }
    if (scene.night) {
      const lights = buildFloodlights(track.centerline as [number, number][], track.lengthMeters, scene.ground, detail === "full");
      scene.scene.add(lights.group);
      scene.disposables.push(lights);
    }
    if (skyline) {
      const hills = buildSkyline(skyline, { wet: false, horizon: `#${scene.sky.horizon.getHexString()}`, sunDir: scene.sunDir, relief: true, night: scene.night });
      hills.group.scale.setScalar(2.6);
      scene.hills = hills.group;
      scene.scene.add(hills.group);
      scene.disposables.push(hills);
    }
    // TV cameras: every 220 m round the lap, 26 m out from the centre line, 9 m up (over the barriers and the
    // nearer stands), on whichever side has no building in the way
    // (and the hotel over Yas Marina, which the map's buildings leave out because it stands over the track)
    const blocks = [...(osm?.buildings ?? []).map((b) => b.p), ...(trackId === "yas-marina" ? [HOTEL_RING] : [])];
    scene.blocks = blocks.map((p) => {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      for (let i = 0; i < p.length; i += 2) {
        x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]);
        y0 = Math.min(y0, p[i + 1]); y1 = Math.max(y1, p[i + 1]);
      }
      return { p, box: [x0, y0, x1, y1] as const };
    });
    for (const t of world.trees) {
      const key = `${Math.floor(t.x / 16)},${Math.floor(t.z / 16)}`;
      const cell = scene.crowns.get(key);
      if (cell) cell.push(t);
      else scene.crowns.set(key, [t]);
    }
    const inBuilding = (x: number, y: number) =>
      blocks.some((p) => {
        let hit = false;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          if (p[i + 1] > y !== p[j + 1] > y && x < ((p[j] - p[i]) * (y - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) hit = !hit;
        }
        return hit;
      });
    const cl = track.centerline;
    const step = track.lengthMeters / cl.length;
    for (let k = 0; k < cl.length; k += Math.round(220 / step)) {
      const a = cl[(k - 2 + cl.length) % cl.length];
      const b = cl[(k + 2) % cl.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const d = Math.hypot(dx, dy) || 1;
      let side = (k / Math.round(220 / step)) % 2 ? 1 : -1;
      // a building on this side, or between it and the track: the other side
      const clear = (sd: number) => [8, 14, 20, 26].every((r) => !inBuilding(cl[k][0] + (-dy / d) * r * sd, cl[k][1] + (dx / d) * r * sd));
      if (!clear(side)) {
        if (!clear(-side)) continue;
        side = -side;
      }
      // 26 m from the track, or closer where that's in a tree or its leaves would hang in front of the lens
      const spot = (r: number): [number, number] => [cl[k][0] + (-dy / d) * r * side, cl[k][1] + (dx / d) * r * side];
      const [x, y] = spot([26, 21, 16, 12].find((r) => !scene.inTree(...spot(r), -Infinity, 3)) ?? 12);
      // nor by a grandstand, whose roof would fill the shot
      if (scene.stands.some((st) => Math.hypot(st.x - x, -st.z - y) < 55)) continue;
      scene.tvCams.push(new THREE.Vector3(x, scene.ground(x, y) + 9, -y));
    }
    await scene.car.ready;
    mark("car-ready");
    return scene;
  }

  /** the circuit's barrier lines (track metres), for stopping a car that runs off */
  barriers: [number, number][][] = [];
  /** a point of the player's car, in the world */
  carPoint(v: THREE.Vector3) {
    return this.car.car.localToWorld(v);
  }
  /** the circuit's own distance boards (Make the corner stands its own by the corner being driven) */
  hideBoards() {
    const b = this.scene.getObjectByName("distance-boards");
    if (b) b.visible = false;
  }
  /** something more in the scene: freed with it */
  add(o: THREE.Object3D) {
    this.scene.add(o);
  }

  private worldUpdate: ((t: number, camera: THREE.PerspectiveCamera) => void) | null = null;
  private dashAt = -1;
  private dashGear = 0;
  private lean = 0;
  private shutter = 0.16;
  private fast = 0;
  /** top speed in each gear (m/s), as the lap's sound has them */
  private readonly gears = ENGINE_SPECS[engineOf(loadGarage())].gears.map((k) => k / 3.6);
  /** Same one-based gear shown on the steering wheel. */
  get wheelGear() { return this.dashGear + 1; }
  /** Same 0–1 rev fraction used by the steering wheel's lights. */
  get wheelRevs() { return Math.min(1, Math.max(0, (this.telemetry.v / this.gears[this.dashGear]))); }
  private ers = 0.9;
  private readonly fx = new LapEffects();
  private haze: HeatHazeEffect | null = null;
  /** the braking zones so far this lap, and until when (ms into the lap) the inside front tyre is locked */
  private brakeZone = { on: false, n: 0, lockUntil: -1 };

  private rain: RainField | null = null;
  private blocks: { p: number[]; box: readonly [number, number, number, number] }[] = [];

  /** whether a trackside camera sees the car: no building or grandstand on the line between them */
  private tvTick = 0;
  private ray = new THREE.Raycaster();
  private rayList: THREE.Object3D[] | null = null;
  private rayListFor = -1;
  /**
   * nothing solid between a trackside camera and the car: walls, barriers, roofs. The big merged meshes (terrain,
   * buildings) are left out: ground() and the footprints in sightClear already cover them, and raycasting them costs
   * tens of milliseconds (meshes over 8000 triangles are skipped). See-through meshes (fences, glass) and instanced props don't count either.
   */
  private unblocked(c: THREE.Vector3, p: THREE.Vector3) {
    // rebuilt when scenery that loads later joins the scene
    if (!this.rayList || this.rayListFor !== this.scene.children.length) {
      this.rayListFor = this.scene.children.length;
      const car = new Set<THREE.Object3D>();
      this.car.car.traverse((o) => car.add(o));
      const list: THREE.Object3D[] = [];
      this.scene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || car.has(o) || (o as THREE.InstancedMesh).isInstancedMesh) return;
        const mat = Array.isArray(m.material) ? m.material[0] : m.material;
        if (!mat || mat.transparent || mat.alphaTest > 0) return;
        const g = m.geometry;
        if ((g.index ? g.index.count : g.attributes.position.count) / 3 > 8000) return;
        list.push(o);
      });
      this.rayList = list;
    }
    const to = p.clone().add(new THREE.Vector3(0, 0.6, 0));
    const d = c.distanceTo(to);
    this.ray.set(c, to.sub(c).normalize());
    this.ray.far = d - 3;
    return this.ray.intersectObjects(this.rayList, false).length === 0;
  }

  /** the trees' crowns by 16 m squares */
  private readonly crowns = new Map<string, { x: number; z: number; r: number; top: number }[]>();
  /** in a tree, or `near` metres from one, at (x, y), track metres, `h` up (at any height by default) */
  private inTree(x: number, y: number, h = -Infinity, near = 0) {
    const i = Math.floor(x / 16);
    const j = Math.floor(-y / 16);
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const t of this.crowns.get(`${a},${b}`) ?? []) if (h < t.top && Math.hypot(t.x - x, t.z + y) < t.r + near) return true;
    return false;
  }

  private sightClear(c: THREE.Vector3, p: THREE.Vector3) {
    // every 2 m along the line (a stand's footprint can be narrow), a stand's roof reaching a few metres past it
    const n = Math.max(8, Math.ceil(c.distanceTo(p) / 2));
    for (let k = 1; k < n - 2; k++) {
      const t = k / n;
      const x = c.x + (p.x - c.x) * t;
      const y = -(c.z + (p.z - c.z) * t);
      // the hillside in between (Monaco's cliffs, Spa's valley sides) hides the car as well as a building
      if (this.ground(x, y) > c.y + (p.y + 0.6 - c.y) * t - 0.5) return false;
      if (this.inTree(x, y, c.y + (p.y + 0.6 - c.y) * t)) return false;
      for (const { p: poly, box } of this.blocks) {
        if (x < box[0] - 4 || x > box[2] + 4 || y < box[1] - 4 || y > box[3] + 4) continue;
        let hit = false;
        for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
          if (poly[i + 1] > y !== poly[j + 1] > y && x < ((poly[j] - poly[i]) * (y - poly[i + 1])) / (poly[j + 1] - poly[i + 1]) + poly[i]) hit = !hit;
        }
        if (hit) return false;
        // within the reach of its roof or rake: near an edge counts too
        for (let i = 0, j = poly.length - 2; i < poly.length; j = i, i += 2) {
          const ex = poly[i] - poly[j];
          const ey = poly[i + 1] - poly[j + 1];
          const u = Math.max(0, Math.min(1, ((x - poly[j]) * ex + (y - poly[j + 1]) * ey) / (ex * ex + ey * ey || 1)));
          if (Math.hypot(x - poly[j] - ex * u, y - poly[j + 1] - ey * u) < 4) return false;
        }
      }
    }
    return true;
  }

  /** a night race: the sky dark, the track lit from above by floodlights (masts round the lap) */
  readonly night: boolean;

  /** The overcast sky photograph as the background and the light around the scene (CC0, Poly Haven). */
  private async photoSky() {
    try {
      const tex = await new THREE.TextureLoader().loadAsync(overcastSkyUrl);
      tex.mapping = THREE.EquirectangularReflectionMapping;
      tex.colorSpace = THREE.SRGBColorSpace;
      this.scene.background = tex;
      const pmrem = new THREE.PMREMGenerator(this.renderer);
      const env = pmrem.fromEquirectangular(tex).texture;
      pmrem.dispose();
      this.scene.environment = env;
      this.sky.group.visible = false;
      this.disposables.push(tex, env);
    } catch {
      // the drawn grey sky stays
    }
  }

  private constructor(canvas: HTMLCanvasElement, detail: "full" | "lite", private readonly wet = false, hour = 16.8, private readonly overcast = false, street = false, turn = 0, harbour = false) {
    addEventListener("pagehide", this.onHide);
    // the sun at this hour of a summer's day in the Ardennes: high at midday, low and golden in the evening, moving
    // round from the south-east to the west
    this.night = hour >= NIGHT_FROM;
    const sun = sunAt(hour);
    // at night the scene's one shadow-casting light is the floodlights: high overhead, cold white, a little off vertical
    this.sunElevation = this.night ? 72 : sun.elevation;
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - this.sunElevation), THREE.MathUtils.degToRad(this.night ? 160 : sun.azimuth + turn));
    this.sunTint = this.night ? new THREE.Color("#eef3ff") : sun.tint;
    // no canvas antialiasing: every frame goes through the post chain, whose SMAA does it (the canvas's own MSAA was
    // paid for at full resolution and thrown away)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    // asking each shader for its errors waits for the GPU: only while developing
    this.renderer.debug.checkShaderErrors = import.meta.env.DEV;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, detail === "full" ? 2 : 1.5));
    this.adapt.max = this.adapt.ratio = this.renderer.getPixelRatio();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = wet ? 0.98 : this.night ? 0.95 : overcast ? 0.98 : 0.88;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (this.night) {
      this.sky = buildNightSky(this.renderer, wet);
    } else this.sky = buildDaySky(this.renderer, this.sunDir, { overcast: wet || overcast, horizon: wet || overcast ? undefined : sun.horizon, street });
    // the scene itself never moves: told so, three.js works out only the places of what does, not of the whole circuit's
    // thousands of still parts each frame (a fifth of a slow computer's time)
    this.scene.matrixAutoUpdate = false;
    this.scene.add(this.sky.group);
    this.disposables.push(this.sky);
    // in the rain the air is thick with spray and drizzle: the far side of the circuit greys out; at night the dark
    // closes in sooner
    // in a town by the sea the haze starts at the end of the street, and takes the hard edge off the far blocks' windows
    // under an overcast sky the hills fade into a grey haze the colour of the cloud base at the horizon
    this.scene.fog = overcast ? new THREE.Fog("#a3a4a3", 90, 2300) : new THREE.Fog(this.sky.horizon, wet ? 60 : this.night ? 200 : street ? 90 : 260, wet ? 1500 : this.night ? 2600 : street ? 2400 : 5200);
    this.scene.environment = this.sky.environment;
    // a clear dry day: the sun does the work and the sky's fill stays low, so shadows are deep and white walls
    // keep their shade instead of burning out
    const clear = !this.night && !wet && !overcast;
    this.scene.environmentIntensity = this.night ? 0.6 : wet ? 0.5 : overcast ? 0.7 : street ? 0.42 : 0.28;
    this.hemi = this.night
      ? new THREE.HemisphereLight("#55627c", "#4a443c", wet ? 1.1 : 1.5)
      : wet || overcast
        ? new THREE.HemisphereLight("#c9cfd5", "#4a5046", overcast ? 1.15 : 2.1)
        : new THREE.HemisphereLight(new THREE.Color(sun.skyLight).lerp(new THREE.Color("#e6e0d4"), 0.8), // (between buildings the pale streets and fronts throw the light back into the shade)
          street ? "#8c867c" : "#5d6050", (street ? 1.45 : 0.55) * sun.fill);
    this.scene.add(this.hemi);
    this.lightBase = { hemi: this.hemi.intensity, env: this.scene.environmentIntensity };
    // under rain clouds the sun is weak and its shadows faint; the floodlights are as strong in the rain as in the dry
    // a grey day: the sun comes through a thin place in the clouds, warm and weak, with soft shadows
    this.sun = new THREE.DirectionalLight(this.night ? this.sunTint : wet ? "#e4e8ec" : overcast ? "#f4f0e6" : sun.tint, this.night ? 3.3 : wet ? 0.5 : overcast ? 2.8 : sun.intensity * (street ? 1.1 : 1.27));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(detail === "full" ? 4096 : 1536);
    // (phones have no far map to take over at the edge)
    const reach = detail === "full" ? 60 : 72;
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 800 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    // post: motion blur and the grade everywhere, the rest on computers
    const composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (detail === "full") {
      // the harbour mirrors its quays, its yachts and the town
      if (!wet && harbour) composer.addPass(new EffectPass(this.camera, new WetRoadEffect(this.camera)));
      // contact shadows: under the car and the barriers, in the corners of the buildings and the stands
      // (not in the rain, whose flat light has none; and what's see-through is ignored: minding it costs 4 ms a frame)
      if (!wet) {
        const ao = new N8AOPostPass(this.scene, this.camera);
        ao.setQualityMode("Low");
        Object.assign(ao.configuration, { aoRadius: 2.2, distanceFalloff: 1, intensity: 2.4, halfRes: true, transparencyAware: false });
        composer.addPass(ao);
        this.ao = ao;
      }
      // a grey day reads crisper, as on a broadcast camera: a shorter shutter
      if (wet) composer.addPass(new EffectPass(this.camera, new WetRoadEffect(this.camera)));
      // (shorter still in the rain, whose drops a long one breaks up into ladders)
      this.shutter = wet ? 0.14 : overcast ? 0.22 : 0.24;
      this.blur = new MotionBlurEffect(this.camera, { scatter: true });
      composer.addPass(new EffectPass(this.camera, this.blur));
      this.haze = new HeatHazeEffect();
      composer.addPass(new EffectPass(this.camera, this.haze));
    } else if (!wet) {
      // a phone draws fewer steps of it; without any, speed was only the lens opening and closing, a zoom
      this.shutter = 0.24;
      this.blur = new MotionBlurEffect(this.camera, { scatter: true, taps: 6 });
      composer.addPass(new EffectPass(this.camera, this.blur));
    }
    this.scene.add(this.fx.group);
    if (wet) {
      this.rain = new RainField(detail === "full" ? 9000 : 2000);
      this.scene.add(this.rain.mesh);
      this.disposables.push(this.rain);
    }
    this.disposables.push(this.fx);
    composer.addPass(new EffectPass(this.camera, new SMAAEffect({ preset: detail === "full" ? SMAAPreset.HIGH : SMAAPreset.LOW })));
    // a low sun in the lens flares (computers only; never in the rain)
    if (detail === "full" && !wet && !overcast && !this.night) {
      this.flare = new LensFlareEffect();
      this.air = new SunAirEffect();
      composer.addPass(new EffectPass(this.camera, this.air, this.flare));
    }
    composer.addPass(
      new EffectPass(
        this.camera,
        // the brightest things (the sun's glare, the lights, the sparks, a wet road's sheen) glow a little, as through
        // a real lens
        ...(detail === "full" ? [new BloomEffect({ luminanceThreshold: 4.5, luminanceSmoothing: 0.5, intensity: 0.45, mipmapBlur: true, radius: 0.55 })] : []),
        new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
        // a grey day keeps its colour: the greens of the woods and the paint stay strong under the flat light
        new HueSaturationEffect({ saturation: overcast ? -0.04 : clear ? -0.22 : -0.14 }),
        new BrightnessContrastEffect(clear ? { brightness: 0.015, contrast: street ? 0.07 : 0.1 } : { brightness: 0.02, contrast: overcast ? 0.06 : -0.04 }),
        new FilmEffect(clear ? 1 : this.night ? 0.7 : 0.45, detail === "full" ? 0.05 : 0),
        new VignetteEffect({ offset: 0.35, darkness: 0.35 }),
      ),
    );
    this.composer = composer;
  }

  /** The lap to show, and the ghost's (the pace target's lap, run at `ghostScale` of its time), or none. */
  setLap(sim: SimulationResult, ghost: SimulationResult | null, ghostScale = 1) {
    this.path = new LapPath(sim, this.ground);
    this.vMax = Math.max(...sim.samples.speed);
    this.ghostPath = ghost ? new LapPath(ghost, this.ground) : null;
    this.ghostScale = ghostScale;
    this.lastT = -1;
    this.dashAt = -1;
    this.dashGear = 0;
    this.blur?.reset();
    if (ghost) this.makeGhost();
    if (this.ghost) this.ghost.car.visible = !!ghost;
    this.setRivals([]);
    const smp = sim.samples;
    this.setLine({ x: smp.x, y: smp.y, s: smp.distance, v: smp.speed, length: this.path.length });
  }

  /** the line painted on the road, as the F1 games' dynamic racing line */
  private line: ReturnType<typeof buildRaceLine> | null = null;
  private lineOn = true;
  setLineVisible(on: boolean) {
    this.lineOn = on;
    if (this.line) this.line.mesh.visible = on;
  }
  setLine(points: LinePoints) {
    if (this.line) {
      this.scene.remove(this.line.mesh);
      this.line.dispose();
    }
    this.line = buildRaceLine(points, this.ground);
    this.line.mesh.visible = this.lineOn;
    this.scene.add(this.line.mesh);
  }

  private makeGhost() {
    if (this.ghost) return this.ghost;
    this.ghost = this.ghostCar({ paint: "#cfd4da", paint2: "#7d838b", accent: "#ffffff" }, 0.32);
    return this.ghost;
  }

  /** a see-through car: a ghost runs through others without a crash */
  private ghostCar(look: { paint: string; paint2: string; accent: string }, opacity: number) {
    const g = buildCarF1("lite", look);
    g.car.visible = false;
    this.scene.add(g.car);
    this.disposables.push(g);
    void g.ready.then(() => {
      g.car.traverse((o) => {
        o.castShadow = false; // see-through, and each one's shadow would be drawn again
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const mat of m ? (Array.isArray(m) ? m : [m]) : []) {
          mat.transparent = true;
          mat.opacity = opacity;
          mat.depthWrite = false;
        }
      });
    });
    return g;
  }

  /** more of the day's best laps as ghosts on the road with you (the leader is the main ghost), each in its own colours */
  private rivals: { car: ReturnType<typeof buildCarF1>; path: LapPath }[] = [];
  setRivals(sims: SimulationResult[]) {
    const looks = [
      { paint: "#d4001a", paint2: "#151515", accent: "#f2f2ee" },
      { paint: "#1b2552", paint2: "#d71920", accent: "#ffcc00" },
      { paint: "#00a19c", paint2: "#111214", accent: "#f2f2ee" },
      { paint: "#0a5cb8", paint2: "#ff86c0", accent: "#f2f2ee" },
      { paint: "#005a4f", paint2: "#cedc00", accent: "#f2f2ee" },
      { paint: "#ececec", paint2: "#e10600", accent: "#1a1a1a" },
      { paint: "#0b2a6e", paint2: "#00a3e0", accent: "#f2f2ee" },
      { paint: "#f5c518", paint2: "#141518", accent: "#f2f2ee" },
      { paint: "#a259ff", paint2: "#141518", accent: "#f2f2ee" },
    ];
    while (this.rivals.length < sims.length) this.rivals.push({ car: this.ghostCar(looks[this.rivals.length % looks.length], 0.55), path: null as unknown as LapPath });
    this.rivals.forEach((r, i) => {
      if (i < sims.length) r.path = new LapPath(sims[i], this.ground);
      else r.car.car.visible = false;
    });
    this.rivalCount = sims.length;
  }
  private rivalCount = 0;

  /**
   * Get the GPU ready before the lap: compile every shader (in parallel where the browser can), upload every texture
   * and draw one frame, while the player is still drawing their line. Otherwise the first frame of the lap does it
   * all at once and freezes the page for seconds on a phone. Safe to skip; the lap then just starts slower.
   */
  async warm(withGhost = true) {
    const debug = new URLSearchParams(location.search).has("perf") || (window as Window & { __lap3dDebug?: boolean }).__lap3dDebug === true;
    const mark = (stage: string) => { if (debug) performance.mark(`lap3d:${stage}`); };
    const ghost = withGhost ? this.makeGhost() : null;
    await Promise.all([this.car.ready, ghost?.ready]);
    mark("cars-ready");
    const wasGhost = ghost?.car.visible ?? false;
    // the lap, and with it the line on the road, comes later: a stand-in, kept hidden after, holds its shader ready
    const standIn = this.line ? null : buildRaceLine({ x: [0, 1, 2, 3, 4], y: [0, 0, 0, 0, 0], s: [0, 2, 4, 6, 8], v: [50, 50, 50, 50, 50] }, this.ground);
    if (standIn) {
      this.scene.add(standIn.mesh);
      this.disposables.push(standIn);
    }
    if (ghost) ghost.car.visible = true;
    // the scene is drawn into the composer's buffer, not the screen, and three.js builds other shader variants for that:
    // compile and pre-draw there, or the first composed frame rebuilds every material at once
    this.renderer.setRenderTarget(this.composer?.inputBuffer ?? null);
    // Doing it all in one task makes the setup map unresponsive; but a pause costs some 5 ms, and a scene has over a
    // thousand parts: only when a frame's worth of work is done.
    let since = performance.now();
    const breathe = async () => {
      if (performance.now() - since < 12) return;
      await yieldToPlayer();
      since = performance.now();
    };
    const split = (list: THREE.Object3D[]) => list.flatMap((o) => (o.type === "Group" && o.children.length ? o.children : [o])).filter((o) => o.visible && !(o as THREE.Light).isLight);
    // the parts that bring a new material, one by one; the rest with the whole scene below (a part with a lamp of its own
    // too: here it would count twice)
    const known = new Set<unknown>();
    for (const o of split(split(this.scene.children))) {
      let [lamp, fresh] = [false, false];
      o.traverse((c) => {
        lamp ||= !!(c as THREE.Light).isLight;
        for (const m of [(c as THREE.Mesh).material ?? []].flat()) if (!known.has(m)) (fresh = true), known.add(m);
      });
      if (fresh && !lamp) this.renderer.compile(o, this.camera, this.scene);
      await breathe();
    }
    await this.renderer.compileAsync(this.scene, this.camera);
    // the post-processing shaders too, or the first composed frame builds them all in one go (half a second on a laptop)
    for (const p of this.composer?.passes ?? []) {
      const { scene, camera } = p as unknown as { scene: THREE.Scene | null; camera: THREE.Camera | null };
      if (scene && camera && scene !== this.scene) await this.renderer.compileAsync(scene, camera);
    }
    mark("shaders-ready");
    const seen = new Set<THREE.Texture>();
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      for (const mat of m ? (Array.isArray(m) ? m : [m]) : [])
        // a shader material keeps its textures in its uniforms (the tree impostors' atlases: over half a second at once)
        for (const v of [...Object.values(mat), ...Object.values((mat as THREE.ShaderMaterial).uniforms ?? {}).map((u) => u.value)]) if (v instanceof THREE.Texture && !seen.has(v)) seen.add(v);
    });
    for (const tex of seen) {
      this.renderer.initTexture(tex);
      await breathe();
    }
    mark("textures-ready");
    // the first draw uploads every mesh and builds the shadow shaders, about a second in one task on a laptop: draw the
    // scene a part at a time instead, a task each, so a tap on the map gets through in between
    // (two levels into the groups: the world alone is most of it; hiding a light would rebuild every shader)
    const parts = split(split(this.scene.children));
    for (const o of parts) o.visible = false;
    this.far?.draw(this.renderer, this.scene, [], true);
    // out of sight of the start too, and every level of detail: what waits for its place in the lap is uploaded there,
    // mid-corner, and a phone dropped to half its frames
    const culled: THREE.Object3D[] = [];
    const hidden: THREE.Object3D[] = [];
    const lods: THREE.LOD[] = [];
    this.scene.traverse((o) => {
      if (o.frustumCulled) culled.push(o);
      if (!(o instanceof THREE.LOD) || !o.autoUpdate) return;
      lods.push(o);
      for (const l of o.levels) if (!l.object.visible) hidden.push(l.object);
    });
    for (const o of culled) o.frustumCulled = false;
    for (const o of lods) o.autoUpdate = false;
    for (const o of hidden) o.visible = true;
    // nothing moves meanwhile: placing the whole scene once is enough
    this.scene.updateMatrixWorld();
    this.scene.matrixWorldAutoUpdate = false;
    for (const o of parts) {
      o.visible = true;
      this.renderer.setRenderTarget(this.composer?.inputBuffer ?? null);
      this.renderer.render(this.scene, this.camera);
      // (each part on its own: what is ready isn't drawn again with every one that follows)
      o.visible = false;
      await breathe();
    }
    this.scene.matrixWorldAutoUpdate = true;
    for (const o of culled) o.frustumCulled = true;
    for (const o of lods) o.autoUpdate = true;
    for (const o of hidden) o.visible = false;
    for (const o of parts) o.visible = true;
    this.far?.draw(this.renderer, this.scene, this.allCars());
    warmShadows(this.renderer, this.scene, this.sun);
    this.near?.update(this.renderer, this.scene, this.car.car);
    await yieldToPlayer();
    this.around?.update(this.renderer, this.scene, this.car.car, true);
    await yieldToPlayer();
    // the mirrors with a picture in them, as from the cockpit
    const mode = this.cameraMode;
    this.cameraMode = "cockpit";
    this.updateMirror();
    this.renderer.setRenderTarget(this.composer?.inputBuffer ?? null);
    await this.renderer.compileAsync(this.car.car, this.camera, this.scene);
    this.cameraMode = mode;
    this.updateMirror();
    this.renderer.setRenderTarget(null);
    this.composer?.render(0.016);
    await this.gpuIdle();
    mark("first-render-done");
    if (standIn) standIn.mesh.visible = false;
    if (ghost) ghost.car.visible = wasGhost;
  }

  /** all of that work done on the GPU too, not only handed to it: a phone still at it drops the lap's first frames */
  private async gpuIdle() {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!done) return;
    gl.flush();
    // (3 s at most: a lost context never answers)
    for (const from = performance.now(); performance.now() - from < 3000 && gl.clientWaitSync(done, 0, 0) === gl.TIMEOUT_EXPIRED; ) await new Promise((r) => setTimeout(r, 8));
    gl.deleteSync(done);
  }

  /** the player's race number on the car (null: none) */
  /** Another car on the circuit, solid, put wherever it's told (track metres). It takes the light model: it is seen from outside. */
  async addCar(look: { paint: string; paint2: string; accent: string }): Promise<(x: number, y: number, heading: number, v: number) => void> {
    const g = buildCarF1("lite", look);
    this.disposables.push(g);
    await g.ready;
    this.scene.add(g.car);
    return (x, y, heading, v) => {
      const flat = new THREE.Vector3(Math.cos(heading), 0, -Math.sin(heading));
      this.poseCar(g, new THREE.Vector3(x, this.ground(x, y) + 0.03, -y), flat, 0, v, 0, true);
    };
  }

  setCarNumber(n: number | null) {
    this.car.setNumber(n);
  }

  setCamera(mode: LapCamera) {
    if (mode === this.cameraMode) return;
    this.cameraMode = mode;
    this.tvAt = -1;
    this.snap = true;
    this.dashAt = -1;
    this.blur?.reset();
  }

  /** a camera of its own, in place of the car's (The Speed Detective); null: back to the car's */
  shot: { eye: THREE.Vector3; at: THREE.Vector3; fov: number } | null = null;
  /** where a place is in the picture (0..1 across and down); null when it's behind the camera */
  onScreen(p: THREE.Vector3): [number, number] | null {
    const v = p.clone().project(this.camera);
    return v.z > 1 ? null : [(v.x + 1) / 2, (1 - v.y) / 2];
  }

  /** the next frame is a cut to another moment of the lap, not the car moving there */
  cut() {
    this.lastT = -1;
  }

  /** the camera's boom takes up its place at once (just switched to: with the lap paused it would never ease there) */
  private snap = false;

  /** the height of the bodywork on the car's centreline, z metres from its origin (its own frame), measured once */
  private noseTop: number | null = null;
  private bodyTop(z: number) {
    const m = this.car.car.matrixWorld;
    const from = new THREE.Vector3(0, 2, z).applyMatrix4(m);
    this.ray.set(from, new THREE.Vector3(0, 0, z).applyMatrix4(m).sub(from).normalize());
    this.ray.far = 2;
    this.ray.camera = this.camera; // the lights' glows are sprites, which ask for one
    const hit = this.ray.intersectObject(this.car.car, true)[0];
    return hit ? 2 - hit.distance : 0.6;
  }

  get cameraName(): LapCamera {
    return this.cameraMode;
  }

  private adapt = newPace();
  /** the contact shadows: the dearest of the finishing touches, left out where even the lowest usual resolution is too slow */
  private ao: N8AOPostPass | null = null;
  /** off for recordings, which draw their frames slowly one by one */
  adaptive = true;
  private adaptResolution() {
    if (!this.adaptive) return;
    const a = this.adapt;
    const now = performance.now();
    const ms = a.last ? Math.min(100, now - a.last) : 16.7;
    a.last = now;
    if (!pace(a, ms)) return;
    this.renderer.setPixelRatio(a.ratio);
    if (this.ao) this.ao.enabled = a.ratio >= 1;
    this.resize(this.size.w, this.size.h);
  }

  resize(w: number, h: number) {
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.composer?.setSize(w, h, false);
    this.fx.setResolution(w * this.renderer.getPixelRatio(), h * this.renderer.getPixelRatio());
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  private lightsNow: RearLights = "off";
  private lightsAt = -1;
  private patches = new WeakMap<object, [number, number][]>();
  /** each tyre's contact patch in the car's frame: metres ahead of its origin, metres to the right (sorted front first) */
  private patchesOf(car: ReturnType<typeof buildCarF1>): [number, number][] {
    let got = this.patches.get(car);
    if (!got) {
      const q = car.car.quaternion.clone();
      const pos = car.car.position.clone();
      car.car.quaternion.identity();
      car.car.position.set(0, 0, 0);
      car.car.updateMatrixWorld(true);
      const w = new THREE.Vector3();
      // the car's nose points down -z
      got = car.wheels.map((wh) => (wh.getWorldPosition(w), [-w.z, w.x] as [number, number])).sort((a, b) => b[0] - a[0]);
      car.car.quaternion.copy(q);
      car.car.position.copy(pos);
      car.car.updateMatrixWorld(true);
      this.patches.set(car, got);
    }
    return got;
  }

  /** Place a car on a path at d metres: on the road, nose along the line, pitched with the slope, into the bend. */
  private placeCar(car: ReturnType<typeof buildCarF1>, path: LapPath, d: number, v: number, dt = 0, jumped = true) {
    const ahead = path.point(d + 6);
    const behind = path.point(d - 6);
    const flat = new THREE.Vector3(ahead.x - behind.x, 0, ahead.z - behind.z).normalize();
    return this.poseCar(car, path.point(d), flat, path.curvature(d), v, dt, jumped);
  }

  /** The same, at a point on the road, facing `flat`, on a bend of curvature kappa. */
  private poseCar(car: ReturnType<typeof buildCarF1>, p: THREE.Vector3, flat: THREE.Vector3, kappa: number, v: number, dt: number, jumped: boolean) {
    car.car.position.copy(p);
    // the car stands on its four tyres: the road's height under each contact patch sets its height, its pitch and its
    // roll (from the line's one point the tyres sank a few centimetres into the road in the dips, under braking and
    // where the road falls away across)
    const right = new THREE.Vector3(-flat.z, 0, flat.x);
    const patches = this.patchesOf(car);
    let hf = 0, hr = 0, hl = 0, hrt = 0, nf = 0, nr = 0, nl = 0, nrt = 0, sum = 0;
    for (const [a, l] of patches) {
      const x = p.x + flat.x * a + right.x * l;
      const z = p.z + flat.z * a + right.z * l;
      // (on a bridge the ground is the road below)
      const g = this.ground(x, -z) + 0.03;
      const h = p.y - g > 1.2 ? p.y : g;
      sum += h;
      if (a > 0) (hf += h), nf++;
      else (hr += h), nr++;
      if (l < 0) (hl += h), nl++;
      else (hrt += h), nrt++;
    }
    const base = patches.length ? Math.abs(patches[0][0]) + Math.abs(patches[patches.length - 1][0]) : 3.4;
    const pitch = nf && nr ? Math.atan2(hf / nf - hr / nr, base) : 0;
    const roll = nl && nrt ? Math.atan2(hl / nl - hrt / nrt, Math.abs(patches[0][1]) * 2 || 1.6) : 0;
    if (patches.length) car.car.position.y = sum / patches.length;
    const dir = flat.clone().multiplyScalar(Math.cos(pitch)).setY(Math.sin(pitch));
    const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), dir, new THREE.Vector3(0, 1, 0)));
    want.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -roll));
    const slip = THREE.MathUtils.clamp((0.018 * v * v * kappa) / 9.81, -0.09, 0.09);
    want.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), slip));
    // eased over a few hundredths: the line's samples and the ground's grid turn the car in tiny steps, which the
    // smoothed chase camera showed as a tremble
    if (jumped) car.car.quaternion.copy(want);
    else car.car.quaternion.slerp(want, 1 - Math.pow(0.72, dt * 60));
    return { p, flat, pitch, kappa };
  }

  /**
   * Draw the lap at tMs (the game's race clock). It's a flying lap: before 0 (under the lights) the car is on the end of
   * the lap, coming up to the line at speed, and crosses it at 0.
   */
  frame(tMs: number) {
    if (!this.path) return;
    this.adaptResolution();
    const dtMs = this.lastT < 0 ? 16 : Math.max(0, tMs - this.lastT);
    const dt = Math.min(0.25, dtMs / 1000);
    const jumped = this.lastT < 0 || tMs < this.lastT || dtMs > 1500;
    this.lastT = tMs;
    this.clock += dt;
    const path = this.path;
    const d = tMs < 0 ? path.at(path.lapMs + tMs) - path.length : path.at(tMs);
    const v = path.speed(d);
    const { p, flat, pitch, kappa } = this.placeCar(this.car, path, d, v, dt, jumped);
    const ahead = path.speed(d + Math.max(1, v) * 0.25);
    const ds = Math.max(2, v * 0.12);
    const v1 = path.speed(d - ds);
    const v2 = path.speed(d + ds);
    const hA = path.point(d - 8).y;
    const hB = path.point(d + 8).y;
    this.lastD = d;
    // the ghost at the pace target's lap time
    if (this.ghost && this.ghostPath) {
      // on the grid the ghost would sit inside the car: it shows once the lap is under way
      const gt = tMs / this.ghostScale;
      const gd = this.ghostPath.at(gt);
      const gp = this.placeCar(this.ghost, this.ghostPath, gd, this.ghostPath.speed(gd), dt, jumped).p;
      // a ghost inside the car only washes it out: it shows once the two are a car's length apart
      // nor right in front of the lens (from the chase camera it filled the bottom of the frame as a blur)
      this.ghost.car.visible = tMs > 1500 && gp.distanceTo(p) > 6 && gp.distanceTo(this.camera.position) > 8;
    }
    for (let i = 0; i < this.rivalCount; i++) {
      const r = this.rivals[i];
      const rd = r.path.at(tMs);
      const rp = this.placeCar(r.car, r.path, rd, r.path.speed(rd), dt, jumped).p;
      r.car.car.visible = tMs > 1500 && rp.distanceTo(p) > 6 && rp.distanceTo(this.camera.position) > 8;
    }

    const ghostMs = this.ghostPath ? this.ghostPath.timeAt((d / path.length) * this.ghostPath.length) * this.ghostScale : null;
    this.draw({
      p, flat, pitch, kappa, v, dt, jumped,
      decel: (v - ahead) / 0.25,
      along: (v2 * v2 - v1 * v1) / (2 * 2 * ds),
      vertical: (((hA + hB - 2 * p.y) / 64) * v * v) / 9.81,
      // 2026 active aero: the flap opens on a straight at speed, and closes before the braking
      aero: tMs > 0 && Math.abs(kappa) < 1 / 700 && Math.abs(path.curvature(d + v * 0.6)) < 1 / 700 && v > 50 && path.speed(d + v * 0.8) >= v - 2,
      turn: path.curvature(d + 20),
      spot: d,
      tMs,
      wall: this.wallNear ? this.wallNear[Math.min(this.wallNear.length - 1, Math.max(0, Math.round(((d % path.length) + path.length) % path.length / path.length * this.wallNear.length)))] : 0,
      tunnel: this.tunnelAt ? this.tunnelAt[Math.min(this.tunnelAt.length - 1, Math.max(0, Math.round(((d % path.length) + path.length) % path.length / path.length * this.tunnelAt.length)))] : 0,
      racing: tMs > 0 && tMs < path.lapMs,
      lapMs: Math.max(0, Math.min(tMs, path.lapMs)),
      deltaMs: ghostMs != null && tMs > 500 ? path.timeAt(d) - ghostMs : null,
    });
  }

  private driving = false;
  private driveAlong = 0;
  private driveV = 0;
  /** Make the corner: put the car back at the start of a run (the next drive() is a cut, not a move). */
  resetDrive() {
    this.driving = false;
  }
  /**
   * Draw the car where a player is driving it (Make the corner), not on a simulated lap: its place and heading on the
   * circuit (track metres), the curvature it is turning on, its speed (m/s), and how hard the ground shakes it (m).
   */
  drive(pose: { x: number; y: number; heading: number; kappa: number }, v: number, throttle: boolean, dt: number, spot: number, shake = 0) {
    this.adaptResolution();
    const jumped = !this.driving;
    this.driving = true;
    this.clock += dt;
    const cos = Math.cos(pose.heading);
    const sin = Math.sin(pose.heading);
    const high = (m: number) => this.ground(pose.x + cos * m, pose.y + sin * m) + 0.03;
    const at = new THREE.Vector3(pose.x, high(0), -pose.y);
    const { p, flat, pitch } = this.poseCar(this.car, at, new THREE.Vector3(cos, 0, -sin), pose.kappa, v, dt, jumped);
    if (jumped) this.driveAlong = 0;
    else if (dt > 0) this.driveAlong += ((v - this.driveV) / dt - this.driveAlong) * Math.min(1, dt * 8);
    this.driveV = v;
    const along = this.driveAlong;
    this.draw({
      p, flat, pitch, kappa: pose.kappa, v, dt, jumped, along, shake,
      decel: Math.max(0, -along),
      vertical: (((high(-8) + high(8) - 2 * at.y) / 64) * v * v) / 9.81,
      aero: throttle && v > 50 && Math.abs(pose.kappa) < 1 / 700,
      turn: pose.kappa,
      spot,
      tMs: this.clock * 1000,
      wall: 0,
      racing: true,
      lapMs: 0,
      deltaMs: null,
      wide: true,
    });
  }

  /** One frame, from where the car is and what it feels (a lap's, or a player's). */
  private draw(f: {
    p: THREE.Vector3; flat: THREE.Vector3; pitch: number; kappa: number; v: number; dt: number; jumped: boolean;
    /** m/s²: braking, along the track; and the vertical load from the road's shape (g) */
    decel: number; along: number; vertical: number;
    aero: boolean;
    /** the bend the car is about to turn into, where on the lap it is (m), and the clock (ms) */
    turn: number; spot: number; tMs: number;
    wall: number; tunnel?: number; racing: boolean; lapMs: number; deltaMs: number | null;
    shake?: number;
    /** keep a wide view across on an upright phone, so the corner is seen coming */
    wide?: boolean;
  }) {
    const { p, flat, pitch, kappa, v, dt, jumped, decel, along, vertical, aero, tMs } = f;
    this.line?.update(f.spot, v);
    // the front wheels steer into the bend, eased; the wheels turn with the speed (shown below a strobing rate)
    const want = Math.atan(3.4 * kappa) * 1.15;
    this.steerNow += (want - this.steerNow) * (jumped ? 1 : 1 - Math.pow(0.8, dt * 60));
    this.car.setSteer(this.steerNow);
    const real = (v * dt) / 0.36;
    // shown turning forwards at a rate the eye can follow (at the real 40 turns a second a camera's frames catch the
    // sidewall's lettering standing still or rolling back), the lettering smeared round as it goes
    const shown = Math.min(real, 0.3);
    for (const w of this.car.wheels) w.rotation.x -= shown;
    this.car.setSpinBlur(shown * 1.2);
    // rear lights: harvesting under braking, super clipping near top speed
    const lights: RearLights = decel > 4 ? "harvest" : v > this.vMax * 0.96 ? "clip" : this.wet ? "on" : "off";
    // held at least half a second: on the edge of a threshold the lights flicked between modes every frame
    if (lights !== this.lightsNow && (jumped || this.clock - this.lightsAt > 0.5)) {
      this.lightsNow = lights;
      this.lightsAt = this.clock;
    }
    this.car.setRearLights(this.lightsNow);
    this.car.updateLights(this.clock);
    // the suspension, from the lap's accelerations: the nose dives under braking and lifts on the throttle, the body
    // leans out of a bend, and it squats with speed (downforce) and in compressions; an F1 car is stiff, so a degree
    // at most
    const lateralG = (v * v * kappa) / 9.81;
    const target = {
      pitch: THREE.MathUtils.clamp((-along / 9.81) * 0.0036, -0.006, 0.019),
      roll: THREE.MathUtils.clamp(lateralG * 0.0022, -0.011, 0.011),
      heave: THREE.MathUtils.clamp(-0.012 * (v / 90) ** 2 - 0.01 * vertical, -0.03, 0.01),
      // 2026 active aero: the flap opens on a straight at speed, and closes before the braking
      aero: aero ? 1 : 0,
    };
    const k = jumped ? 1 : 1 - Math.pow(0.85, dt * 60);
    this.att.pitch += (target.pitch - this.att.pitch) * k;
    this.att.roll += (target.roll - this.att.roll) * k;
    this.att.heave += (target.heave - this.att.heave) * k;
    this.att.aero += THREE.MathUtils.clamp(target.aero - this.att.aero, -dt * 4, dt * 3);
    this.car.setAttitude(this.att.pitch, this.att.roll, this.att.heave);
    this.car.setAero(this.att.aero);
    this.car.setDriverVisible(this.cameraMode !== "cockpit");
    // the camera
    const snap = jumped || this.snap;
    this.snap = false;
    // how fast it feels, for the cameras: it follows the speed over about a second, so a stab of the brakes is no zoom
    this.fast = snap ? rush(v) : this.fast + (rush(v) - this.fast) * (1 - Math.pow(0.975, dt * 60));
    const fast = this.fast;
    if (this.shot) {
      this.camera.position.copy(this.shot.eye);
      this.camera.lookAt(this.shot.at);
      this.camera.fov = this.shot.fov;
      this.camera.near = 0.3;
    } else if (this.cameraMode === "chase") {
      const k = snap ? 1 : 1 - Math.pow(1 - 0.22, dt * 60);
      if (snap) {
        this.boomDir.copy(flat);
        this.boomPitch = pitch;
      } else {
        this.boomDir.lerp(flat, k).normalize();
        this.boomPitch += (pitch - this.boomPitch) * k;
      }
      // low and close, as in the arcade racers, on a wide lens that hardly moves: opened and closed with every corner it
      // read as a zoom. The camera sinks towards the road as the speed builds, and the road and the barriers stream by
      // (no shake: the car read as trembling)
      // the camera lags the car: it drops back as the car pulls away and closes in under braking
      const lagTo = THREE.MathUtils.clamp((along / 9.81) * 0.3, -0.25, 0.25);
      this.lag = snap ? lagTo : this.lag + (lagTo - this.lag) * (1 - Math.pow(0.9, dt * 60));
      // (closer on a wide screen, where the car was a small thing in the middle)
      const boom = (this.camera.aspect > 1 ? 4.5 : 5) - 0.5 * fast + this.lag;
      const back = this.boomDir.clone().multiplyScalar(-boom * Math.cos(this.boomPitch)).setY(-boom * Math.sin(this.boomPitch));
      this.camera.position.copy(p).add(back).add(new THREE.Vector3(0, (this.line?.mesh.visible ? 1.9 : 1.6) - 0.45 * fast, 0)); // over the rear wing: the engine cover and the sidepods show (higher still to see the line over the car)
      this.camera.lookAt(p.clone().addScaledVector(this.boomDir, 9).add(new THREE.Vector3(0, (this.camera.aspect > 1 ? -0.15 : 0.15) + 9 * Math.sin(this.boomPitch), 0)));
      this.camera.fov = 72 + 7 * fast;
      this.camera.near = 0.3;
    } else if (this.cameraMode === "tcam") {
      // the T-cam over the airbox, as on the broadcasts: the helmet just below and ahead, the track beyond
      const eye = this.car.cameras.tcam ?? [-0.09, 1.06, 0.16];
      this.car.car.updateMatrixWorld();
      this.camera.position.set(0, eye[1] + 0.02, eye[2]).applyMatrix4(this.car.car.matrixWorld);
      this.camera.lookAt(new THREE.Vector3(0, eye[1] - 0.55, eye[2] - 10).applyMatrix4(this.car.car.matrixWorld));
      this.camera.fov = 71 + 6 * fast;
      this.camera.near = 0.08;
    } else if (this.cameraMode === "cockpit") {
      const eye = this.car.cameras.cockpit ?? [0, 0.74, -0.2];
      this.car.car.updateMatrixWorld();
      this.camera.position.set(eye[0], eye[1], eye[2]).applyMatrix4(this.car.car.matrixWorld);
      const look = new THREE.Vector3(eye[0], eye[1] - 0.15, eye[2] - 10).applyMatrix4(this.car.car.matrixWorld);
      this.camera.lookAt(look);
      this.camera.fov = 75 + 5 * fast;
      this.camera.near = 0.05;
    } else if (this.cameraMode === "nose" || this.cameraMode === "low" || this.cameraMode === "rear") {
      this.car.car.updateMatrixWorld();
      // the front axle (m ahead) and the front tyre's middle (m to the side): every car has its own
      const [axle, track] = this.patchesOf(this.car)[0] ?? [1.7, 0.8];
      const hoop = this.car.cameras.tcam ?? [0, 1.06, 0.16];
      let eye: [number, number, number];
      let at: [number, number, number];
      if (this.cameraMode === "nose") {
        // on the nose between the front wheels, the wing just below
        eye = [0, (this.noseTop ??= this.bodyTop(-axle)) + 0.14, -axle];
        at = [0, eye[1] - 0.9, -axle - 10];
      } else if (this.cameraMode === "low") {
        // off the sidepod, a hand above the road, the front tyre working in the corner of the picture
        eye = [-Math.abs(track) - 0.42, 0.42, -axle + 1.55];
        at = [-Math.abs(track) + 0.5, 0.3, -axle - 10];
      } else {
        // on the roll hoop, looking back over the engine cover and the rear wing
        eye = [0, hoop[1] + 0.16, hoop[2] + 0.1];
        at = [0, hoop[1] - 1.1, hoop[2] + 10];
      }
      this.camera.position.set(...eye).applyMatrix4(this.car.car.matrixWorld);
      this.camera.lookAt(new THREE.Vector3(...at).applyMatrix4(this.car.car.matrixWorld));
      this.camera.fov = 70 + 6 * fast;
      this.camera.near = 0.05;
    } else if (this.cameraMode === "aerial" && !((f.tunnel ?? 0) > 0)) {
      // the helicopter, high behind the car, swinging round slowly after it (in the tunnel: the wall's camera, below)
      this.boomDir.lerp(flat, snap ? 1 : 1 - Math.pow(0.96, dt * 60)).normalize();
      this.camera.position.copy(p).addScaledVector(this.boomDir, -30).setY(p.y + 23);
      this.camera.lookAt(p.clone().addScaledVector(this.boomDir, 10));
      this.camera.fov = 40;
      this.camera.near = 1;
    } else {
      // the nearest trackside camera ahead of the car, held until the car is past it
      let best = this.tvAt;
      // the real scene (walls, cliffs, roofs) is checked once a second (a few ms; more on phones); the footprints every frame
      const recheck = ++this.tvTick % 30 === 0;
      if (best < 0 || this.tvCams[best].distanceTo(p) > 170 || !this.sightClear(this.tvCams[best], p) || (recheck && !this.unblocked(this.tvCams[best], p))) {
        // a camera that lost the car is dropped even when no other one sees it (the helicopter shot below takes over)
        best = -1;
        const near = this.tvCams
          .map((c, i) => ({ c, i, dd: c.distanceTo(p) }))
          .filter(({ c, dd }) => dd < 220 && c.clone().sub(p).setY(0).normalize().dot(flat) > -0.2 && this.sightClear(c, p))
          .sort((a, b) => a.dd - b.dd);
        best = near.slice(0, 2).find(({ c }) => this.unblocked(c, p))?.i ?? -1;
        if (best !== this.tvAt) this.blur?.reset();
        this.tvAt = best;
      }
      // no trackside camera sees the car here: a helicopter shot from behind and above instead of a blind one; in a
      // tunnel, the broadcast's camera on its wall, ahead and up by the ceiling
      const side = new THREE.Vector3(-flat.z, 0, flat.x);
      const c = (f.tunnel ?? 0) > 0 ? p.clone().addScaledVector(flat, 16).addScaledVector(side, 3.5).setY(p.y + 4.6) : best >= 0 ? this.tvCams[best] : p.clone().addScaledVector(flat, -16).setY(p.y + 9);
      this.camera.position.copy(c);
      this.camera.lookAt(p.clone().add(new THREE.Vector3(0, 0.6, 0)));
      // a long lens, framing the car about the same size whatever the distance
      this.camera.fov = THREE.MathUtils.clamp((2 * Math.atan(9 / Math.max(10, c.distanceTo(p))) * 180) / Math.PI, 6, 40);
      this.camera.near = 0.5;
    }
    // the camera alone (never the car) buzzes a little: above 250 km/h, as an onboard camera does on its mount, and in
    // the compressions; a few hundredths of a degree, never a shake
    if (!this.shot && this.cameraMode !== "tv" && this.cameraMode !== "aerial") {
      // the camera leans into a bend with the g, and rolls slowly on a fast straight, about the middle of the picture:
      // the horizon moves and the car doesn't
      const lean = THREE.MathUtils.clamp(lateralG * 0.0075, -0.03, 0.03) + 0.0035 * rush(v) * (Math.sin(this.clock * 1.9) + 0.6 * Math.sin(this.clock * 3.1 + 1));
      this.lean = snap ? lean : this.lean + (lean - this.lean) * (1 - Math.pow(0.93, dt * 60));
      this.camera.rotateZ(this.lean);
      const buzz = THREE.MathUtils.clamp((v * 3.6 - 230) / 80, 0, 1) + THREE.MathUtils.clamp(Math.abs(vertical) - 0.3, 0, 1.5);
      const amp = (this.cameraMode === "chase" ? 0.0008 : 0.0012) * buzz;
      if (amp > 0) {
        const c = this.clock;
        this.camera.rotateX(amp * (Math.sin(c * 97) * 0.6 + Math.sin(c * 151 + 1.3) * 0.4));
        this.camera.rotateZ(amp * 0.7 * (Math.sin(c * 113 + 0.4) * 0.6 + Math.sin(c * 173 + 2.1) * 0.4));
      }
    }
    if (f.shake) {
      const c = this.clock;
      this.camera.position.x += f.shake * (Math.sin(c * 71) + 0.6 * Math.sin(c * 113 + 1.7));
      this.camera.position.y += f.shake * (Math.sin(c * 89 + 0.4) + 0.7 * Math.sin(c * 131 + 2.3));
    }
    // over a crest the camera behind could end up in the hillside
    if (f.wide && !this.shot && this.cameraMode === "chase") this.camera.position.y = Math.max(this.camera.position.y, this.ground(this.camera.position.x, -this.camera.position.z) + 0.9);
    // in a tunnel the sky's light is shut out: the inside reads dim under its lamps against the sunlit exit, as on the
    // broadcast onboards
    const darkTo = f.tunnel ?? 0;
    this.dark = jumped ? darkTo : this.dark + (darkTo - this.dark) * (1 - Math.pow(0.9, dt * 60));
    this.hemi.intensity = this.lightBase.hemi * (1 - 0.7 * this.dark);
    if (this.lamps) {
      // the pool of the lamps round the car (one light, carried along under the ceiling, instead of a hundred). Above
      // and behind the car, not ahead of it: from there the carbon mirrored it into the camera behind like a headlight
      // (on a wet road it would mirror too: there the tunnel's own light does more of the work)
      this.lamps.intensity = (this.wet ? 9 : 140) * this.dark;
      this.lamps.position.copy(p).addScaledVector(flat, -6).setY(p.y + 4.5);
    }
    const inside = !!this.tunnelEnv && this.dark > 0.5;
    if (this.tunnelEnv) {
      if (!inside && this.scene.environment === this.tunnelEnv) this.scene.environment = this.outsideEnv;
      if (!inside) this.outsideEnv = this.scene.environment as THREE.Texture | null;
      else this.scene.environment = this.tunnelEnv;
    }
    // the sky's light fades out to the mouth, then the tunnel's own takes over
    this.scene.environmentIntensity = inside ? THREE.MathUtils.lerp(0.2 * this.lightBase.env, this.wet ? 1.5 : 0.9, (this.dark - 0.5) * 2) : this.lightBase.env * (1 - 0.8 * Math.min(1, this.dark * (this.tunnelEnv ? 2 : 1)));
    if (f.wide && !this.shot) this.camera.fov = Math.max(this.camera.fov, Math.min(82 + 6 * fast, (Math.atan(Math.tan((74 * Math.PI) / 360) / this.camera.aspect) * 360) / Math.PI));
    this.camera.updateProjectionMatrix();
    if (jumped) this.blur?.reset();

    // what the sound needs
    let nearest = Infinity;
    for (const st of this.stands) nearest = Math.min(nearest, st.distanceTo(p));
    Object.assign(this.telemetry, {
      v,
      along,
      vertical,
      decel,
      cameraDistance: this.camera.position.distanceTo(p),
      onboard: ONBOARD.includes(this.cameraMode),
      crowdNear: Math.max(0, 1 - nearest / 160),
      wallNear: f.wall,
      racing: f.racing,
    });

    this.sky.update(this.camera, this.clock);
    this.rain?.update(this.camera, this.clock, this.size.w * this.renderer.getPixelRatio(), this.size.h * this.renderer.getPixelRatio(), this.roofAt?.(this.camera.position) ?? 0);
    this.worldUpdate?.(this.clock, this.camera);
    if (this.hills) this.hills.position.set(this.camera.position.x, this.hills.position.y, this.camera.position.z);
    this.blur?.setCar(this.car.car);
    // the shutter opens with the speed: sharp in a hairpin, streaking at the edges from 200 km/h on
    if (this.blur) this.blur.shutter = this.shutter * (0.45 + 1.25 * rush(v));
    // sparks from the floor in compressions, a lock-up's smoke in some of the hardest stops, the exhaust's shimmer
    if (jumped) {
      this.fx.reset();
      this.brakeZone = { on: false, n: 0, lockUntil: -1 };
    }
    const hard = decel > 40;
    if (hard && !this.brakeZone.on) {
      this.brakeZone.n++;
      // two stops in five, the same ones every time the lap plays (picked by where on the lap the stop is)
      const h = Math.sin(Math.round(f.spot / 40) * 12.9898 + 4.1) * 43758.5453;
      if (h - Math.floor(h) < 0.4) this.brakeZone.lockUntil = tMs + 520;
    }
    this.brakeZone.on = decel > 25 && (hard || this.brakeZone.on);
    this.car.car.updateMatrixWorld();
    this.fx.update(dt, this.car.car, this.car.wheels, p.y, {
      v,
      // on a wet track the cars run higher and the water cools the blocks: hardly any sparks
      vertical: this.wet ? vertical * 0.6 : vertical,
      decel,
      velocity: flat.clone().multiplyScalar(v),
      turn: f.turn,
      dust: this.wet ? 0 : this.dirt(p, f.spot),
      lockup: !this.wet && tMs > 0 && tMs < this.brakeZone.lockUntil,
      wet: this.wet,
    });
    this.haze?.place(this.car.car, this.camera, this.cameraMode === "cockpit" ? 0 : v < 1 ? 1 : 0.5, this.clock);
    // Calculate the gear every frame, so the steering wheel and race HUD change with the engine's shift.
    // The other steering-wheel readouts still refresh only a dozen times a second while in view.
    this.ers = THREE.MathUtils.clamp(this.ers + dt * (decel > 4 ? 0.09 : v > 60 && along > -1 ? -0.022 : 0), 0, 1);
    if (jumped) this.ers = 0.9;
    const revs = (g: number) => v / this.gears[g];
    const previousGear = this.dashGear;
    if (jumped) this.dashGear = Math.max(0, this.gears.findIndex((t) => v < t * 0.97));
    if (revs(this.dashGear) > 0.968 && this.dashGear < this.gears.length - 1) this.dashGear++;
    else if (revs(this.dashGear) < 0.704 && this.dashGear > 0) this.dashGear--;
    if ((this.cameraMode === "cockpit" || this.cameraMode === "tcam") && (jumped || this.dashGear !== previousGear || this.clock - this.dashAt > 0.08)) {
      this.dashAt = this.clock;
      this.car.setDash({
        gear: this.wheelGear,
        kmh: v * 3.6,
        rpm: this.wheelRevs,
        lapMs: f.lapMs,
        deltaMs: f.deltaMs,
        ers: this.ers,
      });
    }
    this.far?.draw(this.renderer, this.scene, this.allCars());
    this.near?.update(this.renderer, this.scene, this.car.car);
    if (this.around) {
      // (a computer that falls behind mirrors less often: it was over a quarter of its frame)
      this.around.update(this.renderer, this.scene, this.car.car, jumped, this.adapt.ema > 21 ? 6 : 2);
      this.car.setSurroundings(this.around.texture);
    }
    this.updateMirror();
    this.flare?.place(this.camera, this.sunDir, this.sunTint, THREE.MathUtils.clamp(1.25 - this.sunElevation / 40, 0.35, 1));
    if (this.air && this.far) this.air.place(this.camera, this.far.light.shadow, this.sunDir, this.sunTint, (1 - this.dark) * THREE.MathUtils.clamp(1.35 - this.sunElevation / 50, 0.25, 1.1));
    this.composer?.render(dt);
  }

  /** how dirty the road is under the car: clean on the line, dusty from the last metre before the edge outwards */
  private dirt(p: THREE.Vector3, spot: number) {
    if (!this.road || !this.path) return 0;
    const { cl, half } = this.road;
    const at = Math.round((spot / this.path.length) * cl.length);
    let away = Infinity;
    for (let k = at - 25; k <= at + 25; k++) {
      const [x, y] = cl[((k % cl.length) + cl.length) % cl.length];
      away = Math.min(away, Math.hypot(x - p.x, y + p.z));
    }
    // (the outer wheels run 0.9 m from the car's middle)
    return 0.05 + 0.95 * THREE.MathUtils.smoothstep(away + 0.9, half - 1.1, half + 0.5);
  }

  private allCars() {
    return [this.car.car, ...(this.ghost ? [this.ghost.car] : []), ...this.rivals.map((r) => r.car.car)];
  }

  /** what's behind, for the mirrors: the road seen from the rear wing, every other frame, onboard and on computers only */
  private updateMirror() {
    const on = carDetail() === "full" && (this.cameraMode === "cockpit" || this.cameraMode === "tcam");
    if (!on) return this.car.setMirror(null);
    const first = !this.mirror;
    const m = (this.mirror ??= { rt: new THREE.WebGLRenderTarget(1024, 176, { type: THREE.HalfFloatType }), cam: new THREE.PerspectiveCamera(15, 1024 / 176, 0.2, 1500), odd: false });
    if (first) this.disposables.push(m.rt);
    this.car.setMirror(m.rt.texture);
    m.odd = !m.odd;
    if (!m.odd) return;
    const at = this.car.car.matrixWorld;
    m.cam.position.set(0, 1, 2.9).applyMatrix4(at);
    m.cam.lookAt(new THREE.Vector3(0, 0.6, 13).applyMatrix4(at));
    // the shadows of the frame before do
    const { shadowMap } = this.renderer;
    shadowMap.autoUpdate = first;
    this.renderer.setRenderTarget(m.rt);
    this.renderer.clear(); // the composer turns autoClear off
    this.renderer.render(this.scene, m.cam);
    this.renderer.setRenderTarget(null);
    shadowMap.autoUpdate = true;
  }

  /** where the car is along the line (m), for anything that follows it */
  get distance() {
    return this.lastD;
  }

  // leaving the page (a reload, a link): the GPU memory goes now, not whenever the browser gets to it. On a phone a few
  // Monza reloads in one tab otherwise crash it. Back from the page cache the scene is gone, so the page reloads.
  private readonly onHide = () => {
    this.dispose();
    this.renderer.forceContextLoss();
    addEventListener("pageshow", (e) => e.persisted && location.reload(), { once: true });
  };

  dispose() {
    removeEventListener("pagehide", this.onHide);
    this.line?.dispose();
    this.composer?.dispose();
    for (const d of this.disposables) d.dispose();
    // everything still on the GPU: the meshes no disposable owns (a retry builds a new scene on the same canvas, and on
    // a phone the leftovers of four Monza laps are enough to crash the tab). A shared texture disposed here is only
    // uploaded again if a later scene uses it.
    const textures = new Set<THREE.Texture>();
    const free = (m: THREE.Material) => {
      for (const v of Object.values(m)) if (v instanceof THREE.Texture) textures.add(v);
      for (const u of Object.values((m as THREE.ShaderMaterial).uniforms ?? {})) if (u?.value instanceof THREE.Texture) textures.add(u.value);
      m.dispose();
    };
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      if (Array.isArray(m.material)) m.material.forEach(free);
      else if (m.material) free(m.material);
    });
    for (const t of [this.scene.background, this.scene.environment]) if (t instanceof THREE.Texture) textures.add(t);
    for (const t of textures) t.dispose();
    this.renderer.renderLists.dispose();
    this.renderer.dispose();
  }
}

/**
 * How far round (degrees) from its usual bearing the sun stands at a circuit, so that the trees and the stands beside it
 * throw their shadows over the road and not along or away from it: measured for eight bearings over a whole lap. Monza's
 * road is a quarter in shade instead of a tenth. The circuits left out are open (or, Monaco, in shade all round anyway).
 */
const SUN_TURN: Record<string, number> = { spa: 315, monza: 270, barcelona: 270, austin: 135, imola: 45, hungaroring: 135, "red-bull-ring": 225, interlagos: 135 };

/**
 * The hour of the day's session, the same for everyone: early morning, two in the late afternoon or the golden evening,
 * never the middle of the day, whose short shadows miss the road. A night race is always at night (past NIGHT_FROM).
 */
export function sessionHour(trackId: string) {
  return NIGHT_CIRCUITS.has(trackId) ? 20 : [8, 17.6, 18, 18.6][Math.floor(Date.now() / 86400000) % 4];
}

/**
 * The sun at an hour (local, 0-24) of a summer's day at about 50 degrees north: its height and bearing, its colour
 * (white at midday, golden low down), how strong it is, the sky's light and the haze at the horizon.
 */
/** From this hour the 3D lap is a night race (Lap3D picks it for the circuits that race under lights). */
export const NIGHT_FROM = 19.5;

export function sunAt(hour: number) {
  const k = THREE.MathUtils.clamp((hour - 5.5) / 15, 0, 1);
  const elevation = Math.max(5, 60 * Math.sin(Math.PI * k));
  // the scene's south-west is the old fixed sun's bearing; round from there by 15 degrees an hour
  const azimuth = 215 - (hour - 14) * 15;
  const low = THREE.MathUtils.clamp(1 - (elevation - 8) / 30, 0, 1);
  const tint = new THREE.Color("#fff1dc").lerp(new THREE.Color("#ffb066"), low * 0.85);
  return {
    elevation,
    azimuth,
    tint,
    intensity: 3.2 - 1.0 * low,
    fill: 1 - 0.25 * low,
    skyLight: `#${new THREE.Color("#dce9f7").lerp(new THREE.Color("#e7d9c8"), low * 0.6).getHexString()}`,
    horizon: `#${new THREE.Color("#c3d0dc").lerp(new THREE.Color("#e3c9ac"), low * 0.8).getHexString()}`,
  };
}
