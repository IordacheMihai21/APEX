import { useEffect, useState } from "react";
import { t } from "./i18n";
import type { Condition } from "@apex/engine";

/**
 * The Daily Quali board (Supabase). Anonymous: a random id made on this
 * device, no account. The app sends the line it raced, never a time; the
 * server re-simulates it (supabase/functions/submit-lap). Everything here
 * fails quietly: offline, or without the env vars, the game simply has no board.
 */
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
export const ONLINE = !!URL_ && !!KEY;

export interface Standing {
  /** this device's best lap on the board, ms */
  yourBestMs: number;
  players: number;
  /** players with a faster lap than yours */
  faster: number;
  bestMs: number;
  medianMs: number;
}

/** How players can sign in: "email" or "email,google" (none: accounts are off). See docs/ACCOUNTS.md. */
const SIGN_IN = ((import.meta.env.VITE_ACCOUNTS as string | undefined) ?? "").split(",");
export const ACCOUNTS_ON = ONLINE && SIGN_IN.includes("email");
export const GOOGLE_ON = ACCOUNTS_ON && SIGN_IN.includes("google");
export const SESSION_KEY = "apex.session";
/** Whether this browser holds an account's session (account.ts keeps it; the library loads only when there is one). */
export function signedIn(): boolean {
  try {
    return ACCOUNTS_ON && localStorage.getItem(SESSION_KEY) !== null;
  } catch {
    return false;
  }
}
/** The server refused this device's id because it belongs to an account that isn't signed in here: say so (Restore.tsx). */
async function needsAccount(res: Response): Promise<boolean> {
  if (res.status !== 401 && res.status !== 403) return false;
  const e = (await res.clone().json().catch(() => null)) as { message?: string; error?: string } | null;
  return e?.message === "account" || e?.error === "account";
}
export const ACCOUNT_NEEDED = "lapdle:account-needed";
/** A call that acts as this device: tells the page when the id needs its account. */
export async function call(url: string, body: unknown): Promise<Response> {
  const res = await fetch(`${URL_}${url}`, { method: "POST", headers: await headers(), body: JSON.stringify(body) });
  if (await needsAccount(res)) window.dispatchEvent(new Event(ACCOUNT_NEEDED));
  return res;
}

const DEVICE_KEY = "apex.device";
const CACHE_KEY = "apex.standing.v1";
const EVENT = "apex:standing";

/** The anonymous id, if one was ever made on this device (shown on the privacy page). */
export function existingDeviceId(): string | null {
  try {
    const id = localStorage.getItem(DEVICE_KEY);
    if (id && !cookieKept) keepDeviceCookie(id);
    return id ?? recoverDeviceId();
  } catch {
    return null;
  }
}

// The id is also kept in a first-party cookie: some browsers (Brave, privacy settings) clear localStorage alone, and
// the cookie brings the player back. It holds only the anonymous id and is never read by the server.
const COOKIE = "apex_device";
const UUID_ONLY = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
let cookieKept = false;
function keepDeviceCookie(id: string | null) {
  cookieKept = !!id;
  try {
    document.cookie = id ? `${COOKIE}=${id}; max-age=${400 * 86400}; path=/; samesite=lax; secure` : `${COOKIE}=; max-age=0; path=/`;
  } catch {
    /* no cookies: localStorage alone */
  }
}
/** The cookie's id, put back into localStorage when localStorage lost it. */
function recoverDeviceId(): string | null {
  try {
    const id = document.cookie.match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`))?.[1];
    if (!id || !UUID_ONLY.test(id)) return null;
    localStorage.setItem(DEVICE_KEY, id);
    // the name and the restored days went with localStorage: fetch them back for this id
    void previewRestore(id).then((p) => p && typeof p === "object" && applyRestore(id, p));
    return id;
  } catch {
    return null;
  }
}

/** Ask the browser not to clear the site's storage on its own (a named player has something to lose). */
export function keepStorage() {
  void navigator.storage?.persist?.().catch(() => {});
}

// on load: refresh the cookie for a known player, or bring the player back from it
if (typeof window !== "undefined") existingDeviceId();

/**
 * Right to erasure: remove every result this device put on the board, then
 * start over with a new id and no cached standings. Returns rows removed, or
 * null if the server couldn't be reached.
 */
export async function forgetThisDevice(): Promise<number | null> {
  const id = existingDeviceId();
  if (!ONLINE || !id) return 0;
  try {
    const res = await call("/functions/v1/submit-lap", { action: "forget", deviceId: id });
    if (!res.ok) return null;
    const { removed } = (await res.json()) as { removed: number };
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem("apex.nickname");
    // an account keeps its id: only what was stored under it goes
    if (!signedIn()) {
      localStorage.removeItem(DEVICE_KEY);
      keepDeviceCookie(null);
    }
    return removed;
  } catch {
    return null;
  }
}

/** This device's anonymous id, made on first use. */
export function deviceId(): string {
  try {
    let id = existingDeviceId();
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem(DEVICE_KEY, id);
    }
    keepDeviceCookie(id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

type Board = { day: string; trackId: string; condition: Condition };
const cacheId = (b: Board) => `${b.day}|${b.trackId}|${b.condition}`;

function readCache(): Record<string, Standing> {
  try {
    return JSON.parse(localStorage.getItem(CACHE_KEY) ?? "{}");
  } catch {
    return {};
  }
}

function writeCache(b: Board, s: Standing) {
  try {
    const all = readCache();
    all[cacheId(b)] = s;
    // keep the last few days only
    const keys = Object.keys(all).sort().slice(-14);
    localStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(keys.map((k) => [k, all[k]]))));
  } catch {
    /* no cache, no harm */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: cacheId(b) }));
}

export async function headers() {
  const token = signedIn() ? await import("./account").then((m) => m.accessToken()) : null;
  return { apikey: KEY!, Authorization: `Bearer ${token ?? KEY}`, "Content-Type": "application/json" };
}

/** Send the day's best line; the server times it and answers with where you stand. */
export async function submitDailyLine(b: Board, knots: number[]): Promise<Standing | null> {
  // only the live site puts laps on the board: test laps from a development build never do
  if (!ONLINE || import.meta.env.DEV) return null;
  try {
    const res = await call("/functions/v1/submit-lap", { day: b.day, trackId: b.trackId, condition: b.condition, deviceId: deviceId(), knots });
    if (!res.ok) return null;
    const s = (await res.json()) as Standing;
    writeCache(b, s);
    void syncGarageLook();
    return s;
  } catch {
    return null;
  }
}

/** Refresh the standing for a lap already on the board (others keep playing after you). */
export async function refreshStanding(b: Board, yourBestMs: number): Promise<Standing | null> {
  if (!ONLINE) return null;
  try {
    const res = await call("/rest/v1/rpc/daily_standing", { p_day: b.day, p_track: b.trackId, p_condition: b.condition, p_lap_ms: yourBestMs });
    if (!res.ok) return null;
    const [row] = (await res.json()) as { players: number; faster: number; best_ms: number; median_ms: number }[];
    if (!row || !row.players) return null;
    const s: Standing = { yourBestMs, players: row.players, faster: row.faster, bestMs: row.best_ms, medianMs: row.median_ms };
    writeCache(b, s);
    return s;
  } catch {
    return null;
  }
}

export function cachedStanding(b: Board): Standing | null {
  return readCache()[cacheId(b)] ?? null;
}

/** The standing for a board, kept current as submissions and refreshes land. */
export function useStanding(b: Board | null): Standing | null {
  const id = b ? cacheId(b) : "";
  const [s, setS] = useState<Standing | null>(() => (b ? cachedStanding(b) : null));
  useEffect(() => {
    if (!b) return;
    setS(cachedStanding(b));
    const on = (e: Event) => (e as CustomEvent<string>).detail === id && setS(cachedStanding(b));
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  return s;
}

/** "Faster than 73% of today's 412 players", or the first-on-the-board line. */
export function standingLine(s: Standing): string {
  if (s.players <= 1) return t("First on today's board. Check back as others drive.");
  if (s.faster === 0) return t("Fastest of today's {n} players.", { n: s.players });
  const beat = s.players - s.faster - 1;
  const pct = Math.round((100 * beat) / (s.players - 1));
  return t("Faster than {pct}% of today's {n} players.", { pct, n: s.players });
}

export interface LapRecord {
  trackId: string;
  condition: Condition;
  lapMs: number;
  day: string;
}
export interface BoardDay {
  day: string;
  trackId: string;
  condition: Condition;
  players: number;
  bestMs: number;
  medianMs: number;
}

export async function rpc<T>(name: string, body: unknown): Promise<T | null> {
  if (!ONLINE) return null;
  try {
    const res = await call(`/rest/v1/rpc/${name}`, body);
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

/** The fastest lap ever on each circuit and condition, for this physics version (null: unreachable). */
export async function fetchRecords(physics: string): Promise<LapRecord[] | null> {
  const rows = await rpc<{ track_id: string; condition: Condition; lap_ms: number; day: string }[]>("lap_records", { p_physics: physics });
  return rows && rows.map((r) => ({ trackId: r.track_id, condition: r.condition, lapMs: r.lap_ms, day: r.day }));
}

/** Totals of each daily board over the last 30 days, newest first (null: unreachable). */
export async function fetchRecentBoards(): Promise<BoardDay[] | null> {
  const rows = await rpc<{ day: string; track_id: string; condition: Condition; players: number; best_ms: number; median_ms: number }[]>("recent_boards", { p_days: 30 });
  return rows && rows.map((r) => ({ day: r.day, trackId: r.track_id, condition: r.condition, players: r.players, bestMs: r.best_ms, medianMs: r.median_ms }));
}

// ---- named board -------------------------------------------------------------------------------------------------
const NICK_KEY = "apex.nickname";

export interface BoardRow {
  pos: number;
  nickname: string;
  lapMs: number;
  badge: boolean;
  paint?: string;
  paint2?: string;
}

/** The nickname this device put on the board (null: none). */
export function myNickname(): string | null {
  try {
    return localStorage.getItem(NICK_KEY);
  } catch {
    return null;
  }
}

/** Today's named board: each named player's position among all of the day's players (null: unreachable). */
export async function fetchBoard(b: Board, limit = 10): Promise<BoardRow[] | null> {
  const rows = await rpc<{ pos: number; nickname: string; lap_ms: number; badge: boolean }[]>("daily_board", { p_day: b.day, p_track: b.trackId, p_condition: b.condition, p_limit: limit });
  return withGarageLooks(rows && rows.map((r) => ({ pos: r.pos, nickname: r.nickname, lapMs: r.lap_ms, badge: r.badge })));
}

/** Publish the local 3D car: the whole of it to the player's account, its colours to their named standings entry. */
export async function syncGarageLook(): Promise<void> {
  if (signedIn()) void rpc<null>("save_garage", { p_garage: (await import("./game3d/garage")).loadGarage() });
  if (!ONLINE || !myNickname()) return;
  const [{ loadGarage, sharedLook }, { myInviteCode }] = await Promise.all([import("./game3d/garage"), import("./community")]);
  const { paint, paint2 } = sharedLook(loadGarage());
  await rpc<string>("set_garage_look", { p_device: deviceId(), p_code: myInviteCode(), p_paint: paint, p_paint2: paint2 });
  window.dispatchEvent(new CustomEvent(EVENT, { detail: "garage" }));
}

/**
 * Put this device's laps on the board under a nickname (or take the name off with null). Resolves "ok", "taken"
 * (another player has it), "invalid" or "failed".
 */
export async function setNickname(nickname: string | null): Promise<"ok" | "taken" | "invalid" | "failed"> {
  if (!ONLINE) return "failed";
  try {
    const res = await call("/functions/v1/submit-lap", { action: "nickname", deviceId: deviceId(), nickname });
    if (res.status === 409) return "taken";
    if (res.status === 400) return "invalid";
    if (!res.ok) return "failed";
    const { nickname: saved } = (await res.json()) as { nickname: string | null };
    if (saved) localStorage.setItem(NICK_KEY, saved);
    else localStorage.removeItem(NICK_KEY);
    window.dispatchEvent(new CustomEvent(EVENT, { detail: "nickname" }));
    if (saved) {
      void syncGarageLook();
      keepStorage();
    }
    return "ok";
  } catch {
    return "failed";
  }
}

// ---- championship --------------------------------------------------------------------------------------------------
export interface ChampionRow {
  pos: number;
  nickname: string;
  /** Grands Prix (days with a daily game finished) this month */
  gps: number;
  /** current days in a row */
  streak: number;
  total: number;
  badge: boolean;
  paint?: string;
  paint2?: string;
}

type PaintedRow = { nickname: string | null; paint?: string; paint2?: string };

/** Named drivers' public Garage colours, with the default look when the optional RPC is not deployed yet. */
async function withGarageLooks<T extends PaintedRow>(rows: T[] | null): Promise<T[] | null> {
  if (!rows?.length) return rows;
  const names = [...new Set(rows.map((r) => r.nickname).filter((name): name is string => !!name))];
  if (!names.length) return rows;
  const looks = await rpc<{ nickname: string; paint: string; paint2: string }[]>("standings_looks", { p_names: names });
  if (!looks) return rows;
  const byName = new Map(looks.map((look) => [look.nickname, look]));
  return rows.map((row) => ({ ...row, ...(row.nickname ? byName.get(row.nickname) : undefined) }));
}

/** This month's Championship: the named players with the most Grands Prix (null: unreachable). */
export async function fetchChampionship(today: string, limit = 10): Promise<ChampionRow[] | null> {
  return withGarageLooks(await rpc<ChampionRow[]>("championship", { p_today: today, p_limit: limit }));
}

// ---- constructors: teams of two for the month ---------------------------------------------------------------------
export interface MyTeam {
  /** null while waiting for a teammate in the queue */
  code: string | null;
  teammate: string | null;
  my_gps: number;
  mate_gps: number;
  mate_today: boolean;
  mate_last: string | null;
  queued: boolean;
}
export interface ConstructorRow {
  pos: number;
  driver1: string;
  driver2: string;
  gps: number;
  both_days: number;
}
/** This device's team this month: a team, a place in the queue, or none (undefined: unreachable). */
export async function fetchMyTeam(): Promise<MyTeam | null | undefined> {
  const id = existingDeviceId();
  if (!id) return null;
  const rows = await rpc<MyTeam[]>("my_team", { p_device: id });
  return rows === null ? undefined : (rows[0] ?? null);
}
export const createTeam = () => rpc<string>("create_team", { p_device: deviceId() });
export const joinTeam = (code: string) => rpc<string>("join_team", { p_device: deviceId(), p_code: code });
export const findTeammate = () => rpc<string>("find_teammate", { p_device: deviceId() });
export const leaveTeam = () => rpc<string>("leave_team", { p_device: deviceId() });
export const fetchConstructors = (limit = 50) => rpc<ConstructorRow[]>("constructors", { p_limit: limit });

// ---- restore: the same player on another browser -------------------------------------------------------------------

const RESTORED_DAYS_KEY = "apex.restored.days";
const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i;

/**
 * This device's restore link: opened in another browser (or after this one forgot the site), it brings back the
 * name, the Championship and the streak. It carries the anonymous device id, so it's the player's own key.
 */
export function restoreLink(): string {
  const origin = typeof location !== "undefined" ? location.origin : "https://lapdle.com";
  return `${origin}/?restore=${deviceId()}`;
}

/** The device id in a pasted restore link or code, or null. */
export function restoreCodeIn(text: string): string | null {
  return text.match(UUID_RE)?.[0].toLowerCase() ?? null;
}

declare global {
  interface Window {
    __restore?: string;
    /** the code Google sign-in came back with, or "!" when it failed (account.ts) */
    __signIn?: string;
  }
}
/** The code of a restore link this page was opened with (index.html takes it out of the address), or null. */
export const RESTORE_ARRIVAL: string | null = typeof window !== "undefined" ? restoreCodeIn(window.__restore ?? "") : null;

/** Days a restore brought back from the server (the streak counts them as played). */
export function restoredDays(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(RESTORED_DAYS_KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d)) : [];
  } catch {
    return [];
  }
}

export interface RestorePreview {
  nickname: string | null;
  days: string[];
}

/** What a restore code would bring back: null when the code is unknown, "account" when it's tied to one, "failed" when the server can't be reached. */
export async function previewRestore(code: string): Promise<RestorePreview | null | "account" | "failed"> {
  if (!ONLINE) return "failed";
  try {
    const res = await fetch(`${URL_}/rest/v1/rpc/restore_device`, { method: "POST", headers: await headers(), body: JSON.stringify({ p_device: code }) });
    if (!res.ok) return (await needsAccount(res)) ? "account" : "failed";
    const rows = (await res.json()) as { nickname: string | null; days: string[] }[];
    return rows[0] ? { nickname: rows[0].nickname, days: rows[0].days ?? [] } : null;
  } catch {
    return "failed";
  }
}

/** Become the device a restore code belongs to: its id, its name and its days. */
export function applyRestore(code: string, preview: RestorePreview) {
  try {
    localStorage.setItem(DEVICE_KEY, code);
    keepDeviceCookie(code);
    if (preview.nickname) localStorage.setItem(NICK_KEY, preview.nickname);
    else localStorage.removeItem(NICK_KEY);
    const days = new Set([...restoredDays(), ...preview.days]);
    localStorage.setItem(RESTORED_DAYS_KEY, JSON.stringify([...days].sort()));
    localStorage.removeItem(CACHE_KEY);
  } catch {
    /* storage is off: nothing to restore into */
  }
  window.dispatchEvent(new CustomEvent(EVENT));
}

/** Stop being the current device: its id, name and days leave this browser (the games' own records stay). */
export function dropDevice() {
  try {
    for (const k of [DEVICE_KEY, NICK_KEY, RESTORED_DAYS_KEY, CACHE_KEY]) localStorage.removeItem(k);
  } catch {
    /* storage is off: nothing kept */
  }
  keepDeviceCookie(null);
}

// ---- standings -----------------------------------------------------------------------------------------------------

export interface DayRow {
  pos: number;
  /** null: a driver without a racing name */
  nickname: string | null;
  lapMs: number;
  badge: boolean;
  paint?: string;
  paint2?: string;
}

// ---- clubs: a leaderboard of a group's own (supabase/migrations/20261207_clubs.sql) ------------------------------------

export interface ClubInfo {
  name: string;
  /** the challenge week's first day (null: none set yet) */
  weekStart: string | null;
  members: number;
  joined: boolean;
}

export async function fetchClubInfo(club: string): Promise<ClubInfo | null> {
  const id = existingDeviceId();
  const rows = await rpc<{ name: string; week_start: string | null; members: number; joined: boolean }[]>("club_info", { p_club: club, p_device: id ?? null });
  const r = rows?.[0];
  return r ? { name: r.name, weekStart: r.week_start, members: r.members, joined: r.joined } : null;
}

/** Join a club (null: leave it). "noname": a racing name first. */
export async function joinClub(club: string | null): Promise<"ok" | "noname" | "unknown" | "failed"> {
  const r = await rpc<string>("join_club", { p_device: deviceId(), p_club: club });
  return r === "ok" || r === "noname" || r === "unknown" ? r : "failed";
}

/** A day's Daily Quali among the club's members only. */
export async function fetchClubBoard(club: string, day: string, trackId: string, condition: Condition): Promise<DayRow[] | null> {
  const rows = await rpc<{ pos: number; nickname: string; lap_ms: number; badge: boolean }[]>("club_board", { p_club: club, p_day: day, p_track: trackId, p_condition: condition });
  return withGarageLooks(rows ? rows.map((r) => ({ pos: r.pos, nickname: r.nickname, lapMs: r.lap_ms, badge: r.badge })) : null);
}

export interface ClubWeekRow {
  pos: number;
  nickname: string;
  points: number;
  wins: number;
  days: number;
  badge: boolean;
  paint?: string;
  paint2?: string;
}

/** The club's challenge week so far, scored with F1 points for each day's places. */
export async function fetchClubWeek(club: string): Promise<ClubWeekRow[] | null> {
  return withGarageLooks(await rpc<ClubWeekRow[]>("club_week", { p_club: club }));
}

/** Everyone who set a lap on a day's Daily Quali, one place each (the standings page). */
export async function fetchDayBoard(day: string, trackId: string, condition: Condition, limit = 200): Promise<DayRow[] | null> {
  const rows = await rpc<{ pos: number; nickname: string | null; lap_ms: number; badge: boolean }[]>("day_board", { p_day: day, p_track: trackId, p_condition: condition, p_limit: limit });
  return withGarageLooks(rows ? rows.map((r) => ({ pos: r.pos, nickname: r.nickname, lapMs: r.lap_ms, badge: r.badge })) : null);
}

/** A daily game finished today: noted on today's row (only splits ties in the Championship). */
export async function recordGame(day: string, game: string): Promise<void> {
  const id = existingDeviceId();
  if (!id) return;
  await rpc<null>("record_game", { p_day: day, p_device: id, p_game: game });
}

/** A game finished, for the retry numbers (supabase/migrations/20261221_retry_stats.sql): counts only, no device id. */
export function countRetry(day: string, game: string, mode: string, kind: "first" | "again" | "missed"): void {
  if (import.meta.env.DEV) return;
  void rpc<null>("count_retry", { p_day: day, p_game: game, p_mode: mode, p_kind: kind });
}

/** How a Backmarker answer compares with the other players' (null: offline or unreachable). */
export interface AnswerCount {
  same: number;
  total: number;
  top: string | null;
  topCount: number;
}
export async function deepCutAnswer(day: string, q: number, answer: string): Promise<AnswerCount | null> {
  if (import.meta.env.DEV) return null; // test answers from a development build never count
  const rows = await rpc<{ same: number; total: number; top_answer: string | null; top_count: number }[]>("deep_cut_answer", { p_day: day, p_device: deviceId(), p_q: q, p_answer: answer });
  const r = rows?.[0];
  return r ? { same: r.same, total: r.total, top: r.top_answer, topCount: r.top_count } : null;
}

// ---- the leader's ghost ----------------------------------------------------------------------------------------------

export interface LeaderLap {
  nickname: string | null;
  lapMs: number;
  knots: number[];
  physics: string;
}

/**
 * The day's fastest lap on a board, to watch your own against in 3D: only for a device that has a lap on that board
 * (null: none yet, unreachable, or this device hasn't raced it).
 */
export async function fetchLeaderLap(b: Board): Promise<LeaderLap | null> {
  const id = existingDeviceId();
  if (!id) return null;
  const rows = await rpc<{ nickname: string | null; lap_ms: number; knots: number[]; physics_version: string }[]>("daily_leader", { p_day: b.day, p_track: b.trackId, p_condition: b.condition, p_device: id });
  const r = rows?.[0];
  return r && Array.isArray(r.knots) ? { nickname: r.nickname, lapMs: r.lap_ms, knots: r.knots, physics: r.physics_version } : null;
}

/**
 * The day's best laps (fastest first, your own left out), to race as ghosts once your day is done. Like the leader's
 * lap, only for a device that has set a lap on that board. Null when the server doesn't offer it yet (the leader alone).
 */
export async function fetchTopLaps(b: Board, limit = 5): Promise<LeaderLap[] | null> {
  const id = existingDeviceId();
  if (!id) return null;
  const rows = await rpc<{ nickname: string | null; lap_ms: number; knots: number[]; physics_version: string }[]>("daily_top", { p_day: b.day, p_track: b.trackId, p_condition: b.condition, p_device: id, p_limit: limit });
  if (!rows) return null;
  return rows.filter((r) => Array.isArray(r.knots)).map((r) => ({ nickname: r.nickname, lapMs: r.lap_ms, knots: r.knots, physics: r.physics_version }));
}

// ---- the team grid (/team) -----------------------------------------------------------------------------------------

export interface GridCar {
  pos: number;
  nickname: string | null;
  /** livery id (public/cars/<id>.webp): "grey" for a driver without a name */
  colour: string;
  badge: boolean;
}

/** A day's grid: every device that played, in the order it joined. */
export async function fetchTeamGrid(day: string): Promise<GridCar[] | null> {
  return rpc<GridCar[]>("team_grid", { p_day: day, p_limit: 1000 });
}

/** The cars on each day of the challenge from its first day (the last row may be tomorrow, in an early time zone). */
export async function fetchTeamDays(from: string): Promise<{ day: string; cars: number }[] | null> {
  return rpc<{ day: string; cars: number }[]>("team_days", { p_from: from });
}
