-- Enforce the same owner boundary for current and older photo analyzers.
-- Existing public-form URLs came from this project's earlier private-photo workflow.
alter table public.plant_photos add constraint plant_photos_owned_object check (
  photo_url ~ ('^(https://ysonnvbkrwajacvdkqut[.]supabase[.]co/storage/v1/object/public/plant-photos/)?'
    || user_id::text || '/[^/]+(/[^/]+)*$')
  and photo_url !~ '(^|/)[.]{1,2}(/|$)'
  and photo_url !~ '[%?#[:cntrl:]]'
  and position(chr(92) in photo_url) = 0
  and substring(photo_url from position(user_id::text || '/' in photo_url)) !~ '/plant-photos/'
) not valid;

-- A legacy row in an unknown format must not block protection of new rows.
do $validate$
begin
  alter table public.plant_photos validate constraint plant_photos_owned_object;
exception when check_violation then
  raise notice 'Existing photo references need review. New writes are protected.';
end
$validate$;
