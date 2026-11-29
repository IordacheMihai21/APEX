-- Deep cut: five F1 questions a day, the rarer your right answer the more it scores. Each device's answer to each of the
-- day's questions is kept (anonymous id, the answer's name), so the game can say how many players gave the same one.
-- The app only sends answers its own list says are right; a wrong answer or a timeout sends nothing.

create table if not exists public.deep_cut_answers (
  day date not null,
  q smallint not null check (q between 0 and 4),
  device_id uuid not null,
  answer text not null check (char_length(answer) between 1 and 60),
  created_at timestamptz not null default now(),
  primary key (day, q, device_id)
);
create index if not exists deep_cut_answers_day_q_answer on public.deep_cut_answers (day, q, answer);
alter table public.deep_cut_answers enable row level security;
-- no policies: the table is reached only through the functions below

-- Record an answer (the first one stands) and say how it compares: players who gave it, everyone who answered, and the
-- most given answer with its count. Counts are of the other players, so the first player of the day sees zeros.
create or replace function public.deep_cut_answer(p_day date, p_device uuid, p_q integer, p_answer text)
returns table(same integer, total integer, top_answer text, top_count integer)
language plpgsql
security definer
set search_path = ''
as $$
begin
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
revoke all on function public.deep_cut_answer(date, uuid, integer, text) from public;
grant execute on function public.deep_cut_answer(date, uuid, integer, text) to anon, authenticated, service_role;

-- Keep a month of answers, then let them go (nightly, like the leaderboard).
create or replace function public.deep_cut_prune()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.deep_cut_answers where day < current_date - 30;
$$;
revoke all on function public.deep_cut_prune() from public;
select cron.schedule('prune-deep-cut', '27 3 * * *', $$select public.deep_cut_prune()$$);
