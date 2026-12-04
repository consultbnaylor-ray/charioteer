import AsyncStorage from '@react-native-async-storage/async-storage';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';

import { useRepository, useSnapshot } from '@/data';
import { randomId } from '@/domain/id';
import {
  ROUTINE_CATALOGUE,
  doseText,
  findRoutineSession,
  spokenCue,
  type RoutineSession,
} from '@/features/routines/catalogue';
import { FormFigure } from '@/features/routines/FormFigure';
import { formLoopSource } from '@/features/routines/formLoops';
import {
  LOCAL_LOG_STORAGE_KEY,
  NOTHING_SAVED_LINE,
  elapsedSeconds,
  saveGuidedCompletion,
  saveStatusLine,
  type GuidedCompletion,
  type GuidedSaveResult,
} from '@/features/routines/logSession';
import {
  advance,
  back,
  completedCount,
  createPlayer,
  endEarly,
  formatElapsed,
  progressLabel,
  progressSegments,
  skip,
  skipRest,
  tickMove,
  tickRest,
  type MoveClock,
  type PlayerState,
  type PlayerStep,
  type ProgressSegment,
} from '@/features/routines/player';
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

function talk(line: string) {
  void import('expo-speech')
    .then((Speech) => {
      Speech.stop();
      Speech.speak(line, { language: 'en-GB', rate: 0.95 });
    })
    .catch(() => undefined);
}

function stopTalk() {
  void import('expo-speech').then((Speech) => Speech.stop()).catch(() => undefined);
}

function ProgressBar({ segments, label }: { segments: readonly ProgressSegment[]; label: string }) {
  const theme = useAppTheme();
  return (
    <View accessibilityRole="progressbar" accessibilityLabel={label} style={{ flexDirection: 'row', gap: 4 }}>
      {segments.map((segment, index) => (
        <View
          key={index}
          style={{
            flex: 1,
            height: 10,
            borderRadius: 5,
            backgroundColor: segment === 'ahead' ? theme.colors.line : theme.colors.ink,
            opacity: segment === 'now' ? 0.45 : 1,
          }}
        />
      ))}
    </View>
  );
}

function DoneTick({ onPress }: { onPress: () => void }) {
  const theme = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Done"
      accessibilityHint="Marks this move done and moves on."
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

function FormLoop({ animationKey, name }: { animationKey: string; name: string }) {
  const theme = useAppTheme();
  const source = formLoopSource(animationKey);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ height: 220, borderRadius: radius.md, backgroundColor: theme.colors.sunken, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
        {source != null ? (
          <Image
            source={source}
            style={{ width: '100%', height: '100%' }}
            contentFit="contain"
            autoplay
            recyclingKey={animationKey}
            accessibilityLabel={`${name} form`}
          />
        ) : (
          <FormFigure />
        )}
      </View>
      {source == null ? <T variant="muted">Form loop not on this build.</T> : null}
    </View>
  );
}

export function RoutinePlayer() {
  const params = useLocalSearchParams<{ programmeId?: string; levelId?: string; day?: string }>();
  const dayNumber = Number(one(params.day));
  const session = useMemo(
    () => (Number.isInteger(dayNumber) ? findRoutineSession(ROUTINE_CATALOGUE, one(params.programmeId), one(params.levelId), dayNumber) : null),
    [dayNumber, params.day, params.levelId, params.programmeId],
  );
  if (!session) {
    return (
      <Screen eyebrow="Workouts" title="Guided routines" intro="That session is not in the list.">
        <BackToProgrammes />
      </Screen>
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
  const clocks = useMemo<readonly MoveClock[]>(() => session.moves.map((move) => ({ seconds: move.seconds })), [session]);
  const [player, setPlayer] = useState<PlayerState>(() => createPlayer(clocks, session.level.restSeconds));
  const playerRef = useRef(player);
  playerRef.current = player;
  const startedAt = useRef(new Date().toISOString());
  const logId = useRef(randomId());
  const [speechOn, setSpeechOn] = useState(false);
  const [infoFor, setInfoFor] = useState<number | null>(null);
  const [finished, setFinished] = useState<{ endedAt: string; completed: number; total: number; seconds: number } | null>(null);
  const [pendingLog, setPendingLog] = useState<GuidedCompletion | null>(null);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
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
      playerRef.current = step.state;
      setPlayer(step.state);
      if (step.event === 'advanced' || step.event === 'finished') buzz();
    }, 1000);
    return () => clearInterval(id);
  }, [clocks, player.phase]);

  useEffect(() => {
    if (!speechOn || player.phase !== 'move') {
      if (!speechOn) stopTalk();
      return undefined;
    }
    const move = session.moves[player.index];
    if (!move) return undefined;
    talk(spokenCue(move.name, move));
    return () => stopTalk();
  }, [player.index, player.phase, session.moves, speechOn]);

  useEffect(() => {
    if (player.phase !== 'done' || finished) return;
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
  }, [finished, player, session]);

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
      if (live) setStatus(saveStatusLine(result));
    }).catch(() => {
      if (live) setStatus(saveStatusLine({ where: 'phone', reason: 'save-failed' }));
    }).finally(() => {
      if (live) setSaving(false);
    });
    return () => {
      live = false;
    };
  }, [pendingLog, repo]);

  function apply(step: PlayerStep) {
    if (step.state === playerRef.current) return;
    playerRef.current = step.state;
    setPlayer(step.state);
    if (step.event === 'advanced' || step.event === 'finished') buzz();
  }

  if (finished) {
    const failed = status?.includes('did not update') ? status : null;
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
        <Button label="Back to workouts" onPress={() => router.dismissTo('/workouts' as never)} />
      </Screen>
    );
  }

  const move = session.moves[player.index];
  const upcoming = session.moves[player.index + 1];
  const resting = player.phase === 'rest';
  const shown = resting && upcoming ? upcoming : move;
  const dose = !resting && move && move.seconds != null && player.secondsLeft != null ? `${player.secondsLeft} s` : doseText(shown ?? { reps: null, seconds: null });
  if (!move || !shown) return null;

  const footer = resting ? (
    <View style={{ gap: 10 }}>
      <Button label="Skip rest" onPress={() => apply(skipRest(player, clocks))} />
      <Button label="Back" tone="quiet" onPress={() => apply(back(player, clocks))} />
    </View>
  ) : (
    <View style={{ gap: 10 }}>
      <DoneTick onPress={() => apply(advance(player, clocks))} />
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Button
            label="Back"
            tone="quiet"
            disabled={player.index === 0}
            disabledReason={player.index === 0 ? 'This is the first move.' : undefined}
            onPress={() => apply(back(player, clocks))}
          />
        </View>
        <View style={{ flex: 1 }}>
          <Button label="Skip" tone="quiet" onPress={() => apply(skip(player, clocks))} />
        </View>
      </View>
    </View>
  );

  return (
    <Screen
      eyebrow="Workouts"
      title={resting ? 'Rest' : move.name}
      intro={resting ? 'Between moves.' : `${session.programme.name} · Day ${session.day.day}`}
      footer={footer}
    >
      <ProgressBar segments={progressSegments(player)} label={progressLabel(player)} />
      <FormLoop animationKey={shown.animationKey} name={shown.name} />
      <Text
        accessibilityLiveRegion={resting || move.seconds != null ? 'polite' : undefined}
        style={{ fontFamily: theme.font.display, fontSize: 64 * theme.scale, lineHeight: 72 * theme.scale, color: theme.colors.ink }}
      >
        {resting ? `${player.restLeft} s` : dose}
      </Text>
      {resting ? <T variant="muted">Next: {upcoming ? `${upcoming.name} ${doseText(upcoming)}` : 'Done'}</T> : <T variant="muted">Tick Done when you finish.</T>}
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
      {infoFor != null && session.moves[infoFor] ? (
        <CueSheet name={session.moves[infoFor].name} cues={session.moves[infoFor].cues} onClose={() => setInfoFor(null)} />
      ) : null}
    </Screen>
  );
}
