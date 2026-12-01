/**
 * Background 3D preparation gives way to the player: between its chunks it waits until there has been no tap, drag or
 * key for a moment, so a tap on the map never queues behind half a second of scene building. (The race itself never
 * waits on this: the map shows until the 3D scene is ready.)
 */
const QUIET_MS = 700;
let lastInput = -Infinity;
if (typeof window !== "undefined") {
  const mark = () => (lastInput = performance.now());
  for (const type of ["pointerdown", "keydown", "wheel", "touchstart"]) window.addEventListener(type, mark, { capture: true, passive: true });
  window.addEventListener("pointermove", (e) => e.buttons && mark(), { capture: true, passive: true });
}
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** let the page breathe, then wait while the player is busy with the page */
export async function yieldToPlayer() {
  await sleep(0);
  while (performance.now() - lastInput < QUIET_MS) await sleep(120);
}
