import { afterEach, describe, expect, it, vi } from "vitest";

/** the garage and the shop as this browser has them, the site built with or without the shop */
async function browser(shop: string, saved: Record<string, unknown>) {
  vi.resetModules();
  vi.stubEnv("VITE_SUPABASE_URL", "http://127.0.0.1:1");
  vi.stubEnv("VITE_SUPABASE_PUBLISHABLE_KEY", "x");
  vi.stubEnv("VITE_ACCOUNTS", "email");
  vi.stubEnv("VITE_SHOP", shop);
  const kept = new Map(Object.entries(saved).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
  vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
  return { kept, ...(await import("./shop")), ...(await import("./game3d/garage")) };
}
const car = (model: string) => ({ paint: "#1e5bc6", number: 44, model });
const pack = (y: string) => ["car", "nose", "rearWing", "rims"].map((x) => `${x}:${y}`);
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the garage's locks", () => {
  it("lock nothing without the shop", async () => {
    const b = await browser("", { "apex.garage": car("1992") });
    expect(b.loadGarage().model).toBe("1992");
    expect(b.CAR_MODELS.some(b.carLocked)).toBe(false);
    expect(b.kept.has("apex.kept")).toBe(false);
  });

  it("give a guest the free car, with their own colours, and remember the one they had", async () => {
    const b = await browser("on", { "apex.garage": car("1992") });
    expect(b.loadGarage()).toMatchObject({ model: "2026", paint: "#1e5bc6", number: 44 });
    b.saveGarage(b.loadGarage());
    expect(b.keptCar()).toBe("1992");
    // the server made it theirs: nothing left to remember
    b.saveItems(["car:1992"]);
    expect(b.keptCar()).toBe(null);
  });

  it("open what the account owns, and only that", async () => {
    const b = await browser("on", { "apex.session": "{}", "apex.items": pack("2023"), "apex.garage": car("2023") });
    expect(b.loadGarage().model).toBe("2023");
    expect(b.CAR_MODELS.filter((m) => !b.carLocked(m))).toEqual(["2026", "2023"]);
    b.saveItems([]);
    expect(b.loadGarage().model).toBe("2026");
  });

  it("leave a signed-in player's car alone until the server has answered", async () => {
    expect((await browser("on", { "apex.session": "{}", "apex.garage": car("1992") })).loadGarage().model).toBe("1992");
  });

  it("let anything be tried, and keep only what is theirs", async () => {
    const b = await browser("on", { "apex.session": "{}", "apex.items": ["nose:2023"], "apex.garage": car("2026") });
    const mine = b.loadGarage();
    const tried = { ...mine, model: "1992" as const, paint: "#ffffff", number: 7, parts: { ...mine.parts, frontWing: "2023" as const, rearWing: "1988" as const, rim: "1992" as const, tyre: "wet" as const } };
    const due = b.dueOn(tried, false);
    // (the 1992 car's own rims come with it)
    expect(due).toEqual([{ what: "car", pack: "1992" }, { what: "rearWing", pack: "1988" }]);
    expect(b.theirs(tried, due)).toMatchObject({ model: "2026", paint: "#1e5bc6", number: 7, parts: { frontWing: "2023", rearWing: "2026", rim: "own", tyre: "wet" } });
    // whatever was saved, no game gets a piece that isn't theirs
    b.saveGarage({ ...tried, model: "2026" });
    expect(b.loadGarage().parts).toMatchObject({ frontWing: "2023", rearWing: "2026", rim: "own", tyre: "wet" });
    // and a Christmas livery goes back to the paint they had
    expect(b.theirs({ ...mine, paint: "#0f5a36" }, b.dueOn(mine, true)).paint).toBe(b.loadGarage().paint);
  });

  it("count whole packs only towards the price of the six cars", async () => {
    const price = async (items: string[]) => (await browser("on", { "apex.session": "{}", "apex.items": items })).allCars()?.price;
    expect(await price([])).toBe(19.99);
    expect(await price(["car:1988", "nose:1992"])).toBe(19.99);
    expect(await price(pack("2023"))).toBe(16.99);
    expect(await price(["1988", "1992", "2004", "2009"].flatMap(pack))).toBe(7.99);
    expect(await price(["1988", "1992", "2004", "2009", "2020"].flatMap(pack))).toBe(undefined);
  });
});
