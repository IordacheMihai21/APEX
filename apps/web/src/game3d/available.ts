/**
 * Which circuits have their 3D world built (game/circuit3d, by tools/track-builder/src/build-circuit-terrain.ts): the
 * Daily Quali lap can be watched in 3D there. No three.js here, so the game's own bundle can ask cheaply.
 */
const BUILT = Object.keys(import.meta.glob("../game/circuit3d/*.json")).map((k) => k.replace(/^.*\/(.*)\.json$/, "$1"));
export const has3D = (trackId: string) => BUILT.includes(trackId);

/** The circuits whose Grand Prix runs after dark: their 3D lap is always at night, under the floodlights. */
export const NIGHT_CIRCUITS = new Set(["yas-marina", "las-vegas"]);

const KEY = "apex.lap3d";
/** Whether the player watches laps in 3D (on by default where it exists). */
export function lap3DOn(): boolean {
  try {
    return localStorage.getItem(KEY) !== "0";
  } catch {
    return true;
  }
}
export function setLap3D(on: boolean) {
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // private mode: the choice lasts the visit
  }
}

const LINE_KEY = "apex.lap3d.line";
/** Whether the racing line is painted on the road, in the 3D lap and Make the corner (on by default). */
export function savedLine(): boolean {
  try {
    return localStorage.getItem(LINE_KEY) !== "0";
  } catch {
    return true;
  }
}
export function saveLine(on: boolean) {
  try {
    localStorage.setItem(LINE_KEY, on ? "1" : "0");
  } catch {
    // private mode: the choice lasts the visit
  }
}
