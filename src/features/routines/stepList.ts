/** How a dose is shown, and how a screen reader says it. */
export function spokenDose(dose: string): string {
  const counted = dose.trim().match(/^x(\d+)$/);
  if (counted) return `${counted[1]} reps`;
  return dose
    .replace(/(\d+)\s*×\s*/g, '$1 sets of ')
    .replace(/(\d+)\s*min\b/g, (_, amount: string) => `${amount} ${amount === '1' ? 'minute' : 'minutes'}`)
    .replace(/(\d+)\s*s\b/g, '$1 seconds')
    .replace(/–/g, ' to ');
}

export function stepLabel(index: number, total: number, name: string, dose: string): string {
  return `Step ${index + 1} of ${total}, ${name}, ${spokenDose(dose)}`;
}
