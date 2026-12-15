-- The managed migration runner supplies the transaction boundary.
-- Export one complete owned pass per page, including history beyond the UI's
-- 20 latest rounds. Never export the link hash or another account's records.
create index garden_care_tasks_bed on garden_care_private.tasks(bed_id);
create function public.export_garden_care_passes(p_after uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Logga in för att hämta dina uppgifter'; end if;
  return coalesce((select jsonb_agg(to_jsonb(p) - 'owner_id' - 'token_hash' || jsonb_build_object(
    'tasks', coalesce((select jsonb_agg(to_jsonb(t) - 'pass_id' order by t.position)
      from garden_care_private.tasks t where t.pass_id=p.id), '[]'::jsonb),
    'rounds', coalesce((select jsonb_agg(to_jsonb(r) - 'pass_id' order by r.care_day,r.task_id)
      from garden_care_private.rounds r where r.pass_id=p.id), '[]'::jsonb)
  ) order by p.id) from (
    select * from garden_care_private.passes where owner_id=auth.uid()
      and (p_after is null or id>p_after) order by id limit 1
  ) p), '[]'::jsonb);
end;
$$;
revoke all on function public.export_garden_care_passes(uuid) from public, anon, authenticated;
grant execute on function public.export_garden_care_passes(uuid) to authenticated;
