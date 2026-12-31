/**
 * An in-memory Postgres with the project's own migrations, for the tests and the local server. What Supabase provides
 * around them (roles, auth.uid(), cron, vault) and the first tables, which were made in the dashboard and have no
 * migration, are stood in for here.
 */
import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

const BASE = `
create role anon; create role authenticated; create role service_role bypassrls;
grant usage on schema public to anon, authenticated, service_role;
-- as Supabase sets it: anything made in public is open to every role until a migration closes it
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
create schema auth; grant usage on schema auth to anon, authenticated, service_role;
create table auth.users (id uuid primary key default gen_random_uuid(), email text unique, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid $$;
create schema cron; create function cron.schedule(text, text, text) returns bigint language sql as 'select 1::bigint';
create schema vault; create table vault.decrypted_secrets (name text, decrypted_secret text);
create table public.daily_laps (day date, track_id text, condition text, device_id uuid, lap_ms integer, knots jsonb, physics_version text, created_at timestamptz default now(), updated_at timestamptz default now(), primary key (day, device_id));
create table public.submit_rate (key text primary key, window_start timestamptz, count integer);
alter table public.daily_laps enable row level security; alter table public.submit_rate enable row level security;
create function public.take_submit_slot(p_key text, p_window_seconds integer, p_limit integer) returns boolean language sql as 'select true';
`;

export async function database(): Promise<PGlite> {
  // dates as text ("2026-12-31"), as PostgREST sends them
  const db = new PGlite({ parsers: { 1082: (v) => v, 1182: (v) => (v === "{}" ? [] : v.slice(1, -1).split(",")) } });
  await db.exec(BASE);
  const dir = resolve(import.meta.dirname, "../migrations");
  for (const f of readdirSync(dir).sort()) {
    const sql = readFileSync(resolve(dir, f), "utf8").replace(/create extension[^;]*;/gi, "");
    await db.exec(sql).catch((e: Error) => {
      throw new Error(`${f}: ${e.message}`);
    });
  }
  return db;
}

/** Call a function as PostgREST does: in the caller's role, with their session's claims. `user` null: not signed in. */
export async function rpcAs(db: PGlite, user: string | null, name: string, args: Record<string, unknown> = {}, role = user ? "authenticated" : "anon"): Promise<Record<string, unknown>[]> {
  return db.transaction(async (tx) => {
    await tx.query("select set_config('request.jwt.claims', $1, true)", [user ? JSON.stringify({ sub: user, role }) : ""]);
    await tx.exec(`set local role ${role}`);
    const keys = Object.keys(args);
    return (await tx.query<Record<string, unknown>>(`select * from public.${name}(${keys.map((k, i) => `${k} => $${i + 1}`).join(", ")})`, Object.values(args))).rows;
  });
}
