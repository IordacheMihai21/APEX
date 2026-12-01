-- The day's best laps as ghosts: once a device has set a lap on a board, it may race the board's top laps in 3D (their
-- lines and names, its own left out), like the leader's lap (daily_leader). At most ten.
create or replace function public.daily_top(p_day date, p_track text, p_condition text, p_device uuid, p_limit integer default 5)
returns table(nickname text, lap_ms integer, knots jsonb, physics_version text)
language sql
stable
security definer
set search_path = ''
as $$
  select n.nickname, l.lap_ms, l.knots, l.physics_version
  from public.daily_laps l
  left join public.nicknames n on n.device_id = l.device_id
  where l.day = p_day and l.track_id = p_track and l.condition = p_condition
    and l.device_id <> p_device
    and exists (
      select 1 from public.daily_laps me
      where me.day = p_day and me.track_id = p_track and me.condition = p_condition and me.device_id = p_device
    )
  order by l.lap_ms, l.updated_at
  limit least(greatest(p_limit, 1), 10);
$$;
revoke all on function public.daily_top(date, text, text, uuid, integer) from public;
grant execute on function public.daily_top(date, text, text, uuid, integer) to anon, authenticated, service_role;
