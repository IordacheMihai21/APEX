import { type CSSProperties, type KeyboardEvent as ReactKey, type MouseEvent as ReactMouse, type PointerEvent as ReactPointer, type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { type EngineKind, ENGINE_CREDIT, ENGINE_SPECS, ENGINES } from "../game3d/engines";
import { LapSound } from "../game3d/lapSound";
import { type Coloured, type GarageView, ROOM_SPOTS, type RoomSpot, SPOTS, type Spot, buildGarage } from "../game3d/garageScene";
import type { RackItem } from "../game3d/garageRack";
import { refreshInvites, useCommunity } from "../community";
import { type CarParts, type Finish, type Garage, CAR_MODELS, OWN_LOOKS, PIECE_YEARS, COMPOUNDS, COVERS, EXTRAS, FINISHES, FRONT_WINGS, LOOKS, NEON_LIVERY, NUMBER_STYLES, PATTERNS, PULSE_LIVERY, REAR_WINGS, RIM_COLOURS, RIMS, SIDEWALLS, TEAM_LOOKS, TYRES, PAINTS, dueOn, engineOf, isChampion, loadGarage, lookOf, numberToday, saveGarage, theirs, validNumber, wantedGarage } from "../game3d/garage";
import { myNickname, signedIn, syncGarageLook } from "../online";
import { t } from "../i18n";
import { CAR_PACKS, ITEM_COINS, SHOP_ON, carLocked, locked, thingCoins, want } from "../shop";
import { HOLIDAY_LIVERIES, holidaySeason, liveriesOwned } from "../game/holiday";
import { CarBill, CoinShop, PaidNote, type Purse, billOf, dueThings, fetchPurse, usePaid } from "./PackOffer";
import { Wheel } from "./Wheel";
import { canSharePicture } from "./ShareDay";
import { ChevronLeft, CoinMark, Locked, Minus, OwnColour, Person, Photo, Plus, Undo } from "./icons";

/**
 * The garage: the player's car on a mirror-black floor (game3d/garageScene.ts), filling the screen. It opens on the whole
 * room, where the car is changed for another year's or pressed to work on it. Then press a part of the car, or a tab, and the camera goes there with its choices standing on a rack in front of it, as things in 3D
 * (game3d/garageRack.ts): press one, or pull it up onto the car, and it goes on. The engine revs for as long as its pedal
 * is held. Kept on this device. Number 1 is only on offer to yesterday's fastest driver.
 */
const TABS = ["car", "paint", "tyres", "parts", "engine", "number"] as const;
type Tab = (typeof TABS)[number];
const TAB_OF: Record<Spot, Tab> = { number: "number", frontWing: "parts", rearWing: "parts", wheels: "tyres", halo: "parts", paint: "paint", engine: "engine" };
const VIEW_OF: Record<Tab, GarageView> = { car: "car", paint: "paint", tyres: "wheels", parts: "frontWing", engine: "engine", number: "number" };
/** where the camera goes for a part, and for a colour */
const PART_VIEW: Record<keyof CarParts, GarageView> = { frontWing: "frontWing", rearWing: "rearWing", halo: "halo", cover: "engine", extra: "engine", wheels: "wheels", tyre: "wheels", rim: "wheels", sidewall: "wheels", band: "wheels", rimColour: "wheels" };
const COLOUR_VIEW: Record<Coloured, GarageView> = { paint: "paint", paint2: "paint", ink: "paint", accent: "paint", wings: "frontWing", halo: "halo", helmet: "halo", visor: "halo" };
/** the colours of the 2026 car alone: the old ones have these parts in the body */
const MODERN: Coloured[] = ["accent", "wings", "halo"];
/** the racks behind the tabs that have them, the first open to begin with */
const RACKS = { paint: ["colour", "finish", "pattern", "teams", "looks"], tyres: ["band", "tyre", "sidewall", "rim", "rimColour", "wheels"], parts: ["frontWing", "rearWing", "halo", "cover", "extra"] } as const;
type RackId = (typeof RACKS)[keyof typeof RACKS][number];
/** one thing to pick: how it stands on the rack, and what picking it does */
interface Choice {
  id: string;
  name: string;
  item: RackItem;
  on: boolean;
  pick(): void;
  /** put back as it came: an arrow over the thing */
  undo?: boolean;
  /** a colour of the player's own: a colour picker instead of a press */
  mix?: (c: string) => void;
  /** not theirs yet: what to do for it, and where */
  locked?: { how: string; href: string };
  /** not bought yet (its price in coins): it goes on to be seen, and comes off again (garage.ts, theirs) */
  price?: string;
}
/** another year's car, in its own colours */
const bring = (x: Garage, m: Garage["model"]): Garage => (x.model === m ? x : { ...x, model: m, paint3: undefined, ...OWN_LOOKS[m], pattern: undefined, ink: undefined });
type Look = Pick<Garage, "paint" | "paint2"> & Partial<Pick<Garage, "pattern" | "ink" | "finish" | "colours">>;
const dressed = (x: Garage, l: Look): Garage => ({ ...x, paint: l.paint, paint2: l.paint2, paint3: undefined, pattern: l.pattern || undefined, ink: l.ink, finish: l.finish ?? "gloss", colours: l.colours ?? {} });
const wears = (g: Garage, l: Look) => g.paint === l.paint && g.paint2 === l.paint2 && g.pattern === (l.pattern || undefined) && g.finish === (l.finish ?? "gloss");
const LEDS = 15;
/** the garage keeps its own colours whatever the season's theme on the site */
const OWN = { "--color-night": "#08090b", "--color-board": "#14171b", "--color-line": "#2c3138", "--color-paint": "#f2f2ee", "--color-steel": "#a3aab4" } as CSSProperties;

/** a choice with a bar under it that lights when it's the one on the car */
function Pick({ on, className = "", children, ...rest }: { on: boolean; className?: string; children: ReactNode } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button type="button" aria-pressed={on} className={`gar-pick relative shrink-0 text-left ${className}`} {...rest}>
      {children}
    </button>
  );
}

/** The way to the account (/garage only), and the account itself: its menu along the bottom, its pages beside the car. */
export interface GarageAccount {
  href: string;
  label: string;
  /** set while the account is open */
  panel?: ReactNode;
  back(): void;
}

export function Garage3D({ onClose, account }: { onClose: () => void; account?: GarageAccount }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const dock = useRef<HTMLDivElement>(null);
  const scene = useRef<ReturnType<typeof buildGarage> | null>(null);
  const pins = useRef<Partial<Record<Spot | RoomSpot, HTMLButtonElement | null>>>({});
  // (back from signing in: the car they were trying is there again)
  const [g, setG] = useState<Garage>(() => wantedGarage() ?? loadGarage());
  useEffect(() => want(null), []);
  // dev builds: set any look from a script (for recordings of liveries the palette doesn't offer)
  if (import.meta.env.DEV) (window as unknown as { __garageSet: typeof setG }).__garageSet = setG;
  const [champion, setChampion] = useState(false);
  const [tab, setTab] = useState<Tab>("car");
  /** up at the car, working on it; before that, the whole room */
  const [inside, setInside] = useState(false);
  /** the prize wheel or the coins, in place of the room's choice of cars */
  const [page, setPage] = useState<"wheel" | "coins" | null>(null);
  const away = page !== null;
  const [purse, setPurse] = useState<Purse | null>(null);
  /** how many coins were missing for the thing they came to buy some for */
  const [need, setNeed] = useState(0);
  const count = () => void (SHOP_ON && signedIn() && fetchPurse().then((p) => p && setPurse(p)));
  useEffect(count, []);
  const getCoins = (missing = 0) => {
    setNeed(missing);
    setPage("coins");
  };
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState(false);
  const [typed, setTyped] = useState(() => (g.number ? String(g.number) : ""));
  const { friends } = useCommunity();
  const own = liveriesOwned();
  // (a holiday livery already on the saved car was earned here, whatever the server knows of it)
  const [worn] = useState(() => HOLIDAY_LIVERIES.find((l) => wears(loadGarage(), l))?.id);
  if (worn) own.add(worn);
  const paid = usePaid(() => count());
  // (after half a minute the list is back: the server refuses a second payment for the same thing)
  const waiting = !!paid && !paid.order && !paid.slow;
  /** what on the car isn't theirs: it can be worked on and looked at, but is neither saved nor raced */
  const holiday = HOLIDAY_LIVERIES.find((l) => !own.has(l.id) && wears(g, l)) ?? (g.pattern && !HOLIDAY_LIVERIES.some((l) => own.has(l.id) && l.pattern === g.pattern) ? HOLIDAY_LIVERIES.find((l) => l.pattern === g.pattern) : undefined);
  const due = SHOP_ON ? dueOn(g, !!holiday) : [];
  const dueCost = billOf(dueThings(due, holiday?.id));
  const modern = g.model === "2026";
  const [picked, setArea] = useState<Coloured>("paint");
  const partsOn = RACKS.parts.filter((p) => modern || p === "cover" || p === "extra" || (SHOP_ON && p !== "halo"));
  /** the wall says whose garage it is: the name typed here, else the one on the boards */
  const wallName = g.name?.trim() || myNickname();

  const [racks, setRacks] = useState<Record<keyof typeof RACKS, RackId>>({ paint: "colour", tyres: "band", parts: "frontWing" });

  const open = (next: Tab, view?: GarageView) => {
    setTab(next);
    setInside(true);
    document.getElementById(`gar-tab-${next}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
    const at = next === "parts" ? partsOn.find((p) => p === racks.parts) ?? partsOn[0] : null;
    scene.current?.look(view ?? (at ? PART_VIEW[at] : VIEW_OF[next]));
  };
  const atAccount = !!account?.panel;
  const leave = () => {
    if (atAccount) return account!.back();
    setPage(null);
    setTab("car");
    setInside(false);
    scene.current?.look("room");
    root.current?.focus();
  };
  const onEnter = useRef(() => {});
  onEnter.current = () => void (atAccount || away || open("car"));
  const onSpot = useRef<(s: Spot | RoomSpot) => void>(() => {});
  onSpot.current = (s) => {
    if (atAccount || away) return;
    if (s === "tyres") return open("tyres");
    if (s === "wings") return open("parts");
    if (s === "wall") return open("number", "car");
    if (s === "paint") setArea("paint");
    if (s === "frontWing" || s === "rearWing" || s === "halo") setRacks((x) => ({ ...x, parts: s }));
    open(TAB_OF[s], s);
  };

  useEffect(() => { void refreshInvites(); }, []);
  useEffect(() => {
    let live = true;
    void isChampion().then((c) => live && setChampion(c));
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    const s = (scene.current = buildGarage(canvas.current!, { spot: (x) => onSpot.current(x), enter: () => onEnter.current(), ready: setReady }));
    s.spots((id, x, y, seen) => {
      const pin = pins.current[id];
      if (!pin) return;
      pin.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
      pin.dataset.seen = String(seen);
      pin.dataset.flip = String(x > innerWidth * 0.62);
      pin.tabIndex = seen ? 0 : -1;
    });
    // on a wide screen the account's page stands to the right of the car (.gar-account in index.css)
    const ro = new ResizeObserver(() => {
      const page = dock.current?.querySelector<HTMLElement>(".gar-account");
      s.cover(dock.current?.offsetHeight ?? 0, page && getComputedStyle(page).position === "absolute" ? page.offsetWidth + 28 : 0);
    });
    ro.observe(dock.current!);
    // the page behind doesn't scroll or take the focus while the garage is open
    const before = document.activeElement as HTMLElement | null;
    root.current?.focus();
    return () => {
      ro.disconnect();
      s.dispose();
      scene.current = null;
      before?.focus?.();
    };
  }, []);

  useEffect(() => {
    setTab("car");
    setInside(false);
    setPage(null);
    scene.current?.look(atAccount ? "car" : "room");
  }, [atAccount]);

  useEffect(() => {
    scene.current?.set(lookOf(g), numberToday(g, champion), wallName);
    saveGarage(theirs(g, due));
    // a colour being mixed changes many times a second: the board hears of the last one
    const id = window.setTimeout(() => void syncGarageLook(), 800);
    return () => window.clearTimeout(id);
  }, [g, champion, wallName]);
  // closed before that: the last look still goes
  useEffect(() => () => void syncGarageLook(), []);
  // the theme's snow and lights stand still behind it (index.css)
  useEffect(() => {
    const page = document.documentElement.classList;
    page.add("full-3d");
    return () => page.remove("full-3d");
  }, []);

  // ---- the engine: picked, it goes up through the gears by itself; the pedal is the player's own foot
  const run = useRef<{ sound: LapSound; timer: number; v: number; foot: boolean; script: number; idle: number } | null>(null);
  const [running, setRunning] = useState(false);
  const [quiet, setQuiet] = useState(false);
  const leds = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLSpanElement>(null);
  const rpm = useRef<HTMLSpanElement>(null);
  const dial = (lit: number, gearNow: string, revsNow: string) => {
    leds.current?.style.setProperty("--lit", String(lit));
    if (gear.current) gear.current.textContent = gearNow;
    if (rpm.current) rpm.current.textContent = revsNow;
  };
  const stop = () => {
    if (!run.current) return;
    window.clearInterval(run.current.timer);
    run.current.sound.dispose();
    run.current = null;
    scene.current?.run(0, 0, false);
    dial(0, "N", "0");
    setRunning(false);
  };
  useEffect(() => stop, []);
  const fire = (engine: EngineKind, script: number) => {
    stop();
    const sound = new LapSound(engine);
    setQuiet(sound.isMuted);
    let last = performance.now();
    const r = { sound, timer: 0, v: 0, foot: false, script, idle: 0 };
    void sound.start();
    r.timer = window.setInterval(() => {
      const now = performance.now();
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      r.script = Math.max(0, r.script - dt);
      const on = r.foot || r.script > 0;
      r.v = on ? r.v + (88 - r.v) * (1 - Math.exp(-dt / 2.4)) : Math.max(0, r.v - 34 * dt);
      if (on && r.v < 20) r.v = 20;
      r.idle = on || r.v > 0 ? 0 : r.idle + dt;
      if (r.idle > 2.6) return stop();
      if (r.idle > 1.4) return sound.fade();
      sound.update(r.v, on ? 5 : r.v > 0 ? -34 : 0, { distance: 5, onboard: true }, 0);
      const { revs, gear: k } = sound.dial;
      const share = Math.max(0, (revs - 0.5) / 0.47);
      scene.current?.run(revs, r.v, !on && r.v > 0);
      dial(Math.round(Math.min(1, share) * LEDS), r.v > 0 ? String(k) : "N", String(Math.round((revs * ENGINE_SPECS[engine].max) / 50) * 50));
    }, 33);
    run.current = r;
    setRunning(true);
  };
  const press = (on: boolean) => {
    if (on && !run.current) fire(engineOf(g), 0);
    if (run.current) {
      run.current.foot = on;
      if (on) run.current.script = 0;
      run.current.sound.resume();
    }
  };
  const pickEngine = (engine: EngineKind | undefined) => {
    setG((x) => ({ ...x, engine }));
    fire(engineOf({ ...g, engine }), 4.4);
  };
  // away from the engine, it is switched off
  useEffect(() => {
    if (tab !== "engine") stop();
  }, [tab]);

  const engineName: Record<EngineKind, string> = { hybrid: t("V6 hybrid"), v8: "V8", v10: "V10", v12: "V12", turbo: t("V6 turbo") };
  const ownEngine = (model: Garage["model"]) => engineName[engineOf({ ...g, model, engine: undefined })];
  const recording = ENGINE_CREDIT[engineOf(g)];

  const pickNumber = (s: string) => {
    const clean = s.replace(/\D/g, "").slice(0, 2);
    setTyped(clean);
    const n = Number(clean);
    setG((x) => ({ ...x, number: validNumber(n) ? n : null }));
  };
  const step = (by: number) => {
    const n = g.number ?? (by > 0 ? 1 : 100);
    pickNumber(String(n + by > 99 ? 2 : n + by < 2 ? 99 : n + by));
  };
  const bad = typed !== "" && !validNumber(Number(typed));

  const setPart = <K extends keyof CarParts>(k: K, v: CarParts[K]) => setG((x) => ({ ...x, parts: { ...x.parts, [k]: v } }));
  /** the rain tyres came with their own marking: green and blue, until another is picked */
  const withTread = (p: CarParts, tyre: CarParts["tyre"]): CarParts => {
    const rain = { inter: "#2fa84f", wet: "#2f8be6" } as const;
    return { ...p, tyre, band: tyre in rain ? rain[tyre as keyof typeof rain] : Object.values<string | undefined>(rain).includes(p.band) ? undefined : p.band };
  };
  const partName: Record<string, string> = {
    "2026": "2026", "1980s": t("1980s"), "1990s": t("1990s"), "2000s": t("2000s"), "2010s": t("2010s"), spoon: t("2010s"), high: t("High downforce"), low: t("Low downforce"),
    own: t("The car's own"), fin: t("Shark fin"), airbox: t("Tall airbox"), none: t("None"), t: t("T-wing"), x: t("X-wings"),
    slick: t("Slick"), grooved: t("Grooved"), inter: t("Intermediate"), wet: t("Full wet"),
    band: t("Band"), arcs: t("Arcs"), letters: t("Lettering"), wall: t("Broad wall"), plain: t("Plain"),
    five: t("Five-spoke"), mesh: t("Mesh"), ten: t("Ten-spoke"), fan: t("Bladed"), cover: t("Closed cover"),
  };
  const row = <V,>(label: string, options: readonly V[], now: V, name: (v: V) => ReactNode, set: (v: V) => void) => (
    <fieldset className={`shrink-0 ${options.length < 3 ? "gar-half" : ""}`}>
      <legend className="gar-legend">{label}</legend>
      <div className="flex">
        {options.map((v) => (
          <Pick key={String(v)} on={now === v} className="gar-tile flex min-h-12 items-center gap-2.5 px-4 text-[14px] font-semibold whitespace-nowrap" onClick={() => set(v)}>
            {name(v)}
          </Pick>
        ))}
      </div>
    </fieldset>
  );
  // ---- the colours: one palette, and which part of the car it paints
  const areas = (["paint", "paint2", "ink", "accent", "wings", "halo", "helmet", "visor"] as Coloured[]).filter((a) => (a === "ink" ? !!g.pattern : modern || !MODERN.includes(a)));
  const area = areas.includes(picked) ? picked : "paint";
  const areaName: Record<Coloured, string> = { paint: t("Main"), paint2: t("Second"), ink: t("Pattern"), accent: t("Side line"), wings: t("Wings"), halo: t("Halo"), helmet: t("Helmet"), visor: t("Visor") };
  const ownColour = (a: Exclude<Coloured, "paint" | "paint2" | "ink">) => ({ accent: "#f2f2ee", wings: g.paint2, halo: g.paint2, helmet: g.paint, visor: "#101418" })[a];
  const colourOf = (a: Coloured): string => (a === "paint" || a === "paint2" ? g[a] : a === "ink" ? (g.ink ?? "#ffffff") : (g.colours[a] ?? ownColour(a)));
  const colour = (a: Coloured, c: string | undefined) =>
    setG((x) => {
      // (the holiday patterns go with their liveries: another main colour takes them off)
      if (a === "paint") return { ...x, paint: c!, paint3: undefined, pattern: x.pattern && x.pattern < 4 ? undefined : x.pattern };
      if (a === "paint2" || a === "ink") return { ...x, [a]: c };
      const { [a]: _, ...rest } = x.colours;
      return { ...x, colours: c ? { ...rest, [a]: c } : rest };
    });
  const withPattern = (x: Garage, p: number | undefined): Garage => ({ ...x, pattern: p, ink: p ? (x.pattern && x.ink ? x.ink : x.paint2) : undefined });
  const patternName: Record<number, string> = { 4: t("Racing stripes"), 5: t("Chequers"), 6: t("Fade"), 7: t("Camouflage"), 8: t("Dazzle"), 9: t("Halftone") };
  const finishName: Record<Finish, string> = { gloss: t("Gloss"), satin: t("Satin"), matte: t("Matte"), metallic: t("Metallic"), chrome: t("Chrome"), flip: t("Colour-shift") };

  const wear = (l: Look) => setG((x) => dressed(x, l));
  const wearing = (l: Look) => wears(g, l);
  const liveries = [
    { id: "pulse", name: t("Pulse"), ...PULSE_LIVERY, pattern: 0, ink: undefined, has: friends >= 1, how: t("Invite one friend who plays"), href: "/team" },
    { id: "neon", name: t("Neon"), ...NEON_LIVERY, pattern: 0, ink: undefined, has: friends >= 3, how: t("Invite three friends who play"), href: "/team" },
    ...(SHOP_ON || holidaySeason() || own.size > 0
      ? HOLIDAY_LIVERIES.map((l) => ({ ...l, name: t(l.name), has: own.has(l.id), how: l.id === "candy" ? t("Send a friend a gift lap") : t("In the Advent Garage"), href: "/" }))
      : []),
  ];

  // ---- the rack: what stands on it for the group that is open
  /** the car in these colours, as a scale model */
  const model = (x: Partial<Garage>): RackItem => ({ kind: "car", look: { ...lookOf({ ...g, ...x }), parts: undefined, numberStyle: undefined } });
  const inLook = (l: Look) => model({ paint: l.paint, paint2: l.paint2, paint3: undefined, pattern: l.pattern || undefined, ink: l.ink, finish: l.finish ?? "gloss", colours: l.colours ?? {} });
  /** paint samples: the colours on offer, one mixed by the player, and `own`, the colour it has when none is picked */
  const samples = (colours: string[], now: string, set: (c: string) => void, own?: { colour: string; on: boolean; do(): void }): Choice[] => {
    const mixed = !own?.on && !colours.includes(now);
    const paint = (c: string): RackItem => ({ kind: "paint", colour: c, finish: g.finish });
    return [
      ...(own ? [{ id: "own", name: t("As it was"), item: paint(own.colour), on: own.on, pick: own.do, undo: true }] : []),
      ...colours.map((c) => ({ id: c, name: t(COLOUR_NAME[c] ?? c), item: paint(c), on: !own?.on && now === c, pick: () => set(c) })),
      { id: "mix", name: t("Mix your own"), item: paint(mixed ? now : "#8d939b"), on: mixed, pick: () => {}, mix: set },
    ];
  };
  const wheel = (p: Partial<CarParts>): RackItem => ({ kind: "wheel", parts: { ...g.parts, ...p } });
  /** the values of one part, each a thing on the rack */
  const options = <K extends keyof CarParts>(k: K, all: readonly CarParts[K][], now: CarParts[K], item: (v: CarParts[K]) => RackItem, name = (v: CarParts[K]) => partName[String(v)]): Choice[] =>
    all.map((v) => ({ id: String(v), name: name(v), item: item(v), on: now === v, pick: () => setPart(k, v) }));
  const partOf = (part: "frontWing" | "rearWing" | "cover" | "extra") => (v: unknown): RackItem => ({ kind: "part", part, style: String(v) });
  /** the packs' pieces, after the ones anyone can have */
  const sold = (part: "frontWing" | "rearWing" | "rim", item: "nose" | "rearWing" | "rims"): Choice[] =>
    (SHOP_ON ? CAR_PACKS.filter((y) => y !== g.model) : []).map((y) => ({
      id: `pack-${y}`, name: y, item: part === "rim" ? wheel({ rim: y }) : { kind: "picture", at: part, src: `/cars/pack-${item}-${y}.webp` }, on: g.parts[part] === y, pick: () => setPart(part, y),
      price: locked(`${item}:${y}`) ? String(ITEM_COINS[item]) : undefined,
    }));
  /** an old car's nose or rear wing as it came */
  const itsOwn = (part: "frontWing" | "rearWing", item: "nose" | "rearWing"): Choice =>
    ({ id: "own", name: t("The car's own"), item: { kind: "picture", at: part, src: `/cars/pack-${item}-${g.model}.webp` }, on: !PIECE_YEARS.some((y) => y === g.parts[part] && y !== g.model), pick: () => setPart(part, "2026") });
  const choices = (id: RackId): Choice[] => {
    switch (id) {
      case "colour": {
        const free = area !== "paint" && area !== "paint2" && area !== "ink" ? area : null;
        return samples([...PAINTS, "#3b4048", "#c9a227", "#0d2a5c"], colourOf(area), (c) => colour(area, c), free ? { colour: ownColour(free), on: !g.colours[free], do: () => colour(free, undefined) } : undefined);
      }
      case "finish":
        return FINISHES.map((f) => ({ id: f, name: finishName[f], item: { kind: "paint", colour: g.paint, finish: f }, on: g.finish === f, pick: () => setG((x) => ({ ...x, finish: f })) }));
      case "pattern":
        return [undefined, ...PATTERNS].map((p) => ({ id: String(p), name: p ? patternName[p] : t("None"), item: model(withPattern(g, p)), on: g.pattern === p, pick: () => setG((x) => withPattern(x, p)) }));
      case "teams":
        return TEAM_LOOKS.map((l) => ({ id: l.id, name: t(l.name), item: inLook(l), on: wearing(l), pick: () => wear(l) }));
      case "looks": {
        const own = OWN_LOOKS[g.model];
        return [
          { id: "own", name: t("Its own colours"), item: model({ ...own, pattern: undefined, ink: undefined, colours: {} }), on: wearing(own), pick: () => { wear(own); setG((x) => ({ ...x, ...own })); } },
          ...LOOKS.map((l) => ({ id: l.id, name: t(l.name), item: inLook(l), on: wearing(l), pick: () => wear(l) })),
          ...liveries.map((l) => ({ id: l.id, name: l.name, item: inLook(l), on: wearing(l), pick: () => wear(l), ...(l.has ? {} : SHOP_ON && l.id !== "pulse" && l.id !== "neon" ? { price: String(ITEM_COINS.livery) } : { locked: { how: l.how, href: l.href } }) })),
        ];
      }
      case "band":
        return [
          { id: "own", name: t("As it was"), item: wheel({ band: undefined }), on: !g.parts.band, pick: () => setPart("band", undefined), undo: true },
          ...COMPOUNDS.map(([c, name]) => ({ id: c, name: t(name), item: wheel({ band: c }), on: g.parts.band === c, pick: () => setPart("band", c) })),
          { id: "mix", name: t("Mix your own"), item: wheel({ band: g.parts.band ?? "#e8121b" }), on: !!g.parts.band && !COMPOUNDS.some(([c]) => c === g.parts.band), pick: () => {}, mix: (c) => setPart("band", c) },
        ];
      case "tyre":
        return TYRES.map((v) => ({ id: v, name: partName[v], item: wheel(withTread(g.parts, v)), on: g.parts.tyre === v, pick: () => setG((x) => ({ ...x, parts: withTread(x.parts, v) })) }));
      case "sidewall":
        return options("sidewall", SIDEWALLS, g.parts.sidewall ?? (modern || g.model === "2023" ? "arcs" : "letters"), (sidewall) => wheel({ sidewall }));
      case "rim":
        return [...options("rim", RIMS, g.parts.rim === g.model ? "own" : g.parts.rim, (rim) => wheel({ rim })), ...sold("rim", "rims")];
      case "rimColour":
        return [
          { id: "own", name: t("As it was"), item: wheel({ rimColour: undefined }), on: !g.parts.rimColour, pick: () => setPart("rimColour", undefined), undo: true },
          ...RIM_COLOURS.map((c) => ({ id: c, name: t(COLOUR_NAME[c] ?? c), item: wheel({ rimColour: c }), on: g.parts.rimColour === c, pick: () => setPart("rimColour", c) })),
          { id: "mix", name: t("Mix your own"), item: wheel({ rimColour: g.parts.rimColour ?? RIM_COLOURS[0] }), on: !!g.parts.rimColour && !RIM_COLOURS.includes(g.parts.rimColour), pick: () => {}, mix: (c) => setPart("rimColour", c) },
        ];
      case "wheels":
        return options("wheels", [18, 13], g.parts.wheels, (wheels) => wheel({ wheels }), (v) => (v === 18 ? t("18-inch") : t("13-inch")));
      case "halo":
        return [true, false].map((v) => ({ id: String(v), name: v ? t("On") : t("Off"), item: { kind: "part", part: "halo", style: v ? "own" : "none" }, on: g.parts.halo === v, pick: () => setPart("halo", v) }));
      case "frontWing":
        return [...(modern ? options(id, FRONT_WINGS, g.parts.frontWing, partOf(id)) : [itsOwn(id, "nose")]), ...sold(id, "nose")];
      case "rearWing":
        return [...(modern ? options(id, REAR_WINGS, g.parts.rearWing, partOf(id)) : [itsOwn(id, "rearWing")]), ...sold(id, "rearWing")];
      case "cover":
        return options(id, COVERS, g.parts.cover, partOf(id));
      case "extra":
        return options(id, EXTRAS, g.parts.extra, partOf(id));
    }
  };
  const rackName: Record<RackId, string> = {
    colour: t("Colour"), finish: t("Finish"), pattern: t("Pattern"), teams: t("2026 grid"), looks: t("Liveries"),
    band: t("Compound colour"), tyre: t("Tread"), sidewall: t("Sidewall"), rim: t("Rims"), rimColour: t("Rim colour"), wheels: t("Rim size"),
    frontWing: t("Front wing"), rearWing: t("Rear wing"), halo: t("Halo"), cover: t("Engine cover"), extra: t("Extra wings"),
  };
  const racked = tab in RACKS ? (tab as keyof typeof RACKS) : null;
  const groups: readonly RackId[] = racked === "parts" ? partsOn : racked ? RACKS[racked].filter((x) => modern || x !== "wheels") : [];
  const rackId = racked ? (groups.includes(racks[racked]) ? racks[racked] : groups[0]) : null;
  const rack = rackId ? choices(rackId) : [];
  const chosen = rack.findIndex((c) => c.on);
  const rackKey = rackId && ready ? `${rackId}|${JSON.stringify(rack.map((c) => c.item))}` : "";
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scene.current?.rack.show(rackKey ? rack.map((c) => c.item) : [], () => {
      const el = strip.current;
      const first = el?.firstElementChild as HTMLElement | null;
      if (!el || !first) return null;
      const r = el.getBoundingClientRect();
      const b = first.getBoundingClientRect();
      return { left: r.left, right: r.right, top: b.top, ledge: b.bottom - 38, shade: dock.current!.getBoundingClientRect().top - 30, first: b.left, each: b.width };
    });
  }, [rackKey]);
  useEffect(() => scene.current?.rack.select(chosen), [chosen, rackKey]);
  // what is on the car is in sight when its rack opens
  useEffect(() => {
    const el = strip.current;
    const it = el?.children[Math.max(0, chosen)] as HTMLElement | undefined;
    if (el && it) el.scrollLeft = it.offsetLeft - (el.clientWidth - it.offsetWidth) / 2;
  }, [rackId, area]);
  const openRack = (id: RackId) => {
    setRacks((x) => ({ ...x, [racked!]: id }));
    scene.current?.look(id in PART_VIEW ? PART_VIEW[id as keyof CarParts] : id === "colour" ? COLOUR_VIEW[area] : "paint");
  };
  /** it doesn't go onto the car from here */
  const fixed = (c: Choice) => !!c.mix || !!c.locked;
  /** onto the car: pressed, or let go over it */
  const take = (i: number, drop?: { x: number; y: number }) => {
    const c = rack[i];
    if (fixed(c) || c.on) return;
    scene.current?.take(i, c.item, rackId === "colour" ? area : "paint", drop);
    c.pick();
  };
  /** a thing pulled up off the rack goes with the pointer; a mouse also slides the rack sideways */
  const grab = useRef<{ i: number; x: number; y: number; from: number; how: "" | "carry" | "slide" } | null>(null);
  const moved = useRef(false);
  const grabbing = (i: number) => ({
    onPointerEnter: (e: ReactPointer) => { if (e.pointerType === "mouse") scene.current?.rack.hover(i); },
    onPointerLeave: () => scene.current?.rack.hover(-1),
    onPointerDown: (e: ReactPointer) => {
      moved.current = false;
      if (e.button === 0) grab.current = { i, x: e.clientX, y: e.clientY, from: strip.current!.scrollLeft, how: "" };
    },
    onPointerMove: (e: ReactPointer<HTMLElement>) => {
      const a = grab.current;
      if (!a) return;
      const [dx, dy] = [e.clientX - a.x, e.clientY - a.y];
      if (!a.how) {
        if (dy < -10 && -dy > Math.abs(dx) && !fixed(rack[i]) && !rack[i].on) a.how = "carry";
        else if (e.pointerType === "mouse" && Math.abs(dx) > 8) a.how = "slide";
        else return;
        moved.current = true;
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      if (a.how === "carry") scene.current?.rack.hold({ i, x: e.clientX, y: e.clientY });
      else strip.current!.scrollLeft = a.from - dx;
    },
    onPointerUp: (e: ReactPointer) => {
      const a = grab.current;
      grab.current = null;
      if (a?.how !== "carry") return;
      // let go over the rack: put back
      if (e.clientY < strip.current!.getBoundingClientRect().top - 20) take(i, { x: e.clientX, y: e.clientY });
      else scene.current?.rack.hold(null);
    },
    onPointerCancel: () => {
      grab.current = null;
      scene.current?.rack.hold(null);
    },
    onClick: (e: ReactMouse) => {
      if (moved.current && e.detail) return e.preventDefault();
      take(i);
    },
  });
  const rackKeys = (e: ReactKey) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const now = (e.target as HTMLElement).closest(".gar-item");
    const next = by > 0 ? now?.nextElementSibling : by ? now?.previousElementSibling : null;
    if (!next) return;
    e.preventDefault();
    (next.matches("label") ? next.querySelector("input")! : (next as HTMLElement)).focus();
  };

  /** (back to their own car after trying another: in the colours they left it in) */
  const bringCar = (m: Garage["model"]) =>
    setG((x) => {
      const { model: mine, paint, paint2, paint3, pattern, ink, finish, colours } = loadGarage();
      return x.model !== m && m === mine && carLocked(x.model) ? { ...x, model: m, paint, paint2, paint3, pattern, ink, finish, colours } : bring(x, m);
    });
  /** from the wheel straight onto the car */
  const usePrize = (prize: string) => {
    const [kind, id] = prize.split(":");
    setPage(null);
    if (kind === "livery") {
      wear(HOLIDAY_LIVERIES.find((l) => l.id === id)!);
      return open("paint");
    }
    const year = id as (typeof PIECE_YEARS)[number];
    if (kind === "car" || kind === "pack") {
      bringCar(year);
      return open("car");
    }
    const part = ({ nose: "frontWing", rearWing: "rearWing", rims: "rim" } as const)[kind as "nose"];
    setPart(part, year);
    if (kind === "rims") setRacks((x) => ({ ...x, tyres: "rim" }));
    else setRacks((x) => ({ ...x, parts: part as "frontWing" }));
    open(kind === "rims" ? "tyres" : "parts", PART_VIEW[part]);
  };
  const yearLabel = (m: Garage["model"]) => (carLocked(m) ? t("{year}, locked: try it", { year: m }) : undefined);

  const photo = async () => {
    const blob = await scene.current?.picture();
    if (!blob) return;
    const name = `lapdle-garage-${g.model}.png`;
    if (canSharePicture() && matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ files: [new File([blob], name, { type: "image/png" })], text: t("My car on lapdle.com") });
        return;
      } catch (e) {
        if ((e as Error)?.name === "AbortError") return;
      }
    }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  const tabName: Record<Tab, string> = { car: t("Car"), paint: t("Paint"), tyres: t("Tyres"), parts: t("Parts"), engine: t("Engine"), number: t("Number") };
  const spotName: Record<Spot | RoomSpot, string> = { tyres: t("Tyres"), wings: t("Parts"), wall: t("Number and name"), number: t("Number"), frontWing: t("Front wing"), rearWing: t("Rear wing"), wheels: t("Wheels"), halo: t("Halo"), paint: t("Paint"), engine: t("Engine") };
  const onKey = (e: ReactKey) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      if (inside || atAccount || away) leave();
      else onClose();
    }
    if (e.key !== "Tab" || !root.current) return;
    // the focus stays in the garage
    const all = [...root.current.querySelectorAll<HTMLElement>("button, a[href], input, canvas")].filter((x) => x.tabIndex >= 0 && x.offsetParent && !(x as HTMLButtonElement).disabled);
    const [first, last] = [all[0], all[all.length - 1]];
    if (e.shiftKey ? document.activeElement === first || document.activeElement === root.current : document.activeElement === last) {
      e.preventDefault();
      (e.shiftKey ? last : first)?.focus();
    }
  };
  const tabKeys = (e: ReactKey) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!by) return;
    e.preventDefault();
    const next = TABS[(TABS.indexOf(tab) + by + TABS.length) % TABS.length];
    open(next);
    document.getElementById(`gar-tab-${next}`)?.focus();
  };

  // (a portal: the page's own layers, the holiday hat among them, would sit on top)
  return createPortal(
    <div ref={root} tabIndex={-1} onKeyDown={onKey} className="gar fixed inset-0 z-50 overflow-hidden bg-night text-paint outline-none" style={{ ...OWN, "--car": g.paint } as CSSProperties} role="dialog" aria-modal="true" aria-label={t("Garage")}>
      <canvas ref={canvas} tabIndex={0} className="absolute inset-0 h-full w-full cursor-grab touch-none active:cursor-grabbing" aria-label={inside ? t("Your car. Drag or use the arrow keys to look round it, plus and minus to zoom.") : t("Your garage. Press the car to work on it.")} />

      {/* the parts of the car to press, from the whole view */}
      <div className={inside && tab === "car" && ready ? "" : "hidden"}>
        {SPOTS.filter((s) => modern || TAB_OF[s] !== "parts" || (SHOP_ON && s !== "halo")).map((s) => (
          <button key={s} type="button" ref={(el) => { pins.current[s] = el; }} className="gar-pin" onClick={() => onSpot.current(s)}>
            <span>{spotName[s]}</span>
          </button>
        ))}
      </div>

      <div className={!inside && !atAccount && !away && !due.length && !paid && ready ? "" : "hidden"}>
        {ROOM_SPOTS.map((s) => (
          <button key={s} type="button" ref={(el) => { pins.current[s] = el; }} className="gar-pin gar-pin-room" onClick={() => onSpot.current(s)}>
            <span>{spotName[s]}</span>
          </button>
        ))}
      </div>

      <header className="gar-top pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-4 p-4 sm:p-7">
        <div className="gar-title" data-small={atAccount || (inside && tab !== "car")}>
          <h2 key={g.model} className="gar-year wide">{g.model}</h2>
          <p className="mt-1 text-[14px] font-semibold text-steel sm:text-[16px]" role="status">
            {ready ? engineName[engineOf(g)] : t("Bringing the car in")}
          </p>
        </div>
        <div className="pointer-events-auto flex gap-2">
          {(inside || atAccount || away) && (
            <button type="button" className="gar-tool" onClick={leave} aria-label={t("Back to the whole garage")} title={t("Back to the whole garage")}>
              <ChevronLeft className="h-5 w-5" />
              <span className="hidden pr-1 text-[15px] font-semibold sm:inline">{t("Garage")}</span>
            </button>
          )}
          {account && !inside && !atAccount && !away && (
            <a className="gar-tool" href={account.href} aria-label={account.label} title={account.label}>
              <Person className="h-5 w-5" />
              <span className="hidden pr-1 text-[15px] font-semibold sm:inline">{account.label}</span>
            </a>
          )}
          {SHOP_ON && !inside && !atAccount && !away && (
            <button type="button" className="gar-tool gar-due text-[15px] font-semibold" onClick={() => getCoins()} aria-label={purse ? t("Coins: you have {n}", { n: purse.coins }) : t("Coins")} title={t("Coins")}>
              <CoinMark className="h-5 w-5" />
              <span className="pr-1">{purse ? purse.coins : t("Coins")}</span>
            </button>
          )}
          <button type="button" className="gar-tool" onClick={photo} disabled={!ready} aria-label={t("Save a picture of the car")} title={t("Save a picture of the car")}>
            <Photo className="h-5 w-5" />
            {saved && <span className="pr-1 text-[14px] font-semibold">{t("Saved")}</span>}
          </button>
          {inside && due.length > 0 && (
            <button type="button" className="gar-tool gar-due text-[15px] font-semibold" onClick={leave} aria-label={t("To buy: {price}. See the list", { price: t("{n} coins", { n: dueCost }) })}>
              <Locked className="h-4 w-4" />
              <span className="pr-1">{dueCost}</span>
              <CoinMark className="h-4 w-4" />
            </button>
          )}
          {/* (with something to buy on the car, the list first) */}
          <button type="button" className={`gar-tool px-5 text-[15px] font-bold ${inside ? "bg-paint! text-night" : ""}`} onClick={() => { stop(); if (inside && due.length) leave(); else onClose(); }}>
            {t("Done")}
          </button>
        </div>
      </header>

      <div ref={dock} data-rack={!!rackId} className="gar-dock absolute inset-x-0 bottom-0">
        {atAccount ? (
          account!.panel
        ) : inside ? (
        <>
        <div role="tablist" aria-label={t("Garage")} className="flex gap-1 overflow-x-auto px-3 sm:px-6" onKeyDown={tabKeys}>
          {TABS.map((x) => (
            <button key={x} id={`gar-tab-${x}`} type="button" role="tab" aria-selected={tab === x} aria-controls="gar-tray" tabIndex={tab === x ? 0 : -1} className="gar-tab wide" onClick={() => open(x)}>
              {tabName[x]}
            </button>
          ))}
        </div>

        {rackId ? (
          <div id="gar-tray" role="tabpanel" aria-labelledby={`gar-tab-${tab}`}>
            <div className="gar-groups" role="group" aria-label={tabName[tab]}>
              {groups.map((x) => (
                <button key={x} type="button" className="gar-group" aria-pressed={x === rackId} onClick={() => openRack(x)}>
                  {rackName[x]}
                </button>
              ))}
            </div>
            {rackId === "colour" && (
              <div className="gar-groups" role="group" aria-label={t("Which part to paint")}>
                {areas.map((a) => (
                  <button key={a} type="button" className="gar-area" aria-pressed={area === a} onClick={() => { setArea(a); scene.current?.look(COLOUR_VIEW[a]); }}>
                    <i style={{ background: colourOf(a) }} aria-hidden="true" />
                    {areaName[a]}
                  </button>
                ))}
              </div>
            )}
            <div ref={strip} className="gar-rack" data-kind={rack[0].item.kind === "part" || rack[0].item.kind === "picture" ? "wing" : rack[0].item.kind} role="group" aria-label={rackId === "colour" ? areaName[area] : rackName[rackId]} onKeyDown={rackKeys}>
              {rack.map((c, i) =>
                c.mix ? (
                  <label key={c.id} className="gar-item" data-on={c.on} {...grabbing(i)}>
                    <OwnColour className="gar-mark" />
                    <input type="color" className="sr-only" value={c.item.kind === "paint" ? c.item.colour : ((rackId === "band" ? g.parts.band : g.parts.rimColour) ?? "#e8121b")} onChange={(e) => c.mix!(e.target.value)} aria-label={`${rackName[rackId]}: ${c.name}`} />
                    <span>{c.name}</span>
                  </label>
                ) : c.locked ? (
                  <a key={c.id} href={c.locked.href} className="gar-item" title={c.locked.how} aria-label={`${c.name}: ${c.locked.how}`} draggable={false} {...grabbing(i)}>
                    <Locked className="gar-mark" />
                    <span>{c.locked.how}</span>
                  </a>
                ) : (
                  <button key={c.id} type="button" className="gar-item" aria-pressed={c.on} {...grabbing(i)}>
                    {c.undo && <Undo className="gar-mark" />}
                    {c.price && <Locked className="gar-mark" />}
                    <span>{c.price ? t("{name} · {n} coins", { name: c.name, n: c.price }) : c.name}</span>
                  </button>
                ),
              )}
            </div>
            <p className="gar-note">{tab === "tyres" ? t("In the rain the car runs on full wets.") : tab === "parts" ? t("Parts change the look, never the lap time.") : t("Press one, or pull it up onto the car.")}</p>
          </div>
        ) : (
        <div key={tab} id="gar-tray" role="tabpanel" aria-labelledby={`gar-tab-${tab}`} className="gar-tray">
          {tab === "car" &&
            CAR_MODELS.map((m) => (
              <Pick key={m} on={g.model === m} aria-label={yearLabel(m)} className="gar-tile w-[164px] px-3 pt-3 pb-3 sm:w-[196px]" onClick={() => bringCar(m)}>
                <img src={`/cars/garage-${m}.webp`} alt="" width={480} height={132} className="h-auto w-full" />
                <span className="mt-2 flex items-baseline justify-between gap-2">
                  <span className="wide text-[18px]">{m}</span>
                  {carLocked(m) ? (
                    <span className="flex items-center gap-1 text-[13px]"><Locked className="h-4 w-4" />{t("{n} coins", { n: thingCoins(`pack:${m}`)!.price })}</span>
                  ) : (
                    <span className="text-[13px] text-steel">{ownEngine(m)}</span>
                  )}
                </span>
              </Pick>
            ))}

          {tab === "engine" && (
            <>
              <div className="shrink-0">
                <button
                  type="button"
                  className="gar-pedal"
                  data-running={running}
                  onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); press(true); }}
                  onPointerUp={() => press(false)}
                  onPointerCancel={() => press(false)}
                  onContextMenu={(e) => e.preventDefault()}
                  onKeyDown={(e) => { if ((e.key === " " || e.key === "Enter") && !e.repeat) { e.preventDefault(); press(true); } }}
                  onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") press(false); }}
                  onBlur={() => press(false)}
                >
                  <span ref={leds} className="gar-leds" aria-hidden="true">
                    {Array.from({ length: LEDS }, (_, i) => <i key={i} style={{ "--i": i } as CSSProperties} data-zone={i < 5 ? "green" : i < 10 ? "red" : "blue"} />)}
                  </span>
                  <span className="mt-2.5 flex items-end justify-between gap-4">
                    <span className="wide text-[20px] leading-none">{t("Hold to rev")}</span>
                    <span className="flex items-baseline gap-3 tabular-nums" aria-hidden="true">
                      <span className="text-[14px] text-steel"><span ref={rpm}>0</span> rpm</span>
                      <span ref={gear} className="wide w-[1.2ch] text-right text-[26px] leading-none">N</span>
                    </span>
                  </span>
                </button>
                {quiet && (
                  <button type="button" className="mt-2 text-[13px] underline underline-offset-4" onClick={() => { run.current?.sound.setMuted(false); if (!run.current) { new LapSound().setMuted(false); } setQuiet(false); }}>
                    {t("Sound is off. Turn it on")}
                  </button>
                )}
              </div>
              <fieldset className="shrink-0">
                <legend className="gar-legend">{t("Engine sound")}</legend>
                <div className="flex">
                  {[undefined, ...ENGINES].map((e) => (
                    <Pick key={e ?? "own"} on={g.engine === e} className="gar-tile min-h-[60px] px-4 py-2 whitespace-nowrap" onClick={() => pickEngine(e)}>
                      <span className="block text-[16px] font-extrabold">{e ? engineName[e] : t("The car's own")}</span>
                      <span className="block text-[13px] text-steel">{e ? (ENGINE_CREDIT[e]?.car ?? t("Since 2014")) : ownEngine(g.model)}</span>
                    </Pick>
                  ))}
                </div>
                <p className="mt-2 text-[13px] text-steel">
                  {t("Only the sound changes: the lap time is the same.")}
                  {recording && (
                    <>
                      {" "}
                      <a className="underline decoration-line underline-offset-4 hover:text-paint" href={recording.url} target="_blank" rel="noreferrer">
                        {t("Recording by {author} ({license}), edited.", { author: recording.author, license: recording.license })}
                      </a>
                    </>
                  )}
                </p>
              </fieldset>
            </>
          )}

          {tab === "number" && (
            <>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-3 sm:shrink-0 sm:flex-nowrap">
              <div className="flex items-center">
                <button type="button" className="gar-step" onClick={() => step(-1)} aria-label={t("One lower")}><Minus className="h-5 w-5" /></button>
                <input
                  id="garage-number"
                  inputMode="numeric"
                  autoComplete="off"
                  placeholder="00"
                  className={`gar-number wide ${bad ? "text-[#ff6b61]" : ""}`}
                  value={typed}
                  onChange={(e) => pickNumber(e.target.value)}
                  aria-label={t("Race number")}
                  aria-invalid={bad}
                  aria-describedby="garage-number-help"
                />
                <button type="button" className="gar-step" onClick={() => step(1)} aria-label={t("One higher")}><Plus className="h-5 w-5" /></button>
              </div>
              <div className="max-w-[36ch] text-[14px] text-steel">
                <p id="garage-number-help">
                  {typed === "1" ? t("Number 1 is for yesterday's fastest driver.") : bad ? t("Pick a number from 2 to 99.") : t("From 2 to 99. Number 1 belongs to yesterday's fastest lap.")}
                </p>
                {champion && (
                  <label className="mt-2 flex items-center gap-2 text-paint">
                    <input type="checkbox" checked={g.useOne} onChange={(e) => setG((x) => ({ ...x, useOne: e.target.checked }))} />
                    {t("You set yesterday's fastest lap: run number 1 today")}
                  </label>
                )}
              </div>
            </div>
            {row(t("Number style"), NUMBER_STYLES, g.numberStyle, (v) => ({ plain: t("Solid"), roundel: t("Roundel"), outline: t("Outline") })[v], (numberStyle) => { setG((x) => ({ ...x, numberStyle })); scene.current?.look("number"); })}
            <div className="shrink-0">
              <label htmlFor="garage-name" className="gar-legend block">{t("Name on the wall")}</label>
              <input
                id="garage-name"
                className="gar-name"
                maxLength={16}
                autoComplete="off"
                spellCheck={false}
                value={g.name ?? myNickname() ?? ""}
                onFocus={() => scene.current?.look("car")}
                onChange={(e) => setG((x) => ({ ...x, name: e.target.value }))}
                aria-describedby="garage-name-help"
              />
              <p id="garage-name-help" className="mt-2 text-[13px] text-steel">{t("Only you see it. Leave it empty for your board name.")}</p>
            </div>
            </>
          )}
        </div>
        )}
        </>
        ) : page === "coins" ? (
          <CoinShop g={g} purse={purse} need={need} onBack={need ? () => setPage(null) : undefined} />
        ) : page === "wheel" ? (
          <Wheel onWon={() => { setG((x) => ({ ...x })); count(); }} onCoins={getCoins} onUse={usePrize} />
        ) : (
          <div className="gar-door">
            <div className="gar-years" role="group" aria-label={t("Which car")}>
              {CAR_MODELS.map((m) => (
                <button key={m} type="button" className="gar-tab wide" aria-pressed={g.model === m} aria-label={yearLabel(m)} onClick={() => bringCar(m)}>
                  {m}
                  {carLocked(m) && <Locked className="ml-1 inline h-3.5 w-3.5 align-baseline" />}
                </button>
              ))}
            </div>
            {paid && <PaidNote paid={paid} />}
            {waiting ? null : due.length ? (
              <CarBill g={g} due={due} livery={holiday?.id} purse={purse} onBought={(coins) => { setPurse((p) => p && { ...p, coins }); setG((x) => ({ ...x })); }} onCoins={getCoins} onBack={() => setG((x) => theirs(x, due))} onWork={() => open("car")} ready={ready} />
            ) : (
              <div className="flex gap-2">
                {SHOP_ON && (
                  <button type="button" className="gar-tool gar-prizes text-[15px] font-semibold" onClick={() => setPage("wheel")}>
                    {t("Prize wheel")}
                  </button>
                )}
                <button type="button" className="gar-go grow" disabled={!ready} onClick={() => open("car")}>
                  {t("Customise")}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

/** said by screen readers and shown on hover */
const COLOUR_NAME: Record<string, string> = {
  "#ff6a13": "Orange", "#e10600": "Red", "#1e5bc6": "Blue", "#00a19c": "Teal", "#2fa84f": "Green", "#ffd400": "Yellow", "#ff2d8a": "Pink", "#7a3cff": "Violet",
  "#f2f2ee": "White", "#141518": "Black", "#3b4048": "Graphite", "#c9a227": "Gold", "#0d2a5c": "Navy", "#3a3e45": "Dark steel", "#c9ccd1": "Silver",
};
