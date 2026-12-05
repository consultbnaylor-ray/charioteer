-- Apple daily walking and running distance, cycling distance, exercise minutes,
-- and active energy. Additive. Applied to production on 2 Dec 2026.

alter table public.health_samples drop constraint if exists health_samples_kind_check;

alter table public.health_samples add constraint health_samples_kind_check
  check (
    kind in (
      'steps',
      'sleep_hours',
      'resting_heart_rate',
      'hrv_sdnn',
      'workout_minutes',
      'weight_kg',
      'vo2_max',
      'walking_heart_rate',
      'heart_rate_recovery',
      'strength_minutes',
      'cardio_minutes',
      'conditioning_minutes',
      'other_minutes',
      'session_heart_rate',
      'distance_walk_run_m',
      'distance_cycle_m',
      'exercise_minutes',
      'active_energy'
    )
    or kind ~ '^workout_type_[1-9][0-9]{0,3}$'
  );
