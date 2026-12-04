-- Community health headlines credit Garmin when a day in the average came from Garmin.
-- shared_health_days marks those days with created_at = infinity. Apple Health days keep a real timestamp.
-- These averages have no device model, so the attribution is "Garmin", not "From Garmin".
-- Not applied from this repo. Ben reviews this file before it runs.

do $migration$
declare
  def text;
  marker constant text := $m$      end as line
    from public.shared_health_days(target) h$m$;
  addition constant text := $m$      end
      || case when bool_or(h.created_at = 'infinity'::timestamptz) then ' · Garmin' else '' end as line
    from public.shared_health_days(target) h$m$;
begin
  def := pg_get_functiondef('public.public_profile(uuid)'::regprocedure);
  if position(' · From Garmin' in def) > 0 then
    execute replace(def, ' · From Garmin', ' · Garmin');
    return;
  end if;
  if position(' · Garmin' in def) > 0 then
    return;
  end if;
  if (length(def) - length(replace(def, marker, ''))) / length(marker) <> 1 then
    raise exception 'public_profile: expected one health headline line';
  end if;
  execute replace(def, marker, addition);
end
$migration$;
