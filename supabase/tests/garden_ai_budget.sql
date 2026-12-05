-- Run inside the isolated CI PostgreSQL instance. Roll back the fixture and counters.
begin;
create table public.gro_usage (
  user_id uuid not null, usage_date date not null, message_count integer not null,
  updated_at timestamptz default now(), primary key (user_id, usage_date)
);
\ir ../migrations/20261205125900_reserve_garden_ai.sql
do $$
declare
  a uuid := '00000000-0000-4000-8000-000000000001';
  b uuid := '00000000-0000-4000-8000-000000000002';
begin
  for i in 1..3 loop assert public.reserve_garden_ai(a, true) = 'ok'; end loop;
  assert public.reserve_garden_ai(a, true) = 'free';
  for i in 1..5 loop assert public.reserve_garden_ai(a, false) = 'ok'; end loop;
  assert public.reserve_garden_ai(a, false) = 'burst';
  assert public.reserve_garden_ai(b, false) = 'ok';
  update public.garden_ai_counters set window_start = now() - interval '2 minutes' where scope = 'user/' || a;
  assert public.reserve_garden_ai(a, false) = 'ok';
  update public.garden_ai_counters set calls = 1500 where scope = 'global';
  assert public.reserve_garden_ai(b, false) = 'global';
  update public.garden_ai_counters set window_start = now() - interval '2 days';
  assert public.reserve_garden_ai(b, false) = 'ok';
  assert not has_function_privilege('authenticated','public.reserve_garden_ai(uuid,boolean)','execute');
  assert not has_table_privilege('authenticated','public.garden_ai_counters','UPDATE');
end $$;
rollback;
