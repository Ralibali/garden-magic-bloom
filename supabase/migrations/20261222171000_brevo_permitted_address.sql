-- Re-read the current profile, every choice for this address and all
-- suppressions in a single statement immediately before a transfer.
-- Only service_role may call this read-only function. It cannot elevate rights.
create function public.brevo_permitted_address(
  p_lead_id uuid, p_user_id uuid, p_calendar_id text
) returns text
language sql stable security invoker set search_path = ''
as $$
  with candidate as (
    select lower(btrim(l.email)) as address
    from public.public_leads l
    where l.id = p_lead_id
      and l.converted_user_id = p_user_id
      and l.calendar_message_id = p_calendar_id
      and l.email !~ '[[:space:]]'
  )
  select c.address from candidate c
  where not exists (
    select 1 from public.suppressed_emails s
    where lower(regexp_replace(s.email, '^[[:space:]]+|[[:space:]]+$', '', 'g')) = c.address
  )
  and (
    select count(*) = 1 and count(*) filter (where p.user_id = p_user_id) = 1
    from public.profiles p
    where lower(regexp_replace(p.email, '^[[:space:]]+|[[:space:]]+$', '', 'g')) = c.address
  )
  and (
    select bool_and((
      l.consent_marketing is true
      and l.source = 'sakalender'
      and l.calendar_message_id ~* '^sakalender-[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$'
      and l.created_at >= timestamptz '2026-11-11 00:00:00+00'
      and l.created_at <= l.converted_at
      and l.converted_at <= now()
      and l.converted_user_id = p_user_id
      and l.synced_to_brevo_at is null
    ) is true)
    from public.public_leads l
    where lower(regexp_replace(l.email, '^[[:space:]]+|[[:space:]]+$', '', 'g')) = c.address
  );
$$;

revoke all on function public.brevo_permitted_address(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.brevo_permitted_address(uuid, uuid, text) to service_role;
