/**
 * Bundled meditation tracks, keyed by the id in src/domain/meditationTracks.ts.
 * Kept apart from the domain list so tests can read the list without Metro.
 */
export const MEDITATION_SOURCES: Record<string, number> = {
  'tribal-warrior': require('../../assets/audio/meditation/tribal-warrior.m4a'),
  'achieving-your-goal': require('../../assets/audio/meditation/achieving-your-goal.m4a'),
  'deep-jungle-reflection': require('../../assets/audio/meditation/deep-jungle-reflection.m4a'),
  'lake-sunrise': require('../../assets/audio/meditation/lake-sunrise.m4a'),
  'midnight-embers': require('../../assets/audio/meditation/midnight-embers.m4a'),
};
