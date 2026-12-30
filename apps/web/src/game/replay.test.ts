import { expect, it, vi } from "vitest";
import spa from "../../../../data/tracks/spa.v1.json";
import { Game } from "./game";

// the car and the map are drawn on canvases, which the tests don't have
vi.mock("./car", async (real) => ({ ...(await real<typeof import("./car")>()), CarSprites: class {} }));
vi.mock("./scenery", () => ({ Scenery: class {} }));

/** the frame loop, stepped by hand */
type Inside = { frame(now: number): void };

vi.stubGlobal("window", {});
vi.stubGlobal("matchMedia", () => ({ matches: true }));

it("pauses, moves and replays a lap without counting it twice", () => {
  const g = new Game(spa as unknown as ConstructorParameters<typeof Game>[0], { mode: "daily", lapLimit: 5 });
  let laps = 0;
  g.onLap = () => void laps++;
  g.setCovered(true); // no canvas here: nothing to draw
  g.race();
  let now = performance.now();
  const step = (ms: number) => {
    for (const end = now + ms; now < end; ) (g as unknown as Inside).frame((now += 100));
  };
  step(8000);
  const at = () => g.lapView()!.tMs;
  expect(g.getSnapshot().phase).toBe("race");

  g.setPaused(true);
  const held = at();
  step(2000);
  expect(at()).toBe(held);

  g.seek(1e9); // past the end: just short of it, so playing on finishes the lap
  expect(g.getSnapshot().phase).toBe("race");
  g.setPaused(false);
  step(300);
  const done = g.getSnapshot();
  expect([done.phase, laps, done.lapsUsed]).toEqual(["result", 1, 1]);

  g.watchAgain();
  expect(g.getSnapshot()).toMatchObject({ phase: "race", replay: true });
  step(1000);
  g.seek(-5);
  expect(at()).toBe(0);
  g.setPaused(true);
  g.skip();
  const again = g.getSnapshot();
  expect([again.phase, again.replay, laps, again.lapsUsed]).toEqual(["result", false, 1, 1]);
  expect(again.result).toBe(done.result);
  expect(g.lapView()!.paused).toBe(false);
});
