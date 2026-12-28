-- Rollback for 20261214230000_admin_premium_and_import_limits.sql.
-- Restores both subscription triggers, process_referral and reserve_garden_ai
-- as they were, removes admin_set_premium, the referral triggers and the
-- product import cap, takes the activity stats away from authenticated again
-- and restores the bucket limits saved by the migration.
-- Referral rows stay. Referrals recorded but not yet paid keep
-- rewarded = false and are not paid after rollback; list them with
--   select referrer_user_id, referred_user_id from public.referrals where not rewarded;
-- Deploy the previous frontend and scrape-product with it: the admin buttons
-- and product import depend on the functions removed here.

CREATE OR REPLACE FUNCTION public.prevent_subscription_selfmod()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only service_role can change subscription fields
  IF current_setting('role') != 'service_role' THEN
    NEW.subscription_status := OLD.subscription_status;
    NEW.premium_expires_at := OLD.premium_expires_at;
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.protect_subscription_fields()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Allow service_role to update anything
  IF current_setting('role') = 'service_role' THEN
    RETURN NEW;
  END IF;
  
  -- For non-service-role, prevent changes to subscription fields
  IF NEW.subscription_status IS DISTINCT FROM OLD.subscription_status THEN
    NEW.subscription_status := OLD.subscription_status;
  END IF;
  IF NEW.premium_expires_at IS DISTINCT FROM OLD.premium_expires_at THEN
    NEW.premium_expires_at := OLD.premium_expires_at;
  END IF;
  
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.process_referral(_referral_code TEXT, _new_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  referrer_id UUID;
BEGIN
  -- Find who owns this referral code
  SELECT user_id INTO referrer_id FROM public.profiles WHERE referral_code = _referral_code;
  IF referrer_id IS NULL THEN RETURN false; END IF;
  IF referrer_id = _new_user_id THEN RETURN false; END IF;
  
  -- Check not already referred
  IF EXISTS (SELECT 1 FROM public.referrals WHERE referred_user_id = _new_user_id) THEN RETURN false; END IF;
  
  -- Record referral
  INSERT INTO public.referrals (referrer_user_id, referred_user_id, rewarded) VALUES (referrer_id, _new_user_id, true);
  
  -- Save referred_by on profile
  UPDATE public.profiles SET referred_by = _referral_code WHERE user_id = _new_user_id;
  
  -- Grant 7 days to both
  PERFORM public.grant_premium_days(referrer_id, 7);
  PERFORM public.grant_premium_days(_new_user_id, 7);
  
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_referral(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_referral(text, uuid) TO authenticated;

DROP TRIGGER IF EXISTS on_auth_user_referral ON auth.users;
DROP TRIGGER IF EXISTS on_auth_user_referral_confirmed ON auth.users;
DROP FUNCTION IF EXISTS public.handle_referral_on_auth_user();
DROP FUNCTION IF EXISTS public.grant_referral_reward(uuid);
DROP FUNCTION IF EXISTS public.record_referral(uuid, text);
DROP FUNCTION IF EXISTS public.grant_referral_days(uuid, integer);
DROP POLICY IF EXISTS "Users can insert referrals" ON public.referrals;
CREATE POLICY "Users can insert referrals"
  ON public.referrals FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = referred_user_id);

DROP FUNCTION IF EXISTS public.admin_set_premium(uuid, text, integer);
DROP FUNCTION IF EXISTS public.reserve_product_import(uuid);
DROP TABLE IF EXISTS public.product_import_usage;
REVOKE EXECUTE ON FUNCTION public.get_user_activity_stats() FROM authenticated;

-- Restore the bucket limits saved by the migration, custom values included.
DO $$
BEGIN
  IF to_regclass('migration_backup.storage_bucket_settings') IS NULL THEN
    RAISE NOTICE 'No saved bucket settings; bucket limits left unchanged.';
    RETURN;
  END IF;
  UPDATE storage.buckets b
  SET file_size_limit = s.file_size_limit,
      allowed_mime_types = s.allowed_mime_types
  FROM migration_backup.storage_bucket_settings s
  WHERE s.migration = '20261214230000' AND s.bucket_id = b.id;
  DELETE FROM migration_backup.storage_bucket_settings WHERE migration = '20261214230000';
  IF NOT EXISTS (SELECT 1 FROM migration_backup.storage_bucket_settings) THEN
    DROP TABLE migration_backup.storage_bucket_settings;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'migration_backup'
  ) THEN
    DROP SCHEMA migration_backup;
  END IF;
END
$$;

-- reserve_garden_ai as in 20261205125900_reserve_garden_ai.sql. The per-user
-- day counters it leaves behind are removed with the next day's cleanup.
create or replace function public.reserve_garden_ai(p_user uuid, p_free_question boolean)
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
