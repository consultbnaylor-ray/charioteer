import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { AppState, Platform, Pressable } from 'react-native';

import { useRepository, useSnapshot } from '@/data';
import { shownError } from '@/domain/errors';
import { refreshAppleHealth } from '@/health/catchUp';
import { APPLE_HEALTH_DENIED, APPLE_HEALTH_UNAVAILABLE, type AppleHealthAccess } from '@/health/connection';
import { connectAppleHealth, openAppSettings, readAppleHealthAccess } from '@/health/link';
import { loadLastSynced } from '@/health/syncedAt';
import { TODAY_HEALTH_MORE, todayHealthView } from '@/health/todayHealthCard';
import { ChartSectionHeading } from '@/ui/ChartSectionHeading';
import { Button, Card, ErrorNote, T } from '@/ui/ui';

/**
 * Apple Health on Today. Always shown, so it is clear from first use that IronFire works with Health,
 * including on a device with no Health data. The button asks for Health access; it locks while it waits.
 */
export function TodayHealthCard() {
  const repo = useRepository();
  const snap = useSnapshot();
  const router = useRouter();
  const ios = Platform.OS === 'ios';
  const consent = Boolean(snap.profile?.consentHealth);
  const [access, setAccess] = useState<AppleHealthAccess | null>(ios ? null : 'web');
  const [syncedAt, setSyncedAt] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const busy = useRef(false);

  const check = useCallback(() => {
    if (!ios) return;
    void readAppleHealthAccess().then(setAccess).catch(() => setAccess('prompt'));
    void loadLastSynced().then(setSyncedAt);
  }, [ios]);

  useFocusEffect(useCallback(() => {
    check();
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') check();
    });
    return () => subscription.remove();
  }, [check]));

  const view = todayHealthView({ consent, ios, access, syncedAt });

  async function connect() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError(null);
    try {
      const next = await connectAppleHealth();
      setAccess(next);
      if (next === 'denied') setError(APPLE_HEALTH_DENIED);
      else if (next === 'unavailable') setError(APPLE_HEALTH_UNAVAILABLE);
      else if (next === 'connected') {
        const pulled = await refreshAppleHealth(repo);
        if (pulled.ok) setSyncedAt(pulled.syncedAt);
        else setError(pulled.message);
      }
    } catch (err) {
      setError(shownError(err, 'Could not connect to Apple Health.'));
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return (
    <Card>
      <ChartSectionHeading>Apple Health</ChartSectionHeading>
      <T>{view.line}</T>
      <T variant="muted">{view.status}</T>
      {view.action === 'connect' ? (
        <Button label="Connect Apple Health" pending={pending} pendingLabel="Asking Apple Health" onPress={() => void connect()} />
      ) : null}
      {view.action === 'consent' ? <Button label="Turn on health data" onPress={() => router.push('/privacy' as never)} /> : null}
      {view.action === 'settings' ? <Button label="Open Settings" onPress={() => void openAppSettings()} /> : null}
      <ErrorNote>{error}</ErrorNote>
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={TODAY_HEALTH_MORE}
        onPress={() => router.push('/health' as never)}
        style={{ minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' }}
      >
        <T style={{ textDecorationLine: 'underline' }}>{TODAY_HEALTH_MORE}</T>
      </Pressable>
    </Card>
  );
}
