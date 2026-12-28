-- Not applied from this repo.
-- A snapped route can be longer than 200 km and take longer than 240 minutes.
-- Standard stops at 26 miles, Pro at 200 miles, and Max has no distance cap.
-- The old checks refused those saves. The app then said the route needed a name
-- and two points, even when the name was "My route" and the closed loop was on the map.
-- Relaxes two check constraints only. Every existing row still passes, so no row changes.
-- No column, grant, policy or data change. Owner-only access is unchanged.
-- Until this is applied, the app retries a refused long save with the old caps
-- so the route is still kept.

do $$
begin
  if to_regclass('public.outdoor_routes') is null then
    return;
  end if;
  alter table public.outdoor_routes drop constraint if exists outdoor_routes_distance_m_check;
  alter table public.outdoor_routes add constraint outdoor_routes_distance_m_check
    check (distance_m between 0 and 2000000);
  alter table public.outdoor_routes drop constraint if exists outdoor_routes_duration_minutes_check;
  alter table public.outdoor_routes add constraint outdoor_routes_duration_minutes_check
    check (duration_minutes between 1 and 20160);
end $$;
