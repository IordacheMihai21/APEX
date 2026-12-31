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
   Supabase. Sender `login@lapdle.com` once the domain is authenticated (4 DNS records
   in Cloudflare); `lapdle-test` uses the Gmail contact address until then. Raise
   Authentication, Rate Limits, emails per hour (30 after custom SMTP is on).
   Both templates, subject "Your Lapdle code":

   ```html
   <h2>Your Lapdle code</h2>
   <p style="font-size:32px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
   <p>Type it on the Lapdle page you have open. It works once, for 10 minutes. Don't share this code with anyone. If you didn't ask for it, ignore this email.</p>
   <p lang="es">Escríbelo en la página de Lapdle que tienes abierta. Sirve una vez, durante 10 minutos. No compartas este código con nadie. Si no lo pediste, ignora este correo.</p>
   ```
2. Site URL `https://lapdle.com`; redirect URLs `https://lapdle.com/login` and
   `https://lapdle.com/es/login`.
3. Google: OAuth client in Google Cloud, id and secret in Supabase's Google provider.
4. Run the migration, **then** deploy `submit-lap` (it calls `device_allowed`).
5. Build with `VITE_ACCOUNTS`.
