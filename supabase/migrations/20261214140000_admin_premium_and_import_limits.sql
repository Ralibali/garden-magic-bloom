-- Premium administration that works and checks the admin role, referral
-- calls limited to the caller, a cap on product imports and upload limits.
--
-- 1. The admin page called grant_premium_days (EXECUTE revoked in
--    20260712203956) and updated profiles directly, which the two
--    subscription triggers revert for anyone but the service role. None of the
--    three premium buttons changed anything. admin_set_premium checks the admin
--    role, marks its own update with a transaction-local setting, and both
--    triggers accept that mark. A PostgREST request cannot set it.
-- 2. get_user_activity_stats filters on has_role(auth.uid(), 'admin') itself,
--    but EXECUTE was revoked from authenticated, so the admin page lost it.
-- 3. process_referral accepted any user id. It now only accepts the caller's
--    own account, created in the last 24 hours.
-- 4. reserve_product_import caps product imports (Firecrawl) per admin and
--    per day.
-- 5. Storage buckets get size and type limits.
--
-- Rollback: supabase/rollback/20261214140000_admin_premium_and_import_limits.rollback.sql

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

-- 3. Referrals only for the caller's own new account ------------------------
CREATE OR REPLACE FUNCTION public.process_referral(_referral_code TEXT, _new_user_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  referrer_id UUID;
BEGIN
  IF current_setting('role') <> 'service_role'
     AND (auth.uid() IS NULL OR auth.uid() <> _new_user_id) THEN
    RETURN false;
  END IF;
  -- The sign-up screen calls this right after registration.
  IF NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE user_id = _new_user_id AND created_at > now() - interval '24 hours'
  ) THEN
    RETURN false;
  END IF;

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
