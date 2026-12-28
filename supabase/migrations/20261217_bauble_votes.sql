-- Winter Paddock bauble vote on the site: one vote a day per device (1 or 2), changeable until the day ends. Only
-- devices that have played a daily game may vote. The tally returns counts only, never a device id. The winner is
-- still set by hand in BAUBLE_VOTES (apps/web/src/game/holiday.ts), together with the comments under the reel.

create table if not exists public.bauble_votes (
  day date not null,
  device_id uuid not null,
  pick smallint not null check (pick in (1, 2)),
  updated_at timestamptz not null default now(),
  primary key (day, device_id)
);
alter table public.bauble_votes enable row level security;

create or replace function public.vote_bauble(p_device uuid, p_day date, p_pick integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- the player's own calendar day, so a day either side of UTC
  if p_day not between current_date - 1 and current_date + 1 or p_day not between date '2026-12-15' and date '2027-01-02' then return 'closed'; end if;
  if p_pick not in (1, 2) then return 'invalid'; end if;
  if not exists (select 1 from public.daily_players where device_id = p_device) then return 'noplay'; end if;
  insert into public.bauble_votes (day, device_id, pick) values (p_day, p_device, p_pick)
    on conflict (day, device_id) do update set pick = excluded.pick, updated_at = now();
  return 'ok';
end;
$$;
revoke all on function public.vote_bauble(uuid, date, integer) from public;
grant execute on function public.vote_bauble(uuid, date, integer) to anon, authenticated, service_role;

create or replace function public.bauble_tally(p_day date)
returns table(pick smallint, n integer)
language sql
stable
security definer
set search_path = ''
as $$
  select pick, count(*)::integer from public.bauble_votes where day = p_day group by pick;
$$;
revoke all on function public.bauble_tally(date) from public;
grant execute on function public.bauble_tally(date) to anon, authenticated, service_role;

-- erasure: as before (20261214), plus the device's bauble votes
create or replace function public.forget_device(p_device uuid)
returns integer
language sql
set search_path = ''
as $$
  delete from public.nicknames where device_id = p_device;
  delete from public.daily_players where device_id = p_device;
  delete from public.invites where friend_device = p_device;
  delete from public.predictions_2027 where device_id = p_device;
  delete from public.bauble_votes where device_id = p_device;
  with gone as (delete from public.daily_laps where device_id = p_device returning 1)
  select count(*)::integer from gone;
$$;
