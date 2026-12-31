import { describe, expect, it } from "vitest";
import { inAppBrowser } from "./Restore";
import { restoreCodeIn } from "../online";
import page from "../../index.html?raw";

describe("in-app browsers and restore links", () => {
  it("knows the apps' own browsers", () => {
    expect(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/22B83 Instagram 354.0.0.30.94")).toBe("Instagram");
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14) [FBAN/EMA;FBLC/en_US;FBAV/400.0]")).toBe("Facebook");
    expect(inAppBrowser("Mozilla/5.0 (Linux; Android 14) musical_ly_2023 BytedanceWebview")).toBe("TikTok");
    expect(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 Version/18.1 Mobile/15E148 Safari/604.1")).toBeNull();
  });
  it("finds the code in a pasted link or on its own", () => {
    const id = "3f2b8c1e-9a4d-4e7f-8b2a-1c5d6e7f8a9b";
    expect(restoreCodeIn(`https://lapdle.com/?restore=${id}`)).toBe(id);
    expect(restoreCodeIn(` ${id.toUpperCase()} `)).toBe(id);
    expect(restoreCodeIn("lapdle.com/?restore=nope")).toBeNull();
  });
  it("takes the code out of the address in the page's first script, before Analytics and ads can read it", () => {
    const id = "3f2b8c1e-9a4d-4e7f-8b2a-1c5d6e7f8a9b";
    const first = page.match(/<script[^>]*>([\s\S]*?)<\/script>/)![1]!;
    const open = (href: string) => {
      const win: { __restore?: string; __signIn?: string } = {};
      let now = href;
      new Function("window", "location", "history", first)(win, { href }, { state: null, replaceState: (_: unknown, __: string, to: string) => void (now = to) });
      return { code: win.__restore, signIn: win.__signIn, now };
    };
    expect(open(`https://lapdle.com/?restore=${id}`)).toEqual({ code: id, now: "https://lapdle.com/" });
    expect(open(`https://lapdle.com/es?ref=tiktok&restore=${id}&utm_campaign=x#top`)).toEqual({ code: id, now: "https://lapdle.com/es?ref=tiktok&utm_campaign=x#top" });
    // any other address is left exactly as it came
    expect(open("https://lapdle.com/mystery?family")).toEqual({ code: undefined, now: "https://lapdle.com/mystery?family" });
    // back from Google: the one-time sign-in code goes the same way, on the sign-in page only
    expect(open("https://lapdle.com/es/login?code=abc")).toEqual({ signIn: "abc", now: "/es/login" });
    expect(open("https://lapdle.com/login?error=access_denied&error_description=x")).toEqual({ signIn: "!", now: "/login" });
    expect(open("https://lapdle.com/mystery?code=abc")).toEqual({ now: "https://lapdle.com/mystery?code=abc" });
  });
});
