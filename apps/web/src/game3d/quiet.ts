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

/** the end of this task, and no more: a chain of setTimeout(0) waits 4 ms each time */
const nextTask = () =>
  new Promise<void>((resolve) => {
    const c = new MessageChannel();
    c.port1.onmessage = () => {
      c.port1.close();
      resolve();
    };
    c.port2.postMessage(0);
  });

/** let the page breathe, then wait while the player is busy with the page */
export async function yieldToPlayer() {
  await nextTask();
  while (performance.now() - lastInput < QUIET_MS) await sleep(120);
}

// a tap or a frame waits for whatever holds the page: let it through every 12 ms or so of building (a phone takes four
// times as long over the same work)
let sliceFrom = 0;
/** @param wait hold on while the player is busy, too (not for what they are waiting for, as the car in the garage) */
export async function yieldIfLong(wait = true) {
  if (performance.now() - sliceFrom < 12) return;
  await (wait ? yieldToPlayer() : nextTask());
  sliceFrom = performance.now();
}
