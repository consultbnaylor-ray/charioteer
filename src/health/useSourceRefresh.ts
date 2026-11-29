import { useCallback, useRef, useState } from 'react';

import { useRepository, useSnapshot } from '@/data';
import { noteGarminRefreshRefused } from '@/domain/garminPermission';
import { GARMIN_PAST_REFUSED } from '@/domain/healthRefresh';
import { addedCount, REFRESH_ROUTES_FAILED, refreshResultLine, type RefreshNoun } from '@/domain/recordedRoutes';
import { refreshAppleHealth } from '@/health/catchUp';
import { reloadHealthSourcesNow } from '@/health/useHealthSources';

export type SourceRefreshState = {
  refreshing: boolean;
  /** Plain result line, such as "Up to date" or "Added 1 activity". */
  result: string | null;
  error: string | null;
  permission: boolean;
  /** When the last refresh finished without an error. */
  updatedAt: Date | null;
  run: () => void;
};

/**
 * One press: ask Apple Health and/or Garmin, then re-read what is stored, in the background.
 * The list on screen stays as it was until the new rows arrive, and stays as it was on failure.
 */
export function useSourceRefresh(options: {
  apple: boolean;
  garmin: boolean;
  noun: RefreshNoun;
  keys: () => string[];
}): SourceRefreshState {
  const repo = useRepository();
  const snap = useSnapshot();
  const [refreshing, setRefreshing] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [permission, setPermission] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);
  const busy = useRef(false);
  const { apple, garmin, noun, keys } = options;
  const consent = Boolean(snap.profile?.consentHealth);

  const run = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    setResult(null);
    setError(null);
    setPermission(false);
    void (async () => {
      const before = keys();
      let garminAsked = false;
      let failed: string | null = null;
      let note: string | null = null;
      try {
        const [appleDone, garminDone] = await Promise.all([
          apple && consent ? refreshAppleHealth(repo, { authorize: false }).catch(() => ({ ok: false as const, message: REFRESH_ROUTES_FAILED })) : Promise.resolve(null),
          garmin ? repo.refreshGarmin().catch(() => ({ ok: false as const, message: REFRESH_ROUTES_FAILED, code: undefined })) : Promise.resolve(null),
        ]);
        if (appleDone && !appleDone.ok) failed = appleDone.message || REFRESH_ROUTES_FAILED;
        if (garminDone) {
          if (garminDone.ok && garminDone.code === 'history') {
            note = GARMIN_PAST_REFUSED;
          } else if (garminDone.ok) {
            if (garminDone.garmin === 'asked') {
              garminAsked = true;
              noteGarminRefreshRefused(false);
            }
          } else if (garminDone.code === 'permission') {
            setPermission(true);
            noteGarminRefreshRefused(true);
          } else {
            failed = failed ?? garminDone.message;
          }
        }
        await reloadHealthSourcesNow();
        const added = addedCount(before, keys());
        if (failed && added === 0) {
          setError(failed);
        } else {
          setResult([refreshResultLine({ added, noun, garminAsked }), note].filter(Boolean).join(' '));
          setUpdatedAt(new Date());
        }
      } catch {
        setError(REFRESH_ROUTES_FAILED);
      } finally {
        busy.current = false;
        setRefreshing(false);
      }
    })();
  }, [apple, consent, garmin, keys, noun, repo]);

  return { refreshing, result, error, permission, updatedAt, run };
}
