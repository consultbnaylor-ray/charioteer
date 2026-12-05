import type { Repository } from '@/data/types';
import { clientAppBuild } from '@/domain/clientError';
import { isoDay } from '@/domain/dates';
import { shownError } from '@/domain/errors';
import { countStoredHealthKinds, healthBackfillMarkersToStore, healthFullWindowKinds } from '@/domain/healthBackfill';
import {
  APPLE_HEALTH_READ_ERROR,
  APPLE_HEALTH_REFRESH_ERROR,
  HealthUploadError,
  appleHealthReadFace,
  healthRefreshLogLine,
  healthRowsToUpload,
  healthUploadFailureReason,
  inHealthUploadWindow,
  isProtectedHealthDataError,
} from '@/domain/healthUpload';
import { APPLE_HEALTH_UNAVAILABLE, isHealthAccessDenied } from '@/health/connection';
import { loadHealthBackfillMarkers, saveHealthBackfillMarkers } from '@/health/healthBackfillStore';
import { ensureCurrentAppleHealthReads } from '@/health/link';
import { loadHealthReadSet } from '@/health/readSet';
import { loadLastSynced, saveLastSynced } from '@/health/syncedAt';
import { syncAppleHealth } from '@/health/sync';

export type HealthCatchUp = {
  status: 'requested' | 'current' | 'unavailable' | 'web' | 'waiting';
  imported: boolean;
  syncedAt: string | null;
  error: string | null;
  /** Sanitised upload reason, shown under Apple Health details. Null when there is nothing specific. */
  reason: string | null;
};

type HealthSink = Pick<Repository, 'saveHealth' | 'saveBodyComposition' | 'setNutritionSettings' | 'getSnapshot' | 'logClientError' | 'subscribe'>;

export type HealthRefresh =
  | { ok: true; syncedAt: string; detail?: string | null }
  | { ok: false; message: string; reason?: string; savedKinds?: string[]; readFailure?: boolean; quiet?: boolean };

export type HealthRefreshNotice = {
  generation: number;
  /** A finished read that saved. The card drops its red error. */
  cleared: boolean;
  error: string | null;
  detail: string | null;
  syncedAt: string | null;
  /** Locked phone. The card is left as it was. */
  quiet: boolean;
};

const QUIET_NOTICE: HealthRefreshNotice = {
  generation: 0,
  cleared: false,
  error: null,
  detail: null,
  syncedAt: null,
  quiet: true,
};

let refreshNotice: HealthRefreshNotice = QUIET_NOTICE;
const refreshListeners = new Set<() => void>();

export function healthRefreshNotice(): HealthRefreshNotice {
  return refreshNotice;
}

/** Catch-up, the manual button, and background delivery all publish here. */
export function subscribeHealthRefresh(listener: () => void): () => void {
  refreshListeners.add(listener);
  return () => {
    refreshListeners.delete(listener);
  };
}

function publishHealthRefresh(next: Omit<HealthRefreshNotice, 'generation'>): void {
  refreshNotice = { ...next, generation: refreshNotice.generation + 1 };
  for (const listener of refreshListeners) listener();
}

type HealthReads = 'requested' | 'current' | 'unavailable' | 'web';

type CatchUpDeps = {
  ensureReads: () => Promise<HealthReads>;
  refresh: (repo: HealthSink, options?: { authorize?: boolean; permissionChanged?: boolean }) => Promise<HealthRefresh>;
};

/** Profile missing, profile loaded without consent, or ready to import. */
export function healthCatchUpGate(snapshot: { profile: { consentHealth?: boolean } | null }): 'wait' | 'skip' | 'run' {
  if (snapshot.profile == null) return 'wait';
  if (!snapshot.profile.consentHealth) return 'skip';
  return 'run';
}

const QUIET: HealthCatchUp = { status: 'waiting', imported: false, syncedAt: null, error: null, reason: null };

/** Automatic imports wait this long after a failed upload before trying the server again. */
export const HEALTH_UPLOAD_BACKOFF_MS = 3 * 60 * 1000;

type HeldUploadFailure = { until: number; message: string; reason: string | null };

let heldUploadFailure: HeldUploadFailure | null = null;

export function holdHealthUploadFailure(message: string, reason: string | null, now = Date.now()): void {
  heldUploadFailure = { until: now + HEALTH_UPLOAD_BACKOFF_MS, message, reason };
}

export function clearHealthUploadFailure(): void {
  heldUploadFailure = null;
}

/** The failure still on screen. Null once the wait has passed, so the next focus can try again. */
export function heldHealthUploadFailure(now = Date.now()): { message: string; reason: string | null } | null {
  if (!heldUploadFailure) return null;
  if (now >= heldUploadFailure.until) {
    heldUploadFailure = null;
    return null;
  }
  return { message: heldUploadFailure.message, reason: heldUploadFailure.reason };
}

let pending: Promise<HealthCatchUp> | null = null;
let profileWait: Promise<HealthCatchUp> | null = null;

/** A current read set still needs a fresh import. Only a missing Health store skips it. */
export function healthCatchUpImports(status: HealthCatchUp['status']): boolean {
  return status === 'current' || status === 'requested';
}

/**
 * Ask for any new HealthKit types, then import.
 * A matching set does not show the sheet again. A failed import is returned
 * on `error` and does not move the last-updated clock.
 */
export function catchUpAppleHealthReads(repo: HealthSink, deps: CatchUpDeps = defaultCatchUpDeps): Promise<HealthCatchUp> {
  const gate = healthCatchUpGate(repo.getSnapshot());
  if (gate === 'wait') return whenProfileLoads(repo, deps);
  if (gate === 'skip') return Promise.resolve(QUIET);
  if (!pending) {
    pending = runCatchUp(repo, deps).finally(() => {
      pending = null;
    });
  }
  return pending;
}

/** The account snapshot is still empty. Try again when the profile arrives, and do not log that wait. */
function whenProfileLoads(repo: HealthSink, deps: CatchUpDeps): Promise<HealthCatchUp> {
  if (profileWait) return profileWait;
  profileWait = new Promise((resolve) => {
    const stop = repo.subscribe(() => {
      if (repo.getSnapshot().profile == null) return;
      stop();
      profileWait = null;
      resolve(catchUpAppleHealthReads(repo, deps));
    });
  });
  return profileWait;
}

async function reportHealthRefresh(repo: HealthSink, step: 'read' | 'upload', error: unknown): Promise<void> {
  const line = healthRefreshLogLine(step, error);
  let build = 'unknown';
  try {
    const constants = await import('expo-constants');
    build = clientAppBuild({
      buildNumber: constants.default.expoConfig?.ios?.buildNumber,
      version: constants.default.expoConfig?.version,
    });
  } catch {
    build = 'unknown';
  }
  await repo.logClientError('health-refresh', line, build).catch(() => false);
}

/**
 * Read Apple Health, then upload. The two failures stay separate.
 * The first import sends the whole read. Later imports send new or changed rows from the last 14 days.
 * A kind with no stored rows sends the full year, once, until permission changes.
 * Catch-up, the manual button, and background delivery share one in-flight read.
 */
let refreshInFlight: Promise<HealthRefresh> | null = null;

export function refreshAppleHealth(
  repo: HealthSink,
  options?: { authorize?: boolean; permissionChanged?: boolean },
): Promise<HealthRefresh> {
  if (refreshInFlight) return refreshInFlight;
  const run = performAppleHealthRefresh(repo, options).finally(() => {
    if (refreshInFlight === run) refreshInFlight = null;
  });
  refreshInFlight = run;
  return run;
}

async function performAppleHealthRefresh(
  repo: HealthSink,
  options?: { authorize?: boolean; permissionChanged?: boolean },
): Promise<HealthRefresh> {
  const today = isoDay(new Date());
  const firstImport = (await loadLastSynced()) == null;
  const [readSetKey, markers] = await Promise.all([
    loadHealthReadSet(),
    loadHealthBackfillMarkers(),
  ]);
  const fullWindowKinds = healthFullWindowKinds({
    storedCounts: countStoredHealthKinds(repo.getSnapshot().health),
    markers,
    readSetKey,
    permissionChanged: options?.permissionChanged === true,
  });
  let result: Awaited<ReturnType<typeof syncAppleHealth>>;
  try {
    result = await syncAppleHealth(repo.getSnapshot().nutrition.workoutBuckets, {
      authorize: options?.authorize !== false,
      fullWindowKinds,
    });
  } catch (error) {
    if (isProtectedHealthDataError(error)) {
      await reportHealthRefresh(repo, 'read', [{ kind: 'health', error }]);
      return { ok: false, message: '', quiet: true, readFailure: true };
    }
    await reportHealthRefresh(repo, 'read', error);
    publishHealthRefresh({ cleared: false, error: APPLE_HEALTH_READ_ERROR, detail: null, syncedAt: null, quiet: false });
    return { ok: false, message: APPLE_HEALTH_READ_ERROR, readFailure: true };
  }
  if (!result.ok) {
    if (isHealthAccessDenied(result.message) || result.message === APPLE_HEALTH_UNAVAILABLE) {
      return { ok: false, message: result.message };
    }
    if (isProtectedHealthDataError(result.cause)) {
      await reportHealthRefresh(repo, 'read', [{ kind: 'health', error: result.cause }]);
      return { ok: false, message: '', quiet: true, readFailure: true };
    }
    await reportHealthRefresh(repo, 'read', result.cause ?? result.message);
    publishHealthRefresh({ cleared: false, error: APPLE_HEALTH_READ_ERROR, detail: null, syncedAt: null, quiet: false });
    return { ok: false, message: APPLE_HEALTH_READ_ERROR, readFailure: true };
  }
  if (result.quiet) {
    return { ok: false, message: '', quiet: true, readFailure: true };
  }
  const readFailures = result.failedKinds ?? [];
  const face = appleHealthReadFace(readFailures, result.attempted ?? readFailures.length);
  if (readFailures.length) await reportHealthRefresh(repo, 'read', readFailures);
  if (face.quiet) return { ok: false, message: '', quiet: true, readFailure: true };
  if (face.error) {
    publishHealthRefresh({ cleared: false, error: face.error, detail: null, syncedAt: null, quiet: false });
    return { ok: false, message: face.error, readFailure: true };
  }
  try {
    const samples = healthRowsToUpload(result.samples, {
      firstImport,
      today,
      stored: repo.getSnapshot().health,
      fullWindowKinds,
    });
    await repo.saveHealth(samples);
    for (const row of result.composition ?? []) {
      if (!inHealthUploadWindow(row.recordedOn, today, firstImport)) continue;
      await repo.saveBodyComposition({
        recordedOn: row.recordedOn,
        bodyFatPct: row.bodyFatPct,
        leanMassKg: row.leanMassKg,
        waistCm: null,
        source: 'healthkit',
      });
    }
    if (result.activeEnergyKcal != null) {
      await repo.setNutritionSettings({
        ...repo.getSnapshot().nutrition,
        activityEnergyKcal: result.activeEnergyKcal,
      });
    }
    const syncedAt = new Date().toISOString();
    await saveLastSynced(syncedAt);
    const missed = new Set(readFailures.map((failure) => failure.kind));
    const markedWindow = fullWindowKinds.filter((kind) => !missed.has(kind));
    await saveHealthBackfillMarkers({
      ...markers,
      ...healthBackfillMarkersToStore({ attempted: markedWindow, readSetKey }),
    });
    clearHealthUploadFailure();
    publishHealthRefresh({ cleared: true, error: null, detail: face.detail, syncedAt, quiet: false });
    return { ok: true, syncedAt, detail: face.detail };
  } catch (error) {
    if (repo.getSnapshot().profile == null) return { ok: false, message: '' };
    await reportHealthRefresh(repo, 'upload', error);
    if (error instanceof HealthUploadError) {
      const failedKinds = new Set(error.failures.map((failure) => failure.kind));
      const marked = error.stoppedEarly
        ? fullWindowKinds.filter((kind) => error.savedKinds.includes(kind))
        : fullWindowKinds.filter((kind) => !failedKinds.has(kind));
      const nextMarkers = {
        ...markers,
        ...healthBackfillMarkersToStore({ attempted: marked, readSetKey }),
      };
      for (const kind of failedKinds) delete nextMarkers[kind];
      await saveHealthBackfillMarkers(nextMarkers);
      const reason = healthUploadFailureReason(error);
      publishHealthRefresh({ cleared: false, error: APPLE_HEALTH_REFRESH_ERROR, detail: reason, syncedAt: null, quiet: false });
      return {
        ok: false,
        message: APPLE_HEALTH_REFRESH_ERROR,
        reason,
        savedKinds: error.savedKinds,
      };
    }
    const message = shownError(error, APPLE_HEALTH_REFRESH_ERROR);
    publishHealthRefresh({ cleared: false, error: message, detail: null, syncedAt: null, quiet: false });
    return { ok: false, message };
  }
}

const defaultCatchUpDeps: CatchUpDeps = {
  ensureReads: () => ensureCurrentAppleHealthReads(),
  refresh: (repo, options) => refreshAppleHealth(repo, options),
};

async function runCatchUp(repo: HealthSink, deps: CatchUpDeps): Promise<HealthCatchUp> {
  if (healthCatchUpGate(repo.getSnapshot()) !== 'run') return QUIET;
  let status: HealthReads;
  try {
    status = await deps.ensureReads();
  } catch {
    console.warn('[health] authorization request failed');
    status = 'current';
  }
  if (!healthCatchUpImports(status)) return { status, imported: false, syncedAt: null, error: null, reason: null };
  if (healthCatchUpGate(repo.getSnapshot()) !== 'run') return { status, imported: false, syncedAt: null, error: null, reason: null };
  if (status === 'current') {
    const held = heldHealthUploadFailure();
    if (held) return { status, imported: false, syncedAt: null, error: held.message, reason: held.reason };
  }
  const refreshed = await deps.refresh(repo, { authorize: false, permissionChanged: status === 'requested' });
  if (!refreshed.ok) {
    if (!refreshed.message) return { status, imported: false, syncedAt: null, error: null, reason: null };
    if (!refreshed.readFailure) holdHealthUploadFailure(refreshed.message, refreshed.reason ?? null);
    return { status, imported: false, syncedAt: null, error: refreshed.message, reason: refreshed.reason ?? null };
  }
  clearHealthUploadFailure();
  return { status, imported: true, syncedAt: refreshed.syncedAt, error: null, reason: refreshed.detail ?? null };
}
