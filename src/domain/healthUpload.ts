import type { NewHealthSample } from '@/data/types';
import { isTransientNetworkError, UserFacingError } from '@/domain/errors';
import { healthUploadUsesFullWindow } from '@/domain/healthBackfill';

/** Calendar days sent after the first full import. The active-energy average uses this same span. */
export const HEALTH_UPLOAD_DAYS = 14;

/** Rows in one health_samples upsert. A repeat of a chunk is the same write. */
export const HEALTH_UPLOAD_CHUNK = 300;

export const APPLE_HEALTH_READ_ERROR = "Apple Health couldn't be read";

/** One calm line in Apple Health details when some kinds were read and some were not. */
export const APPLE_HEALTH_PARTIAL_NOTE = 'Some readings were unavailable just now.';

/** A HealthKit query that threw. The value stays on the error object and out of the log. */
export type HealthReadFailure = { kind: string; error: unknown };

export type HealthUploadRow = Pick<NewHealthSample, 'kind' | 'value' | 'unit' | 'recordedOn' | 'source'>;

export function shiftIsoDay(day: string, delta: number): string {
  const [year, month, date] = day.split('-').map(Number);
  const utc = new Date(Date.UTC(year, (month ?? 1) - 1, date ?? 1));
  utc.setUTCDate(utc.getUTCDate() + delta);
  return utc.toISOString().slice(0, 10);
}

export function inHealthUploadWindow(day: string, today: string, firstImport: boolean): boolean {
  if (firstImport) return true;
  const earliest = shiftIsoDay(today, 1 - HEALTH_UPLOAD_DAYS);
  return day >= earliest && day <= today;
}

function rowKey(row: HealthUploadRow): string {
  return `${row.kind}|${row.recordedOn}|${row.source}`;
}

/**
 * The first import sends every row. Later imports send the last 14 days,
 * and only a row that is new or whose value or unit changed.
 * A kind in fullWindowKinds sends its whole read. That is the year-long
 * backfill for a HealthKit type that has no stored rows yet.
 */
export function healthRowsToUpload<T extends HealthUploadRow>(
  samples: readonly T[],
  options: {
    firstImport: boolean;
    today: string;
    stored: readonly HealthUploadRow[];
    fullWindowKinds?: readonly string[];
  },
): T[] {
  const fullWindowKinds = options.fullWindowKinds ?? [];
  const windowed = samples.filter((row) => (
    options.firstImport
    || healthUploadUsesFullWindow(row.kind, fullWindowKinds)
    || inHealthUploadWindow(row.recordedOn, options.today, false)
  ));
  if (options.firstImport) return [...windowed];
  const stored = new Map(options.stored.map((row) => [rowKey(row), row]));
  return windowed.filter((row) => {
    const previous = stored.get(rowKey(row));
    return previous == null || previous.value !== row.value || previous.unit !== row.unit;
  });
}

export function chunkHealthRows<T>(rows: readonly T[], size = HEALTH_UPLOAD_CHUNK): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < rows.length; start += size) chunks.push(rows.slice(start, start + size));
  return chunks;
}

/** One group per kind, in first-seen order. A rejected kind never shares a write with another. */
export function healthRowsByKind<T extends { kind: string }>(rows: readonly T[]): T[][] {
  const groups: T[][] = [];
  const index = new Map<string, number>();
  for (const row of rows) {
    const at = index.get(row.kind);
    if (at == null) {
      index.set(row.kind, groups.length);
      groups.push([row]);
    } else {
      groups[at].push(row);
    }
  }
  return groups;
}

export type HealthKindFailure = { kind: string; error: unknown };

export type HealthSaveResult = {
  savedKinds: string[];
  failures: HealthKindFailure[];
  /** A dropped connection stopped the pass. Later kinds were not sent. */
  stoppedEarly: boolean;
};

/**
 * One kind failing leaves the others saved.
 * A dropped connection stops the rest of the pass. Those rows are tried again later.
 */
export async function saveHealthByKind<T extends { kind: string }>(
  rows: readonly T[],
  writeChunk: (chunk: readonly T[]) => Promise<void>,
): Promise<HealthSaveResult> {
  const savedKinds: string[] = [];
  const failures: HealthKindFailure[] = [];
  for (const group of healthRowsByKind(rows)) {
    const kind = group[0]?.kind ?? '';
    let rejected = false;
    for (const chunk of chunkHealthRows(group)) {
      try {
        await writeChunk(chunk);
      } catch (error) {
        failures.push({ kind, error });
        rejected = true;
        if (isTransientNetworkError(error)) return { savedKinds, failures, stoppedEarly: true };
        break;
      }
    }
    if (!rejected) savedKinds.push(kind);
  }
  return { savedKinds, failures, stoppedEarly: false };
}

/** A partial health upload. Saved kinds are already stored. The message carries no readings. */
export class HealthUploadError extends Error {
  readonly failures: HealthKindFailure[];
  readonly savedKinds: string[];
  readonly stoppedEarly: boolean;

  constructor(failures: HealthKindFailure[], savedKinds: string[], stoppedEarly = false) {
    super('Health upload incomplete');
    this.name = 'HealthUploadError';
    this.failures = failures;
    this.savedKinds = savedKinds;
    this.stoppedEarly = stoppedEarly;
  }
}

/** Shown once on Health Stats when an Apple Health import did not finish. */
export const APPLE_HEALTH_REFRESH_ERROR = 'Could not refresh Apple Health.';

function errorText(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return `${error.name} ${error.message}`;
  return '';
}

function errorMessage(error: unknown): string {
  if (typeof error === 'string') return error;
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message;
  return '';
}

function postgresCode(error: unknown): string {
  if (!error || typeof error !== 'object' || !('code' in error)) return '';
  const code = (error as { code?: unknown }).code;
  const text = typeof code === 'string' ? code.trim() : typeof code === 'number' ? String(code) : '';
  return /^[0-9A-Z]{5}$/.test(text) ? text : '';
}

function constraintName(error: unknown): string {
  const match = errorMessage(error).match(/constraint "([A-Za-z0-9_]+)"/);
  return match?.[1] ?? '';
}

function safeKind(kind: string): string {
  return /^[a-z0-9_]+$/.test(kind) ? kind : 'kind';
}

/** Code, constraint, and kind. Row values and the failing-row details stay out. */
export function healthKindFailureLine(error: unknown, kind: string): string {
  if (error instanceof UserFacingError && error.code === 'offline') return 'offline';
  if (isTransientNetworkError(error)) return 'offline';
  const code = postgresCode(error);
  const constraint = constraintName(error);
  if (code || constraint) return [code, constraint, safeKind(kind)].filter(Boolean).join(' ');
  if (/timeout/i.test(errorText(error))) return 'timeout';
  return 'error';
}

/** One line for the Health Stats details. No readings. */
export function healthUploadFailureReason(error: HealthUploadError): string {
  return error.failures.map((failure) => healthKindFailureLine(failure.error, failure.kind)).filter(Boolean).join('; ');
}

function uploadFailureStep(error: unknown): string | null {
  if (!(error instanceof HealthUploadError)) return null;
  const reason = healthUploadFailureReason(error);
  return reason || 'error';
}

function readNumericCode(error: unknown, depth = 0): string {
  if (!error || typeof error !== 'object' || depth > 2) return '';
  const record = error as Record<string, unknown>;
  for (const key of ['code', 'errorCode'] as const) {
    const value = record[key];
    if (typeof value === 'number' && Number.isInteger(value) && value > 0 && value < 10000) return String(value);
    if (typeof value === 'string' && /^\d{1,4}$/.test(value.trim())) return value.trim();
  }
  for (const key of ['nativeError', 'userInfo'] as const) {
    const nested = readNumericCode(record[key], depth + 1);
    if (nested) return nested;
  }
  return '';
}

/** HealthKit's numeric code only. A step count or a coordinate in the message stays out. */
export function hkErrorCode(error: unknown): string {
  const direct = readNumericCode(error);
  if (direct) return direct;
  const message = errorMessage(error);
  const labeled = message.match(/\b(?:HKErrorDomain|com\.apple\.healthkit)\s+error\s+(\d{1,4})\b/i)
    ?? message.match(/\bcode\s*[=:]\s*(\d{1,4})\b/i);
  if (labeled?.[1]) return labeled[1];
  if (/protected health data is inaccessible|protected data (?:is )?unavailable/i.test(message)) return '6';
  return 'error';
}

/**
 * Phone locked. HealthKit error 6, or the protected-data message when the bridge omits the code.
 * The next open or foreground tries again. It is not a red error.
 */
export function isProtectedHealthDataError(error: unknown): boolean {
  return hkErrorCode(error) === '6';
}

/**
 * Red box only when every attempted kind failed for a reason other than a locked phone.
 * A mix shows the details line. A locked phone is quiet.
 */
export function appleHealthReadFace(
  failures: readonly HealthReadFailure[],
  attempted: number,
): { error: string | null; detail: string | null; quiet: boolean } {
  if (failures.length === 0) return { error: null, detail: null, quiet: false };
  const noisy = failures.filter((failure) => !isProtectedHealthDataError(failure.error));
  const everyFailed = attempted > 0 && failures.length >= attempted;
  if (noisy.length === 0) return { error: null, detail: null, quiet: everyFailed };
  if (everyFailed) return { error: APPLE_HEALTH_READ_ERROR, detail: null, quiet: false };
  return { error: null, detail: APPLE_HEALTH_PARTIAL_NOTE, quiet: false };
}

function isReadFailureList(error: unknown): error is HealthReadFailure[] {
  return Array.isArray(error)
    && error.length > 0
    && error.every((item) => Boolean(item) && typeof item === 'object' && typeof (item as HealthReadFailure).kind === 'string' && 'error' in (item as HealthReadFailure));
}

/** `read: steps 6`, `read: timeout`, `upload: offline`, or `upload: 23514 health_samples_kind_check <kind>`. The Health values stay out of the log. */
export function healthRefreshLogLine(step: 'read' | 'upload', error: unknown): string {
  if (step === 'read' && isReadFailureList(error)) {
    const parts = error.map((failure) => `${safeKind(failure.kind)} ${hkErrorCode(failure.error)}`);
    return `read: ${parts.join('; ')}`;
  }
  const partial = uploadFailureStep(error);
  if (partial) return `${step}: ${partial}`;
  let type = 'error';
  if (error instanceof UserFacingError && error.code === 'offline') type = 'offline';
  else if (isTransientNetworkError(error)) type = 'offline';
  else if (/timeout/i.test(errorText(error))) type = 'timeout';
  else if (error instanceof Error && error.name && error.name !== 'Error') type = error.name.replace(/[^A-Za-z]/g, '').slice(0, 40) || 'error';
  return `${step}: ${type}`;
}
