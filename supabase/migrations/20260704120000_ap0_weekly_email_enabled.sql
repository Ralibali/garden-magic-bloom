-- Veckomejlet är avstängt tills användaren slår på det själv.
-- Den tidigare versionen slog på mejlet för alla. Den kördes aldrig i den skarpa databasen.
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS weekly_email_enabled boolean NOT NULL DEFAULT false;
