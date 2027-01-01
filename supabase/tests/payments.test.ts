import { beforeAll, describe, expect, it } from "vitest";
import { COIN_PACKS, ITEM_COINS, PACKS, type PackId, thingCoins } from "../../apps/web/src/shop";
import { rpcAs } from "./db";

// the whole way, over HTTP: the real functions, with Stripe stood in for (stripe.ts)
process.env.SHOP_DB_PORT = "54399";
const SELF = "http://127.0.0.1:54399";
let s: typeof import("./dev-server");
beforeAll(async () => {
  s = await import("./dev-server");
}, 60_000);

let n = 0;
async function player() {
  const res = await fetch(`${SELF}/auth/v1/verify`, { method: "POST", body: JSON.stringify({ email: `p${++n}@lapdle.test`, token: "123456", type: "email" }) });
  const { access_token, user } = (await res.json()) as { access_token: string; user: { id: string } };
  await s.db.query("insert into public.accounts (user_id, device_id) values ($1, gen_random_uuid())", [user.id]);
  return { id: user.id, token: access_token };
}
type Player = Awaited<ReturnType<typeof player>>;
async function checkout(p: Player | null, pack: unknown, more: object = {}) {
  const res = await fetch(`${SELF}/functions/v1/checkout`, { method: "POST", headers: { Origin: "http://localhost:5177", ...(p ? { Authorization: `Bearer ${p.token}` } : {}) }, body: JSON.stringify({ pack, ...more }) });
  const body = (await res.json()) as { url?: string; error?: string };
  const session = s.stripe.sessions.get(body.url?.split("/").pop() ?? "")!;
  return { status: res.status, ...body, session, cents: Number(session?.params["line_items[0][price_data][unit_amount]"]) };
}
const items = async (p: Player) => (await rpcAs(s.db, p.id, "my_items"))[0].my_items as string[];
type Coins = { coins: number; week: number };
const coins = async (p: Player) => (await rpcAs(s.db, p.id, "my_coins"))[0].my_coins as Coins;
const orders = async (p: Player) => (await rpcAs(s.db, p.id, "my_orders")) as { coins: number; cents: number; status: string }[];
type Bought = { status: string; coins?: number; items?: string[] };
const buy = async (p: Player, things: string[], price: number) => (await rpcAs(s.db, p.id, "buy_things", { p_things: things, p_coins: price }))[0].buy_things as Bought;
const spin = async (p: Player) => (await rpcAs(s.db, p.id, "spin_wheel", { p_coins: true }))[0].spin_wheel as Bought;
const pay = async (p: Player, pack: string) => {
  const { session } = await checkout(p, pack);
  expect((await s.stripe.pay(session)).status).toBe(200);
  return session;
};
const give = (p: Player, n: number, kind: "earned" | "bought" = "earned") => s.db.query(`insert into public.coins (user_id, reason, ref, ${kind}) values ($1, 'order', 'test', $2)`, [p.id, n]);
const left = async (p: Player) => (await s.db.query<{ earned: number; bought: number }>("select coalesce(sum(earned), 0)::int as earned, coalesce(sum(bought), 0)::int as bought from public.coins where user_id = $1", [p.id])).rows[0];
const play = (p: Player, days: number[]) => s.db.query("insert into public.daily_players (day, device_id) select (date_trunc('week', current_date)::date + d), a.device_id from public.accounts a, unnest($2::int[]) d where a.user_id = $1 on conflict do nothing", [p.id, days]);
const shopFrom = (sql: string) => s.db.exec(`create or replace function public.shop_from() returns date language sql stable set search_path = '' as $$ select ${sql} $$`);
const sorted = (x: string[]) => [...x].sort();

describe("buying coins", () => {
  it("has the packs and prices the site shows", async () => {
    const { rows } = await s.db.query<{ id: string; cents: number; coins: number }>("select * from public.coin_packs order by coins");
    expect(rows.map((r) => ({ id: r.id, price: r.cents / 100, coins: r.coins }))).toEqual(COIN_PACKS);
  });

  it("gives them once Stripe says they are paid, and not before", async () => {
    const [a, b] = [await player(), await player()];
    const { session, cents } = await checkout(a, "500", { price: 1, coins: 9999 });
    expect(cents).toBe(499);
    expect((await coins(a)).coins).toBe(0);
    await s.stripe.pay(session);
    expect((await coins(a)).coins).toBe(500);
    expect(await orders(a)).toMatchObject([{ coins: 500, cents: 499, status: "paid" }]);
    expect((await coins(b)).coins).toBe(0);
    expect(await orders(b)).toEqual([]);
  });

  it("needs an account, a pack that exists and an open shop", async () => {
    const p = await player();
    expect((await checkout(null, "500")).status).toBe(401);
    expect((await checkout({ id: p.id, token: `${p.token}x` }, "500")).status).toBe(401);
    for (const pack of ["2009", "all", "501"]) expect((await checkout(p, pack)).error).toBe("unknown");
    expect((await checkout(p, 7)).status).toBe(400);
    await shopFrom("null::date");
    expect((await checkout(p, "500")).error).toBe("closed");
    expect((await buy(p, ["nose:1988"], 100)).status).toBe("closed");
    await shopFrom("current_date");
  });

  it("applies each message once, and takes the coins back with the money", async () => {
    const p = await player();
    const { session } = await checkout(p, "500");
    Object.assign(session, { status: "complete", payment_status: "paid" });
    const paid = JSON.stringify(s.stripe.event("checkout.session.completed", s.stripe.view(session)));
    await Promise.all([s.stripe.deliver(paid), s.stripe.deliver(paid)]);
    await s.stripe.pay(session);
    expect((await coins(p)).coins).toBe(500);
    await s.stripe.give(session, "refunded");
    await s.stripe.pay(session);
    expect((await coins(p)).coins).toBe(0);

    // refunded before the payment itself was heard of
    const { session: early } = await checkout(p, "300");
    Object.assign(early, { status: "complete", payment_status: "paid" });
    await s.stripe.give(early, "refunded");
    await s.stripe.pay(early);
    expect((await coins(p)).coins).toBe(0);
  });

  it("leaves the balance below zero when spent coins are refunded, and the bank can give them back", async () => {
    const p = await player();
    const it = await pay(p, "500");
    expect((await buy(p, ["pack:2009"], 500)).status).toBe("bought");
    await s.stripe.give(it, "disputed");
    expect((await coins(p)).coins).toBe(-500);
    await give(p, 120);
    expect((await buy(p, ["nose:1988"], 100)).status).toBe("short");
    expect((await spin(p)).status).toBe("short");
    await s.stripe.give(it, "won");
    expect((await coins(p)).coins).toBe(120);
  });

  it("believes only messages signed with its own secret, just now, unchanged", async () => {
    const p = await player();
    const { session } = await checkout(p, "2000");
    const body = JSON.stringify(s.stripe.event("checkout.session.completed", { ...s.stripe.view(session), payment_status: "paid" }));
    const now = Math.floor(Date.now() / 1000);
    for (const [text, signature] of [[body, ""], [body, s.stripe.sign(body, now, "whsec_other")], [body, s.stripe.sign(body, now - 600)], [`${body} `, s.stripe.sign(body)]])
      expect((await s.stripe.deliver(text, signature)).status).toBe(400);
    expect((await s.stripe.deliver(body.replace('"livemode":false', '"livemode":true'))).status).toBe(400);
    expect((await s.stripe.deliver(JSON.stringify(s.stripe.event("checkout.session.completed", { ...s.stripe.view(session), payment_status: "paid", amount_total: 1 })))).status).toBe(500);
    await s.stripe.deliver(JSON.stringify(s.stripe.event("checkout.session.completed", { ...s.stripe.view(session), payment_status: "unpaid" })));
    expect((await coins(p)).coins).toBe(0);
  });

  it("keeps one payment page open at a time", async () => {
    const p = await player();
    const first = await checkout(p, "500");
    expect((await checkout(p, "500", { lang: "es" })).url).toBe(first.url);
    const second = await checkout(p, "300");
    expect(first.session.status).toBe("expired");
    Object.assign(second.session, { status: "complete", payment_status: "paid" });
    expect((await checkout(p, "300")).error).toBe("confirming");
    expect((await checkout(p, "1000")).error).toBe("confirming");
  });

  it("refuses a live key unless it is told to take real money", async () => {
    const key = s.env.STRIPE_SECRET_KEY;
    s.env.STRIPE_SECRET_KEY = "sk_live_x";
    expect((await checkout(await player(), "500")).status).toBe(502);
    s.env.STRIPE_SECRET_KEY = key;
  });
});

describe("earning coins", () => {
  it("gives 5 a day played and 15 more for a full week, each once, from the day the shop opened", async () => {
    await shopFrom("date_trunc('week', current_date)::date - 14");
    const p = await player();
    await play(p, [-14, -13, -12, -11, -10, -9, -20]);
    expect((await coins(p)).coins).toBe(30);
    await play(p, [-8]);
    expect((await coins(p)).coins).toBe(50);
    expect((await coins(p)).coins).toBe(50);
    // seven days in a row, but not one week's
    await play(p, [-6, -5, -4, -3, -2, -1]);
    expect((await coins(p)).coins).toBe(80);
    // another player's days are their own
    expect((await coins(await player())).coins).toBe(0);
    await shopFrom("current_date");
  });
});

describe("spending coins", () => {
  it("prices everything as the garage shows it", async () => {
    const { rows } = await s.db.query<{ id: PackId; coins: number; items: string[] }>("select id, coins, items from public.packs");
    expect(Object.fromEntries(rows.map((r) => [r.id, { price: r.coins, items: r.items }]))).toEqual(PACKS);
    const pack = (y: string) => PACKS[y as PackId].items;
    const things = ["all", ...Object.keys(PACKS).map((y) => `pack:${y}`), ...Object.values(PACKS).flatMap((x) => x.items), "nose:2026", "pack:x"];
    for (const owned of [[], ["nose:2009"], ["car:2009", "nose:2009", "rims:1988"], pack("2023"), [...pack("2023"), ...pack("1988"), "car:1992"], ["1988", "1992", "2004", "2009", "2020"].flatMap(pack), Object.values(PACKS).flatMap((x) => x.items)])
      for (const thing of things) {
        const row = (await s.db.query<{ coins: number; items: string[] }>("select * from public.thing_coins($1, $2)", [thing, owned])).rows[0];
        const shown = thingCoins(thing, owned);
        expect(row ? { price: row.coins, items: sorted(row.items) } : null, `${thing} with ${owned}`).toEqual(shown && { price: shown.price, items: sorted(shown.items) });
      }
    expect(thingCoins("pack:2009", ["nose:2009", "rims:2009"])!.price).toBe(ITEM_COINS.car + ITEM_COINS.rearWing);
    expect(thingCoins("all", pack("2023"))!.price).toBe(1700);
    expect(thingCoins("car:2009", [])).toBe(null);
  });

  it("takes the price shown, the earned coins first, and opens just that", async () => {
    const p = await player();
    await give(p, 130);
    await give(p, 300, "bought");
    expect((await buy(p, ["nose:2009", "rims:1988"], 150)).status).toBe("price");
    expect((await buy(p, ["pack:2009"], 500)).status).toBe("short");
    // no car without its pack
    expect((await buy(p, ["car:2009"], 250)).status).not.toBe("bought");
    expect((await buy(p, ["car:2009", "nose:2009"], 350)).status).toBe("price");
    expect(await left(p)).toEqual({ earned: 130, bought: 300 });
    expect(await buy(p, ["nose:2009", "rims:1988"], 200)).toEqual({ status: "bought", coins: 230, items: ["nose:2009", "rims:1988"] });
    expect(await left(p)).toEqual({ earned: 0, bought: 230 });
    expect((await buy(p, ["nose:2009"], 100)).status).toBe("owned");
    expect((await buy(p, [], 0)).status).toBe("owned");
    // the same piece twice in one bill is paid for once
    expect(await buy(p, ["livery:frost", "livery:frost"], 60)).toMatchObject({ status: "bought", coins: 170 });
  });

  it("can't spend the same coins twice", async () => {
    const p = await player();
    await give(p, 150);
    const both = await Promise.all([buy(p, ["nose:2009"], 100), buy(p, ["rims:1988"], 100)]);
    expect(both.map((r) => r.status).sort()).toEqual(["bought", "short"]);
  });

  it("turns the wheel for 100, as often as there are coins for it", async () => {
    const p = await player();
    await give(p, 99);
    expect((await spin(p)).status).toBe("short");
    await give(p, 501);
    for (let i = 5; i >= 0; i--) {
      expect((await spin(p)).status).toBe("won");
      expect((await coins(p)).coins).toBe(i * 100);
    }
    expect((await spin(p)).status).toBe("short");
  });

  it("can keep the wheel to earned coins", async () => {
    await s.db.exec("create or replace function public.wheel_takes_bought() returns boolean language sql immutable set search_path = '' as 'select false'");
    const p = await player();
    await give(p, 500, "bought");
    expect((await spin(p)).status).toBe("short");
    await give(p, 100);
    expect((await spin(p)).status).toBe("won");
    expect(await left(p)).toEqual({ earned: 0, bought: 500 });
    await s.db.exec("create or replace function public.wheel_takes_bought() returns boolean language sql immutable set search_path = '' as 'select true'");
  });

  it("is closed to browsers, and keeps the payment when the account goes", async () => {
    const p = await player();
    await pay(p, "500");
    for (const sql of ["select * from public.coins", "select * from public.coin_packs", "select * from public.orders", "select public.wheel_page()", `select public.coin_balance('${p.id}')`, `select public.spend_coins('${p.id}', 'item', 'x', -500)`, `insert into public.coins (user_id, reason, ref, earned) values ('${p.id}', 'day', 'x', 500)`])
      await expect(s.db.transaction(async (tx) => { await tx.exec("set local role authenticated"); await tx.query(sql); }), sql).rejects.toThrow(/permission denied/);
    for (const fn of ["my_coins", "my_coin_log", "my_orders"]) await expect(rpcAs(s.db, null, fn)).rejects.toThrow(/permission denied/);
    await rpcAs(s.db, p.id, "delete_account");
    const { rows } = await s.db.query<{ n: number }>("select count(*)::int as n from public.orders where user_id is null and status = 'paid'");
    expect(rows[0].n).toBe(1);
  });
});
