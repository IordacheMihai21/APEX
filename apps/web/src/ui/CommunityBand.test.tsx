import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommunityBand } from "./CommunityBand";

describe("community band", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows on the first look of a visit and not again", () => {
    const seen = (v: string | null) => vi.stubGlobal("sessionStorage", { getItem: () => v, setItem: () => {} });
    seen(null);
    expect(renderToString(<CommunityBand />)).toContain("discord.gg");
    seen("1");
    expect(renderToString(<CommunityBand />)).toBe("");
  });
});
