import { playedDays } from "../games/profile";
import { owns } from "../shop";

/**
 * Winter Paddock, Lapdle's holidays (15 to 30 December): the site goes pine green and gold with snowy firs
 * behind the page, and the Advent Garage gives a present for each day played (18 to 31 December). The games keep
 * their own colours: only the page around them changes. index.html carries the same date check inline for the first
 * paint: keep the two in step. ?theme=holiday previews the look on any day, ?theme=classic hides it.
 */
export const HOLIDAY_FROM = "2026-12-15";
export const HOLIDAY_TO = "2026-12-30";
export const ADVENT_FROM = "2026-12-18";
export const ADVENT_TO = "2026-12-31";
/** the Christmas Grand Prix: Christmas Day's Daily Quali, with its own name on the board */
export const CHRISTMAS_GP = "2026-12-25";
const KEY = "apex.theme.holiday";
const SEEN_KEY = "apex.advent.seen";
const GIFT_KEY = "apex.advent.gift";

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const get = (k: string) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const set = (k: string, v: string | null) => {
  try {
    if (v === null) localStorage.removeItem(k);
    else localStorage.setItem(k, v);
  } catch {
    /* lasts the visit */
  }
};

/** Whether the date is in the holidays (the player's own calendar day). */
export const holidaySeason = (d: Date = new Date()) => ymd(d) >= HOLIDAY_FROM && ymd(d) <= HOLIDAY_TO;
/** Whether the Advent Garage is open: boxes can be earned (and opened any time after). */
export const adventOpen = (d: Date = new Date()) => ymd(d) >= ADVENT_FROM && ymd(d) <= ADVENT_TO;

function query(): string | null {
  try {
    return new URLSearchParams(location.search).get("theme");
  } catch {
    return null;
  }
}

/** Whether the winter look shows now: a ?theme= preview wins, then the player's choice, then the date. */
export function holidayOn(d: Date = new Date()): boolean {
  const q = query();
  if (q === "holiday") return true;
  if (q === "classic" || q === "vegas") return false;
  return holidaySeason(d) && get(KEY) !== "classic";
}

export function applyHoliday(on: boolean) {
  const root = document.documentElement;
  if (on) root.dataset.theme = "holiday";
  else if (root.dataset.theme === "holiday") delete root.dataset.theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", on ? "#0b1a14" : "#0a0b0d");
}

/** The player's switch: keep the classic look this season, or go back to the winter one. */
export function setHoliday(on: boolean) {
  set(KEY, on ? null : "classic");
  applyHoliday(on);
}

// ---- the liveries -------------------------------------------------------------------------------------------------
/** 0 plain, 1 candy-cane stripes, 2 snowflakes, 3 knitted jumper; the pattern is drawn in `ink` over the main paint */
export type Pattern = 0 | 1 | 2 | 3;
export interface HolidayLivery {
  id: "evergreen" | "candy" | "frost" | "sweater" | "special" | "midnight";
  name: string;
  paint: string;
  paint2: string;
  pattern: Pattern;
  ink: string;
}
export const HOLIDAY_LIVERIES: HolidayLivery[] = [
  { id: "evergreen", name: "Evergreen", paint: "#0f5a36", paint2: "#c9a227", pattern: 0, ink: "#c9a227" },
  { id: "candy", name: "Candy Cane", paint: "#f4f2ec", paint2: "#c8102e", pattern: 1, ink: "#c8102e" },
  { id: "frost", name: "Frost", paint: "#dfe9f2", paint2: "#8fa3b8", pattern: 2, ink: "#ffffff" },
  { id: "sweater", name: "Ugly Sweater", paint: "#b3122e", paint2: "#0f5a36", pattern: 3, ink: "#f4f2ec" },
  { id: "special", name: "Christmas Special", paint: "#8e0f22", paint2: "#141518", pattern: 2, ink: "#e0b33c" },
  { id: "midnight", name: "Midnight", paint: "#0c0d12", paint2: "#e0b33c", pattern: 2, ink: "#e0b33c" },
];

// ---- the Advent Garage --------------------------------------------------------------------------------------------
export type Gift =
  | { kind: "livery"; id: HolidayLivery["id"] }
  | { kind: "colour"; id: "holly" | "snow" | "tinsel" }
  | { kind: "fact"; text: string };
/**
 * Fourteen boxes, one opened for each day played from 18 to 31 December. A missed day loses nothing: the next day
 * played opens the next box. Box 10 holds the big one. Facts: the races F1 has run at Christmas and New Year.
 */
export const BOXES: Gift[] = [
  { kind: "livery", id: "evergreen" },
  { kind: "fact", text: "The 1962 title was settled on 29 December, at the South African Grand Prix in East London: Graham Hill won it when Jim Clark's engine lost its oil." },
  { kind: "colour", id: "holly" },
  { kind: "livery", id: "frost" },
  { kind: "fact", text: "On 12 December 1959 at Sebring, Jack Brabham ran out of fuel on the last lap and pushed his car over the line to clinch the title." },
  { kind: "colour", id: "snow" },
  { kind: "fact", text: "Jim Clark won on New Year's Day 1968 at Kyalami: his 25th win, one more than Fangio's record." },
  { kind: "livery", id: "sweater" },
  { kind: "fact", text: "The 1963 South African Grand Prix ran on 28 December, three days after Christmas. Jim Clark won from pole." },
  { kind: "livery", id: "special" },
  { kind: "fact", text: "The 1965 season started on New Year's Day, in East London, South Africa. Jim Clark won from pole." },
  { kind: "colour", id: "tinsel" },
  { kind: "fact", text: "The 2021 title was decided on the last lap of the season, in Abu Dhabi on 12 December." },
  { kind: "livery", id: "midnight" },
];

/** The days from 18 to 31 December this device played a daily game on: one box each. */
export function adventDays(): number {
  let n = 0;
  for (const day of playedDays().keys()) if (day >= ADVENT_FROM && day <= ADVENT_TO) n++;
  return Math.min(n, BOXES.length);
}
/** How many boxes the player has opened (never more than they've earned). Once the season is over there is nowhere left to open them, so all those earned count. */
export const boxesSeen = (d: Date = new Date()) => (holidaySeason(d) ? Math.min(Number(get(SEEN_KEY)) || 0, adventDays()) : adventDays());
export const openNextBox = () => set(SEEN_KEY, String(Math.min(boxesSeen() + 1, adventDays())));

/** Gift lap: a friend came in on your link this season and played (or you came in on one). Both get Candy Cane. */
export const giftLap = () => get(GIFT_KEY) === "1";
export function markGiftLap(d: Date = new Date()) {
  if (adventOpen(d) || holidaySeason(d)) set(GIFT_KEY, "1");
}

/** The holiday liveries this device has: those in opened boxes, Candy Cane for a gift lap, and the account's own. */
export function liveriesOwned(): Set<HolidayLivery["id"]> {
  const own = new Set<HolidayLivery["id"]>();
  BOXES.slice(0, boxesSeen()).forEach((g) => g.kind === "livery" && own.add(g.id));
  if (giftLap()) own.add("candy");
  for (const l of HOLIDAY_LIVERIES) if (owns(`livery:${l.id}`)) own.add(l.id);
  return own;
}

// ---- the paddock's baubles: one a day, picked in the comments ------------------------------------------------------
/** An F1 bauble, rendered in Blender (tools/holiday-tree/build_baubles.py) to /baubles/<id>.webp. */
export interface PaddockBauble {
  id: string;
  name: string;
}
export const BAUBLE_DESIGNS: Record<string, PaddockBauble> = {
  helmet: { id: "helmet", name: "The Helmet" },
  livery: { id: "livery", name: "The Livery" },
  flag: { id: "flag", name: "The Chequered Flag" },
  tyre: { id: "tyre", name: "The Slick" },
  kerb: { id: "kerb", name: "The Kerb" },
  lights: { id: "lights", name: "Lights Out" },
  purple: { id: "purple", name: "Purple Sector" },
  safety: { id: "safety", name: "The Safety Car" },
  pole: { id: "pole", name: "Pole Position" },
  drs: { id: "drs", name: "DRS Open" },
  xmas: { id: "xmas", name: "Christmas GP" },
  trophy: { id: "trophy", name: "The Trophy" },
  night: { id: "night", name: "Night Race" },
  wets: { id: "wets", name: "Full Wets" },
};
/**
 * The bauble vote, on the site only: players tap one of two baubles, and the one with more votes hangs on everyone's
 * tree. Add a vote for each new pair, and its `won` once it closes (bauble_tally).
 */
export interface BaubleVote {
  day: string;
  options: [string, string];
  won?: string;
}
export const BAUBLE_VOTES: BaubleVote[] = [
  { day: "2026-12-16", options: ["helmet", "livery"], won: "livery" },
  { day: "2026-12-17", options: ["flag", "tyre"], won: "tyre" },
  { day: "2026-12-21", options: ["kerb", "lights"], won: "lights" },
  { day: "2026-12-22", options: ["purple", "safety"], won: "purple" },
  { day: "2026-12-23", options: ["pole", "drs"], won: "pole" },
  { day: "2026-12-24", options: ["xmas", "trophy"], won: "trophy" },
  { day: "2026-12-25", options: ["night", "wets"] },
];
/** The baubles the paddock has voted onto the tree so far, oldest first. */
export const paddockBaubles = (): PaddockBauble[] => BAUBLE_VOTES.flatMap((v) => (v.won ? [BAUBLE_DESIGNS[v.won]] : []));
/** The vote that's open now: the latest one without a winner. */
export const openVote = (): BaubleVote | null => [...BAUBLE_VOTES].reverse().find((v) => !v.won) ?? null;
