CREATE TABLE public.cron_secret_handoff (
  only_row boolean PRIMARY KEY DEFAULT true CHECK (only_row),
  value text NOT NULL
);
REVOKE ALL ON public.cron_secret_handoff FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.cron_secret_handoff ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.cron_secret_handoff IS 'Temporary: dropped in the next migration.';