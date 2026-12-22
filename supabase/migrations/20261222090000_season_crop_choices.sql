-- Season lessons: one answer per crop to "Vad vill du odla igen?", e.g.
-- {"Tomat": "yes", "Potatis": "move", "Gurka": "no"}. The season planner reads it.
-- Nullable column only. Existing rows, grow_again and the row policies are unchanged.

ALTER TABLE public.season_summaries
  ADD COLUMN IF NOT EXISTS crop_choices jsonb
  CONSTRAINT season_summaries_crop_choices_object CHECK (jsonb_typeof(crop_choices) = 'object');

COMMENT ON COLUMN public.season_summaries.crop_choices IS 'Crop name -> yes | move | no for this place and season. Unanswered crops are absent.';
