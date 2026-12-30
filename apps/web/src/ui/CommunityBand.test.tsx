import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CommunityBand } from "./CommunityBand";

describe("community band", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("shows on every visit, also to someone who saw or closed it before", () => {
    vi.stubGlobal("sessionStorage", { getItem: () => "1", setItem: () => {} });
    const html = renderToString(<CommunityBand />);
    expect(html).toContain("/updates");
    expect(html).toContain("discord.gg");
    expect(html).toContain("ko-fi.com");
  });
});
