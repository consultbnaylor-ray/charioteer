-- Not applied from this repo.
-- IronFire Workouts: let a planned or done session be as short as 1 minute (was 10).
-- A guided routine under 10 minutes then saves to IronFire Workouts instead of staying on the phone.
-- Relaxes one check constraint only. Every existing row (10 to 240) still passes, so no row changes.
-- No column, grant, policy or data change. Owner-only access is unchanged. The 240-minute ceiling is unchanged.
-- Live constraint before this (checked 5 Dec 2026):
--   planned_sessions_duration_minutes_check CHECK (duration_minutes >= 10 AND duration_minutes <= 240)

do $$
begin
  if to_regclass('public.planned_sessions') is null then
    return;
  end if;
  alter table public.planned_sessions drop constraint if exists planned_sessions_duration_minutes_check;
  alter table public.planned_sessions add constraint planned_sessions_duration_minutes_check
    check (duration_minutes between 1 and 240);
end $$;
