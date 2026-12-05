-- Thumos: mark each reply that used Garmin data, so the Garmin attribution shows under that reply only.
-- thumos-chat sends Garmin readings to the model only when the turn is about health, sleep, training,
-- or the person's own figures (supabase/functions/_shared/garminRelevance.ts), and stores
-- used_garmin_data = true on the reply exactly when Garmin readings were in that prompt.
-- Not applied from this repo. Ben reviews this file before it runs.

alter table public.thumos_messages
  add column if not exists used_garmin_data boolean not null default false;

comment on column public.thumos_messages.used_garmin_data is
  'True when Garmin readings were in the prompt for this Thumos reply. The app shows Garmin''s attribution under these replies only.';

-- Older replies have no record of their prompt. Mark one as using Garmin data when, at the time,
-- the person had Garmin readings stored, they still share health data with Thumos, and the message
-- that prompted the reply asked about health or training (the same word list thumos-chat uses now).
-- Everything else stays false, so general replies (breathing, cravings, mood) lose the line.
update public.thumos_messages as reply
set used_garmin_data = true
from public.profiles as profile
where reply.role = 'assistant'
  and reply.used_garmin_data = false
  and profile.id = reply.user_id
  and profile.consent_health = true
  and (
    exists (select 1 from public.garmin_dailies d where d.user_id = reply.user_id and d.calendar_date <= (reply.created_at at time zone 'Europe/London')::date)
    or exists (select 1 from public.garmin_activities a where a.user_id = reply.user_id and a.started_at <= reply.created_at)
    or exists (select 1 from public.garmin_sleep s where s.user_id = reply.user_id and s.calendar_date <= (reply.created_at at time zone 'Europe/London')::date)
  )
  and coalesce((
    select question.content
    from public.thumos_messages as question
    where question.user_id = reply.user_id
      and question.role = 'user'
      and question.created_at <= reply.created_at
      and (reply.request_id is null or question.request_id is null or question.request_id = reply.request_id)
    order by question.created_at desc
    limit 1
  ), '') ~* '\m(garmin|watch|wearable|tracker|sleep\w*|slept|naps?|insomnia|heart ?rates?|resting heart|heart|hr|hrv|pulse|bpm|steps?|walk(?:s|ed|ing)?|runs?|ran|running|jog\w*|cycl\w*|bike\w*|ride|riding|swim\w*|gym|work ?outs?|working out|exercis\w*|train(?:ing|ed)?|cardio|fitness|vo2\w*|v02|recover\w*|stress\w*|body battery|energy|tired|fatigue\w*|exhausted|calories?|kcal|active|activity|activities|intensity|zones?|pace|distance|km|miles?|marathon|5k|10k|stats?|statistics|readings?|data|numbers|figures|trends?|progress|health|healthy|strength|lift\w*|sore|rest days?|overtrain\w*|move|moving|movement)\M';
