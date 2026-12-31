-- Accounts (optional): a player signs in with Google or an emailed code (Supabase Auth, no passwords) and their
-- anonymous device id is tied to that account. The game stays playable without one.
--
-- One device id belongs to one account. Once tied, the id alone (an old restore link, another browser that still has it)
-- opens and changes nothing: require_device() refuses the call unless it carries that account's own session. Every
-- function a browser can call with a device id starts with it; the edge function submit-lap asks device_allowed()
-- with the caller's own session before it does anything.
--
-- Browsers never touch the table: row-level security is on with no policies, and the functions below only ever work on
-- auth.uid(), the signed-in player.
create table public.accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  device_id uuid not null unique,
  -- the car in the garage (apex.garage in the browser, which checks every field when it reads it)
  garage jsonb check (jsonb_typeof(garage) = 'object' and octet_length(garage::text) <= 2000),
  created_at timestamptz not null default now()
);
alter table public.accounts enable row level security;
revoke all on table public.accounts from public, anon, authenticated;

-- Whether the caller may act as this device: nobody's account has it, or the caller's own does.
create function public.device_allowed(p_device uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select not exists (select 1 from public.accounts where device_id = p_device and user_id is distinct from auth.uid());
$$;
revoke all on function public.device_allowed(uuid) from public;
grant execute on function public.device_allowed(uuid) to anon, authenticated, service_role;

-- The same, as a guard: PostgREST answers 401 or 403 with the message "account".
create function public.require_device(p_device uuid)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.device_allowed(p_device) then
    raise insufficient_privilege using message = 'account';
  end if;
end;
$$;
revoke all on function public.require_device(uuid) from public, anon, authenticated;

-- After signing in: tie this browser's device id to the account, unless the account already has one.
-- 'linked' (tied now), 'same' (already this one), 'other' (the account has another id, returned) or
-- 'taken' (this id is another account's; nothing changed).
create function public.link_account(p_device uuid)
returns table (status text, device_id uuid) language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_device uuid;
begin
  if v_user is null then raise insufficient_privilege using message = 'account'; end if;
  insert into public.accounts (user_id, device_id) values (v_user, p_device) on conflict do nothing;
  if found then return query select 'linked'::text, p_device; return; end if;
  select a.device_id into v_device from public.accounts a where a.user_id = v_user;
  return query select case when v_device is null then 'taken' when v_device = p_device then 'same' else 'other' end, v_device;
end;
$$;

-- The signed-in player's profile (no row: signed in, but nothing tied yet).
create function public.my_account()
returns table (device_id uuid, created_at timestamptz, garage jsonb, nickname text, days date[])
language sql stable security definer set search_path = ''
as $$
  select a.device_id, a.created_at, a.garage, n.nickname,
         coalesce((select array_agg(d.day order by d.day) from (
           select day from public.daily_players p where p.device_id = a.device_id
           union
           select day from public.daily_laps l where l.device_id = a.device_id) d), '{}')
    from public.accounts a left join public.nicknames n on n.device_id = a.device_id
   where a.user_id = auth.uid();
$$;

create function public.save_garage(p_garage jsonb)
returns void language sql security definer set search_path = ''
as $$
  update public.accounts set garage = p_garage where user_id = auth.uid();
$$;

-- Delete the account for good: the player's results, name and days, then the sign-in itself (accounts goes with it).
create function public.delete_account()
returns void language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid();
begin
  if v_user is null then raise insufficient_privilege using message = 'account'; end if;
  perform public.forget_device(a.device_id) from public.accounts a where a.user_id = v_user;
  delete from auth.users where id = v_user;
end;
$$;

revoke all on function public.link_account(uuid), public.my_account(), public.save_garage(jsonb), public.delete_account() from public, anon;
grant execute on function public.link_account(uuid), public.my_account(), public.save_garage(jsonb), public.delete_account() to authenticated;

-- Erasure covers the Backmarker answers too (they were missed when that game came in).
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
  delete from public.deep_cut_answers where device_id = p_device;
  with gone as (delete from public.daily_laps where device_id = p_device returning 1)
  select count(*)::integer from gone;
$$;

-- A racing name still goes after 30 days without a game, except an account's: that one stays as long as the account.
create or replace function public.prune_leaderboard()
returns void
language sql
security invoker
set search_path = ''
as $$
  delete from public.daily_laps where day < current_date - 30;
  delete from public.submit_rate where window_start < now() - interval '2 days';
  delete from public.daily_players where day < current_date - 400;
  delete from public.invites where day < current_date - 180;
  delete from public.nicknames n
    where n.updated_at < now() - interval '30 days'
      and not exists (select 1 from public.daily_players p where p.device_id = n.device_id and p.day >= current_date - 30)
      and not exists (select 1 from public.accounts a where a.device_id = n.device_id);
$$;

-- The guard, first thing in every function a browser calls with a device id. The rest of each is unchanged.
-- from 20261113_restore.sql
create or replace function public.restore_device(p_device uuid)
returns table(nickname text, badge boolean, days date[])
language sql
stable
security definer
set search_path = ''
as $$
  select public.require_device(p_device);
  with d as (
    select day from public.daily_players where device_id = p_device
    union
    select day from public.daily_laps where device_id = p_device
  )
  select n.nickname, coalesce(n.badge, false), coalesce((select array_agg(day order by day) from d), '{}')
  from (select 1) one
  left join public.nicknames n on n.device_id = p_device
  where n.device_id is not null or exists (select 1 from d);
$$;

-- from 20261113_standings.sql
create or replace function public.record_game(p_day date, p_device uuid, p_game text)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.require_device(p_device);
  update public.daily_players
     set games = case when p_game = any(games) then games else array_append(games, p_game) end
   where day = p_day and device_id = p_device
     and p_game ~ '^[a-z-]{2,24}$'
     and abs(p_day - current_date) <= 1
     and coalesce(array_length(games, 1), 0) < 16;
$$;

-- from 20261115_neon.sql
create or replace function public.set_colour(p_device uuid, p_code text, p_colour text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_device(p_device);
  if p_colour not in ('papaya','red','blue','sky','green','lime','yellow','white','silver','purple','magenta','cyan','gold','neon') then
    return 'invalid';
  end if;
  if p_colour = 'neon' and current_date > date '2026-11-23'
     and not exists (select 1 from public.nicknames where device_id = p_device and colour = 'neon') then
    return 'invalid';
  end if;
  if not exists (select 1 from public.nicknames where device_id = p_device) then
    return 'noname';
  end if;
  if p_colour <> 'papaya' and (p_code is null or (select count(*) from public.invites where invite_code = p_code) < 3) then
    return 'locked';
  end if;
  update public.nicknames set colour = p_colour where device_id = p_device;
  return 'ok';
end;
$$;

-- from 20261118_garage_standings.sql
create or replace function public.set_garage_look(p_device uuid, p_code text, p_paint text, p_paint2 text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  friends integer;
begin
  perform public.require_device(p_device);
  if not exists (select 1 from public.nicknames where device_id = p_device) then return 'noname'; end if;
  friends := (select count(*) from public.invites where invite_code = p_code);
  if p_paint = '#6945ff' or p_paint2 = '#b8ff3b' then
    if friends < 1 and not exists (select 1 from public.nicknames where device_id = p_device and (garage_paint = '#6945ff' or garage_paint2 = '#b8ff3b')) then return 'locked'; end if;
  end if;
  if p_paint = '#ff2d95' or p_paint2 = '#19e3d6' then
    if friends < 3 and not exists (select 1 from public.nicknames where device_id = p_device and (garage_paint = '#ff2d95' or garage_paint2 = '#19e3d6')) then return 'locked'; end if;
  end if;
  if p_paint not in ('#6945ff','#ff2d95','#ff6a13','#e10600','#1e5bc6','#00a19c','#2fa84f','#ffd400','#ff2d8a','#7a3cff','#f2f2ee','#141518') then
    return 'invalid';
  end if;
  if p_paint2 not in ('#141518','#f2f2ee','#3b4048','#c9a227','#0d2a5c','#b8ff3b','#19e3d6') then return 'invalid'; end if;
  update public.nicknames set garage_paint = p_paint, garage_paint2 = p_paint2 where device_id = p_device;
  return 'ok';
end;
$$;

-- from 20261201_champions_tiebreak.sql
create or replace function public.link_invite(p_device uuid, p_code text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select public.require_device(p_device);
  update public.nicknames set invite_code = p_code
  where device_id = p_device and invite_code is null and p_code ~ '^[a-z0-9]{10}$'
    and not exists (select 1 from public.nicknames where invite_code = p_code)
  returning true;
$$;

-- from 20261129_deep_cut.sql
create or replace function public.deep_cut_answer(p_day date, p_device uuid, p_q integer, p_answer text)
returns table(same integer, total integer, top_answer text, top_count integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_device(p_device);
  if abs(p_day - current_date) > 1 or p_q not between 0 and 4 or char_length(p_answer) not between 1 and 60 then
    return;
  end if;
  insert into public.deep_cut_answers (day, q, device_id, answer) values (p_day, p_q, p_device, p_answer)
  on conflict do nothing;
  return query
    with others as (
      select a.answer from public.deep_cut_answers a where a.day = p_day and a.q = p_q and a.device_id <> p_device
    ), top as (
      select o.answer, count(*)::integer as n from others o group by o.answer order by n desc, o.answer limit 1
    )
    select (select count(*)::integer from others o where o.answer = p_answer),
           (select count(*)::integer from others),
           (select t.answer from top t),
           coalesce((select t.n from top t), 0);
end;
$$;

-- from 20261207_clubs.sql
create or replace function public.join_club(p_device uuid, p_club text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_device(p_device);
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

-- from 20261214_predictions_2027.sql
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
  perform public.require_device(p_device);
  if now() >= timestamptz '2027-03-12 00:00:00+00' then return 'locked'; end if;
  if not (p_champion = any(v_drivers) and p_first = any(v_drivers) and p_team = any(v_teams)) then return 'invalid'; end if;
  if not exists (select 1 from public.daily_players where device_id = p_device) then return 'noplay'; end if;
  insert into public.predictions_2027 (device_id, champion, team, first_win) values (p_device, p_champion, p_team, p_first)
    on conflict (device_id) do update set champion = excluded.champion, team = excluded.team, first_win = excluded.first_win, updated_at = now();
  return 'ok';
end;
$$;

-- from 20261217_bauble_votes.sql
create or replace function public.vote_bauble(p_device uuid, p_day date, p_pick integer)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_device(p_device);
  -- the player's own calendar day, so a day either side of UTC
  if p_day not between current_date - 1 and current_date + 1 or p_day not between date '2026-12-15' and date '2027-01-02' then return 'closed'; end if;
  if p_pick not in (1, 2) then return 'invalid'; end if;
  if not exists (select 1 from public.daily_players where device_id = p_device) then return 'noplay'; end if;
  insert into public.bauble_votes (day, device_id, pick) values (p_day, p_device, p_pick)
    on conflict (day, device_id) do update set pick = excluded.pick, updated_at = now();
  return 'ok';
end;
$$;

-- from 20261223_constructors.sql
create or replace function public.my_team(p_device uuid)
returns table (code text, teammate text, my_gps integer, mate_gps integer, mate_today boolean, mate_last date, queued boolean)
language sql stable security definer set search_path = ''
as $$
  select public.require_device(p_device);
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

-- from 20261223_constructors.sql
create or replace function public.create_team(p_device uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_id uuid;
begin
  perform public.require_device(p_device);
  if not exists (select 1 from public.nicknames where device_id = p_device) then return 'noname'; end if;
  if exists (select 1 from public.team_members where month = v_month and device_id = p_device) then return 'inteam'; end if;
  v_id := public.team_new(v_month);
  insert into public.team_members (month, device_id, team_id) values (v_month, p_device, v_id);
  delete from public.team_queue where month = v_month and device_id = p_device;
  return (select code from public.teams where id = v_id);
end;
$$;

-- from 20261223_constructors.sql
create or replace function public.join_team(p_device uuid, p_code text) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_id uuid;
begin
  perform public.require_device(p_device);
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

-- from 20261223_constructors.sql
create or replace function public.find_teammate(p_device uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_mate uuid; v_id uuid;
begin
  perform public.require_device(p_device);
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

-- from 20261223_constructors.sql
create or replace function public.leave_team(p_device uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare v_month date := date_trunc('month', current_date)::date; v_team uuid; v_mate uuid;
begin
  perform public.require_device(p_device);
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
