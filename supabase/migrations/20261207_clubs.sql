-- Clubs: a leaderboard of its own for a group (first: the SETU Formula Student Society). A named player joins from
-- the club's page (/club/<id>); the club's board ranks only its members' Daily Quali laps, which the server has timed
-- as usual. A challenge week, when set, is scored like F1: 25, 18, 15, 12, 10, 8, 6, 4, 2, 1 for each day's places.
-- Membership hangs on the player's racing name: erasing the device (forget_device) or the name's 30-day expiry
-- removes it too. The read functions only return names, places, times and points: never a device id.

create table if not exists public.clubs (
  id text primary key check (id ~ '^[a-z0-9-]{2,24}$'),
  name text not null,
  -- the first day of the challenge week (null: no challenge set yet)
  week_start date
);
alter table public.clubs enable row level security;
insert into public.clubs (id, name) values ('setu', 'SETU Formula Student') on conflict (id) do nothing;

create table if not exists public.club_members (
  device_id uuid primary key references public.nicknames (device_id) on delete cascade,
  club_id text not null references public.clubs (id) on delete cascade,
  joined_at timestamptz not null default now()
);
create index if not exists club_members_club on public.club_members (club_id);
alter table public.club_members enable row level security;

-- Join a club (p_club null: leave it). One club per device; a racing name first.
create or replace function public.join_club(p_device uuid, p_club text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_club is null then
    delete from public.club_members where device_id = p_device;
    return 'ok';
  end if;
  if not exists (select 1 from public.clubs where id = p_club) then return 'unknown'; end if;
  if not exists (select 1 from public.nicknames where device_id = p_device) then return 'noname'; end if;
  insert into public.club_members (device_id, club_id) values (p_device, p_club)
    on conflict (device_id) do update set club_id = excluded.club_id, joined_at = now();
  return 'ok';
end;
$$;
revoke all on function public.join_club(uuid, text) from public;
grant execute on function public.join_club(uuid, text) to anon, authenticated, service_role;

-- The club's name, its challenge week, how many members, and whether this device is one of them.
create or replace function public.club_info(p_club text, p_device uuid default null)
returns table(name text, week_start date, members integer, joined boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.name, c.week_start,
    (select count(*)::integer from public.club_members m where m.club_id = c.id),
    exists (select 1 from public.club_members m where m.club_id = c.id and m.device_id = p_device)
  from public.clubs c
  where c.id = p_club;
$$;
revoke all on function public.club_info(text, uuid) from public;
grant execute on function public.club_info(text, uuid) to anon, authenticated, service_role;

-- A day's Daily Quali among the club's members only, fastest first.
create or replace function public.club_board(p_club text, p_day date, p_track text, p_condition text)
returns table(pos integer, nickname text, lap_ms integer, badge boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select (rank() over (order by l.lap_ms))::integer, n.nickname, l.lap_ms, n.badge
  from public.daily_laps l
  join public.club_members m on m.device_id = l.device_id and m.club_id = p_club
  join public.nicknames n on n.device_id = l.device_id
  where l.day = p_day and l.track_id = p_track and l.condition = p_condition
  order by l.lap_ms, n.nickname
  limit 500;
$$;
revoke all on function public.club_board(text, date, text, text) from public;
grant execute on function public.club_board(text, date, text, text) to anon, authenticated, service_role;

-- The challenge week so far: F1 points for each day's places among the members, most points first (ties: more wins,
-- then more days raced).
create or replace function public.club_week(p_club text)
returns table(pos integer, nickname text, points integer, wins integer, days integer, badge boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with wk as (select week_start from public.clubs where id = p_club and week_start is not null),
  placed as (
    select l.device_id, rank() over (partition by l.day, l.track_id, l.condition order by l.lap_ms) as place
    from public.daily_laps l
    join public.club_members m on m.device_id = l.device_id and m.club_id = p_club
    join wk on l.day between wk.week_start and wk.week_start + 6
  ),
  scored as (
    select device_id,
      sum((array[25, 18, 15, 12, 10, 8, 6, 4, 2, 1])[place] ) filter (where place <= 10) as points,
      count(*) filter (where place = 1) as wins,
      count(*) as days
    from placed
    group by device_id
  )
  select (rank() over (order by coalesce(s.points, 0) desc, s.wins desc, s.days desc))::integer, n.nickname,
    coalesce(s.points, 0)::integer, s.wins::integer, s.days::integer, n.badge
  from scored s
  join public.nicknames n on n.device_id = s.device_id
  order by 1, n.nickname
  limit 500;
$$;
revoke all on function public.club_week(text) from public;
grant execute on function public.club_week(text) to anon, authenticated, service_role;
