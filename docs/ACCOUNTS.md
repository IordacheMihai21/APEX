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

## Going live, in this order

1. Supabase, Authentication: custom SMTP; the "Magic Link" and "Confirm signup"
   email templates must show the code, `{{ .Token }}`, and no link.
2. Site URL `https://lapdle.com`; redirect URLs `https://lapdle.com/login` and
   `https://lapdle.com/es/login`.
3. Google: OAuth client in Google Cloud, id and secret in Supabase's Google provider.
4. Run the migration, **then** deploy `submit-lap` (it calls `device_allowed`).
5. Build with `VITE_ACCOUNTS`.
