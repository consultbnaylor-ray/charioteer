import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { ConfigContext, ExpoConfig } from 'expo/config';

import { backgroundModesForBuild, locationPurposeForBuild } from './src/config/speechProfile.js';

/**
 * `EXPO_PUBLIC_BUILD_PROFILE=testflight` keeps spoken updates.
 * Unset, unknown, and a store profile leave speech off while the ducking gate is false,
 * and the location purpose stays the sentence without spoken updates.
 * `audio` stays in UIBackgroundModes on every profile so meditation music can play
 * with the screen locked. `app.json` lists it. This file is what prebuild applies.
 * The speech gate is the assignment in src/activity/speakLine.ts. This file reads it
 * so the config loader does not have to resolve the app path alias.
 */
export default ({ config }: ConfigContext): ExpoConfig => {
  const speech = readFileSync(join(process.cwd(), 'src/activity/speakLine.ts'), 'utf8');
  const gatePassed = /APP_STORE_SPEECH_DUCK_GATE_PASSED = true/.test(speech);
  const current = config.ios?.infoPlist?.UIBackgroundModes;
  const profile = process.env.EXPO_PUBLIC_BUILD_PROFILE;
  // A build that cannot speak must not promise spoken updates in the location purpose.
  const plugins = (config.plugins ?? []).map((entry) => {
    if (!Array.isArray(entry) || entry[0] !== 'expo-location' || !entry[1] || typeof entry[1] !== 'object') return entry;
    const options = entry[1] as Record<string, unknown>;
    return [entry[0], {
      ...options,
      locationWhenInUsePermission: locationPurposeForBuild(profile, options.locationWhenInUsePermission, gatePassed),
    }] as typeof entry;
  });
  const modes = Array.isArray(current) ? current.filter((mode): mode is string => typeof mode === 'string') : ['location'];
  return {
    ...config,
    plugins,
    ios: {
      ...config.ios,
      infoPlist: {
        ...config.ios?.infoPlist,
        ...(typeof config.ios?.infoPlist?.NSLocationWhenInUseUsageDescription === 'string'
          ? {
            NSLocationWhenInUseUsageDescription: locationPurposeForBuild(
              profile,
              config.ios.infoPlist.NSLocationWhenInUseUsageDescription,
              gatePassed,
            ),
          }
          : null),
        UIBackgroundModes: backgroundModesForBuild(
          profile,
          modes,
          gatePassed,
        ),
      },
    },
  } as ExpoConfig;
};
