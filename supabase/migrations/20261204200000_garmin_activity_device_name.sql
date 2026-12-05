-- Device name on a Garmin activity, from the Activity API deviceName field.
-- Health API dailies, sleep, HRV, stress, and user metrics do not include a device name.
-- Those summaries stay attributed as "Garmin". Do not copy a model from another row.
-- Not applied from this repo. Ben reviews this file before it runs.

alter table public.garmin_activities
  add column if not exists device_name text;

alter table public.garmin_activities
  drop constraint if exists garmin_activities_device_name_len;

alter table public.garmin_activities
  add constraint garmin_activities_device_name_len
  check (device_name is null or char_length(device_name) between 1 and 80);

comment on column public.garmin_activities.device_name is
  'Activity API deviceName, such as Forerunner 965. Null when Garmin omitted it. Owner can read. Not a health figure and not shared on its own.';
