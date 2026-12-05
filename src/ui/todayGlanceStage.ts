import { showsSoberRecord, type Stage } from '@/domain/stage';

/** Stopped keeps the sober ring. Every other stage still draws TodayGlance, with the ready hero. */
export function todayHero(stage: Stage): 'sober' | 'ready' {
  return showsSoberRecord(stage) ? 'sober' : 'ready';
}

/** One new line, for approval. Opens the existing stage and date form on You. */
export const READY_DATE_LABEL = 'Set a quit date or start the count';
export const READY_DATE_HREF = '/profile?section=stage';

/** Exploring Today card. Headline plus one short line, for approval. */
export const EXPLORING_CARD_HEADLINE = 'Still drinking? No problem.';
export const EXPLORING_CARD_LINE = 'Enjoy the app to get fit and healthy. Come back if you want to quit.';

/** Same words as the trying-to-stop card on Today. */
export function quitCountdown(days: number | null): string {
  if (days == null) return 'No date yet';
  if (days === 0) return 'Today';
  if (days === 1) return '1 day to go';
  if (days > 1) return `${days} days to go`;
  return 'That date has passed';
}

/** Ring label. The label style draws this as DAYS TO GO. */
export const RING_DAYS_TO_GO = 'Days to go';

/** Same words as quitCountdown when no date is set. The label style draws NO DATE YET. */
export const RING_NO_DATE = 'No date yet';

/** Ring label. The label style draws this as DRINK-FREE THIS WEEK. */
export const RING_DRINK_FREE_WEEK = 'Drink-free this week';

/** Same words as the exploring label already on Today. The label style draws WHEN YOU’RE READY. */
export const RING_WHEN_READY = 'When you’re ready';

export type StageRingContent = {
  figure: string;
  label: string;
  /** 0 to 1. The sober ring uses the same scale. */
  fill: number;
};

/**
 * The ring in the Today card for a stage that has not stopped.
 * Stopped keeps the sober-day ring and returns null here.
 */
export function stageRingContent(input: {
  stage: Stage;
  quitDays: number | null;
  drinkFreeDays: number;
}): StageRingContent | null {
  if (showsSoberRecord(input.stage)) return null;
  if (input.stage === 'trying_to_stop') {
    if (input.quitDays == null) return { figure: '—', label: RING_NO_DATE, fill: 0 };
    if (input.quitDays < 0) return { figure: '—', label: RING_DAYS_TO_GO, fill: 0 };
    return { figure: String(input.quitDays), label: RING_DAYS_TO_GO, fill: 0 };
  }
  if (input.stage === 'cutting_down') {
    const days = Math.max(0, Math.min(7, Math.round(input.drinkFreeDays)));
    return { figure: `${days}/7`, label: RING_DRINK_FREE_WEEK, fill: days / 7 };
  }
  return { figure: '—', label: RING_WHEN_READY, fill: 0 };
}
