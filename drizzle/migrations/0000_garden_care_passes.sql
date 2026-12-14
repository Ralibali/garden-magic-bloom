-- The managed migration runner supplies the transaction boundary.

-- Caretakers receive a short-lived capability, never garden membership.
create schema if not exists garden_care_private;
revoke all on schema garden_care_private from public, anon, authenticated;

create table garden_care_private.passes (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique check (length(token_hash) = 64),
  title text not null check (length(trim(title)) between 1 and 80),
  starts_on date not null,
  ends_on date not null check (ends_on >= starts_on and ends_on - starts_on <= 89),
  instructions text not null default '' check (length(instructions) <= 1800),
  contact text not null default '' check (length(contact) <= 250),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index garden_care_passes_owner on garden_care_private.passes(owner_id, created_at desc);
create table garden_care_private.tasks (
  id uuid primary key default gen_random_uuid(),
  pass_id uuid not null references garden_care_private.passes(id) on delete cascade,
  bed_id uuid references public.beds(id) on delete set null,
  bed_name text not null,
  timing text not null check (timing in ('morning', 'evening')),
  instruction text not null check (length(trim(instruction)) between 1 and 600),
  position integer not null,
  unique(pass_id, bed_id, timing),
  unique(pass_id, id)
);
create table garden_care_private.rounds (
  pass_id uuid not null,
  task_id uuid not null,
  care_day date not null,
  outcome text not null check (outcome in ('watered', 'checked', 'problem')),
  note text not null default '' check (length(note) <= 600),
  completed_at timestamptz not null default now(),
  primary key(pass_id, task_id, care_day),
  foreign key(pass_id, task_id) references garden_care_private.tasks(pass_id, id) on delete cascade
);
alter table garden_care_private.passes enable row level security;
alter table garden_care_private.tasks enable row level security;
alter table garden_care_private.rounds enable row level security;
revoke all on all tables in schema garden_care_private from public, anon, authenticated;

create function public.create_garden_care_pass(
  p_title text, p_starts_on date, p_ends_on date,
  p_instructions text, p_contact text, p_tasks jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner uuid := auth.uid();
  today date;
  token text;
  pass_id uuid;
  task jsonb;
  bed public.beds;
  position integer := 0;
begin
  if owner is null then raise exception 'Logga in först'; end if;
  -- Validate against the clock after a possible lock wait across midnight.
  perform pg_advisory_xact_lock(hashtextextended('garden-care:' || owner::text, 0));
  today := (clock_timestamp() at time zone 'Europe/Stockholm')::date;
  if p_title is null or length(trim(p_title)) not between 1 and 80
    or p_starts_on is null or p_ends_on is null
    or p_starts_on < today or p_starts_on > today + 366
    or p_ends_on < p_starts_on or p_ends_on - p_starts_on > 89
    or p_instructions is null or length(p_instructions) > 1800
    or p_contact is null or length(p_contact) > 250 then
    raise exception 'Kontrollera namn, datum och instruktioner';
  end if;
  if p_tasks is null or jsonb_typeof(p_tasks) <> 'array' then
    raise exception 'Välj mellan en och trettio uppgifter';
  end if;
  if jsonb_array_length(p_tasks) not between 1 and 30 then
    raise exception 'Välj mellan en och trettio uppgifter';
  end if;
  -- Serialize creation per owner so concurrent requests cannot bypass the cap.
  if (select count(*) from garden_care_private.passes p
      where p.owner_id = owner and p.revoked_at is null and p.ends_on >= today) >= 20 then
    raise exception 'Du har redan tjugo giltiga pass. Återkalla ett först.';
  end if;
  token := replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into garden_care_private.passes(owner_id, token_hash, title, starts_on, ends_on, instructions, contact)
    values(owner, encode(sha256(convert_to(token, 'UTF8')), 'hex'), trim(p_title),
      p_starts_on, p_ends_on, trim(p_instructions), trim(p_contact)) returning id into pass_id;
  for task in select value from jsonb_array_elements(p_tasks) loop
    if jsonb_typeof(task) <> 'object' or task->>'bed_id' is null
      or coalesce(task->>'timing', '') not in ('morning', 'evening')
      or length(trim(coalesce(task->>'instruction', ''))) not between 1 and 600 then
      raise exception 'Varje uppgift behöver en egen odlingsplats, tid och instruktion';
    end if;
    select * into bed from public.beds b where b.id = (task->>'bed_id')::uuid and b.user_id = owner for share;
    if not found then raise exception 'Du kan bara dela odlingsplatser som du själv äger'; end if;
    insert into garden_care_private.tasks(pass_id, bed_id, bed_name, timing, instruction, position)
      values(pass_id, bed.id, bed.name, task->>'timing', trim(task->>'instruction'), position);
    position := position + 1;
  end loop;
  return jsonb_build_object('id', pass_id, 'token', token);
end;
$$;

create function public.list_garden_care_passes() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  if auth.uid() is null then raise exception 'Logga in först'; end if;
  select coalesce(jsonb_agg(row_to_json(result_rows)), '[]'::jsonb) into result from (
    select p.id, p.title, p.starts_on, p.ends_on, p.revoked_at, p.created_at,
      (select count(*) from garden_care_private.tasks t where t.pass_id = p.id) as task_count,
      coalesce((select jsonb_agg(row_to_json(recent)) from (
        select t.bed_name, t.timing, r.care_day, r.outcome, r.note, r.completed_at
        from garden_care_private.rounds r join garden_care_private.tasks t on t.id = r.task_id
        where r.pass_id = p.id order by r.completed_at desc, t.position limit 20
      ) recent), '[]'::jsonb) as recent_rounds
    from garden_care_private.passes p where p.owner_id = auth.uid()
    order by p.created_at desc limit 50
  ) result_rows;
  return result;
end;
$$;

create function public.revoke_garden_care_pass(p_pass_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Logga in först'; end if;
  update garden_care_private.passes set revoked_at = coalesce(revoked_at, now())
    where id = p_pass_id and owner_id = auth.uid();
  if not found then raise exception 'Passet kunde inte återkallas'; end if;
end;
$$;

create function public.read_garden_care_pass(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare pass garden_care_private.passes; today date := (clock_timestamp() at time zone 'Europe/Stockholm')::date;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then return null; end if;
  select * into pass from garden_care_private.passes p
    where p.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if not found or pass.revoked_at is not null or today > pass.ends_on then return null; end if;
  if today < pass.starts_on then
    return jsonb_build_object('status', 'scheduled', 'starts_on', pass.starts_on, 'ends_on', pass.ends_on);
  end if;
  return jsonb_build_object('status', 'active', 'title', pass.title, 'today', today,
    'starts_on', pass.starts_on, 'ends_on', pass.ends_on, 'instructions', pass.instructions, 'contact', pass.contact,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'bed_name', t.bed_name,
      'timing', t.timing, 'instruction', t.instruction, 'completion',
      case when r.task_id is null then null else jsonb_build_object('outcome', r.outcome, 'note', r.note, 'completed_at', r.completed_at) end)
      order by t.position) from garden_care_private.tasks t
      join public.beds b on b.id = t.bed_id and b.user_id = pass.owner_id
      left join garden_care_private.rounds r on r.task_id = t.id and r.care_day = today
      where t.pass_id = pass.id), '[]'::jsonb));
end;
$$;

create function public.complete_garden_care_task(p_token text, p_task_id uuid, p_day date, p_outcome text, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare pass garden_care_private.passes; result jsonb; today date;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' then raise exception 'Länken är inte giltig'; end if;
  -- Revocation and completion use the same row lock. Replays never overwrite a first result.
  select * into pass from garden_care_private.passes p
    where p.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex') for update;
  today := (clock_timestamp() at time zone 'Europe/Stockholm')::date;
  if not found or pass.revoked_at is not null or today not between pass.starts_on and pass.ends_on then
    raise exception 'Passet är inte giltigt längre';
  end if;
  if p_day is null or p_day <> today then raise exception 'Dagen har ändrats. Hämta passet igen.'; end if;
  if p_outcome is null or p_outcome not in ('watered', 'checked', 'problem')
    or p_note is null or length(p_note) > 600
    or (p_outcome = 'problem' and length(trim(p_note)) = 0) then
    raise exception 'Välj ett resultat och beskriv eventuella problem';
  end if;
  if not exists(select 1 from garden_care_private.tasks t join public.beds b on b.id = t.bed_id
    where t.id = p_task_id and t.pass_id = pass.id and b.user_id = pass.owner_id) then
    raise exception 'Uppgiften hör inte till passet';
  end if;
  insert into garden_care_private.rounds(pass_id, task_id, care_day, outcome, note)
    values(pass.id, p_task_id, today, p_outcome, trim(p_note)) on conflict do nothing;
  select jsonb_build_object('outcome', r.outcome, 'note', r.note, 'completed_at', r.completed_at) into result
    from garden_care_private.rounds r where r.pass_id = pass.id and r.task_id = p_task_id and r.care_day = today;
  return result;
end;
$$;

revoke all on function public.create_garden_care_pass(text,date,date,text,text,jsonb),
  public.list_garden_care_passes(), public.revoke_garden_care_pass(uuid),
  public.read_garden_care_pass(text), public.complete_garden_care_task(text,uuid,date,text,text)
  from public, anon, authenticated;
grant execute on function public.create_garden_care_pass(text,date,date,text,text,jsonb),
  public.list_garden_care_passes(), public.revoke_garden_care_pass(uuid) to authenticated;
grant execute on function public.read_garden_care_pass(text),
  public.complete_garden_care_task(text,uuid,date,text,text) to anon, authenticated;
