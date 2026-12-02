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
