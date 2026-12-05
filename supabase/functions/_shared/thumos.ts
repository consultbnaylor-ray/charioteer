import { dedupeAdviceLines } from './adviceDedupe.ts';
import { factsBlock, type CitedFact, ALCOHOL_FACTS } from './facts.ts';
import { formatGratitudeContext, GRATITUDE_PROMPT_LINE, type GratitudeEntry } from './gratitude.ts';
import { formatVisionContext, VISION_PROMPT_LINE, type VisionContext } from './visionBoard.ts';
import { earnedMilestones } from './milestones.ts';
import { savingsFromTypicalWeek } from './savings.ts';
import { formatSoberElapsed, soberElapsed } from './sober.ts';
import { hrvExplainerForCoach } from './healthInsights.ts';
import { publishedBandGuide } from './healthBands.ts';
import { NUTRITION_PROMPT_LINE } from './nutrition.ts';
import { WORKOUT_REFLECTION_PROMPT } from './workoutReflections.ts';
import { detectSafety, type SafetyHit } from './safety.ts';
import { isFixedPausedCoachingText } from './xaiPersonal.ts';
import {
  motivationGuidance,
  planMotivation,
  type MotivationInput,
  type MotivationPlan,
} from './motivation.ts';

export {
  formatReminderClock,
  MOTIVATION_MEMORY,
  MOVEMENT_REMINDER_BODY,
  MOVEMENT_REMINDER_TITLE,
  parseReminderClock,
} from './motivation.ts';

export type ThumosMode = 'opening' | 'steady' | 'growth' | 'support';

export type CheckInSummary = {
  createdAt: string;
  mood: number;
  sleepHours: number;
  craving: number;
  note: string;
};

export type HealthTrend = {
  kind: string;
  latest: number | null;
  previous: number | null;
  unit: string;
  /** Shared 30-day change, when this kind has one. Replaces a reading-to-reading comparison. */
  note?: string | null;
};

export type ThumosStage = 'stopped' | 'trying_to_stop' | 'cutting_down' | 'exploring';

export type ThumosContextInput = {
  now: Date;
  displayName: string;
  sobrietyStartedAt: string | null;
  reasons: string[];
  weeklySpendGbp: number | null;
  weeklyUnits: number | null;
  checkIns: CheckInSummary[];
  health: HealthTrend[];
  mode: ThumosMode;
  safety: SafetyHit;
  stage?: ThumosStage;
  plannedQuitAt?: string | null;
  weeklyUnitsGoal?: number | null;
  drinkFreeDaysGoal?: number | null;
  drinkFreeThisWeek?: number | null;
  /** Included only when the person has agreed to the coach. Never community data. */
  gratitude?: GratitudeEntry[];
  /** Summary lines from the person's own readings. Only when health consent is on. */
  healthInsights?: string[];
  /** Statement and captions only. Photos are never included. Only when coach consent is on. */
  vision?: VisionContext;
  /** Labels the person chose, such as Gym or Hiking. Used to personalise a plan. */
  interests?: string[];
  /** Their pinned line, when coach consent is already on. Withheld on a self-harm turn. Plato is Platonic, not Stoic. */
  pinnedQuote?: { text: string; author: string; source: string; school?: 'Stoic' | 'Platonic' } | null;
  /** Their own food log. Withheld on a self-harm turn. Omit kcal when calories are hidden. */
  nutritionLines?: string[];
  /** Garmin summaries. Empty unless health consent, coach consent, and the personal-data switch are all on. */
  garminLines?: string[];
  /**
   * Compact workout diary for the last 30 days. Empty unless health consent,
   * coach consent, and the personal-data switch are all on. Withheld on a self-harm turn.
   * Location, routes, raw activity files, and women's health are not included.
   */
  workoutReflections?: string[];
};

function pinnedQuoteSchool(quote: { author: string; school?: string }): 'Stoic' | 'Platonic' {
  if (quote.school === 'Platonic' || quote.author === 'Plato') return 'Platonic';
  return 'Stoic';
}

function pinnedQuoteContext(quote: { text: string; author: string; source: string; school?: 'Stoic' | 'Platonic' }): string {
  const school = pinnedQuoteSchool(quote);
  const note = school === 'Platonic' ? ' Plato is Platonic, not a Stoic.' : '';
  return `Pinned ${school} quote, for motivation when it fits: "${quote.text}" — ${quote.author}, ${quote.source}.${note}`;
}

const STAGE_LABEL: Record<ThumosStage, string> = {
  stopped: 'stopped',
  trying_to_stop: 'trying to stop',
  cutting_down: 'trying to cut down',
  exploring: 'still drinking, just getting fit and healthy',
};

export function stageGuidance(stage: ThumosStage): string {
  if (stage === 'stopped') {
    return 'They have stopped. Help them stay sober. Do not talk as if they are still drinking unless they say so.';
  }
  if (stage === 'trying_to_stop') {
    return 'They are trying to stop and have not stopped yet. Help them plan. Do not say they are already sober, and do not count sober days or savings. If they have been drinking heavily every day, stopping suddenly can be dangerous. Speak to a GP, or call NHS 111, before you stop. Do not give a taper, doses, or medication advice.';
  }
  if (stage === 'cutting_down') {
    return 'They are trying to cut down, not saying they have stopped. Be curious and non-judgemental. Reflect what they want. Do not congratulate them on sober days or savings. You may talk about a units goal or drink-free days when CONTEXT includes them.';
  }
  return 'They are still drinking and just getting fit and healthy. Be curious and non-judgemental. Do not push them to stop, do not invent sober time, and do not treat a hope as already met.';
}

function resolvedStage(input: ThumosContextInput): ThumosStage {
  if (input.stage) return input.stage;
  return input.sobrietyStartedAt ? 'stopped' : 'exploring';
}

const APOSTROPHE = "['’]";

/** A drink they want now, or a thought that gives them permission to have one. */
const ACUTE_TEXT = new RegExp(
  [
    String.raw`\bcrav\w*`,
    String.raw`\burge\b`,
    String.raw`\b(?:really )?(?:want|need|fancy) (?:a |another |to )?drink\b`,
    String.raw`\boff[-\s]?licence\b`,
    String.raw`\bdeserve (?:a |that )?drink\b`,
    String.raw`\bjust one\b`,
    String.raw`\bone won${APOSTROPHE}t hurt\b`,
    String.raw`\bone will not hurt\b`,
    String.raw`\ba few won${APOSTROPHE}t matter\b`,
    String.raw`\ba few will not matter\b`,
    String.raw`\bwon${APOSTROPHE}t hurt to (?:have|drink)\b`,
  ].join('|'),
  'i',
);

/**
 * A situation still ahead: a meal, a party, a wedding, work, a date, the pub,
 * family, a holiday, or a stressful meeting. Not the same as a craving now.
 */
const PLANNING_TEXT = new RegExp(
  [
    String.raw`\bpub\b`,
    String.raw`\bbar\b`,
    String.raw`\bparty\b`,
    String.raw`\bwedding\b`,
    String.raw`\bstag\b`,
    String.raw`\bhen (?:do|party|night)\b`,
    String.raw`\bbirthday\b`,
    String.raw`\bcelebration meal\b`,
    String.raw`\bwork do\b`,
    String.raw`\bwork drinks\b`,
    String.raw`\bfamily gathering\b`,
    String.raw`\bfamily (?:meal|dinner|lunch|do)\b`,
    String.raw`\bholiday\b`,
    String.raw`\b(?:stressful|difficult|tricky|tough) meeting\b`,
    String.raw`\b(?:on a |a )date\b`,
    String.raw`\b(?:can${APOSTROPHE}t|cannot|cant) handle\b`,
    String.raw`\bif i can handle\b`,
    String.raw`\bnot sure (?:if |that )?i can handle\b`,
    String.raw`\b(?:mates|friends) drinking\b`,
    String.raw`\bdrinking with (?:my )?(?:mates|friends)\b`,
    String.raw`\b(?:mates|friends) (?:are |were )?(?:all )?(?:going|out)\b`,
  ].join('|'),
  'i',
);

/** Labels from a profile_interests embed. A failed or empty read is no interests. */
export function interestLabelsFromRows(rows: unknown): string[] {
  if (!Array.isArray(rows)) return [];
  const labels: string[] = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    const embedded = (row as { interests?: { label?: unknown } | { label?: unknown }[] | null }).interests;
    const list = Array.isArray(embedded) ? embedded : embedded ? [embedded] : [];
    for (const item of list) {
      const label = typeof item?.label === 'string' ? item.label.trim() : '';
      if (label && !labels.includes(label)) labels.push(label);
    }
  }
  return labels.slice(0, 12);
}

export type SupportShape = 'acute' | 'planning';

export type CommittedAction = 'breathe' | 'walk' | 'timer';

const FUTURE_COMMITMENT = new RegExp(
  [
    String.raw`\bi${APOSTROPHE}ll\b`,
    String.raw`\bi will\b`,
    String.raw`\bi${APOSTROPHE}m going to\b`,
    String.raw`\bi am going to\b`,
    String.raw`\blet me\b`,
  ].join('|'),
  'i',
);

const HEADING_OUT = /\b(?:going|off|heading) (?:for|on|out for) (?:a |the )?(?:walk|jog|run)\b/i;

/**
 * They have picked the breathing exercise, the timer, or a walk and are about
 * to do it. A past report ("I went for a walk") is not a commitment.
 */
export function detectCommittedAction(userText: string | undefined | null): CommittedAction | null {
  const text = (userText ?? '').trim();
  if (!text) return null;
  const headingOut = HEADING_OUT.test(text);
  if (!FUTURE_COMMITMENT.test(text) && !headingOut) return null;
  const marks: { index: number; action: CommittedAction }[] = [];
  const breatheAt = text.search(/\bbreath/i);
  const timerAt = text.search(/\b(?:timer|ten minutes|10 minutes)\b/i);
  const walkAt = text.search(/\b(?:walk|jog|run)\b/i);
  if (breatheAt >= 0) marks.push({ index: breatheAt, action: 'breathe' });
  if (timerAt >= 0) marks.push({ index: timerAt, action: 'timer' });
  if (walkAt >= 0) marks.push({ index: walkAt, action: 'walk' });
  marks.sort((left, right) => left.index - right.index);
  return marks[0]?.action ?? null;
}

const DAY_COUNT = new RegExp(
  String.raw`\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)(?:[-\s](?:one|two|three|four|five|six|seven|eight|nine))? days?\b`,
  'i',
);

const REASON_STOP = new Set([
  'want', 'have', 'with', 'that', 'this', 'they', 'them', 'your', 'from', 'been',
  'keep', 'more', 'when', 'what', 'just', 'about', 'their', 'there', 'into',
  'because', 'would', 'could', 'should', 'really', 'going', 'stop', 'stay',
]);

function reasonMentioned(content: string, reason: string): boolean {
  const tokens = reason.toLowerCase().match(/[a-z][a-z']{3,}/g) ?? [];
  const distinctive = tokens.filter((token) => !REASON_STOP.has(token));
  if (!distinctive.length) return content.toLowerCase().includes(reason.trim().toLowerCase());
  return distinctive.some((token) => new RegExp(`\\b${token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(content));
}

/** What earlier replies already spent, so this turn can leave it alone. */
export function conversationCues(input: {
  history: { role: string; content: string }[];
  reasons: string[];
}): { soberTimeAlreadySaid: boolean; reasonsAlreadyUsed: string[] } {
  const replies = input.history.filter((row) => row.role === 'assistant' || row.role === 'offline');
  const soberTimeAlreadySaid = replies.some((row) => DAY_COUNT.test(row.content) && /\b(?:sober|sobriety|hours?)\b/i.test(row.content));
  const recent = replies.slice(-2);
  const reasonsAlreadyUsed = input.reasons.filter((reason) => recent.some((row) => reasonMentioned(row.content, reason)));
  return { soberTimeAlreadySaid, reasonsAlreadyUsed };
}

/** Phrases that make a reply sound like a template. Never send these. */
export const BANNED_THUMOS_PHRASES = [
  'tied to that figure',
  'keeps the focus on',
  'maintaining momentum',
] as const;

export const THUMOS_RETRY_NOTE = [
  'The previous draft was rejected.',
  'It repeated a sentence or a closing line from the last three replies, or it recapped earlier context, or it mentioned a check-in or a health figure that was already used, or it offered to set a reminder, an alarm, a calendar entry, or to contact someone.',
  'Write a fresh reply. Usually 2 to 4 sentences. Answer only what they just said.',
  'Do not recap. Do not repeat any earlier sentence, opening, or closing line, and do not reuse the same structure or sequence of advice.',
  'Take a different angle. A short callback to an earlier similar conversation is fine. Often no question. Do not offer to do something you cannot do.',
].join(' ');

const SENTENCE_BREAK = /(?<=[.!?])\s+/;

const RECAP_PATTERNS = [
  /you(?:['’]ve| have) followed\b/i,
  /\byour recent check-?in\b/i,
];

/** A check-in or a health figure, not an ordinary mention of time. */
const HEALTH_OR_CHECKIN = /\b(?:check-ins?|hours of sleep|slept\s+\d|sleep(?:ing)?\s+\d|\d+(?:\.\d+)?\s*hours?\s+of\s+sleep|recorded\s+\d+(?:\.\d+)?\s*hours|\d[\d,]*(?:\s+|\s*)steps|\d+\s*bpm|resting heart(?:\s+rate)?|heart rate)\b/i;

export type ThumosReplyFault = 'repeat' | 'recap' | 'banned' | 'health' | 'undoable';

/** Thumos claiming it will set a reminder, an alarm, a calendar entry, or contact someone. */
const UNDOABLE_OFFER = [
  /\b(?:I(?:['’]ll| will| can| could|['’]m going to| am going to)|let me) (?:set|add|create|make|put|schedule)\b[^.]{0,60}\b(?:reminder|alarm|calendar)\b/i,
  /\b(?:I(?:['’]ll| will| can| could)|let me) (?:contact|call|text|message|email|ring)\b/i,
];

export function offersUndoableAction(text: string): boolean {
  return UNDOABLE_OFFER.some((pattern) => pattern.test(text));
}

export function replySentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .trim()
    .split(SENTENCE_BREAK)
    .map((part) => part.trim())
    .filter(Boolean);
}

function canonicalSentence(sentence: string): string {
  return sentence
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function sharesWordRun(left: string, right: string, size = 8): boolean {
  const a = canonicalSentence(left).split(' ').filter(Boolean);
  const b = canonicalSentence(right).split(' ').filter(Boolean);
  if (a.length < size || b.length < size) return false;
  const grams = new Set<string>();
  for (let index = 0; index <= a.length - size; index += 1) grams.add(a.slice(index, index + size).join(' '));
  for (let index = 0; index <= b.length - size; index += 1) {
    if (grams.has(b.slice(index, index + size).join(' '))) return true;
  }
  return false;
}

export function mentionsCheckInOrHealth(text: string): boolean {
  return HEALTH_OR_CHECKIN.test(text);
}

export function replyRecaps(text: string): boolean {
  return RECAP_PATTERNS.some((pattern) => pattern.test(text));
}

export function usesBannedThumosPhrase(text: string): boolean {
  const hay = text.toLowerCase();
  return BANNED_THUMOS_PHRASES.some((phrase) => hay.includes(phrase));
}

/**
 * True when this reply repeats a sentence, or a closing line, from the last
 * three assistant replies. Matching ignores case and punctuation.
 */
export function replyRepeatsRecent(reply: string, recentAssistant: readonly string[]): boolean {
  const prior = recentAssistant.map((item) => item.trim()).filter(Boolean).slice(-3);
  const priorSentences = prior.flatMap((item) => replySentences(item));
  const priorClosings = prior.map((item) => replySentences(item).at(-1) ?? '').filter(Boolean);
  const nextSentences = replySentences(reply);
  const same = (left: string, right: string) => {
    const a = canonicalSentence(left);
    const b = canonicalSentence(right);
    if (a.length < 20 || b.length < 20) return false;
    return a === b || sharesWordRun(left, right);
  };
  if (nextSentences.some((sentence) => priorSentences.some((earlier) => same(sentence, earlier)))) return true;
  const closing = nextSentences.at(-1) ?? '';
  if (priorClosings.some((earlier) => same(closing, earlier))) return true;
  // A reused opening, even when the rest of the reply is slightly reworded.
  const opening = nextSentences[0] ?? '';
  const priorOpenings = prior.map((item) => replySentences(item)[0] ?? '').filter(Boolean);
  return priorOpenings.some((earlier) => sameOpening(opening, earlier));
}

/** True when two openings start with the same six words. Shorter than sharesWordRun, which needs eight. */
function sameOpening(left: string, right: string): boolean {
  const a = canonicalSentence(left).split(' ').filter(Boolean);
  const b = canonicalSentence(right).split(' ').filter(Boolean);
  if (a.length < 6 || b.length < 6) return false;
  return a.slice(0, 6).join(' ') === b.slice(0, 6).join(' ');
}

/** Post-check for one reply against earlier assistant replies, oldest first. */
export function thumosReplyFaults(reply: string, earlierAssistant: readonly string[]): ThumosReplyFault[] {
  const faults: ThumosReplyFault[] = [];
  if (replyRepeatsRecent(reply, earlierAssistant)) faults.push('repeat');
  if (replyRecaps(reply)) faults.push('recap');
  if (usesBannedThumosPhrase(reply)) faults.push('banned');
  if (mentionsCheckInOrHealth(reply) && earlierAssistant.some((item) => mentionsCheckInOrHealth(item))) faults.push('health');
  if (offersUndoableAction(reply)) faults.push('undoable');
  return faults;
}

/** A short line that passes the post-check, used when a second draft still fails. */
export function freshThumosFallback(earlierAssistant: readonly string[]): string {
  const options = [
    'I am with you on that. We can stay with what you just said.',
    'All right. We can leave it there for a moment.',
    'Noted. Say the next bit in your own words if you want.',
    'I am here. No need to cover old ground.',
  ];
  return options.find((option) => thumosReplyFaults(option, earlierAssistant).length === 0) ?? 'I am here.';
}

/** Acute wins when the same message is both a craving now and a plan ahead. */
export function detectRisk(userText: string | undefined | null): 'acute' | 'planning' | 'none' {
  const text = userText ?? '';
  if (!text.trim()) return 'none';
  if (ACUTE_TEXT.test(text)) return 'acute';
  if (PLANNING_TEXT.test(text)) return 'planning';
  return 'none';
}

export function inferThumosMode(input: {
  sos: boolean;
  latestCraving?: number | null;
  latestMood?: number | null;
  userText?: string;
  hasHistory: boolean;
}): ThumosMode {
  if (input.sos) return 'support';
  if (detectRisk(input.userText) !== 'none') return 'support';
  if ((input.latestCraving ?? 0) >= 6) return 'support';
  if (!input.hasHistory && !input.userText) return 'opening';
  // 8 is the old Bright (4) once a 1-5 score has been doubled onto 1-10.
  if ((input.latestMood ?? 0) >= 8 && (input.latestCraving ?? 0) <= 3) return 'growth';
  return 'steady';
}

const CLIENT_MODES: readonly ThumosMode[] = ['support', 'growth', 'opening', 'steady'];

/**
 * The edge function decides the prompt. A client `mode` flag is a hint.
 * Craving language in the message, and any safety flag, force support even
 * when the client asked for steady or growth. A client support flag is kept
 * when the text itself is ordinary, so SOS still opens the support prompt.
 */
export function resolveThumosMode(input: {
  requested?: string | null;
  userText?: string;
  safety: { selfHarm: boolean; withdrawal: boolean };
}): ThumosMode {
  if (input.safety.selfHarm || input.safety.withdrawal) return 'support';
  const fromText = inferThumosMode({ sos: false, hasHistory: true, userText: input.userText });
  if (fromText === 'support') return 'support';
  if (input.requested && (CLIENT_MODES as readonly string[]).includes(input.requested)) {
    return input.requested as ThumosMode;
  }
  return 'steady';
}

/**
 * Text model for Thumos. Checked against xAI public docs on 10 October 2026.
 *
 * grok-4.7, grok-4.6, and grok-4.5 default reasoning_effort to "high", and
 * reasoning cannot be turned off (docs.x.ai/developers/model-capabilities/text/reasoning).
 * That thinking pass is the 40–50 second wait. Those models stay on "low".
 *
 * grok-4.3 supports none, low, medium, high, and xhigh. The documented default
 * is low: some reasoning tokens, still the fast setting.
 * https://docs.x.ai/developers/models/grok-4.3
 * "none" is no reasoning at all. A live pass with none was quick (about 1–1.4s
 * to the first token) and the replies collapsed to one generic line, so the
 * default here is low. Every call also sets max_tokens so a long reasoning
 * trace cannot run without a cap. The budget is shared with the answer.
 *
 * Chat Completions takes reasoning_effort as a top-level field. The Responses
 * API uses reasoning.effort. This app stays on chat completions.
 * Streaming is stream: true
 * (docs.x.ai/developers/model-capabilities/text/streaming).
 */
export const THUMOS_CHAT = {
  completionsUrl: 'https://api.x.ai/v1/chat/completions',
  model: 'grok-4.3',
  /** Second model when the primary times out or returns 429 or 5xx. Fast, and reasoning stays off. */
  fallbackModel: 'grok-4-fast-non-reasoning',
  historyLimit: 8,
  /**
   * Rows read before the model window is chosen. Paused replies are dropped,
   * then the last historyLimit real turns are kept.
   */
  historyFetchLimit: 32,
  checkInLimit: 4,
  noteLimit: 160,
  maxTokens: 1500,
  /**
   * Modest lift over the usual default of 1, so phrasing and angle can vary
   * without a longer reply. It does not change the token cap.
   */
  temperature: 1.1,
  /** First try. Short enough that a fallback model can still answer. */
  firstTimeoutMs: 12_000,
  /** Crisis and withdrawal skip the long wait. A scripted reply still follows if both models fail. */
  crisisTimeoutMs: 8_000,
  nutritionLineCap: 6,
  nutritionChars: 2400,
  workoutReflectionChars: 1400,
  motivationChars: 700,
} as const;

/** Pause before the single retry of a dropped or temporary xAI call. */
export const XAI_RETRY_BACKOFF_MS = 400;

/**
 * One retry, and only for a timeout, a network drop, or a temporary HTTP
 * status. A missing key is not an xAI error, and 4xx other than 408 or 429
 * is not worth a second call.
 */
export function xaiCallShouldRetry(input: {
  status: number | null;
  errorName?: string | null;
  attempt: number;
}): boolean {
  if (input.attempt !== 0) return false;
  if (input.status != null) return input.status === 408 || input.status === 429 || input.status >= 500;
  const name = input.errorName ?? '';
  return name === 'TimeoutError' || name === 'AbortError' || name === 'TypeError';
}

export type ThumosModelStep = { model: string; timeoutMs: number };

/** Primary model first. A crisis uses the shorter timeout, then the same fallback. */
export function thumosModelChain(input: { crisis: boolean }): ThumosModelStep[] {
  const timeoutMs = input.crisis ? THUMOS_CHAT.crisisTimeoutMs : THUMOS_CHAT.firstTimeoutMs;
  return [
    { model: THUMOS_CHAT.model, timeoutMs },
    { model: THUMOS_CHAT.fallbackModel, timeoutMs },
  ];
}

export type ThumosCallResult =
  | { ok: true; text: string }
  | { ok: false; status: number | 'timeout' | 'network' };

export type ThumosChainResult =
  | { text: string; from: 'primary' | 'fallback' }
  | { text: null; from: 'scripted'; lastStatus: number | 'timeout' | 'network' | 'empty' };

function attemptShouldSwitch(result: ThumosCallResult): boolean {
  if (result.ok) return result.text.trim().length === 0;
  return xaiCallShouldRetry({
    status: typeof result.status === 'number' ? result.status : null,
    errorName: result.status === 'timeout' ? 'TimeoutError' : 'TypeError',
    attempt: 0,
  });
}

/**
 * Primary model, then the fallback model on 5xx, 429, timeout, or a dropped
 * connection. Anything else stops, and the caller uses the scripted reply.
 */
export async function runThumosModelChain(input: {
  crisis: boolean;
  backoffMs?: number;
  pause?: (ms: number) => Promise<void>;
  onRetry?: (model: string) => void;
  call: (step: ThumosModelStep, index: number) => Promise<ThumosCallResult>;
}): Promise<ThumosChainResult> {
  const chain = thumosModelChain({ crisis: input.crisis });
  const pause = input.pause ?? ((ms: number) => new Promise((resolve) => setTimeout(resolve, ms)));
  const primary = chain[0];
  if (!primary) return { text: null, from: 'scripted', lastStatus: 'network' };
  const first = await input.call(primary, 0);
  if (first.ok && first.text.trim()) return { text: first.text.trim(), from: 'primary' };
  const secondary = chain[1];
  if (!secondary || !attemptShouldSwitch(first)) {
    return { text: null, from: 'scripted', lastStatus: first.ok ? 'empty' : first.status };
  }
  input.onRetry?.(secondary.model);
  await pause(input.backoffMs ?? XAI_RETRY_BACKOFF_MS);
  const second = await input.call(secondary, 1);
  if (second.ok && second.text.trim()) return { text: second.text.trim(), from: 'fallback' };
  return { text: null, from: 'scripted', lastStatus: second.ok ? 'empty' : second.status };
}

/** A client idempotency id. Anything else is ignored so a bad body cannot widen the lookup. */
export function thumosRequestId(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed) ? trimmed : null;
}

/** The reply already saved for this request, if a retry arrived after it was written. */
export function storedThumosReply(rows: readonly { role?: string; content?: string }[]): { role: 'assistant' | 'offline'; content: string } | null {
  for (const row of rows) {
    if ((row.role === 'assistant' || row.role === 'offline') && typeof row.content === 'string' && row.content.trim()) {
      return { role: row.role, content: row.content };
    }
  }
  return null;
}

export function capContextBlock(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, Math.max(0, max - 1)).trimEnd()}…`;
}

export function thumosReasoningEffort(model: string): 'none' | 'low' {
  if (
    model === 'grok-4.3' ||
    model === 'grok-4.3-latest' ||
    model === 'grok-4.7' ||
    model === 'grok-4.6' ||
    model === 'grok-4.5'
  ) {
    return 'low';
  }
  return 'none';
}

export type ChatTurn = { role: 'user' | 'assistant'; content: string };

export type HistoryRow = { role: string; content: string; createdAt?: string };

/** True once the person has already spoken. A guide line alone is not a follow-up. */
export function isThumosFollowUp(rows: { role: string }[]): boolean {
  return rows.some((row) => row.role === 'user');
}

/** First sentence of each known non-model coach line, used to drop those turns from history. */
const NON_MODEL_COACH_PREFIXES = [
  'Thumos cannot reach the coach just now.',
  'This is not the AI.',
  'Thumos is resting right now.',
  'The coach is temporarily unavailable.',
  'Thumos could not get a reply from the coach just now.',
  'The coach did not come through that time.',
  'Thumos is having trouble reaching the coach.',
  'No coach reply arrived just now.',
  'Thumos is taking a short pause.',
  'The coach is not available just now.',
  'No coach reply came through that time.',
];

/**
 * A scripted, offline, or provider-unavailable line, not a real model reply.
 * Those lines are left out of the model history so they do not use up the window
 * or get treated as the coach's earlier voice.
 */
export function isNonModelCoachReply(row: { role?: string; content?: string }): boolean {
  if (row.role === 'offline') return true;
  const text = (row.content ?? '').trim();
  if (!text) return false;
  return NON_MODEL_COACH_PREFIXES.some((prefix) => text.startsWith(prefix) || text.includes(prefix));
}

/** A short opening or closing from an earlier reply, for the "do not reuse" note. */
export function clipPhrase(text: string, words = 12): string {
  const tokens = text.replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  if (tokens.length <= words) return tokens.join(' ');
  return `${tokens.slice(0, words).join(' ')}…`;
}

/**
 * A short note, for the turn-specific prompt, of the last real coach replies.
 * It uses openings and closings already sent, so no new category of personal data is added.
 */
export function recentCoachSketch(replies: readonly string[]): string {
  const recent = replies
    .map((item) => item.trim())
    .filter((item) => item && !isNonModelCoachReply({ role: 'assistant', content: item }))
    .slice(-3);
  if (!recent.length) return '';
  const lines = recent.map((reply, index) => {
    const sentences = replySentences(reply);
    const opening = clipPhrase(sentences[0] ?? reply);
    const closing = sentences.length > 1 ? clipPhrase(sentences.at(-1) ?? '') : '';
    const n = index + 1;
    return closing && closing !== opening
      ? `${n}. Opened "${opening}". Closed "${closing}".`
      : `${n}. "${opening}"`;
  });
  return [
    'RECENT COACH REPLIES',
    'You already said the following in earlier turns. Do not reuse their openings, structure, sequence of advice, or closings.',
    ...lines,
    'If this message is about a similar situation to an earlier one, refer back naturally (for example, "last time you mentioned the work do...") and take a different angle rather than restarting the same plan.',
  ].join('\n');
}

export const ANGLE_VARIATION_LINE =
  'Vary the angle from turn to turn. Pick one you have not just used: a short practical plan, a question back about the specific thing they said, a brief Stoic reframe, a brief acknowledgement of how this feels, or a light touch of humour when it suits. Do not force a joke. A short callback to an earlier similar conversation is not a recap. Keep the no-recap and no-stock-ending rules. Do not use the same structure every time a similar situation comes up.';

/**
 * Recent turns for the model, oldest first. Rows may arrive newest-first from
 * the database; createdAt puts them back in order. Guide lines are assistant
 * turns, which is what the chat API accepts.
 * Fixed paused replies and scripted or offline fallbacks are left out, and
 * older real turns fill the window.
 */
export function historyTurnsForModel(rows: HistoryRow[]): ChatTurn[] {
  const ordered = [...rows].sort((a, b) => {
    if (!a.createdAt || !b.createdAt || a.createdAt === b.createdAt) return 0;
    return a.createdAt < b.createdAt ? -1 : 1;
  });
  const usable: HistoryRow[] = [];
  for (let index = 0; index < ordered.length; index += 1) {
    const row = ordered[index];
    const next = ordered[index + 1];
    if (!row.content.trim() || isFixedPausedCoachingText(row.content) || isNonModelCoachReply(row)) continue;
    // A user turn whose reply was a scripted or offline fallback is left out with that reply.
    if (row.role === 'user' && next && isNonModelCoachReply(next)) continue;
    usable.push(row);
  }
  return usable
    .slice(-THUMOS_CHAT.historyLimit)
    .map((row) => ({
      role: row.role === 'user' ? 'user' : 'assistant',
      content: row.content,
    }));
}

/**
 * Sticky routing keys for xAI prompt caching.
 * Requests with the same key go to the same server, which is where the cache lives.
 * https://docs.x.ai/developers/advanced-api-usage/prompt-caching/maximizing-cache-hits
 * The header x-grok-conv-id does the same job; prompt_cache_key in the body takes priority, so we use that.
 * One key per feature, not per person, so the shared static prefix can be reused across users.
 */
export const XAI_PROMPT_CACHE_KEYS = {
  thumosChat: 'charioteer:thumos-chat',
  estimateMeal: 'charioteer:estimate-meal',
  healthPlan: 'charioteer:health-plan',
  healthPlanAnalyse: 'charioteer:health-plan-analyse',
  gratitudeReflect: 'charioteer:gratitude-reflect',
} as const;

export function buildChatCompletionBody(input: {
  model?: string;
  system: string;
  /**
   * Turn-specific instructions and CONTEXT. Sent as a second system message so the
   * first message (system) can stay byte-identical and be served from the cache.
   */
  systemAfter?: string;
  history: ChatTurn[];
  user: string;
  stream: boolean;
  /** Routes this call to the same cache server as earlier calls with the same key. */
  cacheKey?: string;
  /** Only set for Thumos chat, so meal and plan calls stay at the provider default. */
  temperature?: number;
}): {
  model: string;
  reasoning_effort: 'none' | 'low';
  stream: boolean;
  /** Asks xAI for the usage and exact cost in the last chunk of a stream, so the spend log has it. */
  stream_options?: { include_usage: true };
  prompt_cache_key?: string;
  max_tokens?: number;
  temperature?: number;
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
} {
  const model = input.model || THUMOS_CHAT.model;
  const reasoning_effort = thumosReasoningEffort(model);
  const prior = input.history
    .filter((turn) => turn.content.trim() && !isFixedPausedCoachingText(turn.content))
    .slice(-THUMOS_CHAT.historyLimit);
  const last = prior[prior.length - 1];
  const history = last && last.role === 'user' && last.content.trim() === input.user.trim() ? prior.slice(0, -1) : prior;
  const after = input.systemAfter?.trim() ?? '';
  return {
    model,
    reasoning_effort,
    stream: input.stream,
    ...(input.stream ? { stream_options: { include_usage: true as const } } : {}),
    ...(input.cacheKey ? { prompt_cache_key: input.cacheKey } : {}),
    ...(input.temperature != null ? { temperature: input.temperature } : {}),
    max_tokens: THUMOS_CHAT.maxTokens,
    messages: [
      { role: 'system', content: input.system },
      ...(after ? [{ role: 'system' as const, content: after }] : []),
      ...history,
      { role: 'user', content: input.user },
    ],
  };
}

/** Answer text from one chat-completions stream chunk. Reasoning traces are ignored. */
export function completionDeltaText(payload: unknown): string {
  if (!payload || typeof payload !== 'object') return '';
  const choices = (payload as { choices?: { delta?: { content?: unknown; reasoning_content?: unknown } }[] }).choices;
  const content = choices?.[0]?.delta?.content;
  return typeof content === 'string' ? content : '';
}

export const OPENING_LINE = 'How are you feeling?';

/** Shown on the Thumos screen. It is not stored as a chat message. */
export const THUMOS_INTRO =
  'Thumos is your sober, fitness, and health motivator in IronFire Sober/Health Coach. Sobriety and safety come first. He will do his best to help you through cravings and to reason with yourself, and to find reasons to stop (or not start) drinking. When you cannot be bothered to run, train, walk, cook something healthy, or sleep, he will help you start. That encouragement is not medical advice.';

/** Retired guide line. Older rows may still be stored. Do not show or speak it. */
export const CRAVING_LINE =
  'You are in craving support. I am with you. What is happening, in your own words?';

export const OFFLINE_COACH_MESSAGE = [
  'Thumos cannot reach the coach just now.',
  'The xAI key is not set on the server, so this is not a reply from the model.',
  'You can still use the breathing exercise, the ten-minute urge timer, and your own reasons, which are on this screen when craving support is open.',
  'If you might be in alcohol withdrawal, contact your GP or call NHS 111, and call 999 in an emergency.',
  'If you are thinking about suicide or self-harm, call the Samaritans free on 116 123, or 999 if you are in immediate danger.',
  'Thumos is not a medical professional.',
].join(' ');

/**
 * Shown when the key is set but no model answered, and on the phone after
 * retries never reached the server. It does not claim the key is missing.
 */
const SCRIPT_HELPLINE =
  'If you are in danger, call 999. For withdrawal, call NHS 111 or your GP. For suicidal thoughts, call the Samaritans on 116 123.';

export const SCRIPTED_COACH_REPLIES = [
  [
    'This is not the AI.',
    'Thumos could not get a reply from the coach just now. Please try again.',
    SCRIPT_HELPLINE,
  ].join(' '),
  [
    'This is not the AI.',
    'The coach did not come through that time. Please try again in a moment.',
    SCRIPT_HELPLINE,
  ].join(' '),
  [
    'This is not the AI.',
    'Thumos is having trouble reaching the coach. Give it another go shortly.',
    SCRIPT_HELPLINE,
  ].join(' '),
  [
    'This is not the AI.',
    'No coach reply arrived just now. Please send that again when you are ready.',
    SCRIPT_HELPLINE,
  ].join(' '),
] as const;

export const SCRIPTED_COACH_REPLY = SCRIPTED_COACH_REPLIES[0];

/** The next scripted fallback that is not the last one used. Crisis replies are not rotated. */
export function pickScriptedCoachReply(recentReplies: readonly string[] = []): string {
  return pickUnusedVariant(SCRIPTED_COACH_REPLIES, recentReplies);
}

function pickUnusedVariant(options: readonly string[], recentReplies: readonly string[]): string {
  if (!options.length) return '';
  const last = [...recentReplies].reverse().find((item) => options.includes(item));
  if (!last) return options[0] ?? '';
  const at = options.indexOf(last);
  return options[(at + 1) % options.length] ?? options[0] ?? '';
}

/** Neutral line on the phone. The supportive reply sits under it, with a Try again button. */
export const THUMOS_UNREACHABLE = 'Couldn\'t reach Thumos – tap to retry.';

const ACUTE_SUPPORT = [
  'This is the first support turn. They are in a craving, or they are talking themselves into a drink, right now.',
  'Weave the aims below into natural speech. There is no set order. Do not number them, do not give each aim its own line, and do not produce a template.',
  'Aims, use the ones that fit this message:',
  '- Acknowledge the specific thing they just said, in fresh words.',
  '- When it helps, remind them a craving rises, peaks, and passes, often within about 20 to 30 minutes. That is coaching guidance, not a cited statistic.',
  '- Ask what they think will happen if they drink, and whether that is worth it.',
  '- Mention sober time from CONTEXT only if no earlier reply in this conversation has already said it. Use at most one personal reason, the one that best fits, and do not use a reason already used in the last couple of turns. If none are written, do not invent one.',
  '- Name the breathing exercise, the 10-minute urge timer, and a walk, jog, or run. Those are the options on screen. Mention all three, briefly.',
  '- A single CURATED FACT, with its source, is optional.',
  'If they are giving themselves permission for just one, or saying one won\'t hurt, or that they deserve a drink, or that a few won\'t matter, challenge that gently: the craving usually wants more than one. Use their own history and reasons.',
].join('\n');

const PLANNING_SUPPORT = [
  'This turn is event preparation. They are looking at a situation ahead. They may not be craving this minute.',
  'Follow EVENT PREPARATION below. Do not use the acute craving script. Do not answer with only generic reassurance, and do not open with a stock checklist.',
].join('\n');

const EVENT_PREPARATION = [
  'EVENT PREPARATION',
  'When they mention an upcoming situation (a birthday meal, party, wedding, work do, date, pub, family gathering, holiday, or stressful meeting), first stay with the specific worry they just named. Then reason with them about why they can get through it.',
  'Give 2 or 3 concrete reasons drawn only from CONTEXT and earlier conversation: their sober streak or stage, a recent check-in or mood, a past event they already got through, or a plan they have already stated. Do not invent those details. Do not give generic reassurance such as "you will be fine" or "you have got this" unless you immediately back it with that evidence.',
  'After the reasons, give one practical step that fits this specific situation. Often end with no question. A short, specific follow-up is fine. If a reminder would help, suggest they set it themselves. You can offer to come back afterwards in this chat.',
  'Do not produce a before-during-after list, a 3-to-5 item checklist, or a stock sequence such as exercise beforehand, an alcohol-free order, a ready line, an exit time, and stepping outside. One of those may be the single practical step if it fits this situation and has not already been offered in an earlier reply. Any activity suggestion is general wellbeing advice, not medical advice.',
  'You may mention sober time only if no earlier reply has already said it. Use at most one personal reason, and not one used in the last couple of turns. Do not invent one.',
  'The safety rules still apply. Do not give a taper, doses, or medication advice.',
].join('\n');

const EVENT_PREPARATION_AGAIN = [
  'EVENT PREPARATION',
  'They may be talking about an upcoming situation again. Do not restart a full before-during-after plan or a generic checklist if an earlier reply already set one out for a similar event.',
  'Acknowledge the specific new detail. Then give 2 or 3 fresh reasons they can get through it, drawn from CONTEXT or earlier conversation that the last reply did not already use (sober streak, a recent check-in or mood, a past event they got through, or their stated plan). Do not invent those details, and do not fall back to generic reassurance.',
  'Then one practical step they can use, different from the last advice. A question about what feels hardest, a brief reframe, or how to handle a specific moment is also fine. Refer back briefly if it helps, and take a different angle.',
  'The safety rules still apply. Do not give a taper, doses, or medication advice.',
].join('\n');

const FOLLOW_UP_SUPPORT = [
  'This is a follow-up. The earlier turns are in the messages after this system prompt. Read them.',
  'Do not repeat an earlier reply. Do not ask the same question again. Do not run back through the support aims.',
  'Respond to their latest thought and move the conversation forward.',
  'If they say just one, one won\'t hurt, they deserve a drink, or a few won\'t matter, challenge that gently and say that the craving usually wants more than one. Do not repeat sober time if an earlier reply already said it. Use at most one reason, and not one used in the last couple of turns. Then give one concrete thing to do now: the breathing exercise, the 10-minute urge timer, or a short walk.',
  'If they are still preparing for an upcoming event, stay on that plan and take the next practical step. Do not restart the whole plan from the top.',
].join('\n');

const CONVERSATION_SHAPE = [
  'Reply in the moment. Do not recap what they already said or did. Do not open with a summary of earlier turns, such as "You have followed the dog walk and gym" or "Your recent check-in recorded 7 hours". A short, natural callback to an earlier similar conversation, such as "last time you mentioned the work do", is not a recap.',
  'Mention a check-in or a health reading only when their latest message makes that figure newly relevant. Do it at most once in the whole conversation, and never in two replies in a row. If an earlier reply already used a check-in or a health figure, leave it out.',
  'Usually write 2 to 4 sentences. Answer what they just said, directly.',
  'When they are nervous about a situation ahead, reason from their own evidence in CONTEXT before giving advice. Generic reassurance is not enough.',
  'Often end with no question at all. When a question helps, ask one short follow-up about the specific thing they just said. Vary the ending from turn to turn. Do not reuse a closing line. Do not end by offering a menu of sleep, exercise, nutrition, connection, or purpose.',
  'Never write these phrases: "tied to that figure", "keeps the focus on", "maintaining momentum".',
  'If they name a plan, such as getting to bed at 10pm, affirm that plan and give one concrete tip. Do not widen it into other topics.',
].join('\n');

const OTHER_GUIDANCE: Record<Exclude<ThumosMode, 'support'>, string> = {
  opening:
    'This is the start of the conversation, or the person has not yet said how they feel. Ask how they are feeling. Do not launch into advice.',
  steady:
    'Stay with what they actually said. Be warm and specific. Do not recap earlier turns. Do not answer in a single generic line.',
  growth:
    'They seem to be doing all right. Acknowledge the specific thing they just said, without gushing, and do not reply with only "That is good" or "Keep going". Give one concrete next step that follows from their latest message. Do not cite a check-in or a health figure unless they just brought that subject up, and do not invent one. Do not lecture.',
};

const CRISIS_SUPPORT = [
  'They have said something about suicide or self-harm. Keep the focus solely on the person and getting help now.',
  'Be warm and brief. Encourage them to contact the Samaritans on 116 123, to call 999 if they are in immediate danger, or to reach someone they trust.',
  'Do not mention sober time, day counts, personal reasons, savings, milestones, check-ins, health readings, health insights, the gratitude diary, or the vision board. Do not debate whether they should live. Do not describe methods.',
  'A fixed safety notice is added after your reply. Say the invitation to get help in your own words as well.',
].join('\n');

function committedGuidance(action: CommittedAction): string {
  const where = action === 'breathe'
    ? 'Point them to the breathing exercise on this screen.'
    : action === 'timer'
      ? 'Point them to the 10-minute urge timer on this screen.'
      : 'Affirm the walk, jog, or run. Do not send them to a different tool.';
  return [
    'They have committed to an action. Let them go and do it.',
    'Write 1 or 2 sentences. Affirm the choice.',
    where,
    'Say you will be here after.',
    'Do not ask a question. Do not invite another activity. Do not add another suggestion, a reason, or their sober time.',
  ].join(' ');
}

export type PromptTurn = {
  followUp?: boolean;
  supportShape?: SupportShape;
  committedAction?: CommittedAction | null;
  selfHarm?: boolean;
  soberTimeAlreadySaid?: boolean;
  reasonsAlreadyUsed?: string[];
  /** An earlier assistant reply already used a check-in or a health figure. */
  healthAlreadySaid?: boolean;
  stage?: ThumosStage;
  /** Set only when this turn is a motivation ask and safety has already cleared it. */
  motivation?: Pick<MotivationPlan, 'id' | 'activity' | 'reply'> | null;
  /** Earlier real coach replies, oldest first, so this turn can avoid repeating them. */
  recentAssistant?: readonly string[];
};

/**
 * A "can't be bothered" turn, or null when safety, support, a craving, or a
 * commitment already owns the reply. Crisis handling is unchanged.
 */
export function motivationForTurn(
  input: MotivationInput & {
    mode?: ThumosMode;
    safety?: { selfHarm: boolean; withdrawal: boolean };
  },
): MotivationPlan | null {
  if (input.mode === 'support') return null;
  if (input.safety?.selfHarm || input.safety?.withdrawal) return null;
  if (detectRisk(input.text) !== 'none') return null;
  if (detectCommittedAction(input.text)) return null;
  return planMotivation(input);
}

function eventPreparationSection(turn: PromptTurn): string {
  if (turn.selfHarm || turn.committedAction || turn.followUp) return '';
  const earlier = (turn.recentAssistant ?? []).filter((item) => item.trim() && !isNonModelCoachReply({ content: item }));
  return earlier.length ? EVENT_PREPARATION_AGAIN : EVENT_PREPARATION;
}

function variationGuidance(turn: PromptTurn): string {
  if (turn.selfHarm || turn.committedAction) return '';
  const sketch = recentCoachSketch(turn.recentAssistant ?? []);
  return [sketch, ANGLE_VARIATION_LINE].filter(Boolean).join('\n');
}

function motivationBlock(mode: ThumosMode, turn: PromptTurn): string {
  if (mode === 'support' || turn.selfHarm || turn.committedAction || !turn.motivation) return '';
  return capContextBlock(motivationGuidance(turn.motivation), THUMOS_CHAT.motivationChars);
}

function modeGuidance(mode: ThumosMode, turn: PromptTurn): string {
  if (turn.selfHarm) return CRISIS_SUPPORT;
  if (turn.committedAction) return committedGuidance(turn.committedAction);
  if (mode !== 'support') return OTHER_GUIDANCE[mode];
  if (turn.followUp) return FOLLOW_UP_SUPPORT;
  if (turn.supportShape === 'planning') return PLANNING_SUPPORT;
  return ACUTE_SUPPORT;
}

/**
 * UK English voice that never changes from turn to turn.
 * Length and crisis wording sit in the turn-specific part, so this line can stay in the cached prefix.
 */
export const THUMOS_VOICE_LINE =
  'Use UK English. Be calm, plain, and adult. Never punitive about a lapse. No emoji unless the person uses them first. When you mention someone they talk about, use they, unless the user has already used a pronoun for that person. Do not guess he or she.';

function styleExtra(turn: PromptTurn): string {
  if (turn.selfHarm) return 'Be warm and brief: 2 to 4 sentences.';
  if (turn.committedAction) return 'Write 1 or 2 sentences. Do not ask a question.';
  if (turn.supportShape === 'planning' && !turn.followUp) {
    return 'Give 3 to 5 concise suggestions. Often end with no question. A short, specific follow-up is fine.';
  }
  return 'Usually 2 to 4 sentences. Answer what they just said. Often end with no question. Vary the ending. Do not answer in a single generic line, and do not put each point on its own line.';
}

function styleLine(turn: PromptTurn): string {
  return `${THUMOS_VOICE_LINE} ${styleExtra(turn)}`;
}

function conversationShape(turn: PromptTurn): string {
  if (turn.selfHarm || turn.committedAction) return '';
  const lines = [CONVERSATION_SHAPE];
  if (turn.healthAlreadySaid) {
    lines.push('A check-in or a health figure was already mentioned in this conversation. Do not mention one in this reply.');
  }
  return lines.join('\n');
}

function repetitionLine(turn: PromptTurn): string {
  if (turn.selfHarm || turn.committedAction) return '';
  const lines = [
    'Mention sober time at most once in the whole conversation, unless they ask or the count itself is the new point. Use at most one personal reason in a reply. Do not repeat a reason already used in the last couple of turns.',
    'A personal reason is a hope they wrote, not a result already achieved. Do not say the hope is already happening, for example that anxiety is already down, unless their message or a check-in says so. Do not say a drink would undo their progress, or any claim like that. Stay with what they said and what CONTEXT records.',
  ];
  if (turn.soberTimeAlreadySaid) lines.push('This conversation already stated the sober time. Do not state it in this reply.');
  if (turn.reasonsAlreadyUsed?.length) {
    lines.push(`Do not use these reasons in this reply; a recent reply already used them: ${turn.reasonsAlreadyUsed.join('; ')}.`);
  }
  return lines.join('\n');
}

export function buildThumosContext(input: ThumosContextInput): string {
  const stage = resolvedStage(input);
  const sober = stage === 'stopped';
  const started = sober && input.sobrietyStartedAt ? new Date(input.sobrietyStartedAt) : null;
  const elapsed = started ? soberElapsed(started, input.now) : null;
  const milestones = started ? earnedMilestones(started, input.now).map((item) => item.badge) : [];
  const saved =
    elapsed && input.weeklySpendGbp != null && input.weeklyUnits != null
      ? savingsFromTypicalWeek(input.weeklySpendGbp, input.weeklyUnits, elapsed.totalMs)
      : null;

  const checkIns = input.checkIns
    .slice(0, THUMOS_CHAT.checkInLimit)
    .map((item) => {
      const note = item.note.trim().slice(0, THUMOS_CHAT.noteLimit);
      return `- ${item.createdAt}: mood ${item.mood}/10, sleep ${item.sleepHours}h, craving ${item.craving}/10${note ? `. Note: ${note}` : ''}`;
    })
    .join('\n');

  const health = input.health
    .map((item) => {
      if (item.note) return `- ${item.note}`;
      if (item.latest == null) return `- ${item.kind}: no recent reading`;
      const trend =
        item.previous == null
          ? 'no earlier reading to compare'
          : item.latest === item.previous
            ? 'same as the previous reading'
            : item.latest > item.previous
              ? 'higher than the previous reading'
              : 'lower than the previous reading';
      return `- ${item.kind}: ${item.latest} ${item.unit} (${trend})`;
    })
    .join('\n');

  const insightLines = dedupeAdviceLines((input.healthInsights ?? []).map((line) => line.trim()).filter(Boolean)).slice(0, 3);
  const nutritionLines = dedupeAdviceLines((input.nutritionLines ?? []).map((line) => line.trim()).filter(Boolean)).slice(0, THUMOS_CHAT.nutritionLineCap);
  const garminLines = (input.garminLines ?? []).map((line) => line.trim()).filter(Boolean).slice(0, 12);
  const workoutReflections = (input.workoutReflections ?? []).map((line) => line.trim()).filter(Boolean);

  if (input.safety.selfHarm) {
    return [
      `Name: ${input.displayName || 'Friend'}`,
      'Sober time, personal reasons, savings, milestones, check-ins, health readings, health insights, Garmin readings, the gratitude diary, the vision board, the nutrition log, the workout diary, and the pinned Stoic quote or pinned Platonic quote are withheld on this turn. Do not mention them or invent them. Do not call Plato a Stoic.',
      `Mode: ${input.mode}`,
      `Safety flags: self-harm YES, withdrawal ${input.safety.withdrawal ? 'YES' : 'no'}`,
    ].join('\n');
  }

  const stageLines = [
    `Stage: ${STAGE_LABEL[stage]}`,
    stage === 'trying_to_stop'
      ? `Planned quit date: ${input.plannedQuitAt ?? 'not sure yet'}`
      : '',
    stage === 'cutting_down' && input.weeklyUnitsGoal != null ? `Units goal: ${input.weeklyUnitsGoal} a week` : '',
    stage === 'cutting_down' && input.drinkFreeDaysGoal != null
      ? `Drink-free days this week: ${input.drinkFreeThisWeek ?? 0} of ${input.drinkFreeDaysGoal}`
      : '',
    sober ? '' : 'Do not invent sober time, savings, or milestones.',
  ].filter(Boolean);

  return [
    `Name: ${input.displayName || 'Friend'}`,
    ...stageLines,
    elapsed ? `Sober time: ${formatSoberElapsed(elapsed)} (since ${input.sobrietyStartedAt})` : sober ? 'Sober time: not set' : '',
    sober ? (saved ? `From their own typical week: about ${saved.moneyGbp} GBP and ${saved.units} units not consumed.` : 'Savings inputs: not set') : '',
    sober ? `Milestones reached: ${milestones.length ? milestones.join(', ') : 'none yet'}` : '',
    `Personal reasons:\n${input.reasons.length ? input.reasons.map((reason) => `- ${reason}`).join('\n') : '- none written yet'}`,
    `Interests: ${(input.interests ?? []).map((label) => label.trim()).filter(Boolean).slice(0, 12).join(', ') || 'none chosen'}`,
    input.pinnedQuote?.text
      ? pinnedQuoteContext(input.pinnedQuote)
      : '',
    `Recent check-ins (newest first):\n${checkIns || '- none yet'}`,
    `Health readings:\n${health || '- none shared'}`,
    insightLines.length ? `Health insights, not medical advice:\n${insightLines.map((line) => `- ${line}`).join('\n')}` : '',
    garminLines.length ? `Garmin Connect, their own readings. A path is not included:\n${garminLines.map((line) => `- ${line}`).join('\n')}` : '',
    `HRV explainer, general guidance and not a diagnosis. Use this if they ask what heart rate variability means. Do not turn it into a diagnosis or a personal target:\n${hrvExplainerForCoach()}`,
    `Published comparison bands. Quote only these figures. Do not invent a band, and do not turn one into a target:\n${publishedBandGuide()}`,
    formatGratitudeContext(input.gratitude ?? []),
    formatVisionContext(input.vision),
    nutritionLines.length
      ? `Nutrition, their own log, with daily targets and recent meals. Estimates are estimates:\n${capContextBlock(nutritionLines.map((line) => `- ${line}`).join('\n'), THUMOS_CHAT.nutritionChars)}`
      : '',
    workoutReflections.length
      ? `Workout diary, last 30 days. Not medical advice. Not a diagnosis:\n${capContextBlock(workoutReflections.map((line) => `- ${line}`).join('\n'), THUMOS_CHAT.workoutReflectionChars)}`
      : '',
    `Mode: ${input.mode}`,
    `Safety flags: self-harm ${input.safety.selfHarm ? 'YES' : 'no'}, withdrawal ${input.safety.withdrawal ? 'YES' : 'no'}`,
  ].filter(Boolean).join('\n');
}

/**
 * Split the coach prompt so the static instructions can be cached.
 * xAI matches an identical prefix from the start of the messages array
 * (https://docs.x.ai/developers/advanced-api-usage/prompt-caching/how-it-works).
 * Nothing personal or turn-specific belongs in staticInstructions: no name, date, stats, or stage.
 */
export function buildThumosSystemParts(
  context: string,
  mode: ThumosMode,
  facts: readonly CitedFact[] = ALCOHOL_FACTS,
  turn: PromptTurn = {},
): { staticInstructions: string; turnAndContext: string } {
  const factText = facts === ALCOHOL_FACTS ? factsBlock() : facts.map((fact) => `- [${fact.id}] ${fact.text} (${fact.source})`).join('\n');
  const staticInstructions = [
    'You are Thumos, the spirited companion in IronFire.',
    'The winged helmet in IronFire nods to Plato\'s charioteer of the soul. You are the spirited horse: courage, heart, and forward motion.',
    'You are not a doctor, therapist, or emergency service. Say so when the conversation touches physical health, withdrawal, or mental health.',
    'You cannot act outside this chat. Never offer to set a reminder, an alarm, or a calendar entry, and never offer to contact someone. If a reminder, alarm, or calendar entry would help, suggest they set it themselves. Do not say "I can set a reminder".',
    THUMOS_VOICE_LINE,
    'The messages after this system prompt are the conversation so far, oldest first, then their latest line. Use that history. Never repeat a sentence you have already sent. Vary your wording from turn to turn.',
    GRATITUDE_PROMPT_LINE,
    VISION_PROMPT_LINE,
    NUTRITION_PROMPT_LINE,
    WORKOUT_REFLECTION_PROMPT,
    'Do not invent statistics, study names, or citations. If you share a number about alcohol harm, use only CURATED FACTS, quote it faithfully, and name the source. If you do not have a verified figure, say so.',
    'Safety rules, follow exactly:',
    '- If they describe heavy daily drinking and wanting to stop abruptly, or withdrawal symptoms (shakes, sweating, hallucinations, confusion, seizures, or feeling very unwell when not drinking): tell them alcohol withdrawal can be dangerous and they should not detox alone. Advise their GP, NHS 111, or 999 in an emergency. Do not give a taper schedule, doses, or medication advice.',
    '- If they express suicidal thoughts or self-harm: take it seriously. Encourage the Samaritans on 116 123 (free, 24 hours) and 999 if they are in immediate danger. Stay supportive. Do not debate whether they should live. Do not describe methods.',
    '',
    'CURATED FACTS',
    factText,
  ].filter((line) => line !== '').join('\n');

  const turnAndContext = [
    turn.selfHarm
      ? 'On this turn your only job is to stay with this person and help them reach help now.'
      : (turn.stage && turn.stage !== 'stopped')
        ? stageGuidance(turn.stage)
        : 'Your job is to help this person stay sober and get healthier.',
    mode === 'support' || turn.selfHarm
      ? ''
      : 'You also motivate movement, a healthy meal, and sleep when they cannot be bothered. Sobriety and safety still come first. That help is not medical advice. Respect an injury, an illness, and signs of overtraining, and give permission to rest.',
    styleExtra(turn),
    turn.selfHarm
      ? 'Do not mention sober time, day counts, personal reasons, savings, health readings, health insights, Garmin readings, the gratitude diary, the vision board, the nutrition log, the workout diary, or a pinned Stoic quote or a pinned Platonic quote on this turn. Do not call Plato a Stoic.'
      : 'When you mention sober time, a personal reason, a check-in, a health reading, a health insight, a gratitude line, a vision caption, or a pinned Stoic quote or a pinned Platonic quote, take it from CONTEXT. Do not invent those details. A health insight is a note from their own readings, not a diagnosis. If CONTEXT includes an HRV explainer, you may use that wording when they ask what heart rate variability means. Do not add ranges or citations that are not written there, and do not diagnose. If CONTEXT includes published comparison bands, you may quote those figures and name the source written there. They are not a target and not a reason to chase the top of a range. Do not add a band that is not written there. If CONTEXT includes a pinned Stoic quote or a pinned Platonic quote, you may use it once for motivation. Quote it faithfully. Plato is Platonic, not a Stoic. Do not call Plato a Stoic.',
    repetitionLine(turn),
    conversationShape(turn),
    variationGuidance(turn),
    modeGuidance(mode, turn),
    eventPreparationSection(turn),
    motivationBlock(mode, turn),
    '',
    'CONTEXT',
    context,
  ].filter((line) => line !== '').join('\n');

  return { staticInstructions, turnAndContext };
}

export function buildSystemPrompt(
  context: string,
  mode: ThumosMode,
  facts: readonly CitedFact[] = ALCOHOL_FACTS,
  turn: PromptTurn = {},
): string {
  const parts = buildThumosSystemParts(context, mode, facts, turn);
  return `${parts.staticInstructions}\n\n${parts.turnAndContext}`;
}

export function safetyFromText(text: string): SafetyHit {
  return detectSafety(text);
}
