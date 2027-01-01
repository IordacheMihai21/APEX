-- The garage's prize wheel: three friends who came in on the player's links and played on two days make one spin. Never
-- sold. The prize is drawn here and is in the account before the browser hears of it; the wheel on screen only shows it.

-- Spent on a spin. Its own column, as the rows go after 180 days and a total would forget what was used.
alter table public.invites add column spent_at timestamptz;

-- One row a spin: the month's limit counts them, and it is the record of what was given.
create table public.spins (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  prize text not null,
  created_at timestamptz not null default now()
);
create index spins_user on public.spins (user_id, created_at);
alter table public.spins enable row level security;
revoke all on table public.spins from public, anon, authenticated;

-- Everything that can still come up for someone who owns these things, and its chance: the odds shown and the draw both
-- read it. A kind with nothing left leaves its chance to the others, in proportion. A pack counts as had once all of it is.
create function public.wheel_prizes(p_owned text[])
returns table (kind text, prize text, chance double precision) language sql immutable set search_path = ''
as $$
  with cars as (select unnest(array['1988', '1992', '2004', '2009', '2020', '2023']) as y),
  things (kind, weight, prize, holds) as (
    select 'piece', 65, k || ':' || y, array[k || ':' || y] from cars, unnest(array['nose', 'rearWing', 'rims']) k
    union all select 'christmas', 25, x, array[x] from unnest(array['livery:evergreen', 'livery:candy', 'livery:frost', 'livery:sweater', 'livery:special', 'livery:midnight', 'colour:holly', 'colour:snow', 'colour:tinsel']) x
    union all select 'car', 8, 'car:' || y, array['car:' || y] from cars
    union all select 'pack', 2, 'pack:' || y, array['car:' || y, 'nose:' || y, 'rearWing:' || y, 'rims:' || y] from cars
  ),
  kept as (select t.*, count(*) over (partition by t.kind) as n from things t where not t.holds <@ coalesce(p_owned, '{}'))
  select k.kind, k.prize, k.weight::double precision / k.n / (select sum(w.weight) from (select distinct x.kind, x.weight from kept x) w)
    from kept k order by 1, 2;
$$;

create function public.wheel_draw(p_owned text[])
returns table (kind text, prize text) language sql volatile set search_path = ''
as $$
  with r as materialized (select random() as r),
  c as (select w.kind, w.prize, sum(w.chance) over (order by w.kind, w.prize) as upto from public.wheel_prizes(p_owned) w)
  select c.kind, c.prize from c, r where c.upto > r.r * (select max(m.upto) from c m) order by c.upto limit 1;
$$;

-- The friends this player's links brought that no spin has used. `ready`: played on two different days.
create function public.wheel_friends(p_device uuid)
returns table (friend uuid, day date, ready boolean) language sql stable set search_path = ''
as $$
  select i.friend_device, i.day, (select count(*) from public.daily_players p where p.device_id = i.friend_device) >= 2
    from public.nicknames n join public.invites i on i.invite_code = n.invite_code
   where n.device_id = p_device and i.friend_device <> p_device and i.spent_at is null and i.day >= current_date - 180;
$$;

-- What the wheel's page shows the signed-in player. `code`: the one their friends are counted on (null: no racing name yet,
-- or this browser's code isn't tied to it).
create function public.my_wheel()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_device uuid;
begin
  select a.device_id into v_device from public.accounts a where a.user_id = v_user;
  if v_device is null then raise insufficient_privilege using message = 'account'; end if;
  return jsonb_build_object(
    'open', coalesce(public.shop_from() <= current_date, false),
    'named', exists (select 1 from public.nicknames n where n.device_id = v_device),
    'code', (select n.invite_code from public.nicknames n where n.device_id = v_device),
    'ready', (select count(*) from public.wheel_friends(v_device) f where f.ready),
    'once', (select count(*) from public.wheel_friends(v_device) f where not f.ready),
    'left', greatest(0, 4 - (select count(*) from public.spins s where s.user_id = v_user and s.created_at >= date_trunc('month', now()))),
    'odds', (select coalesce(jsonb_object_agg(o.kind, o.chance), '{}') from (select w.kind, sum(w.chance) as chance from public.wheel_prizes(public.my_items()) w group by w.kind) o));
end;
$$;

-- One spin. 'won' (with its kind, the prize and all the player now owns), or why not, with nothing used: 'closed', 'limit',
-- 'friends', 'all' (there is nothing left to win).
create function public.spin_wheel()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_device uuid; v_kind text; v_prize text; v_friends uuid[]; v_used integer;
begin
  -- one at a time for each account: a second press, or a second phone, waits here and then finds the friends used
  select a.device_id into v_device from public.accounts a where a.user_id = v_user for update;
  if v_device is null then raise insufficient_privilege using message = 'account'; end if;
  if coalesce(public.shop_from() > current_date, true) then return jsonb_build_object('status', 'closed'); end if;
  if (select count(*) from public.spins s where s.user_id = v_user and s.created_at >= date_trunc('month', now())) >= 4 then
    return jsonb_build_object('status', 'limit');
  end if;
  v_friends := array(select f.friend from public.wheel_friends(v_device) f where f.ready order by f.day, f.friend limit 3);
  if cardinality(v_friends) < 3 then return jsonb_build_object('status', 'friends'); end if;
  select d.kind, d.prize into v_kind, v_prize from public.wheel_draw(public.my_items()) d;
  if v_prize is null then return jsonb_build_object('status', 'all'); end if;

  update public.invites set spent_at = now() where friend_device = any (v_friends) and spent_at is null;
  get diagnostics v_used = row_count;
  if v_used <> 3 then raise exception 'friends changed during the spin'; end if;
  insert into public.spins (user_id, prize) values (v_user, v_prize);
  insert into public.entitlements (user_id, item, source)
    select v_user, x, 'wheel'
      from unnest(case when v_kind = 'pack' then array(select k || substr(v_prize, 5) from unnest(array['car', 'nose', 'rearWing', 'rims']) k) else array[v_prize] end) x
    on conflict do nothing;
  return jsonb_build_object('status', 'won', 'kind', v_kind, 'prize', v_prize, 'items', to_jsonb(public.my_items()));
end;
$$;

revoke all on function public.wheel_prizes(text[]), public.wheel_draw(text[]), public.wheel_friends(uuid) from public, anon, authenticated;
revoke all on function public.my_wheel(), public.spin_wheel() from public, anon;
grant execute on function public.my_wheel(), public.spin_wheel() to authenticated;
