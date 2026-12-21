-- Retry demand for a rewarded "extra life" (Ezoic asked): per day, game and mode, how many finishes were a first go,
-- a go again in the same visit, or a daily game lost (out of tries). Counts only, no device id.
-- shortcut: anyone can call the counter, so the numbers can be inflated; add a per-device cap if they look off.

create table if not exists public.retry_stats (
  day date not null,
  game text not null,
  mode text not null,
  kind text not null check (kind in ('first', 'again', 'missed')),
  n integer not null default 0,
  primary key (day, game, mode, kind)
);
alter table public.retry_stats enable row level security;

create or replace function public.count_retry(p_day date, p_game text, p_mode text, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_day not between current_date - 1 and current_date + 1 then return; end if;
  if p_kind not in ('first', 'again', 'missed') or length(p_game) > 24 or length(p_mode) > 12 then return; end if;
  insert into public.retry_stats (day, game, mode, kind, n) values (p_day, p_game, p_mode, p_kind, 1)
    on conflict (day, game, mode, kind) do update set n = public.retry_stats.n + 1;
end;
$$;
revoke all on function public.count_retry(date, text, text, text) from public;
grant execute on function public.count_retry(date, text, text, text) to anon, authenticated, service_role;
