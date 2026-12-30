-- From 1 January 2027 The Speed Detective takes Pit stop's place in the daily set (the app's DETECTIVE_IN_SET is the same
-- date). Days before it keep the old set, so December's standings don't move. Needs 20261223_constructors.sql first.
do $$ begin
  if to_regprocedure('public.month_gps(uuid, date)') is null then
    raise exception 'apply 20261223_constructors.sql first';
  end if;
end $$;

-- whether a day's finished games make that day's whole set
create or replace function public.full_set(p_day date, p_games text[])
returns boolean language sql immutable set search_path = ''
as $$
  select p_games @> (array['quali', 'mystery', 'higher-lower', 'make-the-corner']::text[]
    || case when p_day >= date '2027-01-01' then 'speed-detective' else 'pit-stop' end::text);
$$;
revoke all on function public.full_set(date, text[]) from public, anon, authenticated;

create or replace function public.month_gps(p_device uuid, p_month date)
returns integer language sql stable security definer set search_path = ''
as $$
  select (count(*) + count(*) filter (where public.full_set(p.day, p.games) and p.day >= date '2026-12-10'))::integer
    from public.daily_players p
   where p.device_id = p_device and p.day >= p_month and p.day < (p_month + interval '1 month')::date and p.day <= current_date;
$$;

-- as in 20261209_set_bonus.sql, but for the set
create or replace function public.championship(p_today date, p_limit integer default 10)
returns table(pos integer, nickname text, gps integer, streak integer, total integer, badge boolean, friends integer)
language sql
stable
security definer
set search_path = ''
as $$
  with named as (
    select device_id, nickname, badge, invite_code from public.nicknames
  ),
  days as (
    select p.device_id, p.day, public.full_set(p.day, p.games) as full_set
    from public.daily_players p join named n on n.device_id = p.device_id where p.day <= p_today
  ),
  month as (
    -- a full set (all five daily games) scores a second Grand Prix that day, from the 10 December 2026 update
    select device_id, (count(*) + count(*) filter (where full_set and day >= date '2026-12-10'))::integer as gps,
      count(*) filter (where full_set) as sets from days
    where day >= date_trunc('month', p_today)::date
    group by device_id
  ),
  tot as (
    select device_id, count(*)::integer as total, min(day) as first_day from days group by device_id
  ),
  runs as (
    -- the run counts this month's days only: a new month starts every run from zero
    select device_id, day, day - (row_number() over (partition by device_id order by day))::integer as grp from days
    where day >= date_trunc('month', p_today)::date
  ),
  islands as (
    select device_id, max(day) as last_day, count(*)::integer as len from runs group by device_id, grp
  ),
  cur as (
    select device_id, max(len) as streak from islands where last_day >= p_today - 1 group by device_id
  ),
  fr as (
    select n.device_id, count(distinct i.friend_device)::integer as friends
    from named n
    join public.invites i on i.invite_code = n.invite_code
    join public.daily_players p on p.device_id = i.friend_device and p.day between date_trunc('month', p_today)::date and p_today
    group by n.device_id
  )
  select
    (row_number() over (order by m.gps desc, m.sets desc, coalesce(c.streak, 0) desc, t.first_day, n.nickname))::integer,
    n.nickname, m.gps, coalesce(c.streak, 0)::integer, t.total, n.badge, coalesce(f.friends, 0)::integer
  from month m
  join named n on n.device_id = m.device_id
  join tot t on t.device_id = m.device_id
  left join cur c on c.device_id = m.device_id
  left join fr f on f.device_id = m.device_id
  order by 1
  limit least(greatest(p_limit, 1), 500);
$$;
revoke all on function public.championship(date, integer) from public;
grant execute on function public.championship(date, integer) to anon, authenticated, service_role;
