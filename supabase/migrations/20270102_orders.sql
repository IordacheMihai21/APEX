-- What the garage's shop sells, and who paid for what. The price is read here, never from the browser, and a pack opens only
-- when Stripe's signed message arrives (functions/stripe-webhook), never because someone reached the "thank you" address.
create table public.packs (
  id text primary key,
  cents integer not null check (cents > 0),
  items text[] not null
);
-- the same list as apps/web/src/shop.ts, which shows it (supabase/tests/payments.test.ts holds them together)
insert into public.packs (id, cents, items)
  select y, 499, array['car:' || y, 'nose:' || y, 'rearWing:' || y, 'rims:' || y] from unnest(array['1988', '1992', '2004', '2009', '2020', '2023']) y;
insert into public.packs (id, cents, items) values
  ('christmas', 299, array['livery:evergreen', 'livery:candy', 'livery:frost', 'livery:sweater', 'livery:special', 'livery:midnight', 'colour:holly', 'colour:snow', 'colour:tinsel']);

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  -- null once the account is deleted: the payment itself has to stay on record
  user_id uuid references public.accounts (user_id) on delete set null,
  pack text not null,
  items text[] not null,
  cents integer not null,
  -- 'open' (at the till), 'closed' (left, refused or replaced by another), 'paid', 'refunded', 'disputed' (the bank took the
  -- money back), 'won' (and gave it back again: as good as paid)
  status text not null default 'open' check (status in ('open', 'closed', 'paid', 'refunded', 'disputed', 'won')),
  -- when they agreed to have it at once, and so to lose the 14 days to withdraw
  agreed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  paid_at timestamptz,
  session_id text unique,
  payment_intent text unique
);
create index orders_user on public.orders (user_id, created_at);

-- Stripe may send one message several times: each is applied once.
create table public.payment_events (
  id text primary key,
  type text not null,
  created_at timestamptz not null default now()
);
alter table public.packs enable row level security;
alter table public.orders enable row level security;
alter table public.payment_events enable row level security;
revoke all on table public.packs, public.orders, public.payment_events from public, anon, authenticated;

-- The signed-in player wants a pack ('all': the six cars, for less the more of them they have). Answers with the order and its
-- price, and the till pages of their other unpaid orders, to be shut: two open at once could both be paid.
create function public.start_order(p_pack text, p_agreed boolean)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare v_user uuid := auth.uid(); v_owned text[]; v_items text[]; v_cents integer; v_whole integer; v_order public.orders; v_old text[];
begin
  perform 1 from public.accounts a where a.user_id = v_user for update;
  if not found then raise insufficient_privilege using message = 'account'; end if;
  if coalesce(public.shop_from() > current_date, true) then return jsonb_build_object('status', 'closed'); end if;
  if p_agreed is not true then return jsonb_build_object('status', 'agree'); end if;
  if public.take_submit_slot('o:' || v_user, 86400, 60) is not true then return jsonb_build_object('status', 'wait'); end if;
  v_owned := public.my_items();
  if p_pack = 'all' then
    select count(*) filter (where p.items <@ v_owned) into v_whole from public.packs p where p.id <> 'christmas';
    if v_whole >= 5 then return jsonb_build_object('status', 'owned'); end if;
    v_cents := (array[1999, 1699, 1399, 1099, 799])[v_whole + 1];
    -- (not the packs they have whole: a refund of one of those must still take it back)
    select array_agg(x order by x) into v_items from public.packs p, unnest(p.items) x where p.id <> 'christmas' and not p.items <@ v_owned;
  else
    select p.cents, p.items into v_cents, v_items from public.packs p where p.id = p_pack;
    if v_cents is null then return jsonb_build_object('status', 'unknown'); end if;
    if v_items <@ v_owned then return jsonb_build_object('status', 'owned'); end if;
  end if;

  delete from public.orders o where o.user_id = v_user and o.status = 'closed' and o.created_at < now() - interval '30 days';
  -- pressed twice, or back from the till: the same order, so the same page (while it still has half an hour to run)
  select * into v_order from public.orders o
   where o.user_id = v_user and o.status = 'open' and o.pack = p_pack and o.cents = v_cents and o.items = v_items and o.created_at > now() - interval '25 minutes'
   order by o.created_at desc limit 1;
  if v_order.id is null then
    insert into public.orders (user_id, pack, items, cents) values (v_user, p_pack, v_items, v_cents) returning * into v_order;
  end if;
  with shut as (update public.orders o set status = 'closed' where o.user_id = v_user and o.status = 'open' and o.id <> v_order.id returning o.session_id)
  select coalesce(array_agg(s.session_id) filter (where s.session_id is not null), '{}') into v_old from shut s;
  return jsonb_build_object('status', 'ok', 'order', v_order.id, 'cents', v_cents, 'session', v_order.session_id, 'whole', coalesce(v_whole, 0), 'created', floor(extract(epoch from v_order.created_at)), 'shut', to_jsonb(v_old));
end;
$$;

create function public.order_session(p_order uuid, p_session text)
returns void language sql set search_path = ''
as $$
  update public.orders set session_id = p_session where id = p_order;
$$;

-- Paid, as Stripe says it. 'done', 'seen' (this message was applied before) or 'late' (already given back). Whatever state the
-- order was in, a payment that arrived opens it, unless it was returned first: messages can come in any order.
create function public.pay_order(p_event text, p_type text, p_order uuid, p_session text, p_intent text, p_cents integer, p_currency text)
returns text language plpgsql set search_path = ''
as $$
declare v_order public.orders;
begin
  insert into public.payment_events (id, type) values (p_event, p_type) on conflict do nothing;
  if not found then return 'seen'; end if;
  select * into v_order from public.orders o where o.id = p_order for update;
  if v_order.id is null then raise exception 'no order %', p_order; end if;
  if v_order.cents <> p_cents or p_currency <> 'eur' then raise exception 'order % costs % cents, paid % %', p_order, v_order.cents, p_cents, p_currency; end if;
  update public.orders set session_id = p_session, payment_intent = p_intent, paid_at = coalesce(paid_at, now()),
         status = case when status in ('open', 'closed') then 'paid' else status end
   where id = p_order returning * into v_order;
  if v_order.status not in ('paid', 'won') then return 'late'; end if;
  insert into public.entitlements (user_id, item, source)
    select v_order.user_id, x, 'purchase' from unnest(v_order.items) x where v_order.user_id is not null
    on conflict do nothing;
  return 'done';
end;
$$;

-- The money went back ('refunded', or 'disputed' through the bank), or the bank returned it ('won'), or the till page ended
-- unpaid ('closed'). What the order opened locks again, except what another paid order holds or the player won or was given.
create function public.change_order(p_event text, p_type text, p_order uuid, p_status text)
returns text language plpgsql set search_path = ''
as $$
declare v_order public.orders;
begin
  insert into public.payment_events (id, type) values (p_event, p_type) on conflict do nothing;
  if not found then return 'seen'; end if;
  update public.orders o set status = p_status
   where o.id = p_order and case p_status
     when 'closed' then o.status = 'open'
     when 'won' then o.status in ('paid', 'disputed')
     when 'disputed' then o.status in ('open', 'closed', 'paid')
     when 'refunded' then true else false end
  returning * into v_order;
  if v_order.id is null then return 'kept'; end if;
  if p_status = 'won' then
    insert into public.entitlements (user_id, item, source)
      select v_order.user_id, x, 'purchase' from unnest(v_order.items) x where v_order.user_id is not null
      on conflict do nothing;
  elsif p_status in ('refunded', 'disputed') then
    delete from public.entitlements e
     where e.user_id = v_order.user_id and e.source = 'purchase' and e.item = any (v_order.items)
       and not exists (select 1 from public.orders o where o.user_id = v_order.user_id and o.status in ('paid', 'won') and e.item = any (o.items));
  end if;
  return 'done';
end;
$$;

-- The signed-in player's payments, newest first.
create function public.my_orders()
returns table (id uuid, pack text, cents integer, status text, paid_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.pack, o.cents, o.status, o.paid_at from public.orders o
   where o.user_id = auth.uid() and o.paid_at is not null order by o.paid_at desc;
$$;

revoke all on function public.order_session(uuid, text), public.pay_order(text, text, uuid, text, text, integer, text), public.change_order(text, text, uuid, text) from public, anon, authenticated;
grant execute on function public.order_session(uuid, text), public.pay_order(text, text, uuid, text, text, integer, text), public.change_order(text, text, uuid, text) to service_role;
grant select, insert, update, delete on public.orders, public.payment_events, public.entitlements to service_role;
revoke all on function public.start_order(text, boolean), public.my_orders() from public, anon;
grant execute on function public.start_order(text, boolean), public.my_orders() to authenticated;
