import { yieldToPlayer } from "./quiet";
import * as THREE from "three";
import { BloomEffect, BrightnessContrastEffect, EffectComposer, EffectPass, HueSaturationEffect, RenderPass, SMAAEffect, SMAAPreset, ToneMappingEffect, ToneMappingMode, VignetteEffect } from "postprocessing";
import type { Condition, SimulationResult } from "@apex/engine";
import { CATALOG, loadScenery, loadTrack } from "../game/catalog";
import type { CarModel, CarParts } from "./garage";
import { DEFAULT_LOOK, type RearLights, buildCarF1, carDetail } from "./carF1";
import { CITY_CIRCUITS, TRACK_LOOKS, buildCircuitWorld, loadCircuitGround } from "./circuitWorld";
import { buildFloodlights } from "./floodlights";
import { HOTEL_RING, buildYasHotel } from "./yasHotel";
import { HeatHazeEffect, LapEffects, LensFlareEffect, RainField } from "./lapEffects";
import { buildDaySky, buildNightSky } from "./daySky";
import overcastSkyUrl from "./assets/overcast-soil-puresky-polyhaven.jpg?url";
/** circuits whose dry days are grey, as they usually are */
const OVERCAST_CIRCUITS = new Set(["spa"]);
import { currentGround } from "./geometry";
import { MotionBlurEffect } from "./motionBlur";
import { buildSkyline, loadTrackSkyline } from "./skyline";
import { loadSurfaces } from "./textures";
import { loadTreeAtlases } from "./treeImpostors";

/** top speed in each gear (m/s): eight gears, as the lap's sound has them */
const GEAR_TOP = [100, 135, 168, 200, 232, 265, 300, 345].map((k) => k / 3.6);

/**
 * The Daily Quali lap in 3D: the whole circuit (circuitWorld), a day sky, the player's car driving the lap the game
 * simulated (where the line runs, at the physics' speed, steering, the nose into the bends, the 2026 rear lights) and a
 * ghost car at the pace target. The game's own clock drives it (frame(tMs)), so the timing tower, the sectors and the
 * 3D view always agree. Cameras: chase (behind, on a boom that rides with the car), cockpit, and TV (trackside cameras
 * on long lenses that cut from one to the next as the car passes).
 */
export type LapCamera = "chase" | "tcam" | "cockpit" | "tv";

/** One simulated lap, laid on the 3D road: lookups by distance and by time. */
class LapPath {
  readonly n: number;
  readonly length: number;
  readonly lapMs: number;
  private readonly h: Float64Array;
  constructor(readonly sim: SimulationResult, ground: (x: number, y: number) => number) {
    const s = sim.samples;
    this.n = s.x.length;
    this.h = Float64Array.from(s.x, (x, i) => ground(x, s.y[i]) + 0.03);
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
  private lastD = 0;
  private lastT = -1;
  private clock = 0;
  private tvCams: THREE.Vector3[] = [];
  private tvAt = -1;
  private size = { w: 1, h: 1 };
  private stands: THREE.Vector3[] = [];
  /** what the sound follows: the car's speed and acceleration, the camera's distance, how near the crowd is */
  readonly telemetry = { v: 0, along: 0, vertical: 0, decel: 0, cameraDistance: 0, onboard: false, crowdNear: 0, wallNear: 0, racing: false };

  static async create(canvas: HTMLCanvasElement, trackId: string, condition: Condition, hour = 16.8, look: { paint: string; paint2: string; paint3?: string; parts?: CarParts; model?: CarModel } | null = null): Promise<LapScene> {
    const debug = new URLSearchParams(location.search).has("perf") || (window as Window & { __lap3dDebug?: boolean }).__lap3dDebug === true;
    const mark = (stage: string) => { if (debug) performance.mark(`lap3d:${stage}`); };
    const detail = carDetail();
    const [track, osm, photo, ground, skyline, treeAtlases] = await Promise.all([loadTrack(trackId), loadScenery(trackId), loadSurfaces(), loadCircuitGround(trackId), loadTrackSkyline(trackId), loadTreeAtlases(trackId)]);
    mark("assets-ready");
    // the Ardennes on a grey day: a dry lap under a real photographed overcast sky (?sky=clear in the dev pages to compare)
    const skyParam = new URLSearchParams(location.search).get("sky");
    const overcast = condition !== "wet" && hour < NIGHT_FROM && (skyParam ? skyParam === "overcast" : OVERCAST_CIRCUITS.has(trackId));
    const scene = new LapScene(canvas, detail, condition === "wet", hour, overcast);
    if (overcast) await scene.photoSky();
    mark("renderer-ready");
    const street = CATALOG.find((c) => c.id === trackId)?.style === "street";
    const world = await buildCircuitWorld(track, ground, osm, photo, { wet: condition === "wet", street, detail, treeAtlases, city: CITY_CIRCUITS.has(trackId), night: scene.night, look: TRACK_LOOKS[trackId] });
    mark("world-ready");
    scene.scene.add(world.group);
    // this circuit's ground, kept: the corner view sets the shared one to its own corner when it opens
    scene.ground = currentGround();
    scene.disposables.push(world, photo);
    scene.stands = world.stands;
    scene.barriers = world.barriers;
    {
      const cl = track.centerline;
      const half = track.widthMeters / 2;
      scene.wallNear = Float32Array.from(cl, ([x, y], i) => {
        const gap = Math.min(...world.barriers.map((line) => Math.hypot(line[i][0] - x, line[i][1] - y))) - half;
        return THREE.MathUtils.clamp(1 - (gap - 1.5) / 10, 0, 1);
      });
    }
    scene.worldUpdate = world.update;
    if (trackId === "yas-marina") {
      const hotel = buildYasHotel(scene.ground, track.centerline as [number, number][], scene.night);
      scene.scene.add(hotel.group);
      scene.disposables.push(hotel);
      const before = scene.worldUpdate;
      scene.worldUpdate = (t: number) => {
        before?.(t);
        hotel.update(t);
      };
    }
    if (scene.night) {
      const lights = buildFloodlights(track.centerline as [number, number][], track.lengthMeters, scene.ground);
      scene.scene.add(lights.group);
      scene.disposables.push(lights);
    }
    if (skyline) {
      const hills = buildSkyline(skyline, { wet: false, horizon: `#${scene.sky.horizon.getHexString()}`, sunDir: scene.sunDir });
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
      const x = cl[k][0] + (-dy / d) * 26 * side;
      const y = cl[k][1] + (dx / d) * 26 * side;
      // nor by a grandstand, whose roof would fill the shot
      if (scene.stands.some((st) => Math.hypot(st.x - x, -st.z - y) < 55)) continue;
      scene.tvCams.push(new THREE.Vector3(x, scene.ground(x, y) + 9, -y));
    }
    // on a wet day the car is on full wets (the blue band)
    scene.car = buildCarF1(detail, { ...DEFAULT_LOOK, ...(look ?? {}), ...(condition === "wet" ? { tyreBand: "#2f8be6" } : {}) });
    scene.scene.add(scene.car.car);
    scene.disposables.push(scene.car);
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

  private worldUpdate: ((t: number) => void) | null = null;
  private dashAt = -1;
  private dashGear = 0;
  /** Same one-based gear shown on the steering wheel. */
  get wheelGear() { return this.dashGear + 1; }
  /** Same 0–1 rev fraction used by the steering wheel's lights. */
  get wheelRevs() { return Math.min(1, Math.max(0, (this.telemetry.v / GEAR_TOP[this.dashGear]))); }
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

  private sightClear(c: THREE.Vector3, p: THREE.Vector3) {
    // every 2 m along the line (a stand's footprint can be narrow), a stand's roof reaching a few metres past it
    const n = Math.max(8, Math.ceil(c.distanceTo(p) / 2));
    for (let k = 1; k < n - 2; k++) {
      const t = k / n;
      const x = c.x + (p.x - c.x) * t;
      const y = -(c.z + (p.z - c.z) * t);
      // the hillside in between (Monaco's cliffs, Spa's valley sides) hides the car as well as a building
      if (this.ground(x, y) > c.y + (p.y + 0.6 - c.y) * t - 0.5) return false;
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

  private constructor(canvas: HTMLCanvasElement, detail: "full" | "lite", private readonly wet = false, hour = 16.8, private readonly overcast = false) {
    addEventListener("pagehide", this.onHide);
    // the sun at this hour of a summer's day in the Ardennes: high at midday, low and golden in the evening, moving
    // round from the south-east to the west
    this.night = hour >= NIGHT_FROM;
    const sun = sunAt(hour);
    // at night the scene's one shadow-casting light is the floodlights: high overhead, cold white, a little off vertical
    this.sunElevation = this.night ? 72 : sun.elevation;
    this.sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - this.sunElevation), THREE.MathUtils.degToRad(this.night ? 160 : sun.azimuth));
    this.sunTint = this.night ? new THREE.Color("#eef3ff") : sun.tint;
    // no canvas antialiasing: every frame goes through the post chain, whose SMAA does it (the canvas's own MSAA was
    // paid for at full resolution and thrown away)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, detail === "full" ? 2 : 1.5));
    this.adapt.max = this.adapt.ratio = this.renderer.getPixelRatio();
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.renderer.toneMappingExposure = 0.82;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    if (this.night) {
      this.sky = buildNightSky(this.renderer, wet);
    } else this.sky = buildDaySky(this.renderer, this.sunDir, { overcast: wet || overcast, horizon: wet || overcast ? undefined : sun.horizon });
    this.scene.add(this.sky.group);
    this.disposables.push(this.sky);
    // in the rain the air is thick with spray and drizzle: the far side of the circuit greys out; at night the dark
    // closes in sooner
    // under an overcast sky the hills fade into a grey haze the colour of the cloud base at the horizon
    this.scene.fog = overcast ? new THREE.Fog("#8a8784", 220, 3400) : new THREE.Fog(this.sky.horizon, wet ? 60 : this.night ? 200 : 260, wet ? 1500 : this.night ? 2600 : 5200);
    this.scene.environment = this.sky.environment;
    this.scene.environmentIntensity = this.night ? 0.6 : wet ? 0.5 : overcast ? 0.7 : 0.42;
    this.scene.add(
      this.night
        ? new THREE.HemisphereLight("#3a4a6a", "#14161a", wet ? 0.9 : 0.7)
        : wet || overcast
          ? new THREE.HemisphereLight("#c9cfd5", "#4a5046", overcast ? 1.8 : 2.1)
          : new THREE.HemisphereLight(sun.skyLight, "#55603f", 1.1 * sun.fill),
    );
    // under rain clouds the sun is weak and its shadows faint; the floodlights are as strong in the rain as in the dry
    // a grey day: the sun a soft, weak light from above, its shadows faint
    this.sun = new THREE.DirectionalLight(this.night ? this.sunTint : wet || overcast ? "#e4e8ec" : sun.tint, this.night ? 2.6 : wet ? 0.5 : overcast ? 0.85 : sun.intensity);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(detail === "full" ? 4096 : 1024, detail === "full" ? 4096 : 1024);
    Object.assign(this.sun.shadow.camera, { left: -60, right: 60, top: 60, bottom: -60, near: 1, far: 800 });
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.04;
    this.scene.add(this.sun, this.sun.target);
    // post: motion blur on computers, the grade everywhere
    const composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(this.scene, this.camera));
    if (detail === "full") {
      // a grey day reads crisper, as on a broadcast camera: a shorter shutter
      this.blur = new MotionBlurEffect(this.camera, { shutter: overcast ? 0.21 : 0.44 });
      composer.addPass(new EffectPass(this.camera, this.blur));
      this.haze = new HeatHazeEffect();
      composer.addPass(new EffectPass(this.camera, this.haze));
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
      composer.addPass(new EffectPass(this.camera, this.flare));
    }
    composer.addPass(
      new EffectPass(
        this.camera,
        // the brightest things (the sun's glare, the lights, the sparks, a wet road's sheen) glow a little, as through
        // a real lens
        ...(detail === "full" ? [new BloomEffect({ luminanceThreshold: 4.5, luminanceSmoothing: 0.5, intensity: 0.45, mipmapBlur: true, radius: 0.55 })] : []),
        new ToneMappingEffect({ mode: ToneMappingMode.NEUTRAL }),
        // a grey day keeps its colour: the greens of the woods and the paint stay strong under the flat light
        new HueSaturationEffect({ saturation: overcast ? 0.04 : -0.14 }),
        new BrightnessContrastEffect({ brightness: 0.02, contrast: -0.04 }),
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
    this.drawLine(sim);
  }

  /**
   * Your line painted on the road, as the driving games' racing line: green where the car accelerates, yellow where it
   * lifts, red where it brakes. A ribbon 40 cm wide just above the asphalt.
   */
  private line: THREE.Mesh | null = null;
  private lineOn = true;
  setLineVisible(on: boolean) {
    this.lineOn = on;
    if (this.line) this.line.visible = on;
  }
  private drawLine(sim: SimulationResult) {
    if (this.line) {
      this.scene.remove(this.line);
      this.line.geometry.dispose();
      (this.line.material as THREE.Material).dispose();
      this.line = null;
    }
    const s = sim.samples;
    const n = s.x.length;
    if (n < 3) return;
    const pos: number[] = [];
    const col: number[] = [];
    const green = new THREE.Color("#29cc6a");
    const yellow = new THREE.Color("#f5c518");
    const red = new THREE.Color("#e5332a");
    const c = new THREE.Color();
    let last = -Infinity;
    for (let i = 1; i < n - 1; i++) {
      if (s.distance[i] - last < 1.2 && i < n - 2) continue;
      last = s.distance[i];
      const dx = s.x[i + 1] - s.x[i - 1];
      const dy = s.y[i + 1] - s.y[i - 1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = (-dy / len) * 0.2;
      const ny = (dx / len) * 0.2;
      // acceleration from the speed over the next and last sample (m/s²)
      const dt = Math.max(1e-3, (s.elapsedMs[i + 1] - s.elapsedMs[i - 1]) / 1000);
      const acc = (s.speed[i + 1] - s.speed[i - 1]) / dt;
      if (acc < -4) c.copy(red);
      else if (acc < 0.8) c.copy(yellow);
      else c.copy(green);
      for (const side of [1, -1]) {
        const x = s.x[i] + nx * side;
        const y = s.y[i] + ny * side;
        pos.push(x, this.ground(x, y) + 0.05, -y);
        col.push(c.r, c.g, c.b);
      }
    }
    const idx: number[] = [];
    for (let k = 0; k + 3 < pos.length / 3; k += 2) idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.line = new THREE.Mesh(geo, mat);
    this.line.renderOrder = 1;
    this.line.visible = this.lineOn;
    this.scene.add(this.line);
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
    if (ghost) ghost.car.visible = true;
    // the scene is drawn into the composer's buffer, not the screen, and three.js builds other shader variants for that:
    // compile and pre-draw there, or the first composed frame rebuilds every material at once
    this.renderer.setRenderTarget(this.composer?.inputBuffer ?? null);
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
    let uploaded = 0;
    for (const tex of seen) {
      this.renderer.initTexture(tex);
      // Uploading many textures in one task makes the setup map unresponsive.
      void ++uploaded;
      await yieldToPlayer();
    }
    mark("textures-ready");
    // the first draw uploads every mesh and builds the shadow shaders, about a second in one task on a laptop: draw the
    // scene a part at a time instead, a task each, so a tap on the map gets through in between
    // (two levels into the groups: the world alone is most of it; hiding a light would rebuild every shader)
    const split = (list: THREE.Object3D[]) => list.flatMap((o) => (o.type === "Group" && o.children.length ? o.children : [o])).filter((o) => o.visible && !(o as THREE.Light).isLight);
    const parts = split(split(this.scene.children));
    for (const o of parts) o.visible = false;
    for (const o of parts) {
      o.visible = true;
      this.renderer.setRenderTarget(this.composer?.inputBuffer ?? null);
      this.renderer.render(this.scene, this.camera);
      await yieldToPlayer();
    }
    this.renderer.setRenderTarget(null);
    this.composer?.render(0.016);
    mark("first-render-done");
    if (ghost) ghost.car.visible = wasGhost;
  }

  /** the player's race number on the car (null: none) */
  setCarNumber(n: number | null) {
    this.car.setNumber(n);
  }

  setCamera(mode: LapCamera) {
    if (mode === this.cameraMode) return;
    this.cameraMode = mode;
    this.tvAt = -1;
    this.blur?.reset();
  }

  get cameraName(): LapCamera {
    return this.cameraMode;
  }

  /**
   * Resolution that follows the frame rate: below about 52 fps for a second it steps down (a quarter of the screen's
   * pixel ratio at a time, to 1), and back up after sustained near-60 fps. A browser saving battery runs the page at 30
   * fps whatever is drawn: still at a steady 30 at the lowest resolution, it's that, so the resolution climbs
   * back, up to where a frame no longer fits in 30 fps.
   */
  private adapt = { max: 1, ratio: 1, ema: 16.7, last: 0, slowFor: 0, fastFor: 0, capped: false };
  /** off for recordings, which draw their frames slowly one by one */
  adaptive = true;
  private adaptResolution() {
    if (!this.adaptive) return;
    const a = this.adapt;
    const now = performance.now();
    const ms = a.last ? Math.min(100, now - a.last) : 16.7;
    a.last = now;
    a.ema += (ms - a.ema) * 0.1;
    a.slowFor = a.ema > (a.capped ? 38 : 19) ? a.slowFor + ms : 0;
    // A 60 Hz screen reports ~16.7 ms between frames, so a 13 ms recovery
    // threshold could never restore full resolution on those devices.
    a.fastFor = a.ema < (a.capped ? 36 : 17.2) ? a.fastFor + ms : 0;
    let next = a.ratio;
    // far too slow: straight to the lowest, not a step a second
    if (a.slowFor > 1000 && a.ratio > 1) {
      next = a.ema > 60 ? 1 : Math.max(1, a.ratio - 0.25);
      if (a.capped) a.max = next;
    } else if (a.slowFor > 1000 && !a.capped && a.ema > 31 && a.ema < 36) {
      a.capped = true;
      next = Math.min(a.max, a.ratio + 0.25);
    } else if (a.fastFor > (a.capped ? 2000 : 4000) && a.ratio < a.max) next = Math.min(a.max, a.ratio + 0.25);
    if (next === a.ratio) return;
    a.ratio = next;
    a.slowFor = a.fastFor = 0;
    this.renderer.setPixelRatio(next);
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
      const h = this.ground(x, -z) + 0.03;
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
    wall: number; racing: boolean; lapMs: number; deltaMs: number | null;
    shake?: number;
    /** keep a wide view across on an upright phone, so the corner is seen coming */
    wide?: boolean;
  }) {
    const { p, flat, pitch, kappa, v, dt, jumped, decel, along, vertical, aero, tMs } = f;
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
    if (this.cameraMode === "chase") {
      const k = jumped ? 1 : 1 - Math.pow(1 - 0.22, dt * 60);
      if (jumped) {
        this.boomDir.copy(flat);
        this.boomPitch = pitch;
      } else {
        this.boomDir.lerp(flat, k).normalize();
        this.boomPitch += (pitch - this.boomPitch) * k;
      }
      // low and close, as in the F1 games, with the lens opening up with the speed: at a fixed narrow lens from
      // higher up, 300 km/h looked like 30 (no shake: the car read as trembling)
      const fast = THREE.MathUtils.clamp(v / 90, 0, 1);
      // the camera lags the car: it drops back as the car pulls away and closes in under braking
      const lagTo = THREE.MathUtils.clamp((along / 9.81) * 0.5, -0.45, 0.4);
      this.lag = jumped ? lagTo : this.lag + (lagTo - this.lag) * (1 - Math.pow(0.9, dt * 60));
      const boom = 5.3 - 0.4 * fast + this.lag;
      const back = this.boomDir.clone().multiplyScalar(-boom * Math.cos(this.boomPitch)).setY(-boom * Math.sin(this.boomPitch));
      this.camera.position.copy(p).add(back).add(new THREE.Vector3(0, 1.25, 0));
      this.camera.lookAt(p.clone().addScaledVector(this.boomDir, 9).add(new THREE.Vector3(0, 0.5 + 9 * Math.sin(this.boomPitch), 0)));
      this.camera.fov = 64 + 12 * fast + 3.5 * this.att.aero;
      this.camera.near = 0.3;
    } else if (this.cameraMode === "tcam") {
      // the T-cam over the airbox, as on the broadcasts: the helmet just below and ahead, the track beyond
      const eye = this.car.cameras.tcam ?? [-0.09, 1.06, 0.16];
      this.car.car.updateMatrixWorld();
      this.camera.position.set(0, eye[1] + 0.02, eye[2]).applyMatrix4(this.car.car.matrixWorld);
      this.camera.lookAt(new THREE.Vector3(0, eye[1] - 0.55, eye[2] - 10).applyMatrix4(this.car.car.matrixWorld));
      this.camera.fov = 64 + 10 * THREE.MathUtils.clamp(v / 90, 0, 1) + 3.5 * this.att.aero;
      this.camera.near = 0.08;
    } else if (this.cameraMode === "cockpit") {
      const eye = this.car.cameras.cockpit ?? [0, 0.74, -0.2];
      this.car.car.updateMatrixWorld();
      this.camera.position.set(eye[0], eye[1], eye[2]).applyMatrix4(this.car.car.matrixWorld);
      const look = new THREE.Vector3(eye[0], eye[1] - 0.15, eye[2] - 10).applyMatrix4(this.car.car.matrixWorld);
      this.camera.lookAt(look);
      this.camera.fov = 70 + 8 * THREE.MathUtils.clamp(v / 90, 0, 1) + 3 * this.att.aero;
      this.camera.near = 0.05;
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
      // no trackside camera sees the car here: a helicopter shot from behind and above instead of a blind one
      const c = best >= 0 ? this.tvCams[best] : p.clone().addScaledVector(flat, -16).setY(p.y + 9);
      this.camera.position.copy(c);
      this.camera.lookAt(p.clone().add(new THREE.Vector3(0, 0.6, 0)));
      // a long lens, framing the car about the same size whatever the distance
      this.camera.fov = THREE.MathUtils.clamp((2 * Math.atan(9 / Math.max(10, c.distanceTo(p))) * 180) / Math.PI, 6, 40);
      this.camera.near = 0.5;
    }
    // the camera alone (never the car) buzzes a little: above 250 km/h, as an onboard camera does on its mount, and in
    // the compressions; a few hundredths of a degree, never a shake
    if (this.cameraMode !== "tv") {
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
    if (f.wide && this.cameraMode === "chase") this.camera.position.y = Math.max(this.camera.position.y, this.ground(this.camera.position.x, -this.camera.position.z) + 0.9);
    if (f.wide) this.camera.fov = Math.max(this.camera.fov, Math.min(80, (Math.atan(Math.tan((74 * Math.PI) / 360) / this.camera.aspect) * 360) / Math.PI));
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
      onboard: this.cameraMode === "cockpit" || this.cameraMode === "tcam",
      crowdNear: Math.max(0, 1 - nearest / 160),
      wallNear: f.wall,
      racing: f.racing,
    });

    this.sky.update(this.camera, this.clock);
    this.rain?.update(this.camera, this.clock, this.size.w * this.renderer.getPixelRatio(), this.size.h * this.renderer.getPixelRatio());
    this.worldUpdate?.(this.clock);
    if (this.hills) this.hills.position.set(this.camera.position.x, this.hills.position.y, this.camera.position.z);
    this.sun.target.position.copy(this.car.car.position);
    this.sun.position.copy(this.car.car.position).addScaledVector(this.sunDir, 400);
    this.blur?.setCar(this.car.car);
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
      lockup: !this.wet && tMs > 0 && tMs < this.brakeZone.lockUntil,
      wet: this.wet,
    });
    this.haze?.place(this.car.car, this.camera, this.cameraMode === "cockpit" ? 0 : v < 1 ? 1 : 0.5, this.clock);
    // Calculate the gear every frame, so the steering wheel and race HUD change with the engine's shift.
    // The other steering-wheel readouts still refresh only a dozen times a second while in view.
    this.ers = THREE.MathUtils.clamp(this.ers + dt * (decel > 4 ? 0.09 : v > 60 && along > -1 ? -0.022 : 0), 0, 1);
    if (jumped) this.ers = 0.9;
    const rpmIn = (g: number) => (v / GEAR_TOP[g]) * 12500;
    const previousGear = this.dashGear;
    if (jumped) this.dashGear = Math.max(0, GEAR_TOP.findIndex((t) => v < t * 0.97));
    if (rpmIn(this.dashGear) > 12100 && this.dashGear < 7) this.dashGear++;
    else if (rpmIn(this.dashGear) < 8800 && this.dashGear > 0) this.dashGear--;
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
    this.flare?.place(this.camera, this.sunDir, this.sunTint, THREE.MathUtils.clamp(1.25 - this.sunElevation / 40, 0.35, 1));
    this.composer?.render(dt);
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
    this.line?.geometry.dispose();
    (this.line?.material as THREE.Material | undefined)?.dispose();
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
