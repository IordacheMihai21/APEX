import { describe, expect, it } from "vitest";
import monaco from "../../../../data/scenery/monaco.json";
import { monacoLandmark } from "./monacoLandmarks";

describe("Monaco's landmarks", () => {
  it("each stand on exactly one building of the map (a re-import must not drop the Casino again)", () => {
    const found = monaco.buildings.flatMap((b) => monacoLandmark(b.p)?.id ?? []).sort();
    expect(found).toEqual(["cafe", "casino", "cathedral", "hotel", "museum", "palace"]);
  });
});
