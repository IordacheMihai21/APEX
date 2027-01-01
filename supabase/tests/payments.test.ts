import { beforeAll, describe, expect, it } from "vitest";
import { ALL_CARS, CAR_PACKS, PACKS, type PackId } from "../../apps/web/src/shop";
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
  const res = await fetch(`${SELF}/functions/v1/checkout`, { method: "POST", headers: { Origin: "http://localhost:5177", ...(p ? { Authorization: `Bearer ${p.token}` } : {}) }, body: JSON.stringify({ pack, agreed: true, ...more }) });
  const body = (await res.json()) as { url?: string; error?: string };
  const session = s.stripe.sessions.get(body.url?.split("/").pop() ?? "")!;
  return { status: res.status, ...body, session, cents: Number(session?.params["line_items[0][price_data][unit_amount]"]) };
}
const items = async (p: Player) => (await rpcAs(s.db, p.id, "my_items"))[0].my_items as string[];
const orders = async (p: Player) => (await rpcAs(s.db, p.id, "my_orders")) as { pack: string; cents: number; status: string }[];
const buy = async (p: Player, pack: PackId | "all") => {
  const { session } = await checkout(p, pack);
  expect((await s.stripe.pay(session)).status).toBe(200);
  return session;
};
const sorted = (x: string[]) => [...x].sort();

describe("payments", () => {
  it("has the same packs and prices as the garage shows", async () => {
    const { rows } = await s.db.query<{ id: PackId; cents: number; items: string[] }>("select id, cents, items from public.packs");
    expect(Object.fromEntries(rows.map((r) => [r.id, { price: r.cents / 100, items: r.items }]))).toEqual(PACKS);
  });

  it("opens a pack once Stripe says it is paid, and not before", async () => {
    const [a, b] = [await player(), await player()];
    const { session, cents } = await checkout(a, "2009", { price: 1, cents: 1 });
    expect(cents).toBe(499);
    expect(session.params.success_url).toMatch(/^http:\/\/localhost:5177\/garage\?paid=/);
    expect(await items(a)).toEqual([]);
    expect(await orders(a)).toEqual([]);
    await s.stripe.pay(session);
    expect(await items(a)).toEqual(sorted(PACKS["2009"].items));
    expect(await orders(a)).toMatchObject([{ pack: "2009", cents: 499, status: "paid" }]);
    // another account sees none of it
    expect(await items(b)).toEqual([]);
    expect(await orders(b)).toEqual([]);
    expect((await checkout(a, "2009")).error).toBe("owned");
  });

  it("needs an account, the consent, a pack that exists and an open shop", async () => {
    const p = await player();
    expect((await checkout(null, "2009")).status).toBe(401);
    expect((await checkout({ id: p.id, token: `${p.token}x` }, "2009")).status).toBe(401);
    expect((await checkout(p, "2009", { agreed: "yes" })).error).toBe("agree");
    expect((await checkout(p, "2026")).error).toBe("unknown");
    expect((await checkout(p, 7)).status).toBe(400);
    await s.db.exec("create or replace function public.shop_from() returns date language sql stable set search_path = '' as 'select null::date'");
    expect((await checkout(p, "2009")).error).toBe("closed");
    await s.db.exec("create or replace function public.shop_from() returns date language sql stable set search_path = '' as 'select current_date'");
  });

  it("charges for all six by the whole packs already there, and a single piece doesn't count", async () => {
    const p = await player();
    await s.db.query("insert into public.entitlements (user_id, item, source) values ($1, 'nose:1988', 'wheel')", [p.id]);
    for (const [i, pack] of CAR_PACKS.slice(0, 5).entries()) {
      // (the sixth is a pack like any other, at the same price)
      expect((await checkout(p, "all")).cents).toBe(Math.round(ALL_CARS[i] * 100));
      await buy(p, pack);
    }
    expect((await checkout(p, "all")).error).toBe("owned");

    const q = await player();
    await buy(q, "2023");
    await buy(q, "all");
    expect(await items(q)).toEqual(sorted(CAR_PACKS.flatMap((y) => PACKS[y].items)));
    expect(await orders(q)).toMatchObject([{ pack: "all", cents: 1699 }, { pack: "2023" }]);
  });

  it("locks again what a refund pays back, and nothing else", async () => {
    const p = await player();
    await s.db.query("insert into public.entitlements (user_id, item, source) values ($1, 'nose:1992', 'wheel')", [p.id]);
    const one = await buy(p, "2023");
    const rest = await buy(p, "all");
    await s.stripe.give(rest, "refunded");
    expect(await items(p)).toEqual(sorted([...PACKS["2023"].items, "nose:1992"]));
    await s.stripe.give(one, "refunded");
    expect(await items(p)).toEqual(["nose:1992"]);
    expect((await orders(p)).map((o) => o.status)).toEqual(["refunded", "refunded"]);
  });

  it("locks when the bank takes the money, and opens when it gives it back", async () => {
    const p = await player();
    const it = await buy(p, "christmas");
    await s.stripe.give(it, "disputed");
    expect(await items(p)).toEqual([]);
    await s.stripe.give(it, "won");
    expect(await items(p)).toEqual(sorted(PACKS.christmas.items));
  });

  it("applies each message once, whatever order they come in", async () => {
    const p = await player();
    const { session } = await checkout(p, "2004");
    Object.assign(session, { status: "complete", payment_status: "paid" });
    const paid = JSON.stringify(s.stripe.event("checkout.session.completed", s.stripe.view(session)));
    expect((await Promise.all([s.stripe.deliver(paid), s.stripe.deliver(paid)])).map((r) => r.status)).toEqual([200, 200]);
    expect(await orders(p)).toHaveLength(1);
    await s.stripe.give(session, "refunded");
    await s.stripe.deliver(paid);
    // and the same payment told again under another number
    await s.stripe.pay(session);
    expect(await items(p)).toEqual([]);

    // refunded before the payment itself was heard of
    const { session: early } = await checkout(p, "2009");
    Object.assign(early, { status: "complete", payment_status: "paid" });
    await s.stripe.give(early, "refunded");
    await s.stripe.pay(early);
    expect(await items(p)).toEqual([]);
  });

  it("believes only messages signed with its own secret, just now, unchanged", async () => {
    const p = await player();
    const { session } = await checkout(p, "2020");
    const body = JSON.stringify(s.stripe.event("checkout.session.completed", { ...s.stripe.view(session), payment_status: "paid" }));
    const now = Math.floor(Date.now() / 1000);
    for (const [text, signature] of [
      [body, ""],
      [body, s.stripe.sign(body, now, "whsec_other")],
      [body, s.stripe.sign(body, now - 600)],
      [body.replace("2020", "2023") + " ", s.stripe.sign(body)],
    ])
      expect((await s.stripe.deliver(text, signature)).status).toBe(400);
    const live = body.replace('"livemode":false', '"livemode":true');
    expect((await s.stripe.deliver(live)).status).toBe(400);
    expect(await items(p)).toEqual([]);
    // signed, but for another price: refused, so Stripe keeps telling us and we see it
    expect((await s.stripe.deliver(JSON.stringify(s.stripe.event("checkout.session.completed", { ...s.stripe.view(session), payment_status: "paid", amount_total: 1 })))).status).toBe(500);
    // finished but not paid yet
    await s.stripe.deliver(JSON.stringify(s.stripe.event("checkout.session.completed", { ...s.stripe.view(session), payment_status: "unpaid" })));
    expect(await items(p)).toEqual([]);
  });

  it("keeps one payment page open at a time", async () => {
    const p = await player();
    const first = await checkout(p, "2009");
    expect((await checkout(p, "2009", { lang: "es" })).url).toBe(first.url);
    const second = await checkout(p, "2004");
    expect(first.session.status).toBe("expired");
    // paid, and its message not here yet: no second page
    Object.assign(second.session, { status: "complete", payment_status: "paid" });
    expect((await checkout(p, "2004")).error).toBe("confirming");
    expect((await checkout(p, "1988")).error).toBe("confirming");
    expect(await orders(p)).toEqual([]);
  });

  it("refuses a live key unless it is told to take real money", async () => {
    const key = s.env.STRIPE_SECRET_KEY;
    s.env.STRIPE_SECRET_KEY = "sk_live_x";
    expect((await checkout(await player(), "2009")).status).toBe(502);
    s.env.STRIPE_SECRET_KEY = key;
  });

  it("is closed to browsers, and keeps the payment when the account goes", async () => {
    const p = await player();
    await buy(p, "2009");
    for (const table of ["packs", "orders", "payment_events"])
      await expect(s.db.transaction(async (tx) => { await tx.exec("set local role authenticated"); await tx.query(`select * from public.${table}`); })).rejects.toThrow(/permission denied/);
    await expect(rpcAs(s.db, p.id, "pay_order", { p_event: "e", p_type: "t", p_order: p.id, p_session: "", p_intent: "", p_cents: 1, p_currency: "eur" })).rejects.toThrow(/permission denied/);
    await expect(rpcAs(s.db, null, "my_orders")).rejects.toThrow(/permission denied/);
    await rpcAs(s.db, p.id, "delete_account");
    const { rows } = await s.db.query<{ n: number }>("select count(*)::int as n from public.orders where user_id is null and status = 'paid'");
    expect(rows[0].n).toBe(1);
  });
});
