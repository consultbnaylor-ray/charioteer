import AsyncStorage from '@react-native-async-storage/async-storage';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AppState, Modal, Platform, Pressable, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useRepository, useSnapshot } from '@/data';
import { randomId } from '@/domain/id';
import {
  ROUTINE_CATALOGUE,
  findRoutineSession,
  playableSteps,
  setRoundOfSteps,
  clockText,
  spokenCue,
  stepDose,
  type PlayableMove,
  type RoutineSession,
} from '@/features/routines/catalogue';
import {
  COOL_DOWN_HINT,
  COOL_DOWN_MINUTES,
  COOL_DOWN_MOVES,
  COOL_DOWN_TITLE,
  WARM_UP_HINT,
  WARM_UP_MINUTES,
  WARM_UP_MOVES,
  WARM_UP_TITLE,
  hiitRestLine,
  routineSessionKey,
  sessionHeading,
} from '@/features/routines/copy';
import { applyClipCommand, clipLoopCommand, type ClipSnapshot } from '@/features/routines/clipLoop';
import { formLoopSource, REST_LOOP, REST_LOOP_TEXT } from '@/features/routines/formLoops';
import { MoveProgress, RoundProgressRow } from '@/features/routines/MoveProgress';
import { playRoutineCue, stopRoutineCue } from '@/features/routines/routineCuePlayer';
import { StepList } from '@/features/routines/StepList';
import { ProgrammeMore } from '@/features/routines/RoutineBrowse';
import {
  LOCAL_LOG_STORAGE_KEY,
  NOTHING_SAVED_LINE,
  elapsedSeconds,
  saveGuidedCompletion,
  saveFailed,
  saveStatusLine,
  type GuidedCompletion,
  type GuidedSaveResult,
} from '@/features/routines/logSession';
import {
  advance,
  back,
  completedCount,
  createPlayer,
  doneTapAllowed,
  endEarly,
  endRest,
  formatElapsed,
  skip,
  tickMove,
  tickRest,
  type MoveClock,
  type PlayerState,
  type PlayerStep,
} from '@/features/routines/player';
import { overlappingWorkout } from '@/domain/plannedSession';
import { LINKED_WORKOUT_PENDING, recordsWorkouts } from '@/domain/workoutDay';
import { reloadHealthSources, useHealthSources } from '@/health/useHealthSources';
import { useReduceMotion } from '@/ui/gridChrome';
import { LinkedWorkout } from '@/ui/LinkedWorkout';
import { radius, useAppTheme } from '@/ui/theme';
import { Button, Card, ErrorNote, Screen, T } from '@/ui/ui';

const SPEECH_KEY = 'charioteer.guidedRoutine.speech.v1';

function one(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function buzz() {
  if (Platform.OS === 'web') return;
  void import('expo-haptics')
    .then((Haptics) => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium))
    .catch(() => undefined);
}

function stopSpeech() {
  void import('expo-speech').then((Speech) => Speech.stop()).catch(() => undefined);
}

/**
 * Say a line. It waits for the line already being said, so a cue is never cut off halfway.
 * `cut` is for Skip and Back, which leave the old move at once; then the old line stops too.
 */
function talk(line: string, cut = false) {
  if (playRoutineCue(line, { cut })) {
    stopSpeech();
    return;
  }
  if (cut) stopRoutineCue();
  void import('expo-speech')
    .then((Speech) => {
      if (cut) Speech.stop();
      Speech.speak(line, { language: 'en-GB', rate: 0.95 });
    })
    .catch(() => undefined);
}

function stopTalk() {
  stopRoutineCue();
  stopSpeech();
}

function DoneTick({ onPress, hint = 'Marks this move done and moves on.' }: { onPress: () => void; hint?: string }) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Done"
      accessibilityHint={hint}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 88,
        borderRadius: radius.md,
        backgroundColor: theme.colors.ink,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'row',
        gap: 12,
        opacity: pressed ? 0.86 : 1,
      })}
    >
      <Svg width={36} height={36} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden>
        <Path d="M5 12.5 9.2 16.7 19 7" stroke={theme.colors.bg} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" />
      </Svg>
      <Text style={{ color: theme.colors.bg, fontFamily: theme.font.display, fontSize: 32 * theme.scale, lineHeight: 40 * theme.scale }}>Done</Text>
    </Pressable>
  );
}

function CueSheet({ name, cues, onClose }: { name: string; cues: readonly string[]; onClose: () => void }) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible animationType="slide" transparent onRequestClose={onClose}>
      <View style={{ flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close form cues" style={{ flex: 1 }} onPress={onClose} />
        <View style={{ backgroundColor: theme.colors.bg, borderTopLeftRadius: radius.md, borderTopRightRadius: radius.md, padding: 20, paddingBottom: 20 + insets.bottom, gap: 12 }}>
          <T variant="title">{name}</T>
          {cues.map((cue) => <T key={cue}>{cue}</T>)}
          <Button label="Close" tone="quiet" onPress={onClose} />
        </View>
      </View>
    </Modal>
  );
}

function clipSnapshot(player: { playing: boolean; currentTime: number; duration: number }): ClipSnapshot {
  return {
    playing: player.playing,
    currentTime: player.currentTime,
    duration: player.duration,
  };
}

function LoopingClip({ source, label, still = false }: { source: number; label: string; still?: boolean }) {
  const player = useVideoPlayer(source, (clip) => {
    clip.loop = !still;
    clip.muted = true;
    clip.audioMixingMode = 'mixWithOthers';
    clip.showNowPlayingNotification = false;
    if (!still) clip.play();
  });
  useEffect(() => {
    // Reduce Motion: hold the first frame, no watchdog.
    if (still) {
      player.pause();
      player.currentTime = 0;
      return undefined;
    }
    const keep = (reason: 'ended' | 'foreground' | 'watch') => {
      const command = clipLoopCommand(clipSnapshot(player), reason);
      if (command) applyClipCommand(player, command);
    };
    // play() before the view is mounted does nothing on the web. Start once the view exists.
    const started = setTimeout(() => keep('watch'), 0);
    const ended = player.addListener('playToEnd', () => keep('ended'));
    const watch = setInterval(() => keep('watch'), 700);
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active') keep('foreground');
    });
    return () => {
      clearTimeout(started);
      ended.remove();
      clearInterval(watch);
      app.remove();
    };
  }, [player, still]);
  return (
    <VideoView
      player={player}
      nativeControls={false}
      contentFit="contain"
      playsInline
      accessibilityLabel={label}
      style={{ width: '100%', height: '100%' }}
    />
  );
}

function FormFrame({ children }: { children: ReactNode }) {
  const theme = useAppTheme();
  return (
    <View style={{ height: 220, borderRadius: radius.md, backgroundColor: theme.colors.sunken, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {children}
    </View>
  );
}

/** Rest: the standing figure shaking his arms out, with the rest line beside him. The text is not in the video. */
function RestLoop({ text }: { text: string }) {
  const theme = useAppTheme();
  const reduce = useReduceMotion();
  return (
    <View style={{ gap: 8 }}>
      <FormFrame>
        <View style={{ flexDirection: 'row', alignItems: 'center', width: '100%', height: '100%' }}>
          <View style={{ height: '100%', aspectRatio: 1 }}>
            <LoopingClip source={REST_LOOP} label="Standing, shaking the arms out" still={reduce} />
          </View>
          <Text
            accessibilityRole="text"
            style={{ flex: 1, paddingRight: 16, fontFamily: theme.font.display, fontSize: 26 * theme.scale, lineHeight: 32 * theme.scale, color: theme.colors.ink }}
          >
            {text}
          </Text>
        </View>
      </FormFrame>
    </View>
  );
}

function FormLoop({ animationKey, name, pose, restText }: { animationKey: string; name: string; pose: 'move' | 'rest'; restText: string }) {
  const source = pose === 'move' ? formLoopSource(animationKey) : null;
  if (pose === 'rest') return <RestLoop text={restText} />;
  return (
    <View style={{ gap: 8 }}>
      <FormFrame>
        {source != null ? (
          <LoopingClip key={animationKey} source={source} label={`${name} form`} />
        ) : null}
      </FormFrame>
    </View>
  );
}

/** The line under the big number. HIIT leaves the round out: the progress row above already says it. */
function SetLine({ move, showRound }: { move: PlayableMove; showRound: boolean }) {
  const bits = [
    showRound && move.roundCount > 1 ? `Round ${move.roundIndex + 1} of ${move.roundCount}` : null,
    move.setCount > 1 ? `Set ${move.setIndex + 1} of ${move.setCount}` : null,
    move.holdSeconds ? `Hold ${move.holdSeconds} s` : null,
    move.perSide ? 'Each side' : null,
    move.note,
  ].filter((line): line is string => Boolean(line));
  if (!bits.length) return null;
  return <T>{bits.join(' · ')}</T>;
}

function PrepList({ title, minutes, hint, moves, action, onAction, programmeId, levelCount }: {
  title: string;
  minutes: string;
  hint: string;
  moves: readonly { name: string; dose: string }[];
  action: string;
  onAction: () => void;
  programmeId: string;
  levelCount: number;
}) {
  return (
    <Screen eyebrow="Workouts" title={title} intro={minutes} footer={<Button label={action} onPress={onAction} />}>
      <StepList rows={moves} />
      <T variant="muted">{hint}</T>
      <ProgrammeMore programmeId={programmeId} levelCount={levelCount} />
    </Screen>
  );
}

/**
 * The screen state (warm-up done, the player clock) belongs to one programme, level and day.
 * It is keyed on that, so a screen that is reused with other params starts clean.
 */
export function RoutinePlayer() {
  const params = useLocalSearchParams<{ programmeId?: string; levelId?: string; day?: string; option?: string }>();
  const key = routineSessionKey(one(params.programmeId), one(params.levelId), one(params.day), one(params.option));
  return <RoutineRun key={key} programmeId={one(params.programmeId)} levelId={one(params.levelId)} day={one(params.day)} option={one(params.option)} />;
}

function RoutineRun({ programmeId, levelId, day, option }: { programmeId?: string; levelId?: string; day?: string; option?: string }) {
  const dayNumber = Number(day);
  const session = useMemo(
    () => (Number.isInteger(dayNumber) ? findRoutineSession(ROUTINE_CATALOGUE, programmeId ?? '', levelId ?? '', dayNumber, option) : null),
    [dayNumber, levelId, option, programmeId],
  );
  const [started, setStarted] = useState(false);
  if (!session) {
    return (
      <Screen eyebrow="Workouts" title="Guided routines" intro="That session is not in the list.">
        <BackToProgrammes />
      </Screen>
    );
  }
  if (!started) {
    return (
      <PrepList
        title={WARM_UP_TITLE}
        minutes={WARM_UP_MINUTES}
        hint={WARM_UP_HINT}
        moves={WARM_UP_MOVES}
        action="Start session"
        onAction={() => setStarted(true)}
        programmeId={session.programme.id}
        levelCount={session.programme.levels.length}
      />
    );
  }
  return <PlayerSession session={session} />;
}

function BackToProgrammes() {
  const router = useRouter();
  return <Button label="Back to programmes" onPress={() => router.replace('/routines')} />;
}

function PlayerSession({ session }: { session: RoutineSession }) {
  const router = useRouter();
  const theme = useAppTheme();
  const repo = useRepository();
  const snap = useSnapshot();
  const steps = useMemo(() => playableSteps(session), [session]);
  const clocks = useMemo<readonly MoveClock[]>(() => steps.map((step) => ({ seconds: step.seconds })), [steps]);
  /** Strength days take their sets in rounds: the round of each step (0-based), or null when the day is not in set rounds. */
  const setRound = useMemo(() => setRoundOfSteps(session, steps), [session, steps]);
  const setRoundCount = setRound ? Math.max(...setRound) + 1 : 0;
  const [player, setPlayer] = useState<PlayerState>(() => createPlayer(clocks, session.level.restSeconds));
  const playerRef = useRef(player);
  playerRef.current = player;
  /** Set by Skip and Back, so the next cue replaces the one being said instead of waiting for it. */
  const cutNext = useRef(false);
  /** When the screen last changed between moves and rests, so a double tap on Done cannot also press the next Done. */
  const changedAt = useRef(0);
  const startedAt = useRef(new Date().toISOString());
  const logId = useRef(randomId());
  const [speechOn, setSpeechOn] = useState(false);
  const [infoFor, setInfoFor] = useState<number | null>(null);
  const [finished, setFinished] = useState<{ endedAt: string; completed: number; total: number; seconds: number } | null>(null);
  const [pendingLog, setPendingLog] = useState<GuidedCompletion | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [saveResult, setSaveResult] = useState<GuidedSaveResult | null>(null);
  const { workouts } = useHealthSources();
  const [cooled, setCooled] = useState(session.programme.sessionType !== 'hiit');
  const existingRef = useRef(snap.plannedSessions ?? []);
  existingRef.current = snap.plannedSessions ?? [];

  useEffect(() => {
    if (!player.phase || player.phase === 'done') return undefined;
    let gone = false;
    void import('expo-keep-awake').then(async (mod) => {
      if (gone) return;
      try {
        await mod.activateKeepAwakeAsync('guided-routine');
      } catch {
        // A browser can refuse the wake lock.
      }
    }).catch(() => undefined);
    return () => {
      gone = true;
      void import('expo-keep-awake').then((mod) => mod.deactivateKeepAwake('guided-routine')).catch(() => undefined);
    };
  }, [player.phase]);

  useEffect(() => {
    let live = true;
    void AsyncStorage.getItem(SPEECH_KEY).then((value) => {
      if (live) setSpeechOn(value === '1');
    }).catch(() => undefined);
    return () => {
      live = false;
      stopTalk();
    };
  }, []);

  useEffect(() => {
    if (player.phase === 'done') return undefined;
    const id = setInterval(() => {
      const current = playerRef.current;
      const step = current.phase === 'rest' ? tickRest(current, clocks) : tickMove(current, clocks);
      if (step.state === current) return;
      if (step.state.phase !== current.phase || step.state.index !== current.index) changedAt.current = Date.now();
      playerRef.current = step.state;
      setPlayer(step.state);
      if (step.event === 'advanced' || step.event === 'finished') buzz();
    }, 1000);
    return () => clearInterval(id);
  }, [clocks, player.phase]);

  useEffect(() => {
    // The session ending or the switch going off stops the voice at once. A new move waits for the
    // line still being said; only Skip and Back cut it short.
    if (!speechOn || player.phase === 'done') {
      stopTalk();
      return;
    }
    if (player.phase !== 'move') return;
    const move = steps[player.index];
    if (!move) return;
    const cut = cutNext.current;
    cutNext.current = false;
    const round = setRound?.[player.index];
    const newRound = round != null && round > 0 && setRound?.[player.index - 1] !== round;
    talk(newRound ? `Round ${round + 1} of ${setRoundCount}. ${spokenCue(move)}` : spokenCue(move), cut);
  }, [player.index, player.phase, speechOn, steps, setRound, setRoundCount]);

  useEffect(() => {
    if (player.phase !== 'done' || finished || !cooled) return;
    const endedAt = new Date().toISOString();
    const completed = completedCount(player);
    setFinished({
      endedAt,
      completed,
      total: player.done.length,
      seconds: elapsedSeconds(startedAt.current, endedAt) ?? 0,
    });
    if (completed < 1) return;
    setSaving(true);
    setPendingLog({
      programmeId: session.programme.id,
      programmeName: session.programme.name,
      levelId: session.level.id,
      levelName: session.level.name,
      day: session.day.day,
      sessionType: session.programme.sessionType,
      startedAt: startedAt.current,
      endedAt,
      exercisesCompleted: completed,
      exerciseCount: player.done.length,
    });
  }, [cooled, finished, player, session]);

  useEffect(() => {
    if (!pendingLog) return undefined;
    let live = true;
    setSaving(true);
    void saveGuidedCompletion({
      existing: existingRef.current,
      id: logId.current,
      savePlannedSession: (input) => repo.savePlannedSession(input),
      updatePlannedSession: (id, input) => repo.updatePlannedSession(id, input),
      readLocal: () => AsyncStorage.getItem(LOCAL_LOG_STORAGE_KEY),
      writeLocal: (value) => AsyncStorage.setItem(LOCAL_LOG_STORAGE_KEY, value),
    }, pendingLog).then((result: GuidedSaveResult) => {
      if (!live) return;
      setSaveResult(result);
      setStatus(saveStatusLine(result));
    }).catch(() => {
      if (!live) return;
      const failed: GuidedSaveResult = { where: 'phone', reason: 'save-failed' };
      setSaveResult(failed);
      setStatus(saveStatusLine(failed));
    }).finally(() => {
      if (live) setSaving(false);
    });
    return () => {
      live = false;
    };
  }, [pendingLog, repo]);

  useEffect(() => {
    if (!finished) return undefined;
    reloadHealthSources();
    let tries = 0;
    const id = setInterval(() => {
      tries += 1;
      reloadHealthSources();
      if (tries >= 5) clearInterval(id);
    }, 60_000);
    return () => clearInterval(id);
  }, [finished]);

  function apply(step: PlayerStep) {
    if (step.state === playerRef.current) {
      cutNext.current = false;
      return;
    }
    const before = playerRef.current;
    if (step.state.phase !== before.phase || step.state.index !== before.index) changedAt.current = Date.now();
    playerRef.current = step.state;
    setPlayer(step.state);
    if (step.event === 'advanced' || step.event === 'finished') buzz();
  }

  /** Both Done buttons act at once on the first tap; a second tap straight after the screen changes is ignored. */
  function doneOnMove() {
    if (!doneTapAllowed(changedAt.current, Date.now())) return;
    apply(advance(playerRef.current, clocks));
  }

  function doneOnRest() {
    if (!doneTapAllowed(changedAt.current, Date.now())) return;
    cutNext.current = true;
    apply(endRest(playerRef.current, clocks));
  }

  if (player.phase === 'done' && !cooled) {
    return (
      <PrepList
        title={COOL_DOWN_TITLE}
        minutes={COOL_DOWN_MINUTES}
        hint={COOL_DOWN_HINT}
        moves={COOL_DOWN_MOVES}
        action="Finish"
        onAction={() => setCooled(true)}
        programmeId={session.programme.id}
        levelCount={session.programme.levels.length}
      />
    );
  }

  if (player.phase === 'done' && !finished) {
    return (
      <Screen eyebrow="Workouts" title="Done" intro="Session finished.">
        <T variant="muted">Saving this session.</T>
      </Screen>
    );
  }

  if (finished) {
    const failed = saveFailed(saveResult) ? status : null;
    const linked = overlappingWorkout({
      startsAt: startedAt.current,
      durationMinutes: Math.max(1, Math.round(finished.seconds / 60)),
      doneAt: finished.endedAt,
    }, workouts);
    return (
      <Screen eyebrow="Workouts" title="Done" intro="Session finished.">
        <Card>
          <T variant="label">Time</T>
          <T variant="display">{formatElapsed(finished.seconds)}</T>
          <T variant="label">Moves</T>
          <T variant="display">{finished.completed} of {finished.total}</T>
          <T variant="muted">Moves marked done.</T>
        </Card>
        {saving ? <T variant="muted">Saving this session.</T> : null}
        {failed ? <ErrorNote>{failed}</ErrorNote> : null}
        {!failed && status ? <T>{status}</T> : null}
        {!saving && !status && finished.completed < 1 ? <T>{NOTHING_SAVED_LINE}</T> : null}
        {linked ? <LinkedWorkout workout={linked} /> : null}
        {!linked && finished.completed > 0 && recordsWorkouts(workouts) ? <T variant="muted">{LINKED_WORKOUT_PENDING}</T> : null}
        <Button label="Back to workouts" onPress={() => router.dismissTo('/workouts' as never)} />
      </Screen>
    );
  }

  const move = steps[player.index];
  const upcoming = steps[player.index + 1];
  const resting = player.phase === 'rest';
  const shown = resting && upcoming ? upcoming : move;
  const dose = !resting && move && move.seconds != null && player.secondsLeft != null
    ? clockText(player.secondsLeft)
    : stepDose(shown ?? { reps: null, repsMax: null, seconds: null, perSide: false });
  if (!move || !shown) return null;
  const restText = session.programme.sessionType === 'hiit' ? hiitRestLine(session.level.restSeconds) : REST_LOOP_TEXT;

  const footer = resting ? (
    <View style={{ gap: 10 }}>
      <DoneTick hint="Ends the rest and starts the next move." onPress={doneOnRest} />
      {/* Back stays in the left half, where it sits on a move. Full width, it filled the spot where Skip sits on a
          move, so a tap meant for Skip landed on Back, which un-ticks the set just done. */}
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button label="Back" tone="quiet" onPress={() => { cutNext.current = true; apply(back(player, clocks)); }} />
        </View>
        <View style={{ flex: 1 }} />
      </View>
    </View>
  ) : (
    <View style={{ gap: 10 }}>
      <DoneTick onPress={doneOnMove} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button
            label="Back"
            tone="quiet"
            disabled={player.index === 0}
            disabledReason={player.index === 0 ? 'This is the first move.' : undefined}
            onPress={() => { cutNext.current = true; apply(back(player, clocks)); }}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Skip" tone="quiet" onPress={() => { cutNext.current = true; apply(skip(player, clocks)); }} />
        </View>
      </View>
    </View>
  );

  return (
    <Screen
      eyebrow="Workouts"
      title={resting ? 'Rest' : move.name}
      intro={resting ? 'Between moves.' : sessionHeading(session.programme.name, session.level.name, session.day.day, session.option?.name)}
      footer={footer}
    >
      {session.programme.sessionType === 'hiit'
        ? <RoundProgressRow state={player} rounds={steps.map((step) => step.roundIndex)} seconds={clocks.map((clock) => clock.seconds)} />
        : (
          <View style={{ gap: 6 }}>
            {setRound ? <T variant="label">{`Round ${(setRound[resting ? Math.min(player.index + 1, steps.length - 1) : player.index] ?? 0) + 1} of ${setRoundCount}`}</T> : null}
            <MoveProgress state={player} names={steps.map((step) => step.name)} />
          </View>
        )}
      <FormLoop pose={resting ? 'rest' : 'move'} animationKey={move.animationKey} name={move.name} restText={restText} />
      <Text
        accessibilityLiveRegion={resting || move.seconds != null ? 'polite' : undefined}
        style={{ fontFamily: theme.font.display, fontSize: 64 * theme.scale, lineHeight: 72 * theme.scale, color: theme.colors.ink }}
      >
        {resting ? clockText(player.restLeft) : dose}
      </Text>
      {resting ? <T variant="muted">Rest {session.level.restLabel}. Next: {upcoming ? upcoming.name : 'Done'}</T> : <SetLine move={move} showRound={session.programme.sessionType !== 'hiit'} />}
      {resting || !move.hint ? null : <T>{move.hint}</T>}
      {resting ? null : <T variant="muted">Tick Done when you finish.</T>}
      <Button label="More info" tone="quiet" onPress={() => setInfoFor(resting && upcoming ? player.index + 1 : player.index)} />
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
          <View style={{ flex: 1, gap: 4 }}>
            <T>Speak the move</T>
            <T variant="muted">The phone says the move. Nothing is recorded.</T>
          </View>
          <Switch
            accessibilityLabel="Speak the move"
            value={speechOn}
            onValueChange={(on) => {
              setSpeechOn(on);
              if (!on) stopTalk();
              void AsyncStorage.setItem(SPEECH_KEY, on ? '1' : '0').catch(() => undefined);
            }}
            trackColor={{ true: theme.colors.ink, false: theme.colors.line }}
            thumbColor={theme.colors.surface}
          />
        </View>
      </Card>
      <Button label="End session" tone="quiet" onPress={() => apply(endEarly(player))} />
      {infoFor != null && steps[infoFor] ? (
        <CueSheet name={steps[infoFor].name} cues={steps[infoFor].cues} onClose={() => setInfoFor(null)} />
      ) : null}
    </Screen>
  );
}
