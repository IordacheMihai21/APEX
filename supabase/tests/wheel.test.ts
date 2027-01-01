import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { PACKS, WHEEL_ODDS } from "../../apps/web/src/shop";
import { database, rpcAs } from "./db";

let db: PGlite;
let n = 0;
const id = () => `a0000000-0000-4000-8000-${String(++n).padStart(12, "0")}`;
const opens = (sql: string) => db.exec(`create or replace function public.shop_from() returns date language sql stable set search_path = '' as $$ select ${sql} $$`);
const ALL = Object.values(PACKS).flatMap((p) => p.items);
const own = async (user: string, items: string[]) => {
  for (const x of items) await db.query("insert into public.entitlements (user_id, item, source) values ($1, $2, 'purchase')", [user, x]);
};
/** an account with a racing name, and friends who came in on its link and played on so many days each */
async function player(friends: number[] = [], named = true) {
  const [user, device] = [id(), id()];
  const code = String(n).padStart(10, "0");
  await db.query("insert into auth.users (id) values ($1)", [user]);
  await db.query("insert into public.accounts (user_id, device_id) values ($1, $2)", [user, device]);
  if (named) await db.query("insert into public.nicknames (device_id, nickname, invite_code) values ($1, $2, $3)", [device, `P ${n}`, code]);
  await bring(code, friends);
  return { user, device, code };
}
async function bring(code: string, friends: number[]) {
  for (const days of friends) {
    const friend = id();
    // as submit-lap records it
    for (let d = days; d > 0; d--) await db.query("select public.record_played(current_date - $1::int, $2, $3)", [d, friend, code]);
  }
}
type Spin = { status: string; kind?: string; prize?: string; items?: string[] };
const spin = async (user: string | null) => (await rpcAs(db, user, "spin_wheel"))[0].spin_wheel as Spin;
const wheel = async (user: string | null) => (await rpcAs(db, user, "my_wheel"))[0].my_wheel as Record<string, unknown> & { odds: Record<string, number> };
const count = async (sql: string, args: unknown[] = []) => (await db.query<{ n: number }>(`select count(*)::int as n from ${sql}`, args)).rows[0].n;

beforeAll(async () => {
  db = await database();
  await opens("current_date");
}, 60_000);

describe("the prize wheel", () => {
  it("takes three friends who played on two days, and no fewer", async () => {
    const p = await player([2, 3, 1]);
    expect(await wheel(p.user)).toMatchObject({ open: true, named: true, code: p.code, ready: 2, once: 1, left: 4 });
    expect(await spin(p.user)).toEqual({ status: "friends" });
    expect(await count("public.invites where invite_code = $1 and spent_at is not null", [p.code])).toBe(0);
    await bring(p.code, [2]);
    const won = await spin(p.user);
    expect(won.status).toBe("won");
    expect(won.items!.length).toBe(won.kind === "pack" ? 4 : 1);
    expect(won.items).toEqual((await rpcAs(db, p.user, "my_items"))[0].my_items);
    expect(await count("public.entitlements where user_id = $1 and source <> 'wheel'", [p.user])).toBe(0);
    // the one who played once is still waiting
    expect(await wheel(p.user)).toMatchObject({ ready: 0, once: 1, left: 3 });
  });

  it("gives one prize for two presses at once", async () => {
    const { user } = await player([2, 2, 2]);
    expect((await Promise.all([spin(user), spin(user)])).map((r) => r.status).sort()).toEqual(["friends", "won"]);
    expect(await count("public.spins where user_id = $1", [user])).toBe(1);
  });

  it("stops at four a month, and starts again the next", async () => {
    const { user } = await player(Array(15).fill(2));
    for (let i = 0; i < 4; i++) expect((await spin(user)).status).toBe("won");
    expect(await spin(user)).toEqual({ status: "limit" });
    expect(await wheel(user)).toMatchObject({ ready: 3, left: 0 });
    await db.query("update public.spins set created_at = date_trunc('month', now()) - interval '1 hour' where user_id = $1", [user]);
    expect((await spin(user)).status).toBe("won");
  });

  it("never gives what they have, whatever is left", async () => {
    for (const last of ["rims:2009", "colour:snow", "car:1988"]) {
      const { user } = await player([2, 2, 2]);
      await own(user, ALL.filter((x) => x !== last));
      expect((await spin(user)).items, last).toEqual([...ALL].sort());
    }
  });

  it("uses no friends when there is nothing left to win", async () => {
    const { user } = await player([2, 2, 2]);
    await own(user, ALL);
    expect(await spin(user)).toEqual({ status: "all" });
    expect(await wheel(user)).toMatchObject({ ready: 3, left: 4, odds: {} });
  });

  it("draws with the odds it shows, over 100,000 tries", async () => {
    const some = ALL.filter((x) => /^(nose|rearWing|rims):/.test(x));
    for (const owned of [[], some]) {
      const shown = (await db.query<{ kind: string; chance: number }>("select kind, sum(chance) as chance from public.wheel_prizes($1) group by kind", [owned])).rows;
      const odds = Object.fromEntries(shown.map((r) => [r.kind, r.chance]));
      if (owned.length) expect(odds).toEqual({ christmas: expect.closeTo(25 / 35), car: expect.closeTo(8 / 35), pack: expect.closeTo(2 / 35) });
      else expect(odds).toEqual(Object.fromEntries(Object.entries(WHEEL_ODDS).map(([k, v]) => [k, expect.closeTo(v)])));
      const drawn = (await db.query<{ kind: string; prize: string; n: number }>("select d.kind, d.prize, count(*)::int as n from generate_series(1, 50000) g cross join lateral (select * from public.wheel_draw(case when g > 0 then $1::text[] end)) d group by 1, 2", [owned])).rows;
      expect(drawn.reduce((s, r) => s + r.n, 0)).toBe(50_000);
      expect(drawn.filter((r) => owned.includes(r.prize))).toEqual([]);
      for (const [kind, chance] of Object.entries(odds)) {
        const got = drawn.filter((r) => r.kind === kind);
        // five standard errors: a fair draw fails this about once in a million runs
        expect(Math.abs(got.reduce((s, r) => s + r.n, 0) / 50_000 - chance), kind).toBeLessThan(5 * Math.sqrt((chance * (1 - chance)) / 50_000));
        for (const r of got) expect(Math.abs(r.n / 50_000 - chance / got.length), r.prize).toBeLessThan(5.5 * Math.sqrt(chance / got.length / 50_000));
      }
    }
  }, 60_000);

  it("is closed to guests, before the shop opens, and to a player without a name", async () => {
    await expect(spin(null)).rejects.toThrow(/permission denied/);
    await expect(wheel(null)).rejects.toThrow(/permission denied/);
    expect(await wheel((await player([], false)).user)).toMatchObject({ named: false, code: null, ready: 0 });
    const p = await player([2, 2, 2]);
    for (const date of ["null::date", "current_date + 1"]) {
      await opens(date);
      expect(await spin(p.user)).toEqual({ status: "closed" });
      expect(await wheel(p.user)).toMatchObject({ open: false, ready: 3 });
    }
    await opens("current_date");
    // another account gets nothing from these friends
    const other = await player();
    expect(await spin(other.user)).toEqual({ status: "friends" });
    for (const sql of ["select * from public.spins", "insert into public.spins (user_id, prize) values (null, 'x')", "select * from public.wheel_draw('{}')", `select * from public.wheel_friends('${p.device}')`, "update public.invites set spent_at = null returning 1"])
      await expect(
        db.transaction(async (tx) => {
          await tx.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: other.user })]);
          await tx.exec("set local role authenticated");
          if ((await tx.query(sql)).rows.length === 0) throw new Error("permission denied (no rows)");
        }),
        sql,
      ).rejects.toThrow(/permission denied/);
  });

  it("doesn't count a friend twice after the account is deleted", async () => {
    const p = await player([2, 2, 2]);
    await spin(p.user);
    await rpcAs(db, p.user, "delete_account");
    expect(await count("public.spins where user_id = $1", [p.user])).toBe(0);
    expect(await count("public.invites where invite_code = $1 and spent_at is not null", [p.code])).toBe(3);
  });
});
