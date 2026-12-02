import { configureBackgroundTypes, subscribeToChanges, UpdateFrequency } from '@kingstinct/react-native-healthkit';

import type { Repository } from '@/data/types';
import { APPLE_HEALTH_BACKGROUND_TYPES } from '@/domain/appleHealthBackground';
import { refreshAppleHealth } from '@/health/catchUp';

type HealthRepo = Pick<Repository, 'saveHealth' | 'saveBodyComposition' | 'setNutritionSettings' | 'getSnapshot' | 'logClientError' | 'subscribe'>;

let repoRef: HealthRepo | null = null;
let listening = false;
let timer: ReturnType<typeof setTimeout> | null = null;

function scheduleUpload(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    const repo = repoRef;
    if (!repo?.getSnapshot().profile?.consentHealth) return;
    void refreshAppleHealth(repo, { authorize: false }).catch(() => undefined);
  }, 400);
}

/**
 * Persist the observer list for the next cold launch, then upload when Apple
 * reports a change. The native hook registers those observers at launch.
 * A force-quit stops delivery until the app is opened again. The library
 * keeps about 25 seconds of background time for the JavaScript upload.
 */
export function startAppleHealthBackground(repo: HealthRepo): void {
  repoRef = repo;
  void configureBackgroundTypes([...APPLE_HEALTH_BACKGROUND_TYPES], UpdateFrequency.hourly).catch(() => undefined);
  if (listening) return;
  listening = true;
  for (const type of APPLE_HEALTH_BACKGROUND_TYPES) {
    try {
      subscribeToChanges(type, () => scheduleUpload());
    } catch {
      // One type can fail. The others still observe.
    }
  }
}
