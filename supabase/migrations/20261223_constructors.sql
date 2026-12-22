-- Constructors' Championship: teams of two for a calendar month; a team scores both drivers' Grands Prix
-- (the same count as championship()). Only named players take part. Browsers never read these tables directly.
create table public.teams (
  id uuid primary key default gen_random_uuid(),
  month date not null,
  code text not null unique check (code ~ '^[A-Z0-9]{6}$'),
  created_at timestamptz not null default now()
);
create table public.team_members (
  month date not null,
  device_id uuid not null,
  team_id uuid not null references public.teams (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (month, device_id)
);
create index team_members_team on public.team_members (team_id);
-- "find me a teammate": drivers waiting to be paired this month
create table public.team_queue (
  month date not null,
  device_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (month, device_id)
);
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.team_queue enable row level security;

-- a driver's Grands Prix this month, as championship() counts them
create function public.month_gps(p_device uuid, p_month date)
returns integer language sql stable security definer set search_path = ''
as $$
  select (count(*) + count(*) filter (
      where p.games @> array['quali', 'mystery', 'pit-stop', 'higher-lower', 'make-the-corner']::text[] and p.day >= date '2026-12-10'))::integer
    from public.daily_players p
   where p.device_id = p_device and p.day >= p_month and p.day < (p_month + interval '1 month')::date and p.day <= current_date;
$$;

create function public.team_new(p_month date) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare v_id uuid; v_code text;
begin
  loop
    v_code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6));
    exit when v_code ~ '^[A-Z0-9]{6}$' and not exists (select 1 from public.teams where code = v_code);
  end loop;
  insert into public.teams (month, code) values (p_month, v_code) returning id into v_id;
  return v_id;
end;
$$;

-- The driver's team this month: code, teammate, both Grands Prix and whether the teammate played today.
create function public.my_team(p_device uuid)
returns table (code text, teammate text, my_gps integer, mate_gps integer, mate_today boolean, mate_last date, queued boolean)
language sql stable security definer set search_path = ''
as $$
  with m as (select date_trunc('month', current_date)::date as month),
  me as (select tm.team_id from public.team_members tm, m where tm.month = m.month and tm.device_id = p_device),
  mate as (
    select tm.device_id from public.team_members tm join me on me.team_id = tm.team_id where tm.device_id <> p_device
  )
  select t.code,
         (select n.nickname from public.nicknames n join mate on mate.device_id = n.device_id),
         public.month_gps(p_device, (select month from m)),
         coalesce((select public.month_gps(mate.device_id, (select month from m)) from mate), 0),
         exists (select 1 from public.daily_players p join mate on mate.device_id = p.device_id where p.day = current_date),
         (select max(p.day) from public.daily_players p join mate on mate.device_id = p.device_id),
         false
    from me join public.teams t on t.id = me.team_id
  union all
  select null, null, public.month_gps(p_device, (select month from m)), 0, false, null, true
    from public.team_queue q, m
   where q.month = m.month and q.device_id = p_device and not exists (select 1 from me);
$$;

-- Start a team and get its code to send a friend. 'noname' until the driver has a racing name.
create function public.create_team(p_device uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_id uuid;
begin
  if not exists (select 1 from public.nicknames where device_id = p_device) then return 'noname'; end if;
  if exists (select 1 from public.team_members where month = v_month and device_id = p_device) then return 'inteam'; end if;
  v_id := public.team_new(v_month);
  insert into public.team_members (month, device_id, team_id) values (v_month, p_device, v_id);
  delete from public.team_queue where month = v_month and device_id = p_device;
  return (select code from public.teams where id = v_id);
end;
$$;

-- Join a friend's team by its code: 'ok', 'noname', 'inteam', 'full' or 'unknown'.
create function public.join_team(p_device uuid, p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_id uuid;
begin
  if not exists (select 1 from public.nicknames where device_id = p_device) then return 'noname'; end if;
  if exists (select 1 from public.team_members where month = v_month and device_id = p_device) then return 'inteam'; end if;
  select id into v_id from public.teams where code = upper(trim(p_code)) and month = v_month for update;
  if v_id is null then return 'unknown'; end if;
  if (select count(*) from public.team_members where team_id = v_id) >= 2 then return 'full'; end if;
  insert into public.team_members (month, device_id, team_id) values (v_month, p_device, v_id);
  delete from public.team_queue where month = v_month and device_id = p_device;
  return 'ok';
end;
$$;

-- Pair with a waiting driver who has played lately, or wait in the queue: 'paired', 'queued', 'noname' or 'inteam'.
create function public.find_teammate(p_device uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_mate uuid; v_id uuid;
begin
  if not exists (select 1 from public.nicknames where device_id = p_device) then return 'noname'; end if;
  if exists (select 1 from public.team_members where month = v_month and device_id = p_device) then return 'inteam'; end if;
  perform pg_advisory_xact_lock(hashtext('team_queue'));
  -- the waiting driver whose Grands Prix this month are closest to ours, among those who played in the last two days
  select q.device_id into v_mate from public.team_queue q
   where q.month = v_month and q.device_id <> p_device
     and exists (select 1 from public.daily_players p where p.device_id = q.device_id and p.day >= current_date - 1)
     and not exists (select 1 from public.team_members tm where tm.month = v_month and tm.device_id = q.device_id)
   order by abs(public.month_gps(q.device_id, v_month) - public.month_gps(p_device, v_month)), q.created_at
   limit 1;
  if v_mate is null then
    insert into public.team_queue (month, device_id) values (v_month, p_device) on conflict do nothing;
    return 'queued';
  end if;
  v_id := public.team_new(v_month);
  insert into public.team_members (month, device_id, team_id) values (v_month, p_device, v_id), (v_month, v_mate, v_id);
  delete from public.team_queue where month = v_month and device_id in (p_device, v_mate);
  return 'paired';
end;
$$;

-- Leave this month's team: always while alone or waiting, otherwise only once the teammate has missed three days.
create function public.leave_team(p_device uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_team uuid; v_mate uuid;
begin
  delete from public.team_queue where month = v_month and device_id = p_device;
  select team_id into v_team from public.team_members where month = v_month and device_id = p_device;
  if v_team is null then return 'ok'; end if;
  select device_id into v_mate from public.team_members where team_id = v_team and device_id <> p_device;
  if v_mate is not null and exists (select 1 from public.daily_players where device_id = v_mate and day >= current_date - 2) then
    return 'mateactive';
  end if;
  delete from public.team_members where month = v_month and device_id = p_device;
  delete from public.teams t where t.id = v_team and not exists (select 1 from public.team_members where team_id = v_team);
  return 'ok';
end;
$$;

-- This month's Constructors' standings: full teams, both drivers' Grands Prix added; ties go to more days both played.
create function public.constructors(p_limit integer default 50)
returns table (pos integer, driver1 text, driver2 text, gps integer, both_days integer)
language sql stable security definer set search_path = ''
as $$
  with m as (select date_trunc('month', current_date)::date as month),
  members as (
    select tm.team_id, tm.device_id, n.nickname, public.month_gps(tm.device_id, m.month) as gps
      from public.team_members tm join m on tm.month = m.month join public.nicknames n on n.device_id = tm.device_id
  ),
  full_teams as (select team_id from members group by team_id having count(*) = 2),
  scored as (
    select f.team_id,
           (select sum(gps) from members x where x.team_id = f.team_id)::integer as gps,
           (select count(*) from (
              select p.day from public.daily_players p join members x on x.device_id = p.device_id and x.team_id = f.team_id, m
               where p.day >= m.month and p.day <= current_date group by p.day having count(*) = 2) d)::integer as both_days,
           (select min(nickname) from members x where x.team_id = f.team_id) as d1,
           (select max(nickname) from members x where x.team_id = f.team_id) as d2
      from full_teams f
  )
  select (row_number() over (order by gps desc, both_days desc, d1))::integer, d1, d2, gps, both_days
    from scored order by 1 limit least(greatest(p_limit, 1), 500);
$$;

revoke all on function public.month_gps(uuid, date) from public, anon, authenticated;
revoke all on function public.team_new(date) from public, anon, authenticated;
grant execute on function public.my_team(uuid), public.create_team(uuid), public.join_team(uuid, text),
  public.find_teammate(uuid), public.leave_team(uuid), public.constructors(integer) to anon, authenticated;

-- the erasure button removes the driver from teams and the queue too
create or replace function public.forget_device(p_device uuid)
returns integer language sql set search_path = ''
as $$
  delete from public.nicknames where device_id = p_device;
  delete from public.daily_players where device_id = p_device;
  delete from public.invites where friend_device = p_device;
  delete from public.predictions_2027 where device_id = p_device;
  delete from public.bauble_votes where device_id = p_device;
  delete from public.team_members where device_id = p_device;
  delete from public.team_queue where device_id = p_device;
  with gone as (delete from public.daily_laps where device_id = p_device returning 1)
  select count(*)::integer from gone;
$$;
