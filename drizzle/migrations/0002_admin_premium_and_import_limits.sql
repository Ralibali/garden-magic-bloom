-- Premium administration that works and checks the admin role, referral
-- rewards for confirmed accounts, a cap on product imports, upload limits and
-- a daily Gro cap per account.
--
-- 1. The admin page called grant_premium_days (EXECUTE revoked in
--    20260712203956) and updated profiles directly, which the two
--    subscription triggers revert for anyone but the service role. None of the
--    three premium buttons changed anything. admin_set_premium checks the admin
--    role, marks its own update with a transaction-local setting, and both
--    triggers accept that mark. A PostgREST request cannot set it.
-- 2. get_user_activity_stats filters on has_role(auth.uid(), 'admin') itself,
--    but EXECUTE was revoked from authenticated, so the admin page lost it.
-- 3. Referral rewards were never paid: with e-mail confirmation on, the
--    sign-up screen has no session when it calls process_referral, and the
--    subscription triggers reverted grant_premium_days for API callers.
--    process_referral also accepted any user id. The referral is now recorded
--    from the sign-up metadata and paid once when the address is confirmed.
-- 4. reserve_product_import caps product imports (Firecrawl) per admin and
--    per day.
-- 5. Storage buckets get size and type limits. The previous limits are saved
--    so the rollback can restore them.
-- 6. Gro gets a daily cap per account, so one account cannot use the shared
--    daily AI budget.
--
-- Rollback: supabase/rollback/20261214230000_admin_premium_and_import_limits.rollback.sql

-- 1. Premium administration --------------------------------------------------
CREATE OR REPLACE FUNCTION public.prevent_subscription_selfmod()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only service_role and admin_set_premium can change subscription fields
  IF current_setting('role') != 'service_role'
     AND coalesce(current_setting('odlingsdagboken.premium_admin', true), '') <> 'on' THEN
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
  -- Allow service_role and admin_set_premium to update anything
  IF current_setting('role') = 'service_role'
     OR coalesce(current_setting('odlingsdagboken.premium_admin', true), '') = 'on' THEN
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

REVOKE EXECUTE ON FUNCTION public.prevent_subscription_selfmod() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.protect_subscription_fields() FROM PUBLIC, anon, authenticated;

-- Modes: 'days' extends premium from today or from the current end date,
-- 'lifetime' gives premium without an end date, 'free' removes premium.
CREATE OR REPLACE FUNCTION public.admin_set_premium(_user_id uuid, _mode text, _days integer DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_expires timestamptz;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin') THEN
    RAISE EXCEPTION 'Endast administratörer kan ändra premium.' USING ERRCODE = '42501';
  END IF;
  SELECT premium_expires_at INTO current_expires FROM public.profiles WHERE user_id = _user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Användaren finns inte.' USING ERRCODE = 'P0002';
  END IF;
  IF _mode = 'days' AND (_days IS NULL OR _days NOT BETWEEN 1 AND 3650) THEN
    RAISE EXCEPTION 'Ange mellan 1 och 3650 dagar.' USING ERRCODE = '22023';
  END IF;
  IF _mode NOT IN ('days', 'lifetime', 'free') THEN
    RAISE EXCEPTION 'Okänt läge: %', _mode USING ERRCODE = '22023';
  END IF;

  PERFORM set_config('odlingsdagboken.premium_admin', 'on', true);
  UPDATE public.profiles
  SET subscription_status = CASE WHEN _mode = 'free' THEN 'free' ELSE 'premium' END,
      premium_expires_at = CASE
        WHEN _mode = 'days' THEN greatest(coalesce(current_expires, now()), now()) + make_interval(days => _days)
        ELSE NULL
      END
  WHERE user_id = _user_id;
  PERFORM set_config('odlingsdagboken.premium_admin', '', true);
END;
$$;

REVOKE ALL ON FUNCTION public.admin_set_premium(uuid, text, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_set_premium(uuid, text, integer) TO authenticated, service_role;

-- 2. Admin activity stats ----------------------------------------------------
GRANT EXECUTE ON FUNCTION public.get_user_activity_stats() TO authenticated;

-- 3. Referral rewards for confirmed accounts --------------------------------
-- The sign-up form sends the code as user metadata. The referral is recorded
-- when the account is created and paid when the e-mail address is confirmed,
-- or at once if Auth created the account confirmed. Both parties get 7 days.
-- Rows that already exist keep rewarded = true and are never paid again.
-- process_referral stays for app versions that call it after sign-up.
DROP POLICY IF EXISTS "Users can insert referrals" ON public.referrals;

-- Adds days without shortening access: lifetime premium (no end date) is
-- left as it is, and an active end date is extended.
CREATE OR REPLACE FUNCTION public.grant_referral_days(_user_id uuid, _days integer)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  PERFORM set_config('odlingsdagboken.premium_admin', 'on', true);
  UPDATE public.profiles
  SET subscription_status = 'premium',
      premium_expires_at = greatest(coalesce(premium_expires_at, now()), now()) + make_interval(days => _days)
  WHERE user_id = _user_id
    AND NOT (subscription_status = 'premium' AND premium_expires_at IS NULL);
  PERFORM set_config('odlingsdagboken.premium_admin', '', true);
END;
$$;

CREATE OR REPLACE FUNCTION public.record_referral(_new_user_id uuid, _referral_code text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  code text := upper(btrim(coalesce(_referral_code, '')));
  referrer_id uuid;
BEGIN
  IF code = '' OR length(code) > 32 THEN RETURN false; END IF;
  SELECT user_id INTO referrer_id FROM public.profiles WHERE referral_code = code;
  IF referrer_id IS NULL OR referrer_id = _new_user_id THEN RETURN false; END IF;
  INSERT INTO public.referrals (referrer_user_id, referred_user_id, rewarded)
  VALUES (referrer_id, _new_user_id, false)
  ON CONFLICT (referred_user_id) DO NOTHING;
  IF NOT FOUND THEN RETURN false; END IF;
  UPDATE public.profiles SET referred_by = code WHERE user_id = _new_user_id;
  RETURN true;
END;
$$;

-- Pays a recorded referral once, and only for a confirmed address.
CREATE OR REPLACE FUNCTION public.grant_referral_reward(_new_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  referral public.referrals%ROWTYPE;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = _new_user_id AND email_confirmed_at IS NOT NULL) THEN
    RETURN false;
  END IF;
  UPDATE public.referrals SET rewarded = true
  WHERE referred_user_id = _new_user_id AND NOT rewarded
  RETURNING * INTO referral;
  IF NOT FOUND THEN RETURN false; END IF;
  PERFORM public.grant_referral_days(referral.referrer_user_id, 7);
  PERFORM public.grant_referral_days(_new_user_id, 7);
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.grant_referral_days(uuid, integer) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.record_referral(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.grant_referral_reward(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.grant_referral_days(uuid, integer) TO service_role;
GRANT EXECUTE ON FUNCTION public.record_referral(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.grant_referral_reward(uuid) TO service_role;

-- A failing referral must never stop a sign-up or a confirmation.
CREATE OR REPLACE FUNCTION public.handle_referral_on_auth_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  BEGIN
    IF TG_OP = 'INSERT' AND NEW.raw_user_meta_data ? 'referral_code' THEN
      PERFORM public.record_referral(NEW.id, NEW.raw_user_meta_data->>'referral_code');
    END IF;
    IF NEW.email_confirmed_at IS NOT NULL THEN
      PERFORM public.grant_referral_reward(NEW.id);
    END IF;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'referral for % not processed: %', NEW.id, SQLERRM;
  END;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.handle_referral_on_auth_user() FROM PUBLIC, anon, authenticated;

-- Runs after on_auth_user_created (names sort), so the profile exists.
DROP TRIGGER IF EXISTS on_auth_user_referral ON auth.users;
CREATE TRIGGER on_auth_user_referral
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_referral_on_auth_user();
DROP TRIGGER IF EXISTS on_auth_user_referral_confirmed ON auth.users;
CREATE TRIGGER on_auth_user_referral_confirmed
  AFTER UPDATE OF email_confirmed_at ON auth.users
  FOR EACH ROW
  WHEN (OLD.email_confirmed_at IS NULL AND NEW.email_confirmed_at IS NOT NULL)
  EXECUTE FUNCTION public.handle_referral_on_auth_user();

-- Older app versions call this right after sign-up. Only the caller's own
-- account, created in the last 24 hours; paid now only if confirmed.
CREATE OR REPLACE FUNCTION public.process_referral(_referral_code TEXT, _new_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF current_setting('role') <> 'service_role'
     AND (auth.uid() IS NULL OR auth.uid() <> _new_user_id) THEN
    RETURN false;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = _new_user_id AND created_at > now() - interval '24 hours'
  ) THEN
    RETURN false;
  END IF;
  IF NOT public.record_referral(_new_user_id, _referral_code) THEN RETURN false; END IF;
  PERFORM public.grant_referral_reward(_new_user_id);
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.process_referral(text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.process_referral(text, uuid) TO authenticated;

-- 4. Product import cap -------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_import_usage (
  scope text NOT NULL,
  window_start timestamptz NOT NULL,
  request_count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (scope, window_start)
);
ALTER TABLE public.product_import_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_import_usage FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.product_import_usage TO service_role;

-- 30 imports per user and hour, 200 in total per day. Returns false at the cap.
CREATE OR REPLACE FUNCTION public.reserve_product_import(p_user uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  user_count integer;
  all_count integer;
BEGIN
  IF p_user IS NULL THEN RETURN false; END IF;
  DELETE FROM public.product_import_usage WHERE window_start < now() - interval '2 days';

  INSERT INTO public.product_import_usage (scope, window_start, request_count)
  VALUES ('all', date_trunc('day', now()), 1)
  ON CONFLICT (scope, window_start) DO UPDATE SET request_count = product_import_usage.request_count + 1
  RETURNING request_count INTO all_count;
  IF all_count > 200 THEN RETURN false; END IF;

  INSERT INTO public.product_import_usage (scope, window_start, request_count)
  VALUES ('user:' || p_user, date_trunc('hour', now()), 1)
  ON CONFLICT (scope, window_start) DO UPDATE SET request_count = product_import_usage.request_count + 1
  RETURNING request_count INTO user_count;
  RETURN user_count <= 30;
END;
$$;

REVOKE ALL ON FUNCTION public.reserve_product_import(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_product_import(uuid) TO service_role;

-- 5. Upload limits ------------------------------------------------------------
-- The current limits are saved first so the rollback can restore them,
-- custom values included. A second run keeps the first saved values.
CREATE SCHEMA IF NOT EXISTS migration_backup;
REVOKE ALL ON SCHEMA migration_backup FROM PUBLIC;
CREATE TABLE IF NOT EXISTS migration_backup.storage_bucket_settings (
  migration text NOT NULL,
  bucket_id text NOT NULL,
  file_size_limit bigint,
  allowed_mime_types text[],
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (migration, bucket_id)
);
ALTER TABLE migration_backup.storage_bucket_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON migration_backup.storage_bucket_settings FROM PUBLIC;
INSERT INTO migration_backup.storage_bucket_settings (migration, bucket_id, file_size_limit, allowed_mime_types)
SELECT '20261214230000', id, file_size_limit, allowed_mime_types
FROM storage.buckets
WHERE id IN ('plant-photos', 'blog-images', 'seo-plant-images', 'email-assets')
ON CONFLICT (migration, bucket_id) DO NOTHING;

-- Garden photos: phones may send HEIC, and the app accepts up to 15 MB.
UPDATE storage.buckets
SET file_size_limit = 15728640,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'image/avif']
WHERE id = 'plant-photos';

-- Public buckets that only admins and server functions write to. No SVG:
-- a public SVG can carry script.
UPDATE storage.buckets
SET file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
WHERE id IN ('blog-images', 'seo-plant-images', 'email-assets');

-- 6. Gro: a daily cap per user ---------------------------------------------
-- Before: 3 free questions a day, 8 calls a minute per user and 1500 calls a
-- day for everyone together. One account could use the shared daily budget
-- and stop Gro for all other users. Now each account also has 150 AI calls a
-- day (UTC) across Gro, photo analysis, daily tips and weekly insights.
CREATE OR REPLACE FUNCTION public.reserve_garden_ai(p_user uuid, p_free_question boolean)
RETURNS text LANGUAGE plpgsql SECURITY INVOKER SET search_path = '' AS $$
DECLARE
  day_start timestamptz := date_trunc('day', now(), 'UTC');
  minute_start timestamptz := date_trunc('minute', now());
  local_day date := (now() at time zone 'Europe/Stockholm')::date;
  user_scope text := 'user/' || p_user::text;
  user_day_scope text := 'user-day/' || p_user::text;
  total_calls integer;
  user_calls integer;
  user_day_calls integer;
BEGIN
  IF p_user IS NULL THEN RETURN 'invalid'; END IF;
  INSERT INTO public.garden_ai_counters VALUES ('global', day_start, 0) ON CONFLICT DO NOTHING;
  SELECT CASE WHEN window_start = day_start THEN calls ELSE 0 END INTO total_calls
    FROM public.garden_ai_counters WHERE scope = 'global' FOR UPDATE;
  IF total_calls >= 1500 THEN RETURN 'global'; END IF;

  INSERT INTO public.garden_ai_counters VALUES (user_day_scope, day_start, 0) ON CONFLICT DO NOTHING;
  SELECT CASE WHEN window_start = day_start THEN calls ELSE 0 END INTO user_day_calls
    FROM public.garden_ai_counters WHERE scope = user_day_scope FOR UPDATE;
  IF user_day_calls >= 150 THEN RETURN 'daily'; END IF;

  INSERT INTO public.garden_ai_counters VALUES (user_scope, minute_start, 0) ON CONFLICT DO NOTHING;
  SELECT CASE WHEN window_start = minute_start THEN calls ELSE 0 END INTO user_calls
    FROM public.garden_ai_counters WHERE scope = user_scope FOR UPDATE;
  IF user_calls >= 8 THEN RETURN 'burst'; END IF;

  IF p_free_question THEN
    INSERT INTO public.gro_usage (user_id, usage_date, message_count)
      VALUES (p_user, local_day, 1)
    ON CONFLICT (user_id, usage_date) DO UPDATE
      SET message_count = public.gro_usage.message_count + 1, updated_at = now()
      WHERE public.gro_usage.message_count < 3;
    IF NOT FOUND THEN RETURN 'free'; END IF;
  END IF;

  UPDATE public.garden_ai_counters SET window_start = day_start, calls = total_calls + 1 WHERE scope = 'global';
  UPDATE public.garden_ai_counters SET window_start = day_start, calls = user_day_calls + 1 WHERE scope = user_day_scope;
  UPDATE public.garden_ai_counters SET window_start = minute_start, calls = user_calls + 1 WHERE scope = user_scope;
  DELETE FROM public.garden_ai_counters WHERE window_start < day_start;
  RETURN 'ok';
END $$;
REVOKE ALL ON FUNCTION public.reserve_garden_ai(uuid, boolean) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reserve_garden_ai(uuid, boolean) TO service_role;
