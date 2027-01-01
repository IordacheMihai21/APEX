/** What checkout and stripe-webhook share: Stripe over plain HTTP, and the database as the server. Keys are function secrets. */
declare const Deno: { env: { get(name: string): string | undefined } };

const secret = (name: string) => {
  const v = Deno.env.get(name);
  if (!v) throw new Error(`missing ${name}`);
  return v;
};
/** Real money needs PAYMENTS_LIVE=on as well as a live key, so a key pasted in the wrong place charges nobody. */
export function stripeMode(): "test" | "live" {
  const live = /^[sr]k_live_/.test(secret("STRIPE_SECRET_KEY"));
  if (live && Deno.env.get("PAYMENTS_LIVE") !== "on") throw new Error("a live Stripe key without PAYMENTS_LIVE=on");
  return live ? "live" : "test";
}

/** Managed Payments needs this version or later (docs.stripe.com/payments/managed-payments/set-up). */
const VERSION = "2025-03-31.basil";
export async function stripe<T>(method: "GET" | "POST", path: string, params: Record<string, string> = {}, idempotencyKey?: string): Promise<T> {
  stripeMode();
  const res = await fetch(`${Deno.env.get("STRIPE_API") ?? "https://api.stripe.com"}/v1/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${secret("STRIPE_SECRET_KEY")}`,
      "Stripe-Version": VERSION,
      "Content-Type": "application/x-www-form-urlencoded",
      ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
    },
    body: method === "POST" ? new URLSearchParams(params).toString() : undefined,
  });
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`Stripe ${path}: ${res.status} ${body.error?.message ?? ""}`);
  return body;
}

/** A database function; as the server, or as the caller when given their own headers. */
export async function rpc<T>(name: string, args: Record<string, unknown>, caller?: Headers): Promise<{ status: number; body: T }> {
  const key = secret("SUPABASE_SERVICE_ROLE_KEY");
  const res = await fetch(`${secret("SUPABASE_URL")}/rest/v1/rpc/${name}`, {
    method: "POST",
    headers: {
      apikey: caller ? (caller.get("apikey") ?? "") : key,
      Authorization: caller ? (caller.get("authorization") ?? "") : `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(args),
  });
  const text = await res.text();
  if (!res.ok && !(caller && (res.status === 401 || res.status === 403))) throw new Error(`${name}: ${res.status} ${text}`);
  return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
}
