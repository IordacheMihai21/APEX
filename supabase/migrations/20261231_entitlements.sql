-- What each account owns in the garage. Things, not packs: a pack is a list of them (apps/web/src/shop.ts), and the wheel
-- can give a single one. One thing may be owned from several sources, so a refund takes back only what was bought.
--
-- Browsers never write here, and read their own list through my_items(). The files of the cars are public, so this
-- decides what the site offers, not what a skilled visitor can draw on their own screen.
create table public.entitlements (
  user_id uuid not null references public.accounts (user_id) on delete cascade,
  item text not null check (
    item ~ '^(car|nose|rearWing|rims):(1988|1992|2004|2009|2020|2023)$'
    or item ~ '^livery:(evergreen|candy|frost|sweater|special|midnight)$'
    or item ~ '^colour:(holly|snow|tinsel)$'),
  source text not null check (source in ('purchase', 'wheel', 'legacy', 'advent')),
  created_at timestamptz not null default now(),
  primary key (user_id, item, source)
);
alter table public.entitlements enable row level security;
revoke all on table public.entitlements from public, anon, authenticated;

-- The day the shop opens. Null until then: nobody is given an old player's car yet, and nobody's one chance is used up.
-- Opening it is one line: create or replace this function with the date.
create function public.shop_from()
returns date language sql stable set search_path = ''
as $$ select null::date $$;
revoke all on function public.shop_from() from public, anon, authenticated;

-- set once the account has been given what it had before the shop
alter table public.accounts add column settled boolean not null default false;

-- The signed-in player's things. The first call after the shop opens also gives, once, what was theirs before it:
-- the car in their garage if they had played by then, and the Advent Garage boxes their days in December 2026 opened.
create function public.my_items()
returns text[] language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_device uuid;
  v_model text;
  v_days integer;
begin
  if v_user is null then raise insufficient_privilege using message = 'account'; end if;
  -- (no garage saved yet: it waits for the next call rather than settle on nothing)
  update public.accounts a set settled = true
   where a.user_id = v_user and not a.settled and a.garage is not null and public.shop_from() <= current_date
  returning a.device_id, a.garage ->> 'model' into v_device, v_model;
  if found then
    if v_model in ('1988', '1992', '2004', '2009', '2020', '2023') and (
      exists (select 1 from public.daily_players p where p.device_id = v_device and p.day < public.shop_from())
      or exists (select 1 from public.daily_laps l where l.device_id = v_device and l.day < public.shop_from())
    ) then
      insert into public.entitlements (user_id, item, source) values (v_user, 'car:' || v_model, 'legacy') on conflict do nothing;
    end if;
    -- one box a day played (BOXES in apps/web/src/game/holiday.ts; the boxes not here held a fact)
    select count(*) into v_days from (
      select day from public.daily_players where device_id = v_device and day between date '2026-12-18' and date '2026-12-31'
      union
      select day from public.daily_laps where device_id = v_device and day between date '2026-12-18' and date '2026-12-31') d;
    insert into public.entitlements (user_id, item, source)
      select v_user, b.item, 'advent'
        from (values (1, 'livery:evergreen'), (3, 'colour:holly'), (4, 'livery:frost'), (6, 'colour:snow'),
                     (8, 'livery:sweater'), (10, 'livery:special'), (12, 'colour:tinsel'), (14, 'livery:midnight')) b (box, item)
       where b.box <= v_days
      on conflict do nothing;
  end if;
  return coalesce((select array_agg(distinct e.item order by e.item) from public.entitlements e where e.user_id = v_user), '{}');
end;
$$;
revoke all on function public.my_items() from public, anon;
grant execute on function public.my_items() to authenticated;
