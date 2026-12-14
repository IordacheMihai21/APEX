-- 2027 predictions: before the 2027 season starts, a player picks the drivers' champion, the constructors' champion
-- and the winner of the first race. One set per device, changeable until the first practice (12 March 2027, Bahrain).
-- Only devices that have played a daily game may pick (a light check against stuffed tallies). The read function
-- returns counts per pick only, never a device id. forget_device erases a device's picks with its other rows.

create table if not exists public.predictions_2027 (
  device_id uuid primary key,
  champion text not null,
  team text not null,
  first_win text not null,
  updated_at timestamptz not null default now()
);
alter table public.predictions_2027 enable row level security;

-- the 2026 grid, and "other" for anyone new in 2027 (keep in step with apps/web/src/modes/predictions.ts)
create or replace function public.save_prediction_2027(p_device uuid, p_champion text, p_team text, p_first text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_drivers text[] := array['norris','piastri','russell','antonelli','verstappen','hadjar','leclerc','hamilton','albon','sainz','lawson','lindblad','alonso','stroll','ocon','bearman','hulkenberg','bortoleto','gasly','colapinto','perez','bottas','other'];
  v_teams text[] := array['mclaren','mercedes','redbull','ferrari','williams','racingbulls','astonmartin','haas','audi','alpine','cadillac'];
begin
  if now() >= timestamptz '2027-03-12 00:00:00+00' then return 'locked'; end if;
  if not (p_champion = any(v_drivers) and p_first = any(v_drivers) and p_team = any(v_teams)) then return 'invalid'; end if;
  if not exists (select 1 from public.daily_players where device_id = p_device) then return 'noplay'; end if;
  insert into public.predictions_2027 (device_id, champion, team, first_win) values (p_device, p_champion, p_team, p_first)
    on conflict (device_id) do update set champion = excluded.champion, team = excluded.team, first_win = excluded.first_win, updated_at = now();
  return 'ok';
end;
$$;
revoke all on function public.save_prediction_2027(uuid, text, text, text) from public;
grant execute on function public.save_prediction_2027(uuid, text, text, text) to anon, authenticated, service_role;

-- How many picked what, per question.
create or replace function public.prediction_tally_2027()
returns table(question text, pick text, n integer)
language sql
stable
security definer
set search_path = ''
as $$
  select 'champion', champion, count(*)::integer from public.predictions_2027 group by champion
  union all
  select 'team', team, count(*)::integer from public.predictions_2027 group by team
  union all
  select 'first', first_win, count(*)::integer from public.predictions_2027 group by first_win;
$$;
revoke all on function public.prediction_tally_2027() from public;
grant execute on function public.prediction_tally_2027() to anon, authenticated, service_role;

-- erasure: as before (20261110), plus the device's 2027 picks
create or replace function public.forget_device(p_device uuid)
returns integer
language sql
set search_path = ''
as $$
  delete from public.nicknames where device_id = p_device;
  delete from public.daily_players where device_id = p_device;
  delete from public.invites where friend_device = p_device;
  delete from public.predictions_2027 where device_id = p_device;
  with gone as (delete from public.daily_laps where device_id = p_device returning 1)
  select count(*)::integer from gone;
$$;
