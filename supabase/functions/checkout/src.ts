/**
 * checkout: the signed-in player asks for a pack and gets the address of Stripe's payment page. The browser says what, never
 * how much: start_order() (migrations/20270102_orders.sql) reads the price. Nothing is unlocked here; stripe-webhook does that.
 */
import { rpc, stripe } from "../stripe";

declare const Deno: { env: { get(name: string): string | undefined }; serve(handler: (req: Request) => Promise<Response>): void };

const ALLOWED = (Deno.env.get("ALLOWED_ORIGINS") ?? "").split(",").map((o) => o.trim()).filter(Boolean);
/** Stripe's tax code for a video game streamed, not by subscription, with limited rights. To be confirmed with Stripe. */
const TAX_CODE = "txcd_10201003";

type Order = { status: "ok"; order: string; cents: number; session: string | null; whole: number; created: number; shut: string[] } | { status: "closed" | "agree" | "unknown" | "owned" | "wait" };

const nameOf = (pack: string, whole: number, es: boolean) =>
  pack === "all" ? (es ? (whole ? "Lapdle: el resto de los seis coches" : "Lapdle: los seis coches") : whole ? "Lapdle: the rest of the six cars" : "Lapdle: all six cars")
  : pack === "christmas" ? (es ? "Lapdle: pack de Navidad 2026" : "Lapdle: Christmas 2026 pack")
  : es ? `Lapdle: pack ${pack}` : `Lapdle: ${pack} pack`;

Deno.serve(async (req) => {
  const origin = req.headers.get("origin") ?? "";
  const known = ALLOWED.length === 0 || ALLOWED.includes(origin);
  const headers = {
    "Access-Control-Allow-Origin": known ? origin || "*" : ALLOWED[0],
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
    "Content-Type": "application/json",
  };
  const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers });
  if (req.method === "OPTIONS") return new Response("ok", { headers });
  if (req.method !== "POST") return json(405, { error: "POST only" });
  // (Stripe sends the player back to this address)
  if (!known || !/^https?:\/\/[^/]+$/.test(origin)) return json(403, { error: "origin" });

  const body = (await req.json().catch(() => null)) as { pack?: unknown; agreed?: unknown; lang?: unknown } | null;
  if (typeof body?.pack !== "string") return json(400, { error: "pack" });
  const es = body.lang === "es";
  try {
    const asked = await rpc<Order>("start_order", { p_pack: body.pack, p_agreed: body.agreed === true }, req.headers);
    if (asked.status !== 200) return json(asked.status, { error: "account" });
    const o = asked.body;
    if (o.status !== "ok") return json(409, { error: o.status });

    for (const id of o.shut)
      // one that can't be shut has just been paid: wait for its message rather than sell the same thing twice
      if (!(await stripe("POST", `checkout/sessions/${id}/expire`).then(() => true, () => false)) && (await stripe<{ status: string }>("GET", `checkout/sessions/${id}`)).status === "complete")
        return json(409, { error: "confirming" });

    // their order already has its page: that one, or two could be paid
    if (o.session) {
      const s = await stripe<{ status: string; url: string | null }>("GET", `checkout/sessions/${o.session}`);
      return s.status === "complete" ? json(409, { error: "confirming" }) : json(200, { url: s.url });
    }

    const home = `${origin}${es ? "/es" : ""}/garage`;
    const session = await stripe<{ id: string; url: string }>("POST", "checkout/sessions", {
      mode: "payment",
      // Stripe is the seller: it works out and pays each country's VAT. "off" only for a test account that hasn't got it yet
      ...(Deno.env.get("MANAGED_PAYMENTS") === "off" ? {} : { "managed_payments[enabled]": "true" }),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "eur",
      "line_items[0][price_data][unit_amount]": String(o.cents),
      "line_items[0][price_data][tax_behavior]": "inclusive",
      "line_items[0][price_data][product_data][name]": nameOf(body.pack, o.whole, es),
      "line_items[0][price_data][product_data][tax_code]": TAX_CODE,
      client_reference_id: o.order,
      "metadata[order]": o.order,
      "payment_intent_data[metadata][order]": o.order,
      locale: es ? "es" : "en",
      // an hour from the order, so a page left open can't be paid at an old price
      expires_at: String(o.created + 3600),
      success_url: `${home}?paid=${o.order}`,
      cancel_url: home,
    }, o.order);
    await rpc("order_session", { p_order: o.order, p_session: session.id });
    return json(200, { url: session.url });
  } catch (e) {
    console.error(e);
    return json(502, { error: "unreachable" });
  }
});
