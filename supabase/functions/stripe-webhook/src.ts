/**
 * stripe-webhook: Stripe's messages, the only thing that opens or locks what was paid for. Called without a session
 * (verify_jwt is off): the signature is the proof. Any answer but 2xx makes Stripe send the message again.
 */
import { rpc, stripe, stripeMode } from "../stripe";

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };

interface Event {
  id: string;
  type: string;
  livemode: boolean;
  data: { object: { id: string; payment_status?: string; payment_intent?: string | null; amount_total?: number; currency?: string; metadata?: { order?: string }; refunded?: boolean } };
}

/** docs.stripe.com/webhooks, "Verify webhook signatures manually": HMAC-SHA256 of "<t>.<body>", no older than five minutes. */
async function signed(body: string, header: string, secret: string): Promise<boolean> {
  const parts = header.split(",").map((p) => p.trim().split("="));
  const at = parts.find(([k]) => k === "t")?.[1] ?? "";
  if (!/^\d+$/.test(at) || Math.abs(Date.now() / 1000 - Number(at)) > 300) return false;
  const text = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", text.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
  for (const [k, v] of parts) {
    if (k !== "v1" || !/^[0-9a-f]{64}$/.test(v ?? "")) continue;
    // (verify() takes the same time whatever differs)
    if (await crypto.subtle.verify("HMAC", key, Uint8Array.from(v.match(/../g)!, (h) => parseInt(h, 16)), text.encode(`${at}.${body}`))) return true;
  }
  return false;
}

/** The order a charge or a dispute belongs to: checkout writes it on the payment itself. Undefined: not one of ours. */
const orderOf = async (intent?: string | null) => (intent ? (await stripe<{ metadata?: { order?: string } }>("GET", `payment_intents/${intent}`)).metadata?.order : undefined);

async function apply({ id, type, data: { object: o } }: Event): Promise<unknown> {
  const change = (order: string | undefined, status: string) => order && rpc("change_order", { p_event: id, p_type: type, p_order: order, p_status: status });
  switch (type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      // (a slow method, a bank transfer say, completes unpaid: async_payment_succeeded follows)
      if (!o.metadata?.order || o.payment_status !== "paid") return;
      return rpc("pay_order", { p_event: id, p_type: type, p_order: o.metadata.order, p_session: o.id, p_intent: o.payment_intent, p_cents: o.amount_total, p_currency: o.currency });
    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      return change(o.metadata?.order, "closed");
    case "charge.refunded":
      // (part of the money back changes nothing: `refunded` is true only once all of it is)
      return o.refunded ? change(await orderOf(o.payment_intent), "refunded") : undefined;
    // when the bank takes the money, not at the first question about it
    case "charge.dispute.funds_withdrawn":
      return change(await orderOf(o.payment_intent), "disputed");
    case "charge.dispute.funds_reinstated":
      return change(await orderOf(o.payment_intent), "won");
  }
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  const body = await req.text();
  try {
    const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    if (!secret) throw new Error("missing STRIPE_WEBHOOK_SECRET");
    if (!(await signed(body, req.headers.get("stripe-signature") ?? "", secret))) return new Response("bad signature", { status: 400 });
    const event = JSON.parse(body) as Event;
    // a test payment never opens anything where real ones are taken, nor the other way round
    if (event.livemode !== (stripeMode() === "live")) return new Response("wrong mode", { status: 400 });
    await apply(event);
    return new Response("ok");
  } catch (e) {
    console.error(e);
    return new Response("failed", { status: 500 });
  }
});
