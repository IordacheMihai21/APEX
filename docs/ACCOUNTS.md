# Player accounts

Optional. Playing never needs one. Players sign in with Google or a code sent by
email (Supabase Auth, no passwords); there is no anonymous sign-in.

- **Off by default.** The site shows accounts only when built with
  `VITE_ACCOUNTS=email` (or `email,google`) and the Supabase variables.
- **Everything hangs on the device id.** Signing in ties this browser's id to the
  account (`public.accounts`). One id, one account.
- **A tied id needs its account.** `require_device()` opens every function a
  browser calls with a device id, and the edge function `submit-lap` asks
  `device_allowed()` first. An old restore link then only says "Sign in".
  **A new function that takes a device id must start with `require_device` too.**
- **Two progresses are never added together.** Signing in on a browser that has
  its own asks first; the guest's is put aside (`apex.guest`) until signing out.
- Mini-game records stay in the browser.

Code: `apps/web/src/account.ts`, `apps/web/src/ui/Account.tsx`,
`supabase/migrations/20261231_accounts.sql`. Tests with two accounts:
`npx vitest run supabase`.

## Try it on this computer

```bash
npx tsx supabase/tests/dev-server.ts
```

runs the real migrations and `submit-lap` on an in-memory Postgres; the
code is always 123456, and `demo@lapdle.test` already has an account. In a second terminal:

```bash
npm run dev -w @apex/web -- --mode accounts --port 5175
```

## The garage's shop (not on the site)

Built with `VITE_SHOP=on` as well as accounts; without it every car is free. What each pack
holds: `apps/web/src/shop.ts`. What each account owns: `public.entitlements`, read through
`my_items()`. `loadGarage()` swaps a car that isn't owned for the 2026 car, and takes off pieces
that aren't, for every game.

In the garage anything can be tried. `dueOn()` (`game3d/garage.ts`) lists what on the car isn't
theirs, `CarBill` shows it with its packs, and `theirs()` is the car without it: the one saved.
How a nose or a rear wing is cut from one car and fitted to another: `game3d/pieceSwap.ts`, seen
at `/dev/noses.html?car=2026&nose=1992&wing=2009`.

To try it: the server above, and `--mode shop --port 5177`. Any new email owns nothing;
`pack@lapdle.test` has the 2023 pack and 340 coins; `demo@lapdle.test` played before the shop and keeps
its 1992 car; `wheel@lapdle.test` has friends for two spins of the prize wheel.

The wheel (`ui/Wheel.tsx`, `20270101_wheel.sql`): `spin_wheel()` draws from `wheel_prizes()`, the
same list the odds on screen come from, and puts the prize in `entitlements` before it answers.
Friends are the `invites` on the code tied to the account's racing name who played on two days;
a spin marks three of them `spent_at`. Closed until `shop_from()` has passed.

### Coins (this branch, `feat/monede`; `feat/conturi-si-plata` sells the packs for euros instead)

Money buys coins and nothing else (`CoinShop` in `ui/PackOffer.tsx`, `coin_packs`), at one rate: a coin
is about a cent. Coins buy single pieces, packs (a car only with its pack), all six cars, or a turn of the wheel (100). Prices:
`ITEM_COINS` and `PACKS` in `shop.ts`, and the server's own in `20270103_coins.sql`;
`payments.test.ts` holds the two together. `thing_coins()` never asks more than what's missing would
cost piece by piece.

Every coin is a row in `public.coins`, earned and bought apart, earned ones spent first: **bought coins
still unspent have to be refundable for 14 days**, and that right can't be waived (the EU consumer
authorities' principles on in-game currency, 21 March 2025). Playing earns 5 a day and 15 for a whole
week, counted by `my_coins()` from `daily_players` since `shop_from()`.

`wheel_takes_bought()` says whether bought coins turn the wheel. It says yes here. **Before launch ask
the lawyer, or make it `select false`:** a wheel turned with money is a loot box, and the EU's draft
Digital Fairness Act (11 November 2026) bars paid ones for minors. Turns have no monthly limit.

### Paying

`CoinShop` sends **what**, never how much, to the function `checkout`. `start_order()` reads the price,
writes the order, and the player goes to Stripe's page. Only Stripe's signed message to the function
`stripe-webhook` puts the coins in (trigger `settle_coins`); a full refund, or the bank taking the
money, takes them out. What they already bought stays, and the balance goes below zero.
Coming back (`?paid=`) proves nothing: the garage asks `my_orders()` until the payment is there.

The local server stands in for Stripe (`supabase/tests/stripe.ts`): its page pays, pays late, refuses
or goes back, and http://127.0.0.1:54321/stripe refunds.

With Stripe's own test mode, still on this computer:

1. In Stripe, test mode or a sandbox: activate Managed Payments (Settings). Without it, add
   `MANAGED_PAYMENTS=off` to the file below.
2. Create `supabase/.env.stripe.local` (git ignores it; only test keys are accepted) with
   `STRIPE_SECRET_KEY=` and `STRIPE_WEBHOOK_SECRET=`.
3. Stripe CLI: `stripe listen --forward-to http://127.0.0.1:54321/functions/v1/stripe-webhook`
   prints the webhook secret. Restart the local server. Card 4242 4242 4242 4242 pays,
   4000 0000 0000 0002 is refused.

**To check there, which the stand-in can't:** that refunds of Managed Payments send `charge.refunded`
(their docs don't say), the tax code, and what Stripe's page itself says about the 14 days.

Live, when it's decided: run the migration, deploy `checkout` and `stripe-webhook` with
`--no-verify-jwt` (they aren't in `deploy:functions`), set the function secrets `STRIPE_SECRET_KEY`,
`STRIPE_WEBHOOK_SECRET`, `ALLOWED_ORIGINS` and `PAYMENTS_LIVE=on` (a live key is refused without it),
and send the webhook `checkout.session.completed`, `.async_payment_succeeded`, `.async_payment_failed`,
`.expired`, `charge.refunded`, `charge.dispute.funds_withdrawn` and `.funds_reinstated`.

Opening it, one day: set the date in `shop_from()` first (until then nobody is given their old
car), then build with `VITE_SHOP=on`. `/privacy` must say by then what an account owns.

## The test project, `lapdle-test`

Set up on 31 December 2026 from the migrations in this repo, plus the stand-ins in
`supabase/tests/db.ts`. **Left out: the `daily-reminder` schedule in
`20261110_push_reminders.sql`, which calls the live project's `push` function.**
`submit-lap` isn't deployed there. The site runs against it with
`--mode supatest --port 5176` and `apps/web/.env.supatest.local` (not in git).

## Going live, in this order

1. Supabase, Authentication: custom SMTP first (on the free plan the email templates
   can't be edited without it, and the default email holds a link, not a code). Then
   the "Magic link or OTP" and "Confirm sign up" templates must show the code,
   `{{ .Token }}`, and no link. Email provider: code length 6 (default 8), expiry
   600 seconds (default 3600).
   Email goes out through Brevo (free: 300 a day): host `smtp-relay.brevo.com`, port
   587, login from Brevo's SMTP page, a separate key per project, typed only into
   Supabase. Sender `login@lapdle.com` (the domain is authenticated: 4 DNS records in
   Cloudflare). Raise
   Authentication, Rate Limits, emails per hour (30 after custom SMTP is on).
   Both templates, subject "Your Lapdle code":

   ```html
   <h2>Your Lapdle code</h2>
   <p style="font-size:32px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
   <p>Type it on the Lapdle page you have open. It works once, for 10 minutes. Don't share this code with anyone. If you didn't ask for it, ignore this email.</p>
   <p lang="es">Escríbelo en la página de Lapdle que tienes abierta. Sirve una vez, durante 10 minutos. No compartas este código con nadie. Si no lo pediste, ignora este correo.</p>
   ```

   Changing the email in the account panel takes a code from both addresses: Email
   provider, "Secure email change" on. The "Change email address" template has the same
   subject and:

   ```html
   <h2>Your Lapdle code</h2><p style="font-size:32px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p><p>Someone asked to move a Lapdle account to {{ .NewEmail }}. If it was you, type this code on the Lapdle page you have open. Don't share it with anyone. If it wasn't you, ignore this email and nothing changes.</p><p lang="es">Alguien ha pedido pasar una cuenta de Lapdle a {{ .NewEmail }}. Si has sido tú, escribe este código en la página de Lapdle que tienes abierta. No lo compartas con nadie. Si no has sido tú, ignora este correo y no cambiará nada.</p>
   ```
2. Site URL `https://lapdle.com`; redirect URLs `https://lapdle.com/login` and
   `https://lapdle.com/es/login`.
3. Google: OAuth client in Google Cloud, id and secret in Supabase's Google provider.
4. Run the migration, **then** deploy `submit-lap` (it calls `device_allowed`).
5. Build with `VITE_ACCOUNTS`.
