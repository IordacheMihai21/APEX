import { beforeEach, describe, expect, it } from "vitest";
import redirects from "../../public/_redirects?raw";
import sitemap from "../../public/sitemap.xml?raw";
import { CONTENT_ROUTES, GAMES, GAME_PAGES, NOINDEX_ROUTES, PUBLIC_ROUTES, dailySet, game, todayProgress } from "./registry";

const store: Record<string, string> = {};
beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  globalThis.localStorage = {
    getItem: (k: string) => store[k] ?? null,
    setItem: (k: string, v: string) => void (store[k] = v),
    removeItem: (k: string) => void delete store[k],
  } as Storage;
});

describe("game registry", () => {
  it("has one entry per game, each with its own id and address", () => {
    const ids = GAMES.map((g) => g.id);
    expect(new Set(ids).size).toBe(ids.length);
    const routes = GAMES.flatMap((g) => (g.route ? [g.route] : []));
    expect(new Set(routes).size).toBe(routes.length);
    expect(GAME_PAGES).toEqual(routes.map((r) => r.slice(1)));
    expect(game("mystery").name).toBe("Mystery circuit");
  });

  it("serves and lists every public address", () => {
    // a game added to the registry also needs its sitemap entry; its page is pre-rendered
    // (content/Landing.tsx), so a rewrite to the home page would only hide it
    for (const route of PUBLIC_ROUTES) {
      const loc = `<loc>https://lapdle.com${route}</loc>`;
      if (NOINDEX_ROUTES.includes(route)) expect(sitemap, `${route} kept out of public/sitemap.xml`).not.toContain(loc);
      else expect(sitemap, `${route} in public/sitemap.xml`).toContain(loc);
      expect(redirects, `${route} not rewritten in public/_redirects`).not.toMatch(new RegExp(`^${route}/?\\s`, "m"));
    }
  });

  it("retires Braking Point routes and redirects old links to Make the corner", () => {
    for (const prefix of ["", "/es"]) {
      for (const segment of ["", "/how-to-play"]) {
        const oldRoute = `${prefix}${segment}/braking-point`;
        const newRoute = `${prefix}${segment}/make-the-corner`;
        expect(PUBLIC_ROUTES).not.toContain(oldRoute);
        expect(sitemap).not.toContain(`<loc>https://lapdle.com${oldRoute}</loc>`);
        expect(redirects).toContain(`${oldRoute} ${newRoute} 301`);
      }
    }
  });

  it("lists every pre-rendered content page in the sitemap, and gives each game a guide", () => {
    for (const route of CONTENT_ROUTES) expect(sitemap, `${route} in public/sitemap.xml`).toContain(`<loc>https://lapdle.com${route}</loc>`);
    for (const g of GAMES) {
      expect(g.guide.intro.length, g.id).toBeGreaterThan(30);
      expect(g.guide.tips.length, g.id).toBeGreaterThanOrEqual(3);
    }
  });

  it("explains every game that has its own page", () => {
    for (const g of GAMES.filter((x) => x.route)) {
      expect(g.howTo?.steps.length, g.id).toBeGreaterThanOrEqual(2);
      expect(g.title, g.id).toMatch(/\| Lapdle$/);
    }
  });

  it("reports today's status, and the daily set's progress, from a fresh device", () => {
    for (const g of GAMES) expect(g.today().state, g.id).toBe("new");
    const p = todayProgress();
    expect(p.total).toBe(dailySet().length);
    expect(p.done).toBe(0);
    expect(p.items.map((i) => i.game.id)).toEqual(dailySet().map((g) => g.id));
  });

  it("swaps Pit stop for The Speed Detective on 1 January 2027, always five games", () => {
    const ids = (day: string) => dailySet(day).map((g) => g.id);
    expect(ids("2026-12-31")).toEqual(["quali", "mystery", "pit-stop", "higher-lower", "make-the-corner"]);
    expect(ids("2027-01-01")).toEqual(["quali", "mystery", "higher-lower", "make-the-corner", "speed-detective"]);
  });
});
