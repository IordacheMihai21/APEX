/**
 * Resolution that follows the frame rate: below about 52 fps for a second it steps down (a quarter of the screen's
 * pixel ratio at a time, to 1), and back up after sustained near-60 fps. A browser saving battery runs the page at 30
 * fps whatever is drawn: still at a steady 30 at the lowest resolution, it's that, so the resolution climbs
 * back, up to where a frame no longer fits in 30 fps. A machine that can't hold 26 fps even at 1 goes down to FLOOR.
 */
const FLOOR = 0.75;
export const newPace = () => ({ max: 1, ratio: 1, ema: 16.7, last: 0, slowFor: 0, fastFor: 0, capped: false });

/** one more frame, `ms` after the last: true when `ratio` has changed */
export function pace(a: ReturnType<typeof newPace>, ms: number): boolean {
  a.ema += (ms - a.ema) * 0.1;
  // faster than 30 fps: no battery saver, only a heavy stretch of the lap that had passed for one
  if (a.capped && a.ema < 28) a.capped = false;
  a.slowFor = a.ema > (a.capped ? 38 : 19) ? a.slowFor + ms : 0;
  // A 60 Hz screen reports ~16.7 ms between frames, so a 13 ms recovery
  // threshold could never restore full resolution on those devices.
  a.fastFor = a.ema < (a.capped ? 36 : 17.2) ? a.fastFor + ms : 0;
  let next = a.ratio;
  // far too slow: straight to the lowest, not a step a second
  if (a.slowFor > 1000 && a.ratio > 1) {
    next = a.ema > 60 ? 1 : Math.max(1, a.ratio - 0.25);
    if (a.capped) a.max = next;
  } else if (a.slowFor > 1000 && a.ratio === 1 && a.ema > 38) {
    next = FLOOR;
    if (a.capped) a.max = next;
  } else if (a.slowFor > 1000 && !a.capped && a.ema > 31 && a.ema < 36) {
    a.capped = true;
    next = Math.min(a.max, a.ratio + 0.25);
  } else if (a.fastFor > (a.capped ? 2000 : 4000) && a.ratio < a.max) next = Math.min(a.max, a.ratio + 0.25);
  if (next === a.ratio) return false;
  a.ratio = next;
  a.slowFor = a.fastFor = 0;
  return true;
}
