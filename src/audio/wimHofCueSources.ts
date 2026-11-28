/**
 * Bundled Wim Hof Zagan cue clips, keyed by the id in src/domain/wimHofCues.ts.
 * Kept apart from the domain list so tests can read the list without Metro.
 */
export const WIM_HOF_CUE_SOURCES: Record<string, number> = {
  'round-1-of-3': require('../../assets/audio/wimhof-zagan/round-1-of-3.m4a'),
  'round-1-of-4': require('../../assets/audio/wimhof-zagan/round-1-of-4.m4a'),
  'round-2-of-3': require('../../assets/audio/wimhof-zagan/round-2-of-3.m4a'),
  'round-3-of-3': require('../../assets/audio/wimhof-zagan/round-3-of-3.m4a'),
  'round-2-of-4': require('../../assets/audio/wimhof-zagan/round-2-of-4.m4a'),
  'round-3-of-4': require('../../assets/audio/wimhof-zagan/round-3-of-4.m4a'),
  'round-4-of-4': require('../../assets/audio/wimhof-zagan/round-4-of-4.m4a'),
  'empty-hold': require('../../assets/audio/wimhof-zagan/empty-hold.m4a'),
  'big-breath-in': require('../../assets/audio/wimhof-zagan/big-breath-in.m4a'),
  'hold-15': require('../../assets/audio/wimhof-zagan/hold-15.m4a'),
  'breathe-out': require('../../assets/audio/wimhof-zagan/breathe-out.m4a'),
  cap: require('../../assets/audio/wimhof-zagan/cap.m4a'),
  done: require('../../assets/audio/wimhof-zagan/done.m4a'),
};
