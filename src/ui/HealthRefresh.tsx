import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import {
  GARMIN_ASKED,
  GARMIN_CHECK_AGAIN,
  GARMIN_PAST_REFUSED,
  GARMIN_RECENT,
  garminAlreadySentLine,
  garminHintLine,
  garminWatchLinkDue,
  garminRefreshFace,
  REFRESH_FAILED,
  SYNC_REFRESH,
  appleCheckIsFresh,
  garminAfterCheckLine,
  garminCheckCooling,
  garminCheckFoundNew,
  garminReceiptAdvanced,
  garminStoredMark,
  laterSyncClock,
  refreshCooling,
  syncAppleClause,
  syncStatusShowsRefresh,
  type GarminCheckView,
} from '@/domain/healthRefresh';
import { noteGarminRefreshRefused } from '@/domain/garminPermission';
import { GarminConnectNudge } from '@/ui/GarminConnectNudge';
import { GarminWatchLinkNote } from '@/ui/GarminWatchLinkNote';
import { GarminPermissionNotice } from '@/ui/GarminPermissionNotice';
import { refreshAppleHealth } from '@/health/catchUp';
import { reloadHealthSources } from '@/health/useHealthSources';
import { loadLastSynced } from '@/health/syncedAt';
import { MoreInfo } from '@/ui/MoreInfo';
import { PlanTick } from '@/ui/PlanTick';
import { stroke, useAppTheme } from '@/ui/theme';
import { Card, ErrorNote, T } from '@/ui/ui';

let cooldownFrom: number | null = null;
let garminCheckFrom: number | null = null;

export function useManualHealthRefresh(garminConnected: boolean) {
  const repo = useRepository();
  const snap = useSnapshot();
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [garminNote, setGarminNote] = useState<string | null>(null);
  const [permission, setPermission] = useState(false);
  const [history, setHistory] = useState(false);
  const [appleCheckedAt, setAppleCheckedAt] = useState<string | null>(null);
  const [appleReason, setAppleReason] = useState<string | null>(null);
  const [appleSucceeded, setAppleSucceeded] = useState(0);

  useEffect(() => {
    void loadLastSynced().then((stored) => {
      if (stored) setAppleCheckedAt(stored);
    }).catch(() => undefined);
  }, []);

  const run = useCallback(async () => {
    if (refreshing || refreshCooling(cooldownFrom, Date.now())) return;
    cooldownFrom = Date.now();
    setRefreshing(true);
    setError(null);
    setAppleReason(null);
    setGarminNote(null);
    setPermission(false);
    setHistory(false);
    try {
      if (snap.profile?.consentHealth) {
        const apple = await refreshAppleHealth(repo, { authorize: false });
        if (!apple.ok) {
          if (apple.quiet || apple.readFailure) {
            setAppleReason(null);
          } else {
            setError(apple.message || REFRESH_FAILED);
            setAppleReason(apple.reason ?? null);
          }
        } else {
          setAppleCheckedAt(apple.syncedAt);
          setAppleReason(apple.detail ?? null);
          setAppleSucceeded((count) => count + 1);
        }
      }
      if (garminConnected) {
        const garmin = await repo.refreshGarmin();
        if (garmin.code === 'history') {
          setHistory(true);
          setGarminNote(GARMIN_PAST_REFUSED);
        } else if (!garmin.ok) {
          if (garmin.code === 'permission') {
            setPermission(true);
            noteGarminRefreshRefused(true);
          } else {
            setError(garmin.message);
          }
        } else if (garmin.garmin === 'asked') {
          noteGarminRefreshRefused(false);
          setGarminNote(GARMIN_ASKED);
        } else if (garmin.garmin === 'recent') {
          setGarminNote(GARMIN_RECENT);
        }
      }
      reloadHealthSources();
    } catch {
      setError(REFRESH_FAILED);
    } finally {
      setRefreshing(false);
    }
  }, [garminConnected, refreshing, repo, snap.profile?.consentHealth]);

  return {
    refreshing,
    error,
    appleReason,
    appleSucceeded,
    permission,
    history,
    garminNote,
    appleCheckedAt,
    run,
  };
}

export function HealthRefreshBar({
  refreshing,
  appleCheckedAt,
  garminConnected,
  garminReceivedAt,
  latestDailyDay = null,
  garminMark,
  error,
  /** Keeps Refresh now available when the Apple message is shown on the card instead of here. */
  forceRefresh = false,
  permission,
  garminNote,
  onPress,
}: {
  refreshing: boolean;
  appleCheckedAt: string | null;
  garminConnected: boolean;
  garminReceivedAt: string | null;
  latestDailyDay?: string | null;
  garminMark: string;
  error: string | null;
  forceRefresh?: boolean;
  permission?: boolean;
  /** Accepted from the refresh hook. A refused backfill must not add a second hint. */
  history?: boolean;
  garminNote: string | null;
  onPress: () => void;
}) {
  const theme = useAppTheme();
  const repo = useRepository();
  const fresh = appleCheckIsFresh(appleCheckedAt, Date.now());
  const showRefresh = syncStatusShowsRefresh({ appleCheckedAt, now: Date.now(), error: Boolean(error) || forceRefresh });
  const [checking, setChecking] = useState(false);
  const [garminTick, setGarminTick] = useState(false);
  const [checkView, setCheckView] = useState<GarminCheckView>('idle');
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [nothingSince, setNothingSince] = useState<string | null>(null);
  const [seenPushAt, setSeenPushAt] = useState<string | null>(null);
  const receivedAt = laterSyncClock(garminReceivedAt, seenPushAt);
  const face = garminRefreshFace({ error, receivedAt, now: Date.now() });
  const shownGarminNote = garminNote === GARMIN_RECENT ? (garminAlreadySentLine(receivedAt) ?? garminNote) : garminNote;

  useEffect(() => {
    if (checkView !== 'nothing') return;
    if (!garminReceiptAdvanced(nothingSince, garminReceivedAt)) return;
    setCheckView('idle');
    setGarminTick(false);
    setSeenPushAt(garminReceivedAt);
  }, [checkView, garminReceivedAt, nothingSince]);

  const checkStored = useCallback(async () => {
    if (checking || garminCheckCooling(garminCheckFrom, Date.now())) return;
    garminCheckFrom = Date.now();
    setChecking(true);
    setCheckView('idle');
    setGarminTick(false);
    try {
      const next = await repo.loadGarmin();
      const at = new Date().toISOString();
      if (!next.connected && next.lastPushAt == null) {
        setCheckView('failed');
      } else {
        const found = garminCheckFoundNew(
          { lastPushAt: receivedAt, mark: garminMark },
          { connected: next.connected, lastPushAt: next.lastPushAt, mark: garminStoredMark(next) },
        );
        if (found) {
          setCheckView('arrived');
          setGarminTick(true);
          if (next.lastPushAt) setSeenPushAt(next.lastPushAt);
        } else {
          setCheckView('nothing');
          setCheckedAt(at);
          setNothingSince(receivedAt);
        }
      }
      reloadHealthSources();
    } catch {
      setCheckView('failed');
    } finally {
      setChecking(false);
    }
  }, [checking, garminMark, receivedAt, repo]);

  return (
    <Card>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        {fresh ? <PlanTick done /> : null}
        <T style={{ flexShrink: 1 }}>{syncAppleClause(appleCheckedAt)}</T>
        {garminConnected ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1 }}>
            <T>·</T>
            {garminTick ? <PlanTick done /> : null}
            <T style={{ flexShrink: 1 }}>{garminAfterCheckLine({ view: checking ? 'idle' : checkView, checkedAt, receivedAt })}</T>
            <T>·</T>
            {checking ? (
              <ActivityIndicator accessibilityLabel="Checking Garmin" size="small" color={theme.colors.ink} />
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={GARMIN_CHECK_AGAIN}
                onPress={() => void checkStored()}
                hitSlop={8}
              >
                <T variant="muted" style={{ textDecorationLine: 'underline' }}>{GARMIN_CHECK_AGAIN}</T>
              </Pressable>
            )}
          </View>
        ) : null}
        {showRefresh ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={SYNC_REFRESH}
            accessibilityState={{ disabled: refreshing }}
            disabled={refreshing}
            onPress={onPress}
            style={{
              alignSelf: 'flex-start',
              minHeight: 36,
              justifyContent: 'center',
              paddingHorizontal: 14,
              borderWidth: stroke.control,
              borderColor: theme.colors.ink,
              borderRadius: theme.radius.md,
              opacity: refreshing ? 0.45 : 1,
            }}
          >
            <T>{refreshing ? 'Refreshing' : SYNC_REFRESH}</T>
          </Pressable>
        ) : null}
      </View>
      {garminConnected ? (
        <GarminWatchLinkNote connected lastPushAt={receivedAt} latestDailyDay={latestDailyDay ?? null} />
      ) : null}
      {garminConnected && !garminWatchLinkDue({
        connected: true,
        lastPushAt: receivedAt,
        latestDailyDay: latestDailyDay ?? null,
        now: Date.now(),
      }) ? <GarminConnectNudge receivedAt={receivedAt} now={Date.now()} /> : null}
      {garminConnected ? (
        <MoreInfo about="how Garmin sends data">
          <T variant="muted">{garminHintLine(receivedAt, Date.now())}</T>
        </MoreInfo>
      ) : null}
      {garminNote && garminNote !== face.note ? <T variant="muted">{shownGarminNote}</T> : null}
      {face.note ? <T variant="muted">{face.note}</T> : null}
      {permission ? <GarminPermissionNotice force /> : null}
      <ErrorNote>{face.error}</ErrorNote>
    </Card>
  );
}
