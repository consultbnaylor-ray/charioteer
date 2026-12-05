/**
 * Decides, per Thumos chat turn, whether Garmin readings go into the prompt.
 *
 * Garmin's API Brand Guidelines ("Combined or derived data") ask for the Garmin
 * attribution whenever Garmin device-sourced data materially influences an AI
 * output. Rather than guess afterwards whether the model leaned on the readings,
 * Thumos only sends Garmin readings when the person is asking about health,
 * sleep, training or their own figures. A reply is then marked as using Garmin
 * data exactly when Garmin readings were in that turn's prompt.
 *
 * That gives one guarantee in each direction:
 * - not marked: no Garmin reading was sent to the model for that reply;
 * - marked: Garmin readings were sent for a health or training question, so the
 *   attribution is shown even if the model only used them lightly.
 *
 * Breathing, cravings, mood, meals and general chat do not bring in Garmin data.
 */

const HEALTH_OR_TRAINING = new RegExp(
  [
    'garmin',
    'watch',
    'wearable',
    'tracker',
    'sleep\\w*',
    'slept',
    'naps?',
    'insomnia',
    'heart ?rates?',
    'resting heart',
    'heart',
    'hr',
    'hrv',
    'pulse',
    'bpm',
    'steps?',
    'walk(?:s|ed|ing)?',
    'runs?',
    'ran',
    'running',
    'jog\\w*',
    'cycl\\w*',
    'bike\\w*',
    'ride',
    'riding',
    'swim\\w*',
    'gym',
    'work ?outs?',
    'working out',
    'exercis\\w*',
    'train(?:ing|ed)?',
    'cardio',
    'fitness',
    'vo2\\w*',
    'v02',
    'recover\\w*',
    'stress\\w*',
    'body battery',
    'energy',
    'tired',
    'fatigue\\w*',
    'exhausted',
    'calories?',
    'kcal',
    'active',
    'activity',
    'activities',
    'intensity',
    'zones?',
    'pace',
    'distance',
    'km',
    'miles?',
    'marathon',
    '5k',
    '10k',
    'stats?',
    'statistics',
    'readings?',
    'data',
    'numbers',
    'figures',
    'trends?',
    'progress',
    'health',
    'healthy',
    'strength',
    'lift\\w*',
    'sore',
    'rest days?',
    'overtrain\\w*',
    'move',
    'moving',
    'movement',
  ].join('|'),
  'i',
);

const WORD = new RegExp(`(?:^|[^a-z0-9])(?:${HEALTH_OR_TRAINING.source})(?=$|[^a-z0-9])`, 'i');

/** True when this text asks about health, sleep, training, or the person's own figures. */
export function asksAboutHealthOrTraining(text: string | null | undefined): boolean {
  if (!text) return false;
  return WORD.test(text.toLowerCase());
}

/** A follow-up such as "and yesterday?" counts when the person's previous message was recent and about health. */
export const GARMIN_FOLLOW_UP_WINDOW_MS = 30 * 60 * 1000;

export type GarminTurnHistoryRow = { role: string; content: string; createdAt: string };

/**
 * Whether Garmin readings may go into this turn's prompt.
 * Consent and the personal-data switch are checked separately by garminAllowedForCoach.
 */
export function garminRelevantToTurn(input: {
  text: string;
  /** Stored messages, newest first or oldest first. */
  history?: readonly GarminTurnHistoryRow[];
  now?: Date;
}): boolean {
  if (asksAboutHealthOrTraining(input.text)) return true;
  const now = (input.now ?? new Date()).getTime();
  const previous = (input.history ?? [])
    .filter((row) => row.role === 'user' && typeof row.content === 'string')
    .map((row) => ({ content: row.content, at: Date.parse(row.createdAt) }))
    .filter((row) => Number.isFinite(row.at) && row.at <= now)
    .sort((left, right) => right.at - left.at)[0];
  if (!previous) return false;
  if (now - previous.at > GARMIN_FOLLOW_UP_WINDOW_MS) return false;
  return asksAboutHealthOrTraining(previous.content);
}

/**
 * Whether a saved reply is marked as using Garmin data.
 * Only a model reply counts. Scripted, offline, crisis, and paused replies never do.
 */
export function replyUsedGarminData(input: {
  modelAnswered: boolean;
  role: 'assistant' | 'offline';
  garminInPrompt: boolean;
}): boolean {
  return input.modelAnswered && input.role === 'assistant' && input.garminInPrompt;
}
