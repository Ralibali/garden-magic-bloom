create table public.garden_ai_counters (
  scope text primary key,
  window_start timestamptz not null,
  calls integer not null check (calls >= 0)
);
alter table public.garden_ai_counters enable row level security;
revoke all on public.garden_ai_counters from public, anon, authenticated;
grant all on public.garden_ai_counters to service_role;

-- Serialize reservations on the global row first so shortages never partially consume quotas.
create function public.reserve_garden_ai(p_user uuid, p_free_question boolean)
returns text language plpgsql security invoker set search_path = '' as $$
declare
  day_start timestamptz := date_trunc('day', now(), 'UTC');
  minute_start timestamptz := date_trunc('minute', now());
  local_day date := (now() at time zone 'Europe/Stockholm')::date;
  user_scope text := 'user/' || p_user::text;
  total_calls integer;
  user_calls integer;
begin
  if p_user is null then return 'invalid'; end if;
  insert into public.garden_ai_counters values ('global', day_start, 0) on conflict do nothing;
  select case when window_start = day_start then calls else 0 end into total_calls
    from public.garden_ai_counters where scope = 'global' for update;
  if total_calls >= 1500 then return 'global'; end if;

  insert into public.garden_ai_counters values (user_scope, minute_start, 0) on conflict do nothing;
  select case when window_start = minute_start then calls else 0 end into user_calls
    from public.garden_ai_counters where scope = user_scope for update;
  if user_calls >= 8 then return 'burst'; end if;

  if p_free_question then
    insert into public.gro_usage (user_id, usage_date, message_count)
      values (p_user, local_day, 1)
    on conflict (user_id, usage_date) do update
      set message_count = public.gro_usage.message_count + 1, updated_at = now()
      where public.gro_usage.message_count < 3;
    if not found then return 'free'; end if;
  end if;

  update public.garden_ai_counters set window_start = day_start, calls = total_calls + 1 where scope = 'global';
  update public.garden_ai_counters set window_start = minute_start, calls = user_calls + 1 where scope = user_scope;
  delete from public.garden_ai_counters where window_start < day_start;
  return 'ok';
end $$;
revoke all on function public.reserve_garden_ai(uuid, boolean) from public, anon, authenticated;
grant execute on function public.reserve_garden_ai(uuid, boolean) to service_role;
