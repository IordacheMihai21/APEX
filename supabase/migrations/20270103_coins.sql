-- Coins (the other way to sell: this branch only). Money buys coins and nothing else; coins buy pieces, packs and turns of the
-- wheel. They are also earned, slowly, by playing. One coin is about one cent, at every size of pack, and prices say so.
--
-- Earned and bought coins are counted apart, because bought ones that are still unspent can be refunded for 14 days. Spending
-- takes the earned ones first.
create table public.coins (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  -- 'day' and 'week': played; 'order': a payment, or its return; 'item' and 'spin': spent
  reason text not null check (reason in ('day', 'week', 'order', 'item', 'spin')),
  ref text not null,
  earned integer not null default 0,
  bought integer not null default 0,
  created_at timestamptz not null default now()
);
create index coins_user on public.coins (user_id, created_at);
-- a day's play counts once
create unique index coins_once on public.coins (user_id, reason, ref) where reason in ('day', 'week');

create table public.coin_packs (id text primary key, cents integer not null check (cents > 0), coins integer not null check (coins > 0));
insert into public.coin_packs (id, cents, coins) values ('300', 299, 300), ('500', 499, 500), ('1000', 999, 1000), ('2000', 1999, 2000);
alter table public.coins enable row level security;
alter table public.coin_packs enable row level security;
revoke all on table public.coins, public.coin_packs from public, anon, authenticated;

-- the packs are priced in coins from here on (apps/web/src/shop.ts shows the same)
alter table public.packs drop column cents;
alter table public.packs add column coins integer;
update public.packs set coins = case id when 'christmas' then 300 else 500 end;
alter table public.packs alter column coins set not null;

alter table public.entitlements drop constraint entitlements_source_check;
alter table public.entitlements add constraint entitlements_source_check check (source in ('purchase', 'wheel', 'legacy', 'advent', 'coins'));

create function public.item_coins(p_item text)
returns integer language sql immutable set search_path = ''
as $$ select case split_part(p_item, ':', 1) when 'car' then 250 when 'livery' then 60 when 'colour' then 40 else 100 end $$;

-- What one thing costs someone who owns these, and what it opens: an item ('nose:2009'), a pack ('pack:2009') or 'all' six cars.
-- Never more than what is missing would cost piece by piece. No row: there is no such thing, or it is all theirs already.
create function public.thing_coins(p_thing text, p_owned text[])
returns table (coins integer, items text[]) language sql stable set search_path = ''
as $$
  with packs as (
    select p.id, m.items, least(p.coins, (select sum(public.item_coins(x)) from unnest(m.items) x))::integer as coins
      from public.packs p, lateral (select array(select x from unnest(p.items) x where x <> all (p_owned)) as items) m
     where cardinality(m.items) > 0
  ), cars as (
    select count(*)::integer as n, sum(k.coins)::integer as coins, (select array_agg(x) from packs q, unnest(q.items) x where q.id <> 'christmas') as items
      from packs k where k.id <> 'christmas'
  )
  select k.coins, k.items from packs k where p_thing = 'pack:' || k.id
  union all
  select least(c.coins, (array[500, 800, 1100, 1400, 1700, 2000])[c.n]), c.items from cars c where p_thing = 'all' and c.n > 0
  union all
  select public.item_coins(p_thing), array[p_thing] from packs k where p_thing = any (k.items);
$$;

-- A payment that arrives puts its coins in; one that goes back takes them out again. What they already bought stays theirs, and
-- the balance goes below zero until it is made up.
alter table public.orders drop column agreed_at;
alter table public.orders add column coins integer not null default 0;
alter table public.orders alter column items set default '{}';
create function public.settle_coins()
returns trigger language plpgsql set search_path = ''
as $$
declare v_diff integer;
begin
  if new.user_id is null then return null; end if;
  v_diff := case when new.status in ('paid', 'won') then new.coins else 0 end
    - coalesce((select sum(c.bought) from public.coins c where c.user_id = new.user_id and c.reason = 'order' and c.ref = new.id::text), 0);
  if v_diff <> 0 then insert into public.coins (user_id, reason, ref, bought) values (new.user_id, 'order', new.id, v_diff); end if;
  return null;
end;
$$;
create trigger settle_coins after update of status on public.orders for each row execute function public.settle_coins();

-- Only coins are for sale now. As before: the price from here, one payment page open at a time (20270102_orders.sql).
drop function public.start_order(text, boolean);
create function public.start_order(p_pack text)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_pack public.coin_packs; v_order public.orders; v_old text[];
begin
  perform 1 from public.accounts a where a.user_id = v_user for update;
  if not found then raise insufficient_privilege using message = 'account'; end if;
  if coalesce(public.shop_from() > current_date, true) then return jsonb_build_object('status', 'closed'); end if;
  if public.take_submit_slot('o:' || v_user, 86400, 60) is not true then return jsonb_build_object('status', 'wait'); end if;
  select * into v_pack from public.coin_packs p where p.id = p_pack;
  if v_pack.id is null then return jsonb_build_object('status', 'unknown'); end if;

  delete from public.orders o where o.user_id = v_user and o.status = 'closed' and o.created_at < now() - interval '30 days';
  select * into v_order from public.orders o
   where o.user_id = v_user and o.status = 'open' and o.pack = p_pack and o.cents = v_pack.cents and o.coins = v_pack.coins and o.created_at > now() - interval '25 minutes'
   order by o.created_at desc limit 1;
  if v_order.id is null then
    insert into public.orders (user_id, pack, coins, cents) values (v_user, p_pack, v_pack.coins, v_pack.cents) returning * into v_order;
  end if;
  with shut as (update public.orders o set status = 'closed' where o.user_id = v_user and o.status = 'open' and o.id <> v_order.id returning o.session_id)
  select coalesce(array_agg(s.session_id) filter (where s.session_id is not null), '{}') into v_old from shut s;
  return jsonb_build_object('status', 'ok', 'order', v_order.id, 'cents', v_order.cents, 'coins', v_order.coins, 'session', v_order.session_id, 'created', floor(extract(epoch from v_order.created_at)), 'shut', to_jsonb(v_old));
end;
$$;

drop function public.my_orders();
create function public.my_orders()
returns table (id uuid, coins integer, cents integer, status text, paid_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.coins, o.cents, o.status, o.paid_at from public.orders o
   where o.user_id = auth.uid() and o.paid_at is not null order by o.paid_at desc;
$$;

create function public.coin_balance(p_user uuid)
returns integer language sql stable set search_path = ''
as $$ select coalesce(sum(c.earned + c.bought), 0)::integer from public.coins c where c.user_id = p_user $$;

-- Whether coins that were bought can turn the wheel. They can, here. A wheel turned with money is a loot box, which some
-- countries treat as gambling: `select false` keeps it to earned coins, and nothing else has to change.
create function public.wheel_takes_bought()
returns boolean language sql immutable set search_path = ''
as $$ select true $$;
create function public.wheel_balance(p_user uuid)
returns integer language sql stable set search_path = ''
as $$
  select case when public.wheel_takes_bought() then public.coin_balance(p_user)
    else least(public.coin_balance(p_user), (select coalesce(sum(c.earned), 0)::integer from public.coins c where c.user_id = p_user)) end;
$$;

-- Takes coins, the earned ones first. The caller holds the account's row, so two at once can't both spend the same ones.
create function public.spend_coins(p_user uuid, p_reason text, p_ref text, p_coins integer)
returns void language sql set search_path = ''
as $$
  insert into public.coins (user_id, reason, ref, earned, bought)
    select p_user, p_reason, p_ref, -e.n, e.n - p_coins
      from (select least(p_coins, greatest(0, coalesce(sum(c.earned), 0)))::integer as n from public.coins c where c.user_id = p_user) e;
$$;

-- The signed-in player's coins. Also puts in what playing has earned since the shop opened: 5 for a day with a daily game
-- finished, 15 more for all seven from Monday to Sunday (daily_players, which only submit-lap writes, one row a day).
create function public.my_coins()
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_device uuid; v_from date := public.shop_from();
begin
  select a.device_id into v_device from public.accounts a where a.user_id = v_user;
  if v_device is null then raise insufficient_privilege using message = 'account'; end if;
  if v_from <= current_date then
    insert into public.coins (user_id, reason, ref, earned)
      select v_user, 'day', p.day::text, 5 from public.daily_players p where p.device_id = v_device and p.day between v_from and current_date + 1
      on conflict do nothing;
    insert into public.coins (user_id, reason, ref, earned)
      select v_user, 'week', date_trunc('week', p.day)::date::text, 15 from public.daily_players p
       where p.device_id = v_device and p.day between v_from and current_date + 1
       group by date_trunc('week', p.day) having count(distinct p.day) = 7
      on conflict do nothing;
  end if;
  return jsonb_build_object(
    'open', coalesce(v_from <= current_date, false),
    'coins', public.coin_balance(v_user),
    'week', (select count(*) from public.coins c where c.user_id = v_user and c.reason = 'day' and c.ref::date between date_trunc('week', current_date)::date and date_trunc('week', current_date)::date + 6));
end;
$$;

-- Where the coins came from and went, newest first.
create function public.my_coin_log()
returns table (id bigint, reason text, ref text, coins integer, created_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select c.id, c.reason, c.ref, c.earned + c.bought, c.created_at from public.coins c where c.user_id = auth.uid() order by c.id desc limit 100;
$$;

-- Buys these things for the price the player was shown; if it isn't the price any more, nothing happens ('price').
create function public.buy_things(p_things text[], p_coins integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_owned text[]; v_thing text; v_cost record; v_bill jsonb := '[]'; v_total integer := 0; v_new text[] := '{}';
begin
  perform 1 from public.accounts a where a.user_id = v_user for update;
  if not found then raise insufficient_privilege using message = 'account'; end if;
  if coalesce(public.shop_from() > current_date, true) then return jsonb_build_object('status', 'closed'); end if;
  if cardinality(p_things) > 10 then return jsonb_build_object('status', 'price'); end if;
  v_owned := public.my_items();
  foreach v_thing in array coalesce(p_things, '{}') loop
    select * into v_cost from public.thing_coins(v_thing, v_owned || v_new);
    continue when not found;
    v_total := v_total + v_cost.coins;
    v_new := v_new || v_cost.items;
    v_bill := v_bill || jsonb_build_object('thing', v_thing, 'coins', v_cost.coins);
  end loop;
  if v_total = 0 then return jsonb_build_object('status', 'owned'); end if;
  if v_total is distinct from p_coins then return jsonb_build_object('status', 'price'); end if;
  if public.coin_balance(v_user) < v_total then return jsonb_build_object('status', 'short'); end if;
  perform public.spend_coins(v_user, 'item', b ->> 'thing', (b ->> 'coins')::integer) from jsonb_array_elements(v_bill) b;
  insert into public.entitlements (user_id, item, source) select v_user, x, 'coins' from unnest(v_new) x on conflict do nothing;
  return jsonb_build_object('status', 'bought', 'coins', public.coin_balance(v_user), 'items', to_jsonb(public.my_items()));
end;
$$;

-- The wheel turns for three friends, as before (20270101_wheel.sql), or for 100 coins. Either way it is one of the month's four.
alter function public.my_wheel() rename to wheel_page;
revoke all on function public.wheel_page() from public, anon, authenticated;
create function public.my_wheel()
returns jsonb language sql security definer set search_path = ''
as $$ select public.wheel_page() || jsonb_build_object('coins', public.wheel_balance(auth.uid()), 'cost', 100) $$;

drop function public.spin_wheel();
create function public.spin_wheel(p_coins boolean default false)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_device uuid; v_kind text; v_prize text; v_friends uuid[]; v_used integer;
begin
  select a.device_id into v_device from public.accounts a where a.user_id = v_user for update;
  if v_device is null then raise insufficient_privilege using message = 'account'; end if;
  if coalesce(public.shop_from() > current_date, true) then return jsonb_build_object('status', 'closed'); end if;
  if (select count(*) from public.spins s where s.user_id = v_user and s.created_at >= date_trunc('month', now())) >= 4 then
    return jsonb_build_object('status', 'limit');
  end if;
  if p_coins then
    if public.wheel_balance(v_user) < 100 then return jsonb_build_object('status', 'short'); end if;
  else
    v_friends := array(select f.friend from public.wheel_friends(v_device) f where f.ready order by f.day, f.friend limit 3);
    if cardinality(v_friends) < 3 then return jsonb_build_object('status', 'friends'); end if;
  end if;
  select d.kind, d.prize into v_kind, v_prize from public.wheel_draw(public.my_items()) d;
  if v_prize is null then return jsonb_build_object('status', 'all'); end if;

  if p_coins then
    perform public.spend_coins(v_user, 'spin', v_prize, 100);
  else
    update public.invites set spent_at = now() where friend_device = any (v_friends) and spent_at is null;
    get diagnostics v_used = row_count;
    if v_used <> 3 then raise exception 'friends changed during the spin'; end if;
  end if;
  insert into public.spins (user_id, prize) values (v_user, v_prize);
  insert into public.entitlements (user_id, item, source)
    select v_user, x, 'wheel'
      from unnest(case when v_kind = 'pack' then array(select k || substr(v_prize, 5) from unnest(array['car', 'nose', 'rearWing', 'rims']) k) else array[v_prize] end) x
    on conflict do nothing;
  return jsonb_build_object('status', 'won', 'kind', v_kind, 'prize', v_prize, 'items', to_jsonb(public.my_items()));
end;
$$;

revoke all on function public.item_coins(text), public.thing_coins(text, text[]), public.settle_coins(), public.coin_balance(uuid), public.wheel_takes_bought(), public.wheel_balance(uuid), public.spend_coins(uuid, text, text, integer) from public, anon, authenticated;
grant select, insert on public.coins to service_role;
revoke all on function public.start_order(text), public.my_orders(), public.my_coins(), public.my_coin_log(), public.buy_things(text[], integer), public.my_wheel(), public.spin_wheel(boolean) from public, anon;
grant execute on function public.start_order(text), public.my_orders(), public.my_coins(), public.my_coin_log(), public.buy_things(text[], integer), public.my_wheel(), public.spin_wheel(boolean) to authenticated;
