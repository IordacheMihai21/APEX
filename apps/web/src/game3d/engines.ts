/** The engines to hear in the 3D lap: the hybrid from an onboard, the others from recordings of the real cars. */
export const ENGINES = ["hybrid", "v8", "v10", "v12", "turbo"] as const;
export type EngineKind = (typeof ENGINES)[number];

/** an engine and its gearbox: the top of its revs, and the top speed in each gear (km/h) */
export interface EngineSpec {
  max: number;
  gears: number[];
  /** how far down it is heard at low speed, as a share of the revs (1, its true pitch, by top speed), with the octave below
   *  coming up under it: high notes with little wind round them whine like a mosquito, so the low gears growl instead */
  low?: number;
}
const EIGHT = [100, 135, 168, 200, 232, 265, 300, 345];
const SEVEN = [107, 145, 185, 222, 260, 300, 345];
const SIX = [120, 164, 208, 252, 296, 345];
// the V10's and V12's tops sit near the revs they were recorded at: pitched up further they turn shrill
export const ENGINE_SPECS: Record<EngineKind, EngineSpec> = {
  hybrid: { max: 12500, gears: EIGHT }, // 1.6 V6 hybrid, since 2014
  v8: { max: 11000, gears: SIX, low: 0.76 }, // 3.0 Cosworth V8, 1967 to 1985
  v10: { max: 18500, gears: SEVEN, low: 0.7 }, // 3.0 V10, up to 2006
  v12: { max: 10500, gears: SIX, low: 0.76 }, // Ferrari's 3.0 flat twelve, 1970s
  turbo: { max: 12800, gears: SIX }, // 1.5 V6 turbo, 1980s
};

/** the car each was recorded from, and who recorded it (the licences ask for it; the loops cut from the BY-SA ones are under the same licence) */
export const ENGINE_CREDIT: Partial<Record<EngineKind, { car: string; author: string; license: string; url: string }>> = {
  v8: { car: "Lotus 79, 1978", author: "Edvvc", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:Lotus-Cosworth_79_(1978).ogg" },
  v10: { car: "Toro Rosso STR1, 2006", author: "Edvvc", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:Red-Bull-Cosworth-STR1-2006-David-Coulthard.ogg" },
  v12: { car: "Ferrari 312 B3, 1972", author: "Edvvc", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:Ferrari_312_B3S_Spazzaneve_(1972).ogg" },
  turbo: { car: "McLaren MP4/4, 1988", author: "Edvvc", license: "CC BY-SA 3.0", url: "https://commons.wikimedia.org/wiki/File:McLaren-Honda_MP4_4_(1988)_driven_by_Bruno_Senna.ogg" },
};
