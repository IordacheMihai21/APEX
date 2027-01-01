/**
 * Stripe stood in for on this computer: the few calls our functions make, a page that plays its till, and messages signed as
 * it signs them (docs.stripe.com/webhooks). No card, no money, nothing leaves the machine. /stripe lists the payments made,
 * to give one back or have the bank take it.
 */
import { createHmac, randomBytes } from "node:crypto";

interface Session {
  id: string;
  params: Record<string, string>;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid";
  intent: string;
  /** what became of the money */
  money: "" | "refunded" | "disputed";
}
const rid = () => randomBytes(8).toString("hex");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const go = (to: string) => new Response(null, { status: 303, headers: { Location: to } });
const page = (title: string, body: string) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title><style>body{font:16px/1.5 system-ui;max-width:420px;margin:32px auto;padding:0 16px;color:#1a1c20;background:#fff}b.t{display:block;background:#ffe08a;padding:10px 12px;margin-bottom:24px}h1{font-size:34px;margin:4px 0 24px}button{display:block;width:100%;font:inherit;font-weight:600;padding:13px;margin:10px 0;border:1px solid #b9bec7;background:#fff;cursor:pointer}button.m{background:#1a1c20;color:#fff}li{margin:0 0 20px}</style><b class="t">TEST. This page stands in for Stripe's. No card, no money.</b>${body}`,
    { headers: { "Content-Type": "text/html" } },
  );

export function standInStripe(self: string) {
  const sessions = new Map<string, Session>();
  const sent = new Map<string, Session>(); // idempotency key → what it made
  const env = { STRIPE_API: `${self}/stripe`, STRIPE_SECRET_KEY: `sk_test_${rid()}`, STRIPE_WEBHOOK_SECRET: `whsec_${rid()}` };
  const view = (s: Session) => ({ id: s.id, object: "checkout.session", status: s.status, payment_status: s.payment_status, payment_intent: s.status === "complete" ? s.intent : null, amount_total: Number(s.params["line_items[0][price_data][unit_amount]"]), currency: "eur", metadata: { order: s.params["metadata[order]"] }, url: s.status === "open" ? `${self}/stripe/pay/${s.id}` : null });
  const sign = (body: string, at = Math.floor(Date.now() / 1000), secret = env.STRIPE_WEBHOOK_SECRET) => `t=${at},v1=${createHmac("sha256", secret).update(`${at}.${body}`).digest("hex")},v0=ignored`;
  const event = (type: string, object: object) => ({ id: `evt_${rid()}`, type, livemode: false, data: { object } });
  const deliver = (body: string, signature = sign(body)) => fetch(`${self}/functions/v1/stripe-webhook`, { method: "POST", headers: { "Stripe-Signature": signature }, body });
  const send = (type: string, object: object) => deliver(JSON.stringify(event(type, object)));
  const give = (s: Session, what: "refunded" | "disputed" | "won") => {
    s.money = what === "won" ? "" : what;
    return send(what === "refunded" ? "charge.refunded" : what === "disputed" ? "charge.dispute.funds_withdrawn" : "charge.dispute.funds_reinstated", { id: `x_${rid()}`, payment_intent: s.intent, refunded: what === "refunded" });
  };
  const pay = (s: Session) => {
    Object.assign(s, { status: "complete", payment_status: "paid" });
    return send("checkout.session.completed", view(s));
  };

  async function answer(req: Request): Promise<Response> {
    const path = new URL(req.url).pathname.replace(/^\/stripe\/?/, "");
    const [, api, what, id, act] = /^(v1\/)?([a-z_]+(?:\/sessions)?)?\/?([\w]+)?\/?(\w+)?$/.exec(path) ?? [];
    if (api) {
      if (req.headers.get("authorization") !== `Bearer ${env.STRIPE_SECRET_KEY}`) return json(401, { error: { message: "Invalid API Key" } });
      if (what === "payment_intents") {
        const s = [...sessions.values()].find((x) => x.intent === id);
        return s ? json(200, { id, metadata: { order: s.params["payment_intent_data[metadata][order]"] } }) : json(404, { error: { message: "No such payment_intent" } });
      }
      if (!id) {
        const params = Object.fromEntries(new URLSearchParams(await req.text()));
        const key = req.headers.get("idempotency-key") ?? rid();
        const before = sent.get(key);
        if (before && JSON.stringify(before.params) !== JSON.stringify(params)) return json(400, { error: { message: "Keys for idempotent requests can only be used with the same parameters they were first used with." } });
        const left = Number(params.expires_at) - Date.now() / 1000;
        if (!before && (left < 1800 || left > 86400)) return json(400, { error: { message: "expires_at must be between 30 minutes and 24 hours from now" } });
        const s: Session = before ?? { id: `cs_test_${rid()}`, params, status: "open", payment_status: "unpaid", intent: `pi_${rid()}`, money: "" };
        sessions.set(s.id, s);
        sent.set(key, s);
        return json(200, { ...view(s), url: `${self}/stripe/pay/${s.id}` });
      }
      const s = sessions.get(id);
      if (!s) return json(404, { error: { message: "No such checkout.session" } });
      if (act === "expire") {
        if (s.status !== "open") return json(400, { error: { message: `Only Checkout Sessions with a status in ["open"] can be expired.` } });
        s.status = "expired";
        void send("checkout.session.expired", view(s));
      }
      return json(200, view(s));
    }

    const s = sessions.get(id ?? "");
    const price = (x: Session) => `€${(view(x).amount_total / 100).toFixed(2)}`;
    const name = (x: Session) => esc(x.params["line_items[0][price_data][product_data][name]"]);
    if (what === "pay" && s) {
      if (s.status !== "open") return page("Ended", `<p>This payment page has ended.</p><p><a href="${esc(s.params.cancel_url)}">Back to Lapdle</a></p>`);
      if (req.method === "POST") {
        if (act === "ok") await pay(s);
        if (act === "slow") {
          Object.assign(s, { status: "complete", payment_status: "paid" });
          setTimeout(() => void send("checkout.session.completed", view(s)), 8000);
        }
        return act === "refused" ? page("Refused", `<p><strong>Your card was declined.</strong></p><form action="/stripe/pay/${s.id}"><button class="m">Try another card</button></form><p><a href="${esc(s.params.cancel_url)}">Back to Lapdle</a></p>`) : go(act === "back" ? s.params.cancel_url : s.params.success_url);
      }
      const button = (to: string, label: string, main = "") => `<form method="post" action="/stripe/pay/${s.id}/${to}"><button class="${main}">${label}</button></form>`;
      return page("Pay", `${name(s)}<h1>${price(s)}</h1>${button("ok", "Pay", "m")}${button("slow", "Pay, with the confirmation 8 seconds late")}${button("refused", "Pay with a card that is refused")}${button("back", "Go back without paying")}`);
    }
    if (req.method === "POST" && s && (act === "refunded" || act === "disputed" || act === "won")) {
      await give(s, act);
      return go("/stripe");
    }
    const button = (x: Session, to: string, label: string) => `<form method="post" action="/stripe/money/${x.id}/${to}"><button>${label}</button></form>`;
    const paid = [...sessions.values()].filter((x) => x.payment_status === "paid").reverse();
    return page("Payments", `<h1>Payments</h1><ul>${paid.map((x) => `<li>${name(x)}, ${price(x)}${x.money ? `: ${x.money}` : ""}${x.money === "disputed" ? button(x, "won", "The bank gives it back") : x.money ? "" : button(x, "refunded", "Refund it") + button(x, "disputed", "The bank takes it back")}</li>`).join("") || "<li>None yet.</li>"}</ul>`);
  }
  return { env, sessions, answer, sign, event, deliver, pay, give, view };
}
