import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { database, rpcAs } from "./db";

const ANA = "a0000000-0000-4000-8000-000000000001";
const BEN = "b0000000-0000-4000-8000-000000000002";
const PHONE = "11111111-1111-4111-8111-111111111111"; // Ana's
const LAPTOP = "22222222-2222-4222-8222-222222222222"; // Ben's
const GUEST = "33333333-3333-4333-8333-333333333333"; // nobody's
const today = new Date().toISOString().slice(0, 10);

let db: PGlite;
const as = (user: string | null, name: string, args?: Record<string, unknown>) => rpcAs(db, user, name, args);
const count = async (sql: string) => Number((await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`)).rows[0].n);

beforeAll(async () => {
  db = await database();
  await db.query("insert into auth.users (id, email) values ($1, 'ana@example.com'), ($2, 'ben@example.com')", [ANA, BEN]);
  for (const [device, name] of [[PHONE, "Ana"], [LAPTOP, "Ben"], [GUEST, "Guest"]]) {
    await db.query("insert into public.nicknames (device_id, nickname) values ($1, $2)", [device, name]);
    await db.query("insert into public.daily_players (day, device_id) values (current_date, $1)", [device]);
  }
}, 60_000);

describe("accounts", () => {
  it("ties a device to the first account that signs in with it, and to no other", async () => {
    expect(await as(ANA, "link_account", { p_device: PHONE })).toEqual([{ status: "linked", device_id: PHONE }]);
    expect(await as(ANA, "link_account", { p_device: PHONE })).toEqual([{ status: "same", device_id: PHONE }]);
    expect(await as(BEN, "link_account", { p_device: PHONE })).toEqual([{ status: "taken", device_id: null }]);
    expect(await as(BEN, "link_account", { p_device: LAPTOP })).toEqual([{ status: "linked", device_id: LAPTOP }]);
    // Ana on a browser with other progress: told of her own, nothing moved
    expect(await as(ANA, "link_account", { p_device: GUEST })).toEqual([{ status: "other", device_id: PHONE }]);
    expect(await count("public.accounts")).toBe(2);
  });

  it("shows each player only their own account", async () => {
    await as(ANA, "save_garage", { p_garage: { paint: "#e10600" } });
    expect((await as(ANA, "my_account"))[0]).toMatchObject({ device_id: PHONE, nickname: "Ana", garage: { paint: "#e10600" } });
    expect((await as(BEN, "my_account"))[0]).toMatchObject({ device_id: LAPTOP, nickname: "Ben", garage: null });
    await expect(as(null, "my_account")).rejects.toThrow(/permission denied/);
  });

  it("keeps the table itself, and the server's own functions, out of reach", async () => {
    for (const [role, user] of [["anon", null], ["authenticated", ANA]] as const)
      for (const sql of ["select * from public.accounts", `update public.accounts set device_id = '${GUEST}'`, "delete from public.accounts", `insert into public.accounts (user_id, device_id) values ('${ANA}', '${GUEST}')`, `select public.forget_device('${LAPTOP}')`])
        await expect(
          db.transaction(async (tx) => {
            await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user }) : ""]);
            await tx.exec(`set local role ${role}`);
            await tx.query(sql);
          }),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
    for (const f of ["link_account", "save_garage", "delete_account"]) {
      const args = f === "link_account" ? { p_device: GUEST } : f === "save_garage" ? { p_garage: {} } : {};
      await expect(as(null, f, args), f).rejects.toThrow(/permission denied/);
    }
  });

  // every function a browser can call with a device id, found in the database: a new one without the guard fails here
  it("refuses a tied device to everyone but its account, in every function that acts as a device", async () => {
    const fns = (
      await db.query<{ name: string; args: string }>(
        `select p.proname as name, pg_get_function_arguments(p.oid) as args from pg_proc p
          where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')
            and 'p_device' = any(p.proargnames) order by 1`,
      )
    ).rows.map((f) => ({ ...f, args: f.args.split(", ").map((a) => a.split(" ") as [string, string]) }));
    // these only read public boards, or answer yes or no about the device
    const harmless = ["device_allowed", "daily_leader", "daily_top", "club_info"];
    const guarded = fns.filter((f) => !harmless.includes(f.name));
    expect(guarded.map((f) => f.name)).toEqual(["create_team", "deep_cut_answer", "find_teammate", "join_club", "join_team", "leave_team", "link_invite", "my_team", "record_game", "restore_device", "save_prediction_2027", "set_colour", "set_garage_look", "vote_bauble"]);
    const value = (arg: string, type: string) => (arg === "p_device" ? PHONE : type === "date" ? today : type === "integer" ? 1 : "x");
    for (const f of guarded) {
      const args = Object.fromEntries(f.args.map(([a, type]) => [a, value(a, type)]));
      await expect(as(null, f.name, args), `${f.name}, signed out`).rejects.toThrow(/^account$/);
      await expect(as(BEN, f.name, args), `${f.name}, another account`).rejects.toThrow(/^account$/);
      await expect(as(ANA, f.name, args), `${f.name}, its own account`).resolves.toBeDefined();
    }
  });

  it("leaves players without an account as they were", async () => {
    expect((await as(null, "restore_device", { p_device: GUEST }))[0]).toMatchObject({ nickname: "Guest" });
    expect(await as(null, "set_garage_look", { p_device: GUEST, p_code: "x", p_paint: "#e10600", p_paint2: "#141518" })).toEqual([{ set_garage_look: "ok" }]);
    expect(await as(null, "device_allowed", { p_device: GUEST })).toEqual([{ device_allowed: true }]);
  });

  it("keeps an account's name after 30 days without a game, and lets a guest's go", async () => {
    await db.exec("update public.nicknames set updated_at = now() - interval '40 days'; update public.daily_players set day = current_date - 40; select public.prune_leaderboard();");
    expect((await db.query<{ nickname: string }>("select nickname from public.nicknames order by 1")).rows.map((r) => r.nickname)).toEqual(["Ana", "Ben"]);
  });

  it("deletes one account completely and touches no other", async () => {
    await as(ANA, "deep_cut_answer", { p_day: today, p_device: PHONE, p_q: 0, p_answer: "Prost" });
    await as(ANA, "delete_account");
    for (const t of ["nicknames", "daily_players", "accounts", "deep_cut_answers", "daily_laps"]) expect(await count(`public.${t} where device_id = '${PHONE}'`), t).toBe(0);
    expect(await count(`auth.users where id = '${ANA}'`)).toBe(0);
    expect((await as(BEN, "my_account"))[0]).toMatchObject({ nickname: "Ben", days: [expect.anything()] });
  });
});
