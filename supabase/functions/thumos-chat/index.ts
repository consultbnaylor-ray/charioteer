import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.117.3';
import { ALCOHOL_FACTS } from '../_shared/facts.ts';
import { corsHeaders, json, preflight } from '../_shared/http.ts';
import { encodeSse, type ThumosServerEvent } from '../_shared/sse.ts';
import { ensureSafetyNotices } from '../_shared/safety.ts';
import { pinnedStoicQuote } from '../_shared/stoicQuotes.ts';
import {
  buildChatCompletionBody,
  buildThumosSystemParts,
  XAI_PROMPT_CACHE_KEYS,
  buildThumosContext,
  completionDeltaText,
  conversationCues,
  detectCommittedAction,
  detectRisk,
  freshThumosFallback,
  historyTurnsForModel,
  interestLabelsFromRows,
  isThumosFollowUp,
  motivationForTurn,
  mentionsCheckInOrHealth,
  OFFLINE_COACH_MESSAGE,
  SCRIPTED_COACH_REPLY,
  pickScriptedCoachReply,
  resolveThumosMode,
  runThumosModelChain,
  storedThumosReply,
  thumosModelChain,
  thumosRequestId,
  XAI_RETRY_BACKOFF_MS,
  safetyFromText,
  THUMOS_CHAT,
  THUMOS_RETRY_NOTE,
  thumosReplyFaults,
  type ChatTurn,
  type CheckInSummary,
  type HealthTrend,
  type ThumosMode,
} from '../_shared/thumos.ts';
import { CRISIS_STATIC_REPLY, countAiUse, gateAiUse } from '../_shared/aiAllowance.ts';
import { xaiErrorText } from '../_shared/aiBilling.ts';
import {
  AI_UNAVAILABLE_CODE,
  pickUnavailableCoachReply,
  classifyXaiFailure,
  logAiUnavailable,
  xaiFailureFromError,
  type AiUnavailableReason,
} from '../_shared/aiUnavailable.ts';
import { parseXaiUsage, recordAiSpend, type XaiUsage } from '../_shared/aiSpend.ts';
import { gratitudeFromRows, type GratitudeEntry } from '../_shared/gratitude.ts';
import { visionContextFrom, type VisionContext } from '../_shared/visionBoard.ts';
import { garminActivitiesForUser, samplesWithGarminActivities } from '../_shared/fitnessSnapshot.ts';
import { buildHealthInsights, healthChangeNoteFromReadings, londonDay } from '../_shared/healthInsights.ts';
import { coachConsentAllows } from '../_shared/coachConsent.ts';
import { loadNutritionLines } from '../_shared/nutritionLoad.ts';
import { loadWorkoutReflections } from '../_shared/workoutReflectionLoad.ts';
import { moodOnTen } from '../_shared/mood.ts';
import { GOAL_LABEL, type NutritionGoal } from '../_shared/nutrition.ts';
import { formatSoberElapsed, soberElapsed } from '../_shared/sober.ts';
import { coachingPersonalDataAllowed, pausedCoachingMessage } from '../_shared/xaiPersonal.ts';
import { coachRestingNote, currentRestingHeartRate, garminRestingDays, healthWithRestingNote } from '../_shared/currentResting.ts';
import { garminRelevantToTurn, replyUsedGarminData } from '../_shared/garminRelevance.ts';
import { garminAllowedForCoach, garminCoachLines, missingColumn, missingRelation, readingsFromRows } from '../_shared/garmin.ts';

type Body = { content?: string; mode?: ThumosMode; request_id?: string };

/**
 * Shown when the key is set but xAI did not answer.
 * The line is: could not get a reply from the coach just now. Please try again.
 * It is not the missing-key line.
 */
const COACH_REPLY_FAILED = SCRIPTED_COACH_REPLY;

function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function drinkFreeCount(dates: unknown, now: Date): number {
  if (!Array.isArray(dates)) return 0;
  const weekday = now.getUTCDay();
  const mondayOffset = (weekday + 6) % 7;
  const monday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - mondayOffset));
  const start = monday.toISOString().slice(0, 10);
  const endDate = new Date(monday);
  endDate.setUTCDate(endDate.getUTCDate() + 7);
  const end = endDate.toISOString().slice(0, 10);
  return new Set(dates.map(String).filter((item) => item >= start && item < end)).size;
}

async function loadVision(userClient: SupabaseClient, userId: string, statement: unknown, startedOn: unknown): Promise<VisionContext> {
  const res = await userClient
    .from('vision_board_items')
    .select('caption, area')
    .eq('user_id', userId)
    .order('position')
    .limit(40);
  const rows = res.error || !Array.isArray(res.data) ? [] : res.data;
  const started = typeof startedOn === 'string' ? /^(\d{4}-\d{2}-\d{2})/.exec(startedOn)?.[1] ?? null : null;
  return visionContextFrom(
    typeof statement === 'string' ? statement : '',
    started,
    rows.map((row) => ({
      caption: typeof row.caption === 'string' ? row.caption : '',
      area: typeof row.area === 'string' ? row.area : null,
    })),
  );
}

async function loadGratitude(userClient: SupabaseClient, userId: string): Promise<GratitudeEntry[]> {
  const gratitudeRes = await userClient
    .from('gratitude_entries')
    .select('id, body, category, is_favourite, entry_date, created_at, updated_at')
    .eq('user_id', userId)
    .order('entry_date', { ascending: false })
    .limit(40);
  if (gratitudeRes.error) return [];
  return gratitudeFromRows(gratitudeRes.data);
}

async function garminLinesFor(
  userClient: SupabaseClient,
  userId: string,
  gate: { consentAi: boolean; consentHealth: boolean; personalDataEnabled: boolean },
  today: string,
  samples: readonly { kind: string; value: number; recordedOn: string }[],
  /** False when this turn is not about health or training, so no Garmin reading is read or sent. */
  includeGarmin = true,
): Promise<{ lines: string[]; restingNote: string | null; restingFromGarmin: boolean }> {
  const appleOnly = () => ({ lines: [], restingNote: coachRestingNote({ today, samples }), restingFromGarmin: false });
  if (!includeGarmin || !garminAllowedForCoach(gate)) return appleOnly();
  const [dailies, activities, sleep] = await Promise.all([
    userClient.from('garmin_dailies').select('calendar_date, resting_heart_rate_bpm, average_heart_rate_bpm, moderate_minutes, vigorous_minutes').eq('user_id', userId).order('calendar_date'),
    userClient.from('garmin_activities').select('summary_id, activity_type, activity_name, started_at, duration_seconds, average_heart_rate_bpm, training_effect, anaerobic_effect').eq('user_id', userId).order('started_at'),
    userClient.from('garmin_sleep').select('summary_id, calendar_date, duration_seconds, deep_seconds, light_seconds, rem_seconds, awake_seconds, sleep_score').eq('user_id', userId).order('calendar_date'),
  ]);
  if (
    (dailies.error && !missingRelation(dailies.error.message))
    || (activities.error && !missingRelation(activities.error.message))
    || (sleep.error && !missingRelation(sleep.error.message))
  ) {
    return appleOnly();
  }
  const restingInput = { today, samples, garmin: garminRestingDays(dailies.data) };
  return {
    lines: garminCoachLines({
      ...gate,
      readings: readingsFromRows({
        connected: true,
        connectedAt: null,
        dailies: dailies.data,
        activities: activities.data,
        sleep: sleep.data,
      }),
    }),
    restingNote: coachRestingNote(restingInput),
    restingFromGarmin: currentRestingHeartRate(restingInput)?.source === 'garmin',
  };
}

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ ok: false, code: 'method' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const anon = Deno.env.get('SUPABASE_ANON_KEY');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const authHeader = req.headers.get('Authorization');
  if (!url || !anon || !service || !authHeader) {
    return json({ ok: false, code: 'config', message: 'Supabase is not configured for Thumos.' }, 500);
  }

  const userClient = createClient(url, anon, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ ok: false, code: 'unauthorised' }, 401);

  const body = (await req.json().catch(() => ({}))) as Body;
  const content = (body.content ?? '').trim();
  if (!content || content.length > 4000) {
    return json({ ok: false, code: 'content', message: 'Write a message under 4,000 characters.' }, 400);
  }

  const userId = userData.user.id;
  const [profileRes, reasonsRes, checkRes, healthRes, historyRes, interestRes, memoryRes, goalRes] = await Promise.all([
    userClient.from('profiles').select('*').eq('id', userId).single(),
    userClient.from('reasons').select('body, sort_order').eq('user_id', userId).order('sort_order'),
    userClient.from('check_ins').select('mood, mood_10, sleep_hours, craving, note, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(THUMOS_CHAT.checkInLimit),
    userClient.from('health_samples').select('kind, value, unit, recorded_on').eq('user_id', userId).order('recorded_on', { ascending: false }).limit(1000),
    userClient.from('thumos_messages').select('role, content, created_at').eq('user_id', userId).order('created_at', { ascending: false }).limit(THUMOS_CHAT.historyFetchLimit),
    userClient.from('profile_interests').select('interests(label)').eq('user_id', userId),
    userClient.from('thumos_motivation_memory').select('recent_ids').eq('user_id', userId).maybeSingle(),
    userClient.from('nutrition_settings').select('goal').eq('user_id', userId).maybeSingle(),
  ]);

  if (profileRes.error || !profileRes.data) {
    return json({ ok: false, code: 'profile', message: 'Finish setting up your account first.' }, 400);
  }
  if (!profileRes.data.consent_ai) {
    return json({
      ok: false,
      code: 'consent',
      message: 'Thumos stays off until you agree to send this conversation to the coach.',
    }, 403);
  }

  const gratitude = await loadGratitude(userClient, userId);
  const vision = await loadVision(userClient, userId, profileRes.data.vision_statement, profileRes.data.vision_started_on);

  const safety = safetyFromText(content);
  const mode = resolveThumosMode({ requested: body.mode, userText: content, safety });

  const profile = profileRes.data;
  const stage = profile.stage === 'trying_to_stop' || profile.stage === 'cutting_down' || profile.stage === 'exploring' || profile.stage === 'stopped'
    ? profile.stage
    : profile.sobriety_started_at ? 'stopped' : 'exploring';
  const shareHealth = profile.consent_health === true;
  // Garmin readings go into the prompt only when this turn is about health or training.
  // A reply is marked as using Garmin data exactly when they did. See garminRelevance.ts.
  const garminForTurn = shareHealth && garminRelevantToTurn({
    text: content,
    history: (historyRes.data ?? []).map((row) => ({
      role: String(row.role),
      content: String(row.content),
      createdAt: String(row.created_at),
    })),
  });
  const garminActivities = garminForTurn ? await garminActivitiesForUser(userClient, userId) : [];
  const healthRows = samplesWithGarminActivities(shareHealth ? (healthRes.data ?? []).map((row) => ({
    kind: row.kind,
    value: Number(row.value),
    recordedOn: String(row.recorded_on),
    source: undefined,
  })) : [], garminActivities).slice().sort((left, right) => right.recordedOn.localeCompare(left.recordedOn));
  const storedUnits = new Map((healthRes.data ?? []).map((row) => [row.kind, row.unit]));
  const byKind = new Map<string, { value: number; unit: string; recordedOn: string }[]>();
  for (const row of healthRows) {
    const list = byKind.get(row.kind) ?? [];
    list.push({
      value: row.value,
      unit: storedUnits.get(row.kind) || (row.kind.endsWith('_minutes') || row.kind.startsWith('workout_type_') ? 'min' : ''),
      recordedOn: row.recordedOn,
    });
    byKind.set(row.kind, list);
  }
  const healthToday = londonDay(new Date());
  const health: HealthTrend[] = [...byKind.entries()].map(([kind, rows]) => ({
    kind,
    latest: rows[0]?.value ?? null,
    previous: rows[1]?.value ?? null,
    unit: rows[0]?.unit ?? '',
    note: healthChangeNoteFromReadings(kind, rows, healthToday),
  }));
  const healthInsights = shareHealth
    ? buildHealthInsights({
        today: healthToday,
        samples: healthRows.map((row) => ({
          kind: row.kind,
          value: row.value,
          recordedOn: row.recordedOn,
        })),
        soberOn: stage === 'stopped' && profile.sobriety_started_at ? londonDay(profile.sobriety_started_at) : null,
        stage,
      }).headlines
    : [];

  const checkIns: CheckInSummary[] = (checkRes.data ?? []).map((row) => ({
    createdAt: row.created_at,
    mood: moodOnTen(row.mood, row.mood_10),
    sleepHours: Number(row.sleep_hours),
    craving: row.craving,
    note: row.note ?? '',
  }));
  const coach = coachConsentAllows({
    consentAi: profile.consent_ai,
    consentHealth: profile.consent_health,
  });
  const nutritionLines = safety.selfHarm || !coach.ai
    ? []
    : await loadNutritionLines(userClient, profile, checkIns, new Date(), {
        consentAi: profile.consent_ai,
        consentHealth: profile.consent_health,
      });
  const personalDataEnabled = coachingPersonalDataAllowed({
    personalDataFlag: Deno.env.get('XAI_PERSONAL_DATA_ENABLED'),
    interimFlag: Deno.env.get('XAI_INTERIM_OPT_IN_ALLOWED'),
    userOptIn: profile.consent_xai_interim,
  });
  const diaryAllowed = !safety.selfHarm && garminAllowedForCoach({
    consentAi: profile.consent_ai === true,
    consentHealth: shareHealth,
    personalDataEnabled,
  });
  const garmin = await garminLinesFor(userClient, userId, {
    consentAi: profile.consent_ai === true,
    consentHealth: shareHealth,
    personalDataEnabled,
  }, healthToday, healthRows, garminForTurn);
  let diaryHadGarmin = false;
  const workoutReflections = await loadWorkoutReflections(userClient, userId, healthToday, diaryAllowed, {
    garmin: garminForTurn,
    onGarminRows: (found) => {
      diaryHadGarmin = found;
    },
  });
  const garminInPrompt = garminForTurn
    && (garmin.lines.length > 0 || garmin.restingFromGarmin || garminActivities.length > 0 || diaryHadGarmin);

  const context = buildThumosContext({
    now: new Date(),
    displayName: profile.display_name ?? '',
    sobrietyStartedAt: profile.sobriety_started_at,
    reasons: (reasonsRes.data ?? []).map((row) => row.body),
    weeklySpendGbp: profile.weekly_spend_gbp == null ? null : Number(profile.weekly_spend_gbp),
    weeklyUnits: profile.weekly_units == null ? null : Number(profile.weekly_units),
    checkIns,
    health: healthWithRestingNote(health, garmin.restingNote),
    healthInsights,
    mode,
    safety,
    stage,
    plannedQuitAt: profile.planned_quit_at ?? null,
    weeklyUnitsGoal: profile.weekly_units_goal == null ? null : Number(profile.weekly_units_goal),
    drinkFreeDaysGoal: profile.drink_free_days_goal == null ? null : Number(profile.drink_free_days_goal),
    drinkFreeThisWeek: drinkFreeCount(profile.drink_free_on, new Date()),
    gratitude,
    vision,
    interests: interestRes.error ? [] : interestLabelsFromRows(interestRes.data),
    pinnedQuote: pinnedStoicQuote(profile.pinned_quote_id),
    nutritionLines,
    garminLines: garmin.lines,
    workoutReflections,
  });

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const gate = await gateAiUse({
    admin,
    userId,
    kind: 'coach',
    crisis: safety.selfHarm || safety.withdrawal,
    enforcedFlag: Deno.env.get('AI_ENTITLEMENT_ENFORCED'),
    allowlist: Deno.env.get('AI_ENTITLEMENT_USERS'),
    // Counted below only once xAI gives a real answer. An outage or a billing refusal costs nothing.
    countWhen: 'after',
  });
  if (!gate.ok && 'body' in gate) return json(gate.body, gate.status);
  const crisisStatic = !gate.ok && 'crisis' in gate ? gate.reply || CRISIS_STATIC_REPLY : null;
  const coachUsage = gate.ok && gate.limit > 0 ? { used: gate.used, limit: gate.limit } : null;
  const apiKey = Deno.env.get('XAI_API_KEY');
  const historyRows = (historyRes.data ?? []).map((row) => ({
    role: row.role as string,
    content: row.content as string,
    createdAt: row.created_at as string,
  }));
  const history = historyTurnsForModel(historyRows);
  const model = Deno.env.get('THUMOS_MODEL') || THUMOS_CHAT.model;
  const cues = conversationCues({
    history,
    reasons: (reasonsRes.data ?? []).map((row) => row.body),
  });
  const committedAction = safety.selfHarm ? null : detectCommittedAction(content);
  const workout = health.find((item) => item.kind === 'workout_minutes');
  const pinned = pinnedStoicQuote(profile.pinned_quote_id);
  const recentIds = memoryRes.error || !Array.isArray(memoryRes.data?.recent_ids)
    ? []
    : memoryRes.data.recent_ids.map(String);
  const goalValue = goalRes.error ? null : goalRes.data?.goal;
  const nutritionGoal = typeof goalValue === 'string' && goalValue in GOAL_LABEL
    ? GOAL_LABEL[goalValue as NutritionGoal]
    : null;
  const motivation = motivationForTurn({
    text: content,
    mode,
    safety,
    recentIds,
    now: new Date(),
    reasons: (reasonsRes.data ?? []).map((row) => row.body),
    visionStatement: vision.statement,
    visionCaptions: vision.captions.map((item) => item.caption),
    soberLabel: stage === 'stopped' && profile.sobriety_started_at
      ? formatSoberElapsed(soberElapsed(new Date(profile.sobriety_started_at), new Date()))
      : null,
    nutritionGoal,
    interests: interestRes.error ? [] : interestLabelsFromRows(interestRes.data),
    hadWorkout: (workout?.latest ?? 0) > 0,
    overworked: (workout?.latest ?? 0) >= 90 && (workout?.previous ?? 0) >= 90,
    mood: checkIns[0]?.mood ?? null,
    sleepHours: checkIns[0]?.sleepHours ?? null,
    stoicQuote: pinned?.school === 'Stoic' ? pinned.text : null,
  });
  const earlierAssistant = history.filter((turn) => turn.role === 'assistant').map((turn) => turn.content);
  const promptParts = buildThumosSystemParts(context, mode, ALCOHOL_FACTS, {
    followUp: mode === 'support' && isThumosFollowUp(history),
    supportShape: detectRisk(content) === 'planning' ? 'planning' : 'acute',
    committedAction,
    selfHarm: safety.selfHarm,
    soberTimeAlreadySaid: cues.soberTimeAlreadySaid,
    reasonsAlreadyUsed: cues.reasonsAlreadyUsed,
    healthAlreadySaid: earlierAssistant.some((item) => mentionsCheckInOrHealth(item)),
    stage,
    motivation,
    recentAssistant: earlierAssistant,
  });

  const requestId = thumosRequestId(body.request_id);
  const crisis = safety.selfHarm || safety.withdrawal;

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const encoder = new TextEncoder();
      const send = (event: ThumosServerEvent) => controller.enqueue(encoder.encode(encodeSse(event)));
      send({ type: 'ping' });
      if (coachUsage) send({ type: 'usage', kind: 'coach', used: coachUsage.used, limit: coachUsage.limit });
      if (crisisStatic) {
        try {
          send({ type: 'delta', text: crisisStatic });
          const saved = await saveThumosPair(admin, {
            userId,
            content,
            reply: crisisStatic,
            role: 'assistant',
            mode,
            requestId,
          });
          if (!saved.ok) console.error('thumos crisis save failed');
          send({ type: 'done', reply: crisisStatic, role: 'assistant', ok: true });
        } catch {
          send({ type: 'error', message: 'Thumos could not finish that reply.' });
        } finally {
          controller.close();
        }
        return;
      }
      let reply = OFFLINE_COACH_MESSAGE;
      let role: 'assistant' | 'offline' = 'offline';
      let fallbackKind: 'offline' | 'scripted' | null = null;
      let modelAnswered = false;
      let unavailableCode: string | null = null;
      try {
        if (requestId) {
          const saved = await admin
            .from('thumos_messages')
            .select('role, content')
            .eq('user_id', userId)
            .eq('request_id', requestId);
          const existing = saved.error ? null : storedThumosReply(saved.data ?? []);
          if (existing) {
            send({ type: 'replace', reply: existing.content });
            send({ type: 'done', reply: existing.content, role: existing.role, ok: existing.role === 'assistant' });
            return;
          }
        }

        if (!personalDataEnabled) {
          reply = ensureSafetyNotices(pausedCoachingMessage(profile.consent_xai_interim), safety);
          role = 'assistant';
          send({ type: 'delta', text: reply });
        } else if (!apiKey) {
          console.error('thumos XAI_API_KEY is not set');
          reply = ensureSafetyNotices(OFFLINE_COACH_MESSAGE, safety);
          fallbackKind = 'offline';
          send({ type: 'delta', text: reply });
        } else {
          try {
            send({ type: 'status', state: 'waiting' });
            const primaryStep = thumosModelChain({ crisis })[0];
            let streamed = '';
            let unavailable: AiUnavailableReason | null = null;
            const spend = (model: string, usage: XaiUsage | null) => recordAiSpend(admin, {
              fn: 'thumos-chat',
              tier: gate.ok ? gate.tier : null,
              model,
              usage,
            });
            const attempt = await runThumosModelChain({
              crisis,
              backoffMs: XAI_RETRY_BACKOFF_MS,
              pause,
              onRetry: (nextModel) => {
                console.error('thumos fallbackModel', nextModel);
                send({ type: 'status', state: 'retrying' });
              },
              call: (step, index) => completeThumos({
                apiKey,
                model: step.model,
                timeoutMs: step.timeoutMs,
                system: promptParts.staticInstructions,
                systemAfter: promptParts.turnAndContext,
                history,
                user: content,
                onFailure: (reason) => {
                  unavailable = reason;
                },
                onUsage: (usage) => spend(step.model, usage),
                onDelta: index > 0 && streamed
                  ? undefined
                  : (piece) => {
                    streamed += piece;
                    send({ type: 'delta', text: piece });
                  },
              }),
            });
            let modelText = attempt.text ?? '';
            if (attempt.from === 'fallback' && modelText && streamed !== modelText) {
              send({ type: 'replace', reply: modelText });
              streamed = modelText;
            }
            if (attempt.from === 'scripted') {
              console.error('thumos xAI HTTP status', attempt.lastStatus);
            }
            // 402, 429, 5xx, a timeout or a dropped call: the calm resting line, and no credit used.
            const lastFailure = attempt.from === 'scripted' && attempt.lastStatus !== 'empty' ? attempt.lastStatus : null;
            const resting: AiUnavailableReason | null = attempt.from === 'scripted'
              ? unavailable ?? classifyXaiFailure(lastFailure)
              : null;
            if (resting) {
              logAiUnavailable('thumos-chat', resting, lastFailure);
              unavailableCode = AI_UNAVAILABLE_CODE;
            }
            if (!modelText) {
              reply = ensureSafetyNotices(resting ? pickUnavailableCoachReply(earlierAssistant) : pickScriptedCoachReply(earlierAssistant), safety);
              fallbackKind = 'scripted';
              if (!streamed) send({ type: 'delta', text: reply });
              else send({ type: 'replace', reply });
            } else {
              if (!crisis && thumosReplyFaults(modelText, earlierAssistant).length > 0) {
                const second = await completeThumos({
                  apiKey,
                  model: primaryStep?.model ?? model,
                  timeoutMs: primaryStep?.timeoutMs ?? THUMOS_CHAT.firstTimeoutMs,
                  system: promptParts.staticInstructions,
                  systemAfter: `${promptParts.turnAndContext}\n\n${THUMOS_RETRY_NOTE}`,
                  history,
                  user: content,
                  onUsage: (usage) => spend(primaryStep?.model ?? model, usage),
                });
                const secondGood = second.ok && second.text && thumosReplyFaults(second.text, earlierAssistant).length === 0;
                modelText = secondGood ? second.text : freshThumosFallback(earlierAssistant);
                modelAnswered = Boolean(secondGood);
                reply = ensureSafetyNotices(modelText, safety);
                role = 'assistant';
                send({ type: 'replace', reply });
              } else {
                modelAnswered = true;
                reply = ensureSafetyNotices(modelText, safety);
                role = 'assistant';
                if (reply !== modelText) send({ type: 'replace', reply });
                else if (!streamed) send({ type: 'delta', text: reply });
              }
            }
          } catch (error) {
            console.error('thumos xAI HTTP status', xaiErrorStatus(error));
            reply = ensureSafetyNotices(pickScriptedCoachReply(earlierAssistant), safety);
            fallbackKind = 'scripted';
            send({ type: 'delta', text: reply });
          }
        }

        if (fallbackKind) await noteThumosFallback(admin, fallbackKind);
        if (modelAnswered && gate.ok) {
          const counted = await countAiUse({ admin, userId, kind: 'coach', tier: gate.tier, requestId: requestId ?? undefined }).catch(() => false);
          if (counted && coachUsage) send({ type: 'usage', kind: 'coach', used: coachUsage.used + 1, limit: coachUsage.limit });
        }
        const usedGarminData = replyUsedGarminData({ modelAnswered, role, garminInPrompt });
        const saved = await saveThumosPair(admin, { userId, content, reply, role, mode, requestId, usedGarminData });
        if (!saved.ok) {
          send({ type: 'error', message: 'The message could not be saved.' });
        } else {
          if (motivation && role === 'assistant') {
            const memory = await admin.from('thumos_motivation_memory').upsert({
              user_id: userId,
              recent_ids: motivation.recentIds,
              updated_at: new Date().toISOString(),
            }, { onConflict: 'user_id' });
            if (memory.error) console.error('thumos motivation memory', memory.error.message);
          }
          send({ type: 'done', reply, role, ok: role === 'assistant', usedGarminData, ...(unavailableCode ? { code: unavailableCode } : {}) });
        }
      } catch {
        send({ type: 'error', message: 'Thumos could not finish that reply.' });
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      Connection: 'keep-alive',
    },
  });
});

function xaiErrorStatus(error: unknown): number | string {
  if (error && typeof error === 'object' && 'status' in error && typeof (error as { status: unknown }).status === 'number') {
    return (error as { status: number }).status;
  }
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return 'timeout';
  return name || 'timeout';
}

async function completeThumos(input: {
  apiKey: string;
  model: string;
  timeoutMs: number;
  system: string;
  systemAfter?: string;
  history: ChatTurn[];
  user: string;
  onDelta?: (piece: string) => void;
  /** Why this call gave no answer, when our provider was the cause. */
  onFailure?: (reason: AiUnavailableReason) => void;
  /** The usage xAI reported for an answered call. */
  onUsage?: (usage: XaiUsage | null) => void | Promise<void>;
}): Promise<{ ok: true; text: string } | { ok: false; status: number | 'timeout' | 'network' }> {
  const body = JSON.stringify(buildChatCompletionBody({
    model: input.model,
    system: input.system,
    systemAfter: input.systemAfter,
    history: input.history,
    user: input.user,
    stream: true,
    cacheKey: XAI_PROMPT_CACHE_KEYS.thumosChat,
    temperature: THUMOS_CHAT.temperature,
  }));
  try {
    const response = await fetch(THUMOS_CHAT.completionsUrl, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        'Content-Type': 'application/json',
        Connection: 'close',
      },
      body,
      signal: AbortSignal.timeout(input.timeoutMs),
    });
    if (!response.ok || !response.body) {
      console.error('thumos xAI HTTP status', response.status);
      // A billing refusal says so in the body. Only 403 and 429 need it read, and it is never logged.
      const bodyText = !response.ok && (response.status === 403 || response.status === 429) ? await xaiErrorText(response) : null;
      const reason = classifyXaiFailure(response.status, bodyText);
      if (reason) input.onFailure?.(reason);
      return { ok: false, status: response.status };
    }
    let usage: XaiUsage | null = null;
    const text = (await readCompletionStream(response.body, input.onDelta, (found) => {
      usage = found;
    })).trim();
    if (text) await input.onUsage?.(usage);
    return { ok: true, text };
  } catch (error) {
    console.error('thumos xAI HTTP status', xaiErrorStatus(error));
    const failure = xaiFailureFromError(error);
    input.onFailure?.(classifyXaiFailure(failure) ?? 'network');
    return { ok: false, status: failure };
  }
}

async function noteThumosFallback(admin: SupabaseClient, kind: 'offline' | 'scripted') {
  console.error('THUMOS_FALLBACK', kind);
  const day = new Date().toISOString().slice(0, 10);
  const existing = await admin.from('thumos_fallback_days').select('offline_count, scripted_count').eq('day', day).maybeSingle();
  if (existing.error) {
    console.error('thumos fallback count', existing.error.message);
    return;
  }
  const offline = Number(existing.data?.offline_count ?? 0) + (kind === 'offline' ? 1 : 0);
  const scripted = Number(existing.data?.scripted_count ?? 0) + (kind === 'scripted' ? 1 : 0);
  const saved = await admin.from('thumos_fallback_days').upsert({
    day,
    offline_count: offline,
    scripted_count: scripted,
    updated_at: new Date().toISOString(),
  });
  if (saved.error) console.error('thumos fallback count', saved.error.message);
}

async function saveThumosPair(admin: SupabaseClient, input: {
  userId: string;
  content: string;
  reply: string;
  role: 'assistant' | 'offline';
  mode: ThumosMode;
  requestId: string | null;
  /** Stored on the reply so the app shows Garmin's attribution under that reply only. */
  usedGarminData?: boolean;
}): Promise<{ ok: boolean }> {
  const now = new Date().toISOString();
  const flagged: Record<string, unknown>[] = [
    { user_id: input.userId, role: 'user', content: input.content, mode: input.mode, created_at: now, request_id: input.requestId, used_garmin_data: false },
    { user_id: input.userId, role: input.role, content: input.reply, mode: input.mode, created_at: new Date(Date.now() + 1).toISOString(), request_id: input.requestId, used_garmin_data: input.usedGarminData === true },
  ];
  const attempt = async (rows: Record<string, unknown>[]): Promise<{ ok: boolean; message: string | null }> => {
    if (input.requestId) {
      const saved = await admin.from('thumos_messages').upsert(rows, { onConflict: 'user_id,request_id,role', ignoreDuplicates: true });
      if (!saved.error) return { ok: true, message: null };
      console.error('thumos save', saved.error.message);
    }
    const plain = rows.map((row) => {
      const { request_id: _requestId, ...rest } = row;
      return rest;
    });
    const inserted = await admin.from('thumos_messages').insert(plain);
    if (inserted.error) {
      console.error('thumos save', inserted.error.message);
      return { ok: false, message: inserted.error.message };
    }
    return { ok: true, message: null };
  };
  const first = await attempt(flagged);
  if (first.ok) return { ok: true };
  // Before the used_garmin_data migration runs, save the pair without the flag.
  if (!first.message || !missingColumn(first.message, 'used_garmin_data')) return { ok: false };
  const second = await attempt(flagged.map(({ used_garmin_data: _flag, ...rest }) => rest));
  return { ok: second.ok };
}

async function readCompletionStream(
  body: ReadableStream<Uint8Array>,
  onDelta?: (piece: string) => void,
  onUsage?: (usage: XaiUsage) => void,
): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let reply = '';
  const take = (lines: string[]) => {
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:') || !trimmed.includes('"usage"')) continue;
      try {
        const usage = parseXaiUsage(JSON.parse(trimmed.slice(5).trim()));
        if (usage) onUsage?.(usage);
      } catch {
        // A partial JSON line is completed on the next chunk.
      }
    }
    const piece = textFromSseLines(lines);
    if (!piece) return;
    reply += piece;
    onDelta?.(piece);
  };
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    take(lines);
  }
  buffer += decoder.decode();
  if (buffer.trim()) take(buffer.split('\n'));
  return reply;
}

function textFromSseLines(lines: string[]): string {
  let reply = '';
  for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const payload = trimmed.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        const text = completionDeltaText(JSON.parse(payload));
        if (!text) continue;
        reply += text;
      } catch {
        // A partial JSON line is completed on the next chunk.
      }
  }
  return reply;
}
