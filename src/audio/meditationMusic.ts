import { useEffect, useRef, useState } from 'react';

import { TESTFLIGHT_SPEECH_ON } from '@/activity/speakLine';
import {
  applyMeditationAudioMode,
  claimMeditationAudioSession,
  releaseMeditationAudioSession,
} from '@/audio/cueAudioMode';
import { cueDuckGain, onCueDuckChange } from '@/audio/cueDuck';
import { LOCK_SCREEN_OPTIONS, lockScreenMetadata } from '@/audio/lockScreen';
import { MEDITATION_SOURCES } from '@/audio/meditationSources';
import {
  MUSIC_STOP_FADE_MS,
  fadeOutVolume,
  findTrack,
  isListenOver,
  musicVolumeAt,
} from '@/domain/meditationTracks';

/**
 * Meditation music playback through expo-audio.
 * One short bundled file loops at runtime. Volume is driven from a pause-aware clock,
 * so the fade-in, the end fade and a pause never lose their place.
 *
 * Offline only: the file ships inside the app and nothing is fetched or sent.
 *
 * The track keeps playing on the Home Screen and the Lock Screen in every build,
 * including the App Store build. That does not follow the TestFlight speech flag.
 * Spoken cues keep their own session mode and are restored when the music stops.
 */

/** How long to ignore a native pause just after we asked the player to start. */
const NATIVE_PLAY_GRACE_MS = 800;

const TICK_MS = 200;

type PlaybackStatus = { playing?: boolean };

type Player = {
  play(): void;
  pause(): void;
  remove(): void;
  loop: boolean;
  volume: number;
  playing?: boolean;
  setActiveForLockScreen?(
    active: boolean,
    metadata?: { title?: string; artist?: string },
    options?: { showSeekForward?: boolean; showSeekBackward?: boolean },
  ): void;
  clearLockScreenControls?(): void;
  addListener?(event: 'playbackStatusUpdate', listener: (status: PlaybackStatus) => void): { remove(): void };
};

type Clock = { carriedMs: number; startedAt: number | null };

function clockElapsed(clock: Clock, now: number): number {
  return clock.carriedMs + (clock.startedAt == null ? 0 : Math.max(0, now - clock.startedAt));
}

export type MusicStatus = 'stopped' | 'playing' | 'paused';

export type MeditationMusic = {
  status: MusicStatus;
  trackId: string | null;
  /** Ms played so far, paused time excluded. Read with the screen's own tick. */
  elapsedMs(now?: number): number;
  /** Starts the track from the top with a fade-in. `endMs` null loops until stopped. */
  start(trackId: string, endMs: number | null, onEnd?: () => void): void;
  pause(): void;
  resume(): void;
  /** Fades out over `fadeMs`, then stops. 0 stops at once. */
  stop(fadeMs?: number): void;
};

function showOnLockScreen(player: Player, title: string) {
  if (typeof player.setActiveForLockScreen !== 'function') return;
  try {
    player.setActiveForLockScreen(true, lockScreenMetadata(title), LOCK_SCREEN_OPTIONS);
  } catch {
    // Web, or a player that cannot take the Lock Screen.
  }
}

function hideFromLockScreen(player: Player) {
  if (typeof player.clearLockScreenControls === 'function') {
    try {
      player.clearLockScreenControls();
      return;
    } catch {
      // Fall through to the boolean form.
    }
  }
  if (typeof player.setActiveForLockScreen !== 'function') return;
  try {
    player.setActiveForLockScreen(false);
  } catch {
    // Already released by the native side.
  }
}

export function useMeditationMusic(): MeditationMusic {
  const [status, setStatus] = useState<MusicStatus>('stopped');
  const [trackId, setTrackId] = useState<string | null>(null);
  const playerRef = useRef<Player | null>(null);
  const clockRef = useRef<Clock>({ carriedMs: 0, startedAt: null });
  const endRef = useRef<number | null>(null);
  const onEndRef = useRef<(() => void) | undefined>(undefined);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const fadeRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const generationRef = useRef(0);
  const statusRef = useRef<MusicStatus>('stopped');
  const sessionTokenRef = useRef(0);
  const lockTitleRef = useRef<string | null>(null);
  const heardNativePlayRef = useRef(false);
  const ignoreNativePauseUntilRef = useRef(0);

  function set(next: MusicStatus) {
    statusRef.current = next;
    setStatus(next);
  }

  function clearTimers() {
    if (tickRef.current) clearInterval(tickRef.current);
    if (fadeRef.current) clearInterval(fadeRef.current);
    tickRef.current = null;
    fadeRef.current = null;
  }

  function dropPlayer() {
    clearTimers();
    const player = playerRef.current;
    playerRef.current = null;
    if (!player) return;
    hideFromLockScreen(player);
    try {
      player.pause();
      player.remove();
    } catch {
      // Already released by the native side.
    }
  }

  function finishSession() {
    const token = sessionTokenRef.current;
    void import('expo-audio')
      .then(async (audio) => {
        const { cueIsAudible } = await import('@/audio/wimHofCuePlayer');
        await releaseMeditationAudioSession(audio, TESTFLIGHT_SPEECH_ON, token, () => !cueIsAudible());
      })
      .catch(() => undefined);
  }

  function endPlayback() {
    dropPlayer();
    finishSession();
  }

  function refreshLockScreen() {
    const player = playerRef.current;
    const title = lockTitleRef.current;
    if (!player || !title || statusRef.current === 'stopped') return;
    showOnLockScreen(player, title);
  }

  function applyVolume() {
    const player = playerRef.current;
    if (!player || statusRef.current !== 'playing') return;
    const now = Date.now();
    const elapsed = clockElapsed(clockRef.current, now);
    if (isListenOver(elapsed, endRef.current)) {
      const done = onEndRef.current;
      hardStop();
      endPlayback();
      done?.();
      return;
    }
    player.volume = musicVolumeAt(elapsed, endRef.current) * cueDuckGain();
  }

  function syncNativeTransport() {
    const player = playerRef.current;
    if (!player || statusRef.current === 'stopped') return;
    let nativePlaying = false;
    try {
      nativePlaying = player.playing === true;
    } catch {
      return;
    }
    if (nativePlaying) heardNativePlayRef.current = true;
    if (
      !nativePlaying
      && statusRef.current === 'playing'
      && heardNativePlayRef.current
      && Date.now() >= ignoreNativePauseUntilRef.current
    ) {
      pause();
      return;
    }
    if (nativePlaying && statusRef.current === 'paused') resume();
  }

  function onTick() {
    syncNativeTransport();
    if (statusRef.current === 'playing') applyVolume();
  }

  function startTicking() {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = setInterval(onTick, TICK_MS);
  }

  function markPlayAsked() {
    ignoreNativePauseUntilRef.current = Date.now() + NATIVE_PLAY_GRACE_MS;
  }

  function hardStop() {
    generationRef.current += 1;
    dropPlayer();
    clockRef.current = { carriedMs: 0, startedAt: null };
    endRef.current = null;
    onEndRef.current = undefined;
    heardNativePlayRef.current = false;
    lockTitleRef.current = null;
    setTrackId(null);
    set('stopped');
  }

  function start(id: string, endMs: number | null, onEnd?: () => void) {
    const track = findTrack(id);
    const source = track ? MEDITATION_SOURCES[track.id] : undefined;
    hardStop();
    if (!track || source == null) {
      finishSession();
      return;
    }
    const token = claimMeditationAudioSession();
    sessionTokenRef.current = token;
    const generation = generationRef.current;
    endRef.current = endMs;
    onEndRef.current = onEnd;
    clockRef.current = { carriedMs: 0, startedAt: Date.now() };
    lockTitleRef.current = track.title;
    heardNativePlayRef.current = false;
    setTrackId(track.id);
    set('playing');
    markPlayAsked();
    void import('expo-audio')
      .then(async (audio) => {
        if (generation !== generationRef.current || token !== sessionTokenRef.current) return;
        try {
          await applyMeditationAudioMode(audio, token);
        } catch {
          // Playback still works with the default session.
        }
        if (generation !== generationRef.current || token !== sessionTokenRef.current) return;
        const player = audio.createAudioPlayer(source, { keepAudioSessionActive: true }) as unknown as Player;
        if (generation !== generationRef.current || token !== sessionTokenRef.current) {
          try {
            player.remove();
          } catch {
            // Already released by the native side.
          }
          return;
        }
        player.loop = true;
        player.volume = 0;
        playerRef.current = player;
        if (statusRef.current === 'playing') {
          player.play();
          showOnLockScreen(player, track.title);
          startTicking();
          applyVolume();
        }
      })
      .catch(() => {
        if (generation !== generationRef.current) return;
        hardStop();
        finishSession();
      });
  }

  function pause() {
    if (statusRef.current !== 'playing') return;
    clockRef.current = { carriedMs: clockElapsed(clockRef.current, Date.now()), startedAt: null };
    playerRef.current?.pause();
    set('paused');
    refreshLockScreen();
  }

  function resume() {
    if (statusRef.current !== 'paused') return;
    clockRef.current = { ...clockRef.current, startedAt: Date.now() };
    set('playing');
    markPlayAsked();
    const player = playerRef.current;
    if (player) {
      player.play();
      refreshLockScreen();
      if (!tickRef.current) startTicking();
      applyVolume();
    }
  }

  function stop(fadeMs = MUSIC_STOP_FADE_MS) {
    const player = playerRef.current;
    if (statusRef.current === 'stopped') return;
    if (!player || fadeMs <= 0 || statusRef.current === 'paused') {
      hardStop();
      finishSession();
      return;
    }
    // Freeze the clock, then ramp from wherever the volume sits now.
    const generation = ++generationRef.current;
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    const from = player.volume;
    const began = Date.now();
    endRef.current = null;
    onEndRef.current = undefined;
    setTrackId(null);
    set('stopped');
    fadeRef.current = setInterval(() => {
      if (generation !== generationRef.current) return;
      const since = Date.now() - began;
      const next = fadeOutVolume(from, since, fadeMs);
      if (next <= 0) {
        if (fadeRef.current) clearInterval(fadeRef.current);
        fadeRef.current = null;
        lockTitleRef.current = null;
        endPlayback();
        clockRef.current = { carriedMs: 0, startedAt: null };
        return;
      }
      player.volume = next;
    }, 50);
  }

  useEffect(() => {
    const off = onCueDuckChange(() => {
      if (statusRef.current === 'playing') applyVolume();
    });
    return () => {
      off();
      generationRef.current += 1;
      dropPlayer();
      finishSession();
    };
  }, []);

  return {
    status,
    trackId,
    elapsedMs: (now = Date.now()) => clockElapsed(clockRef.current, now),
    start,
    pause,
    resume,
    stop,
  };
}
