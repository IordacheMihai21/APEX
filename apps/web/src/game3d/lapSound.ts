import { type EngineKind, ENGINE_SPECS } from "./engines";
import { engineOf, loadGarage } from "./garage";
import { rush } from "./rush";

const MUTE_KEY = "lapdle.sound";
export const soundMuted = () => {
  try {
    return localStorage.getItem(MUTE_KEY) === "off";
  } catch {
    return false;
  }
};

/**
 * The engine loops (assets/engine/<engine>/<on|off>-<rpm>.wav, the hybrid's in the folder itself): short seamless loops
 * cut from recordings, each held at one engine speed (its pitch flattened to that rpm), on the throttle and, for the
 * hybrid, off it too (the overrun under braking).
 */
interface Loop {
  kind: EngineKind;
  url: string;
  rpm: number;
  on: boolean;
}
const LOOPS: Loop[] = Object.entries(import.meta.glob<string>("./assets/engine/**/*.wav", { query: "?url", import: "default", eager: true }))
  .map(([path, url]) => {
    const [, kind, mode, rpm] = /engine\/(?:(\w+)\/)?(on|off)-(\d+)\.wav$/.exec(path)!;
    return { url, kind: (kind ?? "hybrid") as EngineKind, rpm: Number(rpm), on: mode === "on" };
  })
  .sort((a, b) => a.rpm - b.rpm);

/**
 * How loud each loop plays at these revs: within the set for the throttle (on or off), the two loops either side of
 * the revs crossfaded with equal power (the nearest alone beyond the ends); every other loop silent.
 */
export function layerWeights(layers: { rpm: number; on: boolean }[], rpm: number, on: boolean): number[] {
  const w = layers.map(() => 0);
  const set = layers.map((l, i) => ({ ...l, i })).filter((l) => l.on === on);
  if (!set.length) return w;
  if (rpm <= set[0].rpm) w[set[0].i] = 1;
  else if (rpm >= set[set.length - 1].rpm) w[set[set.length - 1].i] = 1;
  else {
    const k = set.findIndex((l) => l.rpm > rpm);
    const a = set[k - 1];
    const b = set[k];
    const x = (rpm - a.rpm) / (b.rpm - a.rpm);
    w[a.i] = Math.cos((x * Math.PI) / 2);
    w[b.i] = Math.sin((x * Math.PI) / 2);
  }
  return w;
}

/**
 * The 3D lap's sound: the engine, the wind and the tyres, and the crowd.
 * - The engine: the garage's (engines.ts), from the loops above; through its own gearbox, with a blip on each downshift under braking.
 * - The wind and the tyres: filtered noise that rises with the speed.
 * - The crowd: a low roar of voices (filtered noise, swelling now and then), louder by the grandstands.
 * Heard from the camera: in the cockpit and on the T-cam the engine fills it, from the chase camera it's a little
 * behind, and from a trackside camera it comes from the car, quieter with the distance.
 * Web Audio only starts once the page has had a tap or a key (the race button), as browsers require.
 */

/** as shares of the engine's top revs: where it idles on the grid, changes up and changes down */
const IDLE = 0.48;
const UPSHIFT = 0.968;
const DOWNSHIFT = 0.704;

export class LapSound {
  private ctx: BaseAudioContext | null = null;
  private master: GainNode | null = null;
  private engine: { layers: ({ rpm: number; on: boolean } & { src: AudioBufferSourceNode; gain: GainNode; under?: AudioBufferSourceNode; underGain?: GainNode })[]; gain: GainNode; filter: BiquadFilterNode; bright: BiquadFilterNode } | null = null;
  private wind: { gain: GainNode; filter: BiquadFilterNode } | null = null;
  private crowd: { gain: GainNode } | null = null;
  private gear = 0;
  /** where the engine is, for a rev counter: the gear (from 1) and its revs as a share of the top */
  readonly dial = { gear: 1, revs: 0 };
  private onThrottle = true;
  private muted = soundMuted();
  private ready: Promise<void> | null = null;
  /** top speed in each gear (m/s) */
  private readonly gears: number[];
  private readonly rpmMax: number;

  constructor(private readonly kind: EngineKind = engineOf(loadGarage())) {
    this.gears = ENGINE_SPECS[kind].gears.map((k) => k / 3.6);
    this.rpmMax = ENGINE_SPECS[kind].max;
  }

  /** Make the audio graph (the page has already had a tap: the race button). */
  start(into?: BaseAudioContext) {
    if (this.ready) return this.ready;
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!into && !Ctx) return Promise.resolve();
    // a context of our own, or one given (an offline one, to render the sound of a recorded lap)
    const ctx = into ?? new Ctx();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = this.muted ? 0 : 0.75;
    master.connect(ctx.destination);
    this.master = master;
    // noise for the wind and the crowd
    // A second of filtered noise loops without an audible seam, and avoids filling
    // a three-second buffer on the main thread while the 3D scene is opening.
    const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    let b = 0;
    for (let i = 0; i < data.length; i++) {
      // a little brown, so it isn't hiss
      b = (b + (Math.random() * 2 - 1) * 0.08) * 0.985;
      data[i] = b * 3 + (Math.random() * 2 - 1) * 0.15;
    }
    const loop = (buffer: AudioBuffer) => {
      const s = ctx.createBufferSource();
      s.buffer = buffer;
      s.loop = true;
      s.start();
      return s;
    };
    {
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 700;
      filter.Q.value = 0.6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      loop(noise).connect(filter).connect(gain).connect(master);
      this.wind = { gain, filter };
    }
    {
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.value = 420;
      filter.Q.value = 0.9;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      const src = loop(noise);
      src.playbackRate.value = 0.83;
      src.connect(filter).connect(gain).connect(master);
      this.crowd = { gain };
    }
    if (ctx instanceof AudioContext && ctx.state === "suspended") void ctx.resume().catch(() => {});
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 9000;
    filter.Q.value = 0.5;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    const bright = ctx.createBiquadFilter();
    bright.type = "highshelf";
    bright.frequency.value = 900;
    filter.connect(bright).connect(gain).connect(master);
    // the engine: every loop playing at once, each through its own gain, crossfaded by the revs in update()
    const load = (url: string) =>
      fetch(url)
        .then((r) => r.arrayBuffer())
        .then((buf) => ctx.decodeAudioData(buf));
    this.ready = Promise.all(LOOPS.filter((l) => l.kind === this.kind).map(async (l) => ({ ...l, buffer: await load(l.url) })))
      .then((all) => {
        if (this.ctx !== ctx) return;
        const layers = all.map(({ buffer, rpm, on }) => {
          const src = ctx.createBufferSource();
          src.buffer = buffer;
          src.loop = true;
          const g = ctx.createGain();
          g.gain.value = 0;
          src.connect(g).connect(filter);
          const layer = { rpm, on, src, gain: g };
          const from = ctx.currentTime;
          src.playbackRate.value = (IDLE * this.rpmMax) / rpm;
          src.start(from);
          if (!ENGINE_SPECS[this.kind].low) return layer;
          // the same loop an octave down, started with it and always at half its speed: in step, so it thickens the note
          // (a second recording over it drifts in and out of phase, and sounds like a tunnel)
          const under = ctx.createBufferSource();
          under.buffer = buffer;
          under.loop = true;
          under.playbackRate.value = src.playbackRate.value / 2;
          const underGain = ctx.createGain();
          underGain.gain.value = 0;
          under.connect(underGain).connect(g);
          under.start(from);
          return { ...layer, under, underGain };
        });
        this.engine = { layers, gain, filter, bright };
      })
      .catch(() => {});
    return this.ready;
  }

  /**
   * Follow the lap: the car's speed (m/s), its acceleration along the track (m/s², minus under braking), how far the
   * camera is from it (m) and whether it's on board, and how near the grandstands are (0 far, 1 beside them).
   */
  update(v: number, along: number, camera: { distance: number; onboard: boolean; wall?: number }, crowdNear: number, at?: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = at ?? ctx.currentTime;
    // the lap is running: the sound is up (whatever faded it a moment ago)
    if (this.master && at === undefined) this.master.gain.setTargetAtTime(this.muted ? 0 : 0.75, t, 0.1);
    // the gearbox: up at the top of the revs, down as the car slows, one gear at a time
    const rpmIn = (g: number) => Math.max(IDLE * this.rpmMax, Math.min(this.rpmMax, (v / this.gears[g]) * this.rpmMax));
    // joined at speed (the flying lap's run-up): straight into the gear it's in, without a shift heard for each
    while (this.gear < this.gears.length - 1 && v > this.gears[this.gear] * 1.05) this.gear++;
    let shifted = 0;
    if (rpmIn(this.gear) > UPSHIFT * this.rpmMax && this.gear < this.gears.length - 1) {
      this.gear++;
      shifted = 1;
    } else if (rpmIn(this.gear) < DOWNSHIFT * this.rpmMax && this.gear > 0) {
      this.gear--;
      shifted = -1;
    }
    this.dial.gear = this.gear + 1;
    this.dial.revs = v < 1 ? IDLE : rpmIn(this.gear) / this.rpmMax;
    // on the grid a steady tickover; pulling away the revs climb with the car through first gear, as it gathers speed
    // from rest (held high from the start, it sounded flat out at 300 km/h before the car had moved)
    const low = ENGINE_SPECS[this.kind].low ?? 1;
    const speed01 = Math.min(1, v / this.gears[this.gears.length - 1]);
    const rpm = (v < 1 ? this.rpmMax * (IDLE + 0.01 * Math.sin(t * 5)) : rpmIn(this.gear)) * (low + (1 - low) * speed01);
    // on or off the throttle, with a gap between: at the end of a straight a 2026 car tails off a little (clipping) and
    // the sound flicked between the throttle's loops and the overrun's, as if changing into the same gear; only real
    // braking (well past -8 m/s²) takes it off
    if (along < -8) this.onThrottle = false;
    else if (along > -1.5) this.onThrottle = true;
    const onPower = (this.onThrottle && v > 2) || v < 1;
    // and the engine louder as the revs rise: quiet on the grid, full voice near the top
    const revs01 = Math.min(1, Math.max(0, (rpm / this.rpmMax - IDLE) / IDLE));
    // from far off the car is quieter, and duller (the air takes the highs)
    const far = camera.onboard ? 1 : Math.min(1, 14 / Math.max(14, camera.distance));
    const near = camera.onboard ? 1.15 : 0.85;
    if (this.engine) {
      const e = this.engine;
      // each loop pitched to the revs; the two nearest the revs in the set for the throttle (on or off) heard,
      // crossfaded with equal power, the rest silent
      // the pitch follows the revs at once and the mix slowly: a gearshift is heard as one sound dropping in pitch
      // (as on the onboard), not as one loop cut over to another
      const overrun = e.layers.some((l) => !l.on);
      const weights = layerWeights(e.layers, rpm, onPower || !overrun);
      e.layers.forEach((l, i) => {
        // a clear note climbing in a step a frame, or jumping at a shift, is heard as notes played one after another: it glides,
        // most of all under braking, where six downshifts in a second made a staircase of notes
        const glide = low === 1 ? 0.015 : onPower ? 0.06 : 0.18;
        l.src.playbackRate.setTargetAtTime(rpm / l.rpm, t, glide);
        l.under?.playbackRate.setTargetAtTime(rpm / l.rpm / 2, t, glide);
        // the lower the revs, the more of the octave below (the two together as loud as the one)
        const deep = l.under ? 0.7 * Math.min(1, Math.max(0, (0.95 - rpm / this.rpmMax) / 0.45)) : 0;
        l.underGain?.gain.setTargetAtTime(deep, t, 0.1);
        l.gain.gain.setTargetAtTime(weights[i] / Math.hypot(1, deep), t, 0.15);
      });
      // off the throttle the engine stays full-voiced on the overrun
      const level = (v < 1 ? 0.35 : onPower ? 0.5 + 0.35 * revs01 : 0.45 + 0.2 * revs01) * far * near * (this.kind === "hybrid" ? 1 : 1.4); // (their loops are cut 3 dB quieter)
      e.gain.gain.setTargetAtTime(level, t, onPower ? 0.04 : 0.1);
      // a loop played slower turns dull, as if heard through a wall: its edge given back
      e.bright.gain.setTargetAtTime(low < 1 ? Math.min(9, 14 * Math.max(0, 0.95 - rpm / this.rpmMax)) : 0, t, 0.06);
      // an engine recorded only on the throttle is duller off it
      e.filter.frequency.setTargetAtTime((onPower || overrun ? 9000 : 5000) * (0.35 + 0.65 * far), t, 0.06);
      // an upshift is seamless (no cut in the sound, only the revs dropping); a downshift under braking blips
      if (shifted < 0 && !onPower && low === 1) {
        // the downshift under braking: a blip of the revs
        for (const l of e.layers) {
          l.src.playbackRate.cancelScheduledValues(t);
          l.src.playbackRate.setValueAtTime((rpm * 1.12) / l.rpm, t);
          l.src.playbackRate.setTargetAtTime(rpm / l.rpm, t + 0.05, 0.04);
        }
      }
    }
    if (this.wind) {
      const k = rush(v);
      // the hybrid's loops carry the onboard's own wind already: only a little more, or it turns into a hoover
      // a barrier or a wall close by throws the rush of air back, louder and brighter (the whoosh along a wall of armco)
      const wall = (camera.wall ?? 0) * k;
      this.wind.gain.gain.setTargetAtTime((this.kind === "hybrid" ? 0.08 : 0.14) * k * k * (camera.onboard ? 1 : far) * (1 + 1.8 * wall), t, 0.08);
      this.wind.filter.frequency.setTargetAtTime(400 + 900 * k + 1800 * wall, t, 0.08);
    }
    if (this.crowd) {
      // a crowd's roar, swelling now and then
      const swell = 0.75 + 0.25 * Math.sin(t * 0.7) * Math.sin(t * 0.23 + 1);
      this.crowd.gain.gain.setTargetAtTime((0.025 + 0.12 * crowdNear) * swell, t, 0.4);
    }
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    try {
      localStorage.setItem(MUTE_KEY, muted ? "off" : "on");
    } catch {
      /* not remembered */
    }
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.75, this.ctx.currentTime, 0.05);
  }

  get isMuted() {
    return this.muted;
  }

  /** A new lap: bring the sound back up after a fade. */
  resume() {
    if (!this.ctx || !this.master) return;
    if (this.ctx instanceof AudioContext && this.ctx.state === "suspended") void this.ctx.resume().catch(() => {});
    this.master.gain.setTargetAtTime(this.muted ? 0 : 0.75, this.ctx.currentTime, 0.1);
  }

  /** The lap is over: let it all die away. */
  fade() {
    if (!this.ctx || !this.master) return;
    this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.4);
  }

  dispose() {
    for (const l of this.engine?.layers ?? []) {
      l.src.stop();
      l.under?.stop();
    }
    if (this.ctx instanceof AudioContext) void this.ctx.close().catch(() => {});
    this.ctx = null;
  }
}
