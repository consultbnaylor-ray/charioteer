import { showsSoberRecord, type Stage } from '@/domain/stage';

/** Stopped keeps the sober ring. Every other stage still draws TodayGlance, with the ready hero. */
export function todayHero(stage: Stage): 'sober' | 'ready' {
  return showsSoberRecord(stage) ? 'sober' : 'ready';
}

/** One new line, for approval. Opens the existing stage and date form on You. */
export const READY_DATE_LABEL = 'Set a quit date or start the count';
export const READY_DATE_HREF = '/profile?section=stage';

/** Same words as the trying-to-stop card on Today. */
export function quitCountdown(days: number | null): string {
  if (days == null) return 'No date yet';
  if (days === 0) return 'Today';
  if (days === 1) return '1 day to go';
  if (days > 1) return `${days} days to go`;
  return 'That date has passed';
}
