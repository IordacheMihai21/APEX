-- December 2026: the Championship's tie-break becomes friends brought in. A named driver's invite code is kept on their
-- name (first device to claim a code keeps it), and a tie on Grands Prix goes to whoever invited more friends who
-- played a daily game this month; then the longer current run (this month's days only), then more daily games, then
-- whoever started earlier.
alter table public.nicknames add column if not exists invite_code text unique check (invite_code ~ '^[a-z0-9]{10}$');

create or replace function public.link_invite(p_device uuid, p_code text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  update public.nicknames set invite_code = p_code
  where device_id = p_device and invite_code is null and p_code ~ '^[a-z0-9]{10}$'
    and not exists (select 1 from public.nicknames where invite_code = p_code)
  returning true;
$$;
revoke all on function public.link_invite(uuid, text) from public;
grant execute on function public.link_invite(uuid, text) to anon, authenticated, service_role;

drop function if exists public.championship(date, integer);
create function public.championship(p_today date, p_limit integer default 10)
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
    select p.device_id, p.day, coalesce(array_length(p.games, 1), 0) as games from public.daily_players p join named n on n.device_id = p.device_id where p.day <= p_today
  ),
  month as (
    select device_id, count(*)::integer as gps, sum(games)::integer as games from days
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
    (row_number() over (order by m.gps desc, coalesce(f.friends, 0) desc, coalesce(c.streak, 0) desc, m.games desc, t.first_day, n.nickname))::integer,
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
