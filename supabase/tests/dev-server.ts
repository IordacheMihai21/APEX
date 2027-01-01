/**
 * Supabase stood in for on this computer, to try accounts without a project (docs/ACCOUNTS.md): the real migrations and
 * the real submit-lap on an in-memory Postgres, and just enough of the sign-in API. Nothing is kept once it stops.
 * No email is sent: the code is always 123456. demo@lapdle.test already has an account, and "Google" signs in at once.
 *
 * Stripe is stood in for too (stripe.ts here): a page that plays its till, and the same signed messages. To use Stripe's own
 * test mode instead, put STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET in supabase/.env.stripe.local (docs/ACCOUNTS.md).
 * Usage: npx tsx supabase/tests/dev-server.ts
 */
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseEnv } from "node:util";
import { database, rpcAs } from "./db";
import { standInStripe } from "./stripe";

const PORT = Number(process.env.SHOP_DB_PORT ?? 54321);
const SELF = `http://127.0.0.1:${PORT}`;
const SECRET = randomBytes(32);
const SERVICE = randomUUID();
export const db = await database();

const demo = (await db.query<{ id: string }>("insert into auth.users (email) values ('demo@lapdle.test') returning id")).rows[0].id;
const demoDevice = randomUUID();
await db.query("insert into public.accounts (user_id, device_id, garage) values ($1, $2, $3)", [demo, demoDevice, JSON.stringify({ paint: "#1e5bc6", paint2: "#c9a227", number: 27, model: "1992" })]);
await db.query("insert into public.nicknames (device_id, nickname) values ($1, 'Demo Driver')", [demoDevice]);
await db.query("insert into public.daily_players (day, device_id) select current_date - n, $1 from generate_series(0, 11) n", [demoDevice]);
// the garage's shop opened today: demo@ played before it and keeps the 1992 car, pack@ has bought the 2023 pack
await db.exec("create or replace function public.shop_from() returns date language sql stable set search_path = '' as 'select current_date'");
const buyer = (await db.query<{ id: string }>("insert into auth.users (email) values ('pack@lapdle.test') returning id")).rows[0].id;
await db.query("insert into public.accounts (user_id, device_id, garage) values ($1, $2, $3)", [buyer, randomUUID(), JSON.stringify({ paint: "#e10600", paint2: "#141518", number: 8, model: "2026" })]);
await db.query("insert into public.entitlements (user_id, item, source) select $1, x || ':2023', 'coins' from unnest(array['car', 'nose', 'rearWing', 'rims']) x", [buyer]);
// (and bought coins for it, of which 340 are left with what it earned)
await db.query("insert into public.orders (user_id, pack, coins, cents, paid_at) values ($1, '500', 500, 499, now() - interval '40 days')", [buyer]);
await db.query("update public.orders set status = 'paid' where user_id = $1", [buyer]);
await db.query("insert into public.coins (user_id, reason, ref, earned) select $1, 'day', (current_date - n)::text, 5 from generate_series(1, 68) n", [buyer]);
await db.query("select public.spend_coins($1, 'item', 'pack:2023', 500)", [buyer]);
// wheel@ has friends for two spins, and two more who have played once
const wheel = (await db.query<{ id: string }>("insert into auth.users (email) values ('wheel@lapdle.test') returning id")).rows[0].id;
const wheelDevice = randomUUID();
await db.query("insert into public.accounts (user_id, device_id, garage) values ($1, $2, $3)", [wheel, wheelDevice, JSON.stringify({ paint: "#1e5bc6", paint2: "#c9a227", number: 12, model: "2026" })]);
await db.query("insert into public.nicknames (device_id, nickname, invite_code) values ($1, 'Wheel Driver', 'wheelwheel')", [wheelDevice]);
for (const days of [2, 2, 2, 2, 2, 2, 1, 1]) {
  const friend = randomUUID();
  for (let d = days; d > 0; d--) await db.query("select public.record_played(current_date - $1::int, $2, 'wheelwheel')", [d, friend]);
}

// the edge function, run as it is
type Handler = (req: Request) => Response | Promise<Response>;
let last: Handler;
const keys = resolve(import.meta.dirname, "../.env.stripe.local");
const own = existsSync(keys) && !process.env.VITEST ? (parseEnv(readFileSync(keys, "utf8")) as Record<string, string>) : null;
if (own && !/^[sr]k_test_/.test(own.STRIPE_SECRET_KEY ?? "")) throw new Error("supabase/.env.stripe.local: only a test key (sk_test_…) belongs here");
export const stripe = standInStripe(SELF);
export const env: Record<string, string> = { SUPABASE_URL: SELF, SUPABASE_SERVICE_ROLE_KEY: SERVICE, ...(own ?? stripe.env) };
(globalThis as Record<string, unknown>).Deno = { env: { get: (k: string) => env[k] }, serve: (h: Handler) => void (last = h) };
const edge: Record<string, Handler> = {};
await import("../functions/submit-lap/src");
edge["submit-lap"] = last!;
await import("../functions/checkout/src");
edge.checkout = last!;
await import("../functions/stripe-webhook/src");
edge["stripe-webhook"] = last!;

const b64 = (v: object) => Buffer.from(JSON.stringify(v)).toString("base64url");
const sign = (s: string) => createHmac("sha256", SECRET).update(s).digest("base64url");
const CODE = "123456";
const google = new Set<string>(); // one-time codes on their way back from "Google"
const refresh = new Map<string, string>(); // refresh token → user id
const moves = new Map<string, { to: string; old: boolean; new: boolean }>(); // current email → the change waiting for its two codes

async function session(email: string) {
  await db.query("insert into auth.users (email) values ($1) on conflict do nothing", [email]);
  return sessionOf((await db.query<{ id: string; email: string; created_at: string }>("select id, email, created_at from auth.users where email = $1", [email])).rows[0]);
}
function sessionOf(user: { id: string; email: string; created_at: string }) {
  const body = `${b64({ alg: "HS256", typ: "JWT" })}.${b64({ sub: user.id, email: user.email, role: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}`;
  const refresh_token = randomUUID();
  refresh.set(refresh_token, user.id);
  return { access_token: `${body}.${sign(body)}`, token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token, user: { ...user, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {} } };
}
/** The user in a session's token; null for the public key, undefined for a token that isn't ours or has run out. */
function userOf(authorization: string | null): string | null | undefined {
  const token = authorization?.replace(/^Bearer /, "") ?? "";
  if (!token.includes(".")) return null;
  const [h, p, s] = token.split(".");
  const claims = JSON.parse(Buffer.from(p, "base64url").toString()) as { sub: string; exp: number };
  return sign(`${h}.${p}`) === s && claims.exp > Date.now() / 1000 ? claims.sub : undefined;
}

const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*, authorization", "Access-Control-Allow-Methods": "*" };
const json = (status: number, body: unknown) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

async function answer(req: Request): Promise<Response> {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  const url = new URL(req.url);
  const auth = req.headers.get("authorization");
  const run = edge[url.pathname.replace("/functions/v1/", "")];
  if (run) return run(req);
  if (url.pathname.startsWith("/stripe")) return stripe.answer(req);
  const body = (req.method === "POST" || req.method === "PUT" ? await req.json().catch(() => ({})) : {}) as Record<string, string>;

  const fn = /^\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
  if (fn) {
    const service = auth === `Bearer ${SERVICE}`;
    const user = service ? null : userOf(auth);
    if (user === undefined) return json(401, { message: "JWT expired" });
    const kind = (await db.query<{ set: boolean; type: string }>("select proretset as set, prorettype::regtype::text as type from pg_proc where proname = $1 and pronamespace = 'public'::regnamespace", [fn])).rows[0];
    if (!kind) return json(404, { message: `no function ${fn}` });
    try {
      const rows = await rpcAs(db, user, fn, body, service ? "service_role" : undefined);
      return kind.type === "void" ? json(204, null) : json(200, kind.set ? rows : rows[0]?.[fn]);
    } catch (e) {
      const { code, message } = e as { code?: string; message: string };
      return json(code === "42501" ? (user ? 403 : 401) : 400, { code, message });
    }
  }

  switch (url.pathname) {
    case "/auth/v1/otp":
      return json(200, {});
    case "/auth/v1/user": {
      const user = (await db.query<{ email: string }>("select email from auth.users where id = $1", [userOf(auth) ?? null])).rows[0];
      if (!user) return json(401, { code: "bad_jwt", message: "invalid JWT" });
      if ((await db.query("select 1 from auth.users where email = $1", [body.email])).rows.length) return json(422, { code: 422, error_code: "email_exists", message: "A user with this email address has already been registered" });
      moves.set(user.email, { to: body.email, old: false, new: false });
      return json(200, { id: userOf(auth), email: user.email, new_email: body.email });
    }
    case "/auth/v1/verify": {
      if (body.token !== CODE) return json(403, { code: "otp_expired", message: "Token has expired or is invalid" });
      if (body.type !== "email_change") return json(200, await session(body.email));
      // "Secure email change": the address changes once both have answered
      const [from, move] = [...moves].find(([k, m]) => k === body.email || m.to === body.email) ?? [];
      if (!from || !move) return json(403, { code: "otp_expired", message: "Token has expired or is invalid" });
      move[body.email === from ? "old" : "new"] = true;
      if (!move.old || !move.new) return json(200, { msg: "Confirmation link accepted. Please proceed to confirm link sent to the other email", code: "200" });
      moves.delete(from);
      await db.query("update auth.users set email = $2 where email = $1", [from, move.to]);
      return json(200, await session(move.to));
    }
    case "/auth/v1/authorize": {
      const code = randomUUID();
      google.add(code);
      const to = new URL(url.searchParams.get("redirect_to")!);
      to.searchParams.set("code", code);
      return Response.redirect(to.href, 302);
    }
    case "/auth/v1/token": {
      if (url.searchParams.get("grant_type") === "pkce") {
        return google.delete(body.auth_code) ? json(200, await session("google@lapdle.test")) : json(403, { code: "flow_state_not_found", message: "invalid flow state" });
      }
      const user = (await db.query<{ id: string; email: string; created_at: string }>("select id, email, created_at from auth.users where id = $1", [refresh.get(body.refresh_token) ?? null])).rows[0];
      refresh.delete(body.refresh_token);
      return user ? json(200, sessionOf(user)) : json(400, { code: "refresh_token_not_found", message: "Invalid Refresh Token" });
    }
    case "/auth/v1/logout": {
      const user = userOf(auth);
      if (url.searchParams.get("scope") === "global") for (const [t, u] of refresh) if (u === user) refresh.delete(t);
      return json(204, null);
    }
  }
  return json(404, { message: "not here" });
}

createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const r = await answer(new Request(`${SELF}${req.url}`, { method: req.method, headers: req.headers as Record<string, string>, body: chunks.length ? Buffer.concat(chunks) : undefined })).catch((e: Error) => json(500, { message: e.message }));
  res.writeHead(r.status, Object.fromEntries(r.headers));
  res.end(Buffer.from(await r.arrayBuffer()));
}).listen(PORT, "127.0.0.1", () => console.log(`accounts, on this computer only: ${SELF}, code ${CODE}; payments: ${own ? "Stripe's test mode" : `stood in for, ${SELF}/stripe`}`));
