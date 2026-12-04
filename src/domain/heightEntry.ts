import { parseHeightCm } from '@/domain/guidance';
import { CM_PER_INCH } from '@/domain/nutrition';

/** Centimetres are stored. Feet and inches are only how the field is typed. */
export type HeightUnitMode = 'cm' | 'ftin';

export type HeightParse = { ok: true; cm: number | null } | { ok: false; error: string };

/**
 * The value to show before anyone types.
 * A saved profile height wins. Apple Health is used only when the profile is empty.
 */
export function prefillHeightCm(
  profileCm: number | null | undefined,
  healthCm: number | null | undefined,
): number | null {
  if (profileCm != null && Number.isFinite(profileCm)) return acceptedCm(profileCm);
  if (healthCm != null && Number.isFinite(healthCm)) return acceptedCm(healthCm);
  return null;
}

export function formatHeightCmText(cm: number): string {
  const rounded = Math.round(cm * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

/** Nearest inch, so 178 cm is shown as 5'10. */
export function feetInchesFromCm(cm: number): { feet: number; inches: number } {
  const total = Math.max(0, Math.round(cm / CM_PER_INCH));
  const feet = Math.floor(total / 12);
  const inches = total - feet * 12;
  return { feet, inches };
}

export function formatHeightFtIn(cm: number): string {
  const parts = feetInchesFromCm(cm);
  return `${parts.feet}'${parts.inches}`;
}

export function cmFromFeetInches(feet: number, inches: number): number {
  return Math.round((feet * 12 + inches) * CM_PER_INCH * 10) / 10;
}

/**
 * Centimetres to store. An empty field clears height.
 * Feet and inches that are only the display of `anchorCm` keep that centimetre value,
 * so switching chips and saving does not drift 178 cm to 177.8.
 */
export function heightReadingCm(text: string, unit: HeightUnitMode, anchorCm: number | null = null): HeightParse {
  if (text.trim() === '') return { ok: true, cm: null };
  if (unit === 'cm') return asHeight(parseHeightCm(text));
  const shown = canonicalFtIn(text);
  if (anchorCm != null && Number.isFinite(anchorCm) && shown != null && shown === formatHeightFtIn(anchorCm)) {
    return asHeight(parseHeightCm(String(anchorCm)));
  }
  const parts = parseFeetInches(text);
  if (!parts) return rangeError();
  return asHeight(parseHeightCm(String(cmFromFeetInches(parts.feet, parts.inches))));
}

/** The other unit's text. Invalid text is left as typed so the chip can still switch. */
export function convertHeightField(
  text: string,
  from: HeightUnitMode,
  to: HeightUnitMode,
  anchorCm: number | null = null,
): string {
  if (from === to || text.trim() === '') return to === from ? text : '';
  const reading = heightReadingCm(text, from, anchorCm);
  if (!reading.ok || reading.cm == null) return text;
  return to === 'cm' ? formatHeightCmText(reading.cm) : formatHeightFtIn(reading.cm);
}

function acceptedCm(value: number): number | null {
  const parsed = parseHeightCm(String(value));
  return parsed.ok ? parsed.value : null;
}

function asHeight(parsed: { ok: true; value: number | null } | { ok: false; error: string }): HeightParse {
  if (!parsed.ok) return parsed;
  return { ok: true, cm: parsed.value };
}

function rangeError(): HeightParse {
  const parsed = parseHeightCm('0');
  if (!parsed.ok) return parsed;
  return { ok: false, error: 'Enter your height in centimetres, from 50 to 250, such as 178.' };
}

function parseFeetInches(text: string): { feet: number; inches: number } | null {
  const match = text.trim().match(/^(?:(\d+)\s*(?:['′]|ft)\s*(\d+(?:\.\d+)?)|(\d+)\s+(\d+(?:\.\d+)?))\s*(?:["″]|in)?\s*$/i);
  if (!match) return null;
  const feet = Number(match[1] ?? match[3]);
  const inches = Number(match[2] ?? match[4]);
  if (!Number.isInteger(feet) || feet < 0 || !Number.isFinite(inches) || inches < 0 || inches >= 12) return null;
  return { feet, inches };
}

function canonicalFtIn(text: string): string | null {
  const parts = parseFeetInches(text);
  if (!parts) return null;
  const inches = Math.round(parts.inches * 10) / 10;
  const shown = Number.isInteger(inches) ? String(inches) : inches.toFixed(1);
  return `${parts.feet}'${shown}`;
}
