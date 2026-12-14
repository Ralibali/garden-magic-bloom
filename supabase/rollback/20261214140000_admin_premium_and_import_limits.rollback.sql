-- Rollback for 20261214140000_admin_premium_and_import_limits.sql.
-- Restores both subscription triggers and process_referral as they were,
-- removes admin_set_premium and the product import cap, takes the activity
-- stats away from authenticated again and removes the bucket limits.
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

DROP FUNCTION IF EXISTS public.admin_set_premium(uuid, text, integer);
DROP FUNCTION IF EXISTS public.reserve_product_import(uuid);
DROP TABLE IF EXISTS public.product_import_usage;
REVOKE EXECUTE ON FUNCTION public.get_user_activity_stats() FROM authenticated;

UPDATE storage.buckets
SET file_size_limit = NULL,
    allowed_mime_types = NULL
WHERE id IN ('plant-photos', 'blog-images', 'seo-plant-images', 'email-assets');
