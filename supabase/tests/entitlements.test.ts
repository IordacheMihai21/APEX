import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { BOXES } from "../../apps/web/src/game/holiday";
import { PACKS } from "../../apps/web/src/shop";
import { database, rpcAs } from "./db";

let db: PGlite;
let n = 0;
/** an account with a car in its garage that played on these days */
async function player(model: string | null, days: string[] = []): Promise<string> {
  const id = (k: string) => `${k}0000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
  n++;
  const [user, device] = [id("a"), id("d")];
  await db.query("insert into auth.users (id, email) values ($1, $2)", [user, `p${n}@example.com`]);
  await db.query("insert into public.accounts (user_id, device_id, garage) values ($1, $2, $3)", [user, device, model && JSON.stringify({ model })]);
  for (const day of days) await db.query("insert into public.daily_players (day, device_id) values ($1, $2)", [day, device]);
  return user;
}
const items = async (user: string | null) => (await rpcAs(db, user, "my_items"))[0].my_items;
const opens = (date: string | null) => db.exec(`create or replace function public.shop_from() returns date language sql stable set search_path = '' as $$ select ${date ? `date '${date}'` : "null::date"} $$`);
const december = (count: number) => Array.from({ length: count }, (_, i) => `2026-12-${18 + i}`);

beforeAll(async () => {
  db = await database();
}, 60_000);

describe("what an account owns", () => {
  it("gives nothing, and uses up nobody's chance, until the shop has a date", async () => {
    await opens(null);
    const old = await player("1992", ["2026-12-01"]);
    expect(await items(old)).toEqual([]);
    await opens("2026-12-20");
    expect(await items(old)).toEqual(["car:1992"]);
  });

  it("lets an old player keep the car they had, once, and nobody else", async () => {
    const [old, late, never, modern, unsaved] = [await player("2009", ["2026-12-19"]), await player("2009", ["2026-12-20"]), await player("2009"), await player("2026", ["2026-12-01"]), await player(null, ["2026-12-01"])];
    const cars = async (u: string) => ((await items(u)) as string[]).filter((x) => x.startsWith("car:"));
    expect(await cars(old)).toEqual(["car:2009"]);
    expect(await cars(late)).toEqual([]);
    expect(await cars(never)).toEqual([]);
    expect(await cars(modern)).toEqual([]);
    // another car in the garage afterwards gives nothing more
    for (const u of [old, modern]) await rpcAs(db, u, "save_garage", { p_garage: { model: "1988" } });
    expect(await cars(old)).toEqual(["car:2009"]);
    expect(await cars(modern)).toEqual([]);
    // no garage saved yet: the chance waits
    expect(await cars(unsaved)).toEqual([]);
    await rpcAs(db, unsaved, "save_garage", { p_garage: { model: "2004" } });
    expect(await cars(unsaved)).toEqual(["car:2004"]);
  });

  it("gives the Advent Garage's boxes, as the site counts them", async () => {
    for (const days of [0, 1, 5, 14]) {
      const boxes = BOXES.slice(0, days).flatMap((b) => (b.kind === "fact" ? [] : [`${b.kind}:${b.id}`]));
      expect(await items(await player("2026", december(days))), `${days} days`).toEqual(boxes.sort());
    }
  });

  it("knows every thing in every pack, and nothing else", async () => {
    const user = await player("2026");
    const all = Object.values(PACKS).flatMap((p) => p.items);
    expect(new Set(all).size).toBe(6 * 4 + 9);
    for (const item of all) await db.query("insert into public.entitlements (user_id, item, source) values ($1, $2, 'purchase')", [user, item]);
    expect(await items(user)).toEqual([...all].sort());
    for (const item of ["car:2026", "car:1999", "livery:pulse", "halo:2023"])
      await expect(db.query("insert into public.entitlements (user_id, item, source) values ($1, $2, 'purchase')", [user, item]), item).rejects.toThrow(/check constraint/);
  });

  it("keeps what was won when the purchase is taken back", async () => {
    const user = await player("2026");
    for (const source of ["purchase", "wheel"]) await db.query("insert into public.entitlements (user_id, item, source) values ($1, 'car:2023', $2)", [user, source]);
    await db.query("insert into public.entitlements (user_id, item, source) values ($1, 'rims:2023', 'purchase')", [user]);
    expect(await items(user)).toEqual(["car:2023", "rims:2023"]);
    await db.query("delete from public.entitlements where user_id = $1 and source = 'purchase'", [user]);
    expect(await items(user)).toEqual(["car:2023"]);
  });

  it("shows each account only its own, and lets no browser write", async () => {
    const [ana, ben] = [await player("2026"), await player("2026")];
    await db.query("insert into public.entitlements (user_id, item, source) values ($1, 'car:1988', 'purchase')", [ana]);
    expect(await items(ana)).toEqual(["car:1988"]);
    expect(await items(ben)).toEqual([]);
    await expect(items(null)).rejects.toThrow(/permission denied/);
    for (const [role, user] of [["anon", null], ["authenticated", ben]] as const)
      for (const sql of ["select * from public.entitlements", `insert into public.entitlements (user_id, item, source) values ('${ben}', 'car:1988', 'purchase')`, "update public.entitlements set item = 'car:1992'", "delete from public.entitlements", "update public.accounts set settled = false", "select public.shop_from()"])
        await expect(
          db.transaction(async (tx) => {
            await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user }) : ""]);
            await tx.exec(`set local role ${role}`);
            await tx.query(sql);
          }),
          `${role}: ${sql}`,
        ).rejects.toThrow(/permission denied/);
    // a garage saved with a car isn't proof of owning it
    await rpcAs(db, ben, "save_garage", { p_garage: { model: "1988" } });
    expect(await items(ben)).toEqual([]);
  });

  it("goes with the account when it is deleted", async () => {
    const user = await player("1992", ["2026-12-01"]);
    expect(await items(user)).toEqual(["car:1992"]);
    await rpcAs(db, user, "delete_account");
    expect((await db.query("select 1 from public.entitlements where user_id = $1", [user])).rows).toEqual([]);
  });
});
