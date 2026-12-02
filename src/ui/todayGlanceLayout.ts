/**
 * Joins the existing "This week" label with a chart source caption.
 * "(Garmin)" becomes "This week · Garmin". A missing caption stays "This week".
 */
export function weekSourceLine(caption: string | null): string {
  if (!caption) return 'This week';
  const wrapped = caption.startsWith('(') && caption.endsWith(')');
  const name = (wrapped ? caption.slice(1, -1) : caption).trim();
  return name ? `This week · ${name}` : 'This week';
}

/**
 * The distance summary is one or two sentences already.
 * A decimal such as "10.4" is not a break. Each sentence is one row in the tile.
 */
export function distanceGlanceLines(line: string): string[] {
  const parts = line.split(/\.\s+(?=[A-Z])/).map((part) => part.trim()).filter(Boolean);
  if (!parts.length) return [line];
  return parts.map((part, index) => (index < parts.length - 1 && !part.endsWith('.') ? `${part}.` : part));
}

/** Barlow regular is a little over half an em. A high estimate keeps the line inside the tile. */
const CAPTION_EM = 0.62;

/**
 * Font size that keeps `text` inside `box` points across `lines` rows.
 * Large Dynamic Type shrinks to the box instead of adding rows.
 */
export function fittedCaptionSize(text: string, box: number, base: number, lines = 1): number {
  if (!(base > 0)) return 15;
  if (!(box > 0)) return base;
  const chars = Math.max(text.length, 1);
  const rows = Math.max(1, lines);
  const fit = (box * rows) / (chars * CAPTION_EM);
  return Math.min(base, fit);
}
