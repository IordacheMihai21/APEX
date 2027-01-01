/**
 * The player's account (optional): Supabase Auth, with Google or a code sent by email, no passwords. Loaded only on the
 * sign-in and profile pages, or when this browser already holds a session. What belongs to an account hangs on the
 * device id tied to it (supabase/migrations/20261231_accounts.sql).
 */
import { AuthClient } from "@supabase/auth-js";
import { type Garage, loadGarage, saveGarage } from "./game3d/garage";
import { playedDays } from "./games/profile";
import { withLang } from "./i18n";
import { SESSION_KEY, applyRestore, call, deviceId, dropDevice, existingDeviceId, myNickname, restoredDays, rpc, signedIn } from "./online";
import { type PackId, SHOP_ON, keptCar, saveItems } from "./shop";

const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string;
const auth = new AuthClient({
  url: `${import.meta.env.VITE_SUPABASE_URL}/auth/v1`,
  headers: { apikey: KEY },
  storageKey: SESSION_KEY,
  flowType: "pkce",
  // index.html takes Google's code out of the address before anything else can read it
  detectSessionInUrl: false,
});

/** The session's token, renewed when it has run out (null: signed out). */
export const accessToken = async () => (await auth.getSession()).data.session?.access_token ?? null;
export const myEmail = async () => (await auth.getSession()).data.session?.user.email ?? null;

export interface Profile {
  device_id: string;
  created_at: string;
  garage: Garage | null;
  nickname: string | null;
  days: string[];
  /** what the account owns in the garage (null: the server couldn't say, or there is no shop) */
  items: string[] | null;
}
export async function fetchProfile(): Promise<Profile | null> {
  const [items, rows] = await Promise.all([SHOP_ON ? rpc<string[]>("my_items", {}) : null, rpc<Omit<Profile, "items">[]>("my_account", {})]);
  return rows?.[0] ? { ...rows[0], items } : null;
}

export interface Order {
  id: string;
  pack: PackId | "all";
  cents: number;
  status: "paid" | "won" | "refunded" | "disputed";
  paid_at: string;
}
/** The account's payments, newest first (null: unreachable). */
export const myOrders = () => rpc<Order[]>("my_orders", {});
/** Whether this payment has been confirmed; once it has, this browser knows what it opened. */
export async function confirmed(order: string): Promise<Order | null> {
  const found = (await myOrders())?.find((o) => o.id === order);
  const items = found && (await rpc<string[]>("my_items", {}));
  if (!found || !items) return null;
  saveItems(items);
  return found;
}

// ---- signing in ----------------------------------------------------------------------------------------------------
export type SendResult = "sent" | "invalid" | "wait" | "failed";
export async function sendCode(email: string): Promise<SendResult> {
  const { error } = await auth.signInWithOtp({ email });
  if (!error) return "sent";
  return error.status === 429 ? "wait" : error.code === "email_address_invalid" || error.code === "validation_failed" ? "invalid" : "failed";
}
/** The code from the email: true once signed in, false when it's wrong or too old, null when the server can't be reached. */
export async function checkCode(email: string, token: string): Promise<boolean | null> {
  const { error } = await auth.verifyOtp({ email, token, type: "email" });
  return !error ? true : error.status && error.status < 500 ? false : null;
}
/** Ask to move the account to another email: a code goes to the old address and another to the new one. */
export async function changeEmail(email: string): Promise<SendResult | "used"> {
  const { error } = await auth.updateUser({ email });
  if (!error) return "sent";
  if (error.code === "email_exists") return "used";
  return error.status === 429 ? "wait" : error.code === "email_address_invalid" || error.code === "validation_failed" ? "invalid" : "failed";
}
/** One of the two codes, with the address it went to; the email changes once both are in. Answers as checkCode does. */
export async function confirmEmail(email: string, token: string): Promise<boolean | null> {
  const { error } = await auth.verifyOtp({ email, token, type: "email_change" });
  return !error ? true : error.status && error.status < 500 ? false : null;
}
/** Leaves for Google's page; it comes back to /login. False when it couldn't start. */
export const withGoogle = async () => !(await auth.signInWithOAuth({ provider: "google", options: { redirectTo: `${location.origin}${withLang("/login")}` } })).error;

/** Where signing in stands: out, in, waiting for the player to choose between two progresses, or unreachable. */
export type SignIn = { kind: "out"; googleFailed?: boolean } | { kind: "in"; profile: Profile; email: string | null } | { kind: "choose"; profile: Profile } | { kind: "failed" };

let running: Promise<SignIn> | null = null;
/** Finish signing in, or pick up the session already here. One at a time: Google's code works only once. */
export const resume = () => (running ??= run().finally(() => (running = null)));

async function run(): Promise<SignIn> {
  const code = window.__signIn;
  delete window.__signIn;
  if (code) {
    const failed = code === "!" || !!(await auth.exchangeCodeForSession(code)).error;
    if (failed && !signedIn()) return { kind: "out", googleFailed: true };
  }
  if (!(await accessToken())) return signedIn() ? { kind: "failed" } : { kind: "out" };
  let link = await tie();
  // this browser still had another account's id: start clean under a new one
  if (link?.status === "taken") {
    forget();
    link = await tie();
  }
  if (!link) return { kind: "failed" };
  if (link.status === "linked") {
    // the car they had before the shop goes along: my_items() reads it there and makes it theirs
    const g = loadGarage();
    await rpc<null>("save_garage", { p_garage: { ...g, model: keptCar() ?? g.model } });
  }
  const profile = await fetchProfile();
  if (!profile) return { kind: "failed" };
  if (link.status === "other") {
    if (myNickname() || playedDays().size > 0) return { kind: "choose", profile };
    takeAccount(profile);
  } else refresh(profile);
  return { kind: "in", profile, email: await myEmail() };
}
const tie = async () => (await rpc<{ status: "linked" | "same" | "other" | "taken"; device_id: string | null }[]>("link_account", { p_device: deviceId() }))?.[0];

// ---- whose progress this browser shows -----------------------------------------------------------------------------
const GUEST_KEY = "apex.guest";
/** the id tied to the account this browser shows, so signing out knows whether it is the account's to clear */
const ACCOUNT_KEY = "apex.account";
interface Guest {
  id: string;
  nickname: string | null;
  days: string[];
  garage: Garage;
}

/** Show the account's progress here. A guest's own is put aside and comes back when the account signs out. */
export function takeAccount(p: Profile) {
  const id = existingDeviceId();
  if (id && (myNickname() || playedDays().size > 0)) {
    const guest: Guest = { id, nickname: myNickname(), days: restoredDays(), garage: loadGarage() };
    localStorage.setItem(GUEST_KEY, JSON.stringify(guest));
  }
  dropDevice();
  applyRestore(p.device_id, p);
  saveItems(p.items);
  if (p.garage) saveGarage(p.garage);
  localStorage.setItem(ACCOUNT_KEY, p.device_id);
}

/** The account's name and car as they are now (they may have changed on another device). */
function refresh(p: Profile) {
  if (p.nickname !== myNickname()) applyRestore(p.device_id, p);
  // (unreachable: the copy here still stands)
  if (p.items) saveItems(p.items);
  if (p.garage) saveGarage(p.garage);
  localStorage.setItem(ACCOUNT_KEY, p.device_id);
}
/** On opening the site signed in: bring the account's name and car up to date. */
export async function syncAccount() {
  const p = await fetchProfile();
  if (p && p.device_id === existingDeviceId()) refresh(p);
}

/** The account's progress leaves this browser; a guest's that was put aside comes back. */
function forget() {
  localStorage.removeItem(ACCOUNT_KEY);
  dropDevice();
  saveItems(null);
  localStorage.removeItem("apex.garage");
  localStorage.removeItem("apex.champion");
  try {
    const g = JSON.parse(localStorage.getItem(GUEST_KEY) ?? "null") as Guest | null;
    if (!g) return;
    localStorage.removeItem(GUEST_KEY);
    applyRestore(g.id, g);
    saveGarage(g.garage);
  } catch {
    /* nothing put aside */
  }
}

/** Sign out here, or everywhere the account is signed in. False when "everywhere" couldn't reach the server. */
export async function signOut(everywhere = false): Promise<boolean> {
  const { error } = await auth.signOut({ scope: everywhere ? "global" : "local" });
  if (error && everywhere) return false;
  localStorage.removeItem(SESSION_KEY);
  // a guest still choosing keeps their own progress
  if (localStorage.getItem(ACCOUNT_KEY) === existingDeviceId()) forget();
  return true;
}

/** Delete the account, its email, name and results for good. */
export async function deleteAccount(): Promise<boolean> {
  try {
    if (!(await call("/rest/v1/rpc/delete_account", {})).ok) return false;
  } catch {
    return false;
  }
  return signOut();
}
