import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { SIGN_IN_FIRST } from '@/domain/errors';
import { REFRESH_APPLE } from '@/domain/healthRefresh';
import {
  APPLE_HEALTH_DETAILS,
  APPLE_HEALTH_INTRO,
  APPLE_HEALTH_TURN_ON,
  appleHealthStatusLine,
  appleHealthUpdatedLine,
  healthCardState,
  type AppleHealthAccess,
} from '@/health/connection';
import { HEALTH_MISSING_DETAIL, HEALTH_VISIBILITY_TITLE, type HealthMissingReading } from '@/domain/healthVisibility';
import { appleStaleNotice, appleStateNotice, healthGapNotices } from '@/domain/missingData';
import { ExpandableRow } from '@/ui/ExpandableRow';
import { MissingDataNotice } from '@/ui/MissingDataNotice';
import { PlanTick } from '@/ui/PlanTick';
import { useAppTheme } from '@/ui/theme';
import { Button, Card, ErrorNote, T } from '@/ui/ui';

export function AppleHealthCard({
  consent,
  ios,
  access,
  syncedAt,
  gaps,
  pending,
  updatedAt,
  refreshError,
  refreshDetail = null,
  turnOnNote,
  onSignIn,
  onConnect,
  onManage,
  onSettings,
  onPrivacy,
  onSee,
  onTurnOn,
  onRefresh,
  refreshing = false,
}: {
  consent: boolean;
  ios: boolean;
  access: AppleHealthAccess | null;
  syncedAt: string | null;
  gaps: readonly HealthMissingReading[];
  pending: boolean;
  updatedAt: string | null;
  refreshError: string | null;
  /** Sanitised reason, under Details. The card shows the plain error once, above. */
  refreshDetail?: string | null;
  turnOnNote: string | null;
  onSignIn: () => void;
  onConnect: () => void;
  onManage: () => void;
  onSettings: () => void;
  onPrivacy: () => void;
  onSee: () => void;
  onTurnOn: () => Promise<void>;
  onRefresh: () => void;
  refreshing?: boolean;
}) {
  const theme = useAppTheme();
  const [details, setDetails] = useState(false);
  const [missingOpen, setMissingOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const state = healthCardState({ consent, ios, access, syncedAt });
  const line = appleHealthStatusLine({
    consent,
    ios,
    access,
    syncedAt,
    missingTitles: gaps.map((gap) => gap.title),
  });
  const stateInput = { consent, ios, access, syncedAt, now: Date.now() };
  const stateNotice = appleStateNotice(stateInput);
  const staleNotice = stateNotice ? null : appleStaleNotice(stateInput);
  const stateAction = state.kind === 'consent'
    ? { label: 'Turn on health data', onPress: onPrivacy }
    : state.kind === 'prompt'
      ? { label: 'Connect Apple Health', onPress: onConnect, pending }
      : state.kind === 'denied'
        ? { label: 'Open Settings', onPress: onSettings }
        : undefined;
  const gapNotices = stateNotice ? [] : healthGapNotices(gaps.filter((gap) => !(gap.asked === 'no' && gap.days > 0) && gap.finding === 'no_data'));
  const otherGaps = stateNotice ? [] : gaps.filter((gap) => (gap.asked === 'no' && gap.days > 0) || gap.finding !== 'no_data');
  const link = {
    minHeight: 44,
    justifyContent: 'center' as const,
    paddingRight: 12,
  };

  return (
    <Card>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <Pressable
          accessibilityRole={gaps.length ? 'button' : 'text'}
          accessibilityLabel={line}
          accessibilityState={gaps.length ? { expanded: missingOpen } : undefined}
          disabled={!gaps.length}
          onPress={() => setMissingOpen((value) => !value)}
          style={{ flexGrow: 1, flexShrink: 1, minWidth: 180, minHeight: 44, justifyContent: 'center' }}
        >
          <T style={{ fontFamily: theme.font.bodyStrong }}>{line}</T>
        </Pressable>
      </View>
      {ios && consent ? (
        <Button
          label={REFRESH_APPLE}
          tone="primary"
          pending={refreshing}
          disabled={refreshing}
          pendingLabel="Refreshing…"
          onPress={onRefresh}
        />
      ) : null}
      {gaps.length ? (
        <ExpandableRow
          label={HEALTH_MISSING_DETAIL}
          expanded={missingOpen}
          onPress={() => setMissingOpen((value) => !value)}
          hint={missingOpen ? 'Hide' : 'Show'}
        />
      ) : null}
      {missingOpen && gaps.length ? (
        <View style={{ gap: 12 }}>
          {otherGaps.map((gap) => (
            <T key={gap.type}>{gap.line}</T>
          ))}
          {gapNotices.map((notice) => (
            <MissingDataNotice key={notice.id} notice={notice} onRefresh={onRefresh} refreshing={refreshing} />
          ))}
        </View>
      ) : null}
      {stateNotice ? <MissingDataNotice notice={stateNotice} action={stateAction} onRefresh={onRefresh} refreshing={refreshing} /> : null}
      {staleNotice ? <MissingDataNotice notice={staleNotice} onRefresh={onRefresh} refreshing={refreshing} /> : null}
      {updatedAt ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <PlanTick done />
          <T>{appleHealthUpdatedLine(updatedAt)}</T>
        </View>
      ) : null}
      <ErrorNote>{refreshError}</ErrorNote>
      {refreshError === SIGN_IN_FIRST ? <Button label="Sign in" onPress={onSignIn} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' }}>
        <Pressable accessibilityRole="link" accessibilityLabel={HEALTH_VISIBILITY_TITLE} onPress={onSee} style={link}>
          <T style={{ textDecorationLine: 'underline' }}>{HEALTH_VISIBILITY_TITLE}</T>
        </Pressable>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={asking ? 'Asking Apple Health' : APPLE_HEALTH_TURN_ON}
          disabled={asking}
          onPress={() => {
            setAsking(true);
            void onTurnOn().finally(() => setAsking(false));
          }}
          style={link}
        >
          <T style={{ textDecorationLine: 'underline' }}>{asking ? 'Asking Apple Health' : APPLE_HEALTH_TURN_ON}</T>
        </Pressable>
      </View>
      {turnOnNote ? <T>{turnOnNote}</T> : null}
      <ExpandableRow
        label={APPLE_HEALTH_DETAILS}
        expanded={details}
        onPress={() => setDetails((value) => !value)}
        hint={details ? 'Hide' : 'Show'}
      />
      {details ? (
        <View style={{ gap: 8 }}>
          {refreshDetail ? <T variant="muted">{refreshDetail}</T> : null}
          {state.kind === 'checking' || state.kind === 'prompt' || state.kind === 'connected' ? <T>{APPLE_HEALTH_INTRO}</T> : null}
          {state.kind === 'connected' ? (
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Manage in Health app"
              onPress={onManage}
              style={link}
            >
              <T style={{ textDecorationLine: 'underline' }}>Manage in Health app</T>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}
