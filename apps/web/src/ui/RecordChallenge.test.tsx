import { describe, expect, it } from "vitest";
import { CONDITION_CARS, type GameTrack, prepareTrack, simulateLap } from "@apex/engine";
import monza from "../../../../data/tracks/monza.v1.json";
import { decodeChallenge } from "../modes/challenge";
import { ADAM_LAP } from "./RecordChallenge";

describe("Adam's featured Monza lap", () => {
  it("decodes to a valid 1:17.928 dry lap under the current physics", () => {
    const challenge = decodeChallenge(ADAM_LAP);
    expect(challenge?.trackId).toBe("monza");
    const result = simulateLap({
      track: prepareTrack(monza as unknown as GameTrack),
      line: { knotOffsets: challenge!.knots },
      car: CONDITION_CARS.dry,
    });
    expect(result.valid).toBe(true);
    expect(result.lapTimeMs).toBe(77_928);
  });
});
