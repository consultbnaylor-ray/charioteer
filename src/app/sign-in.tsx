import { Link, useLocalSearchParams } from 'expo-router';
import * as Linking from 'expo-linking';
import { useEffect, useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';

import { APP_FULL_NAME } from '@/domain/appName';
import { appleSignInEnabled } from '@/config/publicEnv';
import { useRepository, useSnapshot } from '@/data';
import { crisisHelplines } from '@/data/catalogue';
import { DEMO_PASSWORD } from '@/data/demo-seed';
import { RESET_SENT_MESSAGE, asUserFacing, signInNetworkHint } from '@/domain/errors';
import { signInPendingAfterAttempt } from '@/domain/signInHandoff';
import { OpeningDay } from '@/ui/OpeningDay';
import { Button, Card, ErrorNote, Field, Mark, Screen, T, Wordmark } from '@/ui/ui';
import { useAppTheme } from '@/ui/theme';

function firstParam(value: string | string[] | undefined): string {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

function WhyIronFire() {
  const theme = useAppTheme();
  const size = theme.scale;
  return (
    <View style={{ gap: 4 }}>
      <T
        accessibilityRole="header"
        style={{
          fontFamily: theme.font.bodyStrong,
          fontSize: 17 * size,
          lineHeight: 22 * size,
          color: theme.colors.ink,
        }}
      >
        Why IronFire?
      </T>
      <T variant="muted" style={{ fontSize: 15 * size, lineHeight: 21 * size }}>
        Iron is shaped by fire. The name stands for forging inner strength and discipline in the same way: through daily effort, when it would be easier to give in.
      </T>
    </View>
  );
}

export default function SignIn() {
  const repo = useRepository();
  const snap = useSnapshot();
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ email?: string | string[] }>();
  const [email, setEmail] = useState(() => firstParam(params.email));
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const helplines = crisisHelplines(snap.resources);
  const networkHint = signInNetworkHint(error);

  useEffect(() => {
    const next = firstParam(params.email);
    if (next) setEmail(next);
  }, [params.email]);

  async function submit(nextEmail: string, nextPassword: string) {
    setPending(true);
    setError(null);
    Keyboard.dismiss();
    try {
      await repo.signIn(nextEmail, nextPassword);
      // Auth success is not the next screen. Leave the spinner up until
      // sign-in is replaced, or until the shell's opening view takes over.
    } catch (err) {
      setError(asUserFacing(err, 'sign-in').message);
      if (signInPendingAfterAttempt(true) === 'clear') setPending(false);
    }
  }

  async function sendReset() {
    setError(null);
    setNotice(null);
    setResetPending(true);
    try {
      await repo.requestPasswordReset(email);
      setNotice(RESET_SENT_MESSAGE);
    } catch (err) {
      setError(asUserFacing(err, 'reset').message);
    } finally {
      setResetPending(false);
    }
  }

  if (pending) return <OpeningDay background={theme.colors.bg} />;

  return (
    <Screen title="Embrace the flames." intro={<WhyIronFire />}>
      {/* Logo, wordmark and full name stacked on one centre line. */}
      <View style={{ alignItems: 'center', gap: 10 }}>
        <Mark size={168} />
        <View style={{ alignItems: 'center', gap: 4 }}>
          <Wordmark size={28} />
          <T variant="muted" style={{ textAlign: 'center' }}>{APP_FULL_NAME}</T>
        </View>
      </View>
      <Card>
        <T variant="body">For those stepping away from alcohol, or anyone simply wanting to boost their fitness and overall health.</T>
      </Card>
      <Pressable accessibilityRole="link" onPress={() => setHelpOpen((open) => !open)}>
        <T variant="body" style={{ color: theme.colors.danger, textDecorationLine: 'underline' }}>Need help now?</T>
      </Pressable>
      {helpOpen ? (
        <Card style={{ borderColor: theme.colors.danger, borderLeftWidth: 3 }}>
          <T>You do not need an account. These lines are free.</T>
          {helplines.map((item) => (
            <View key={item.id}>
              <T variant="label">{item.title}</T>
              <T>{item.detail}</T>
              {item.phone ? (
                <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`tel:${item.phone?.replace(/\s/g, '')}`)}>
                  <T style={{ color: theme.colors.danger, fontFamily: theme.font.bodyStrong }}>{item.phone}</T>
                </Pressable>
              ) : null}
            </View>
          ))}
        </Card>
      ) : null}
      {snap.mode === 'demo' ? (
        <>
          <Button
            label="Explore the sample account"
            pending={pending}
            onPress={() => submit('alex.hart@example.com', DEMO_PASSWORD)}
          />
          <T variant="muted">Alex Hart, 47 days in, Bristol. Password for the other sample people is the same: {DEMO_PASSWORD}</T>
        </>
      ) : null}
      <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" placeholder="you@example.com" />
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry textContentType="password" placeholder="Your password" />
      <Pressable accessibilityRole="button" accessibilityLabel="Forgot password?" onPress={() => void sendReset()} disabled={pending || resetPending}>
        <T variant="body" style={{ textDecorationLine: 'underline' }}>Forgot password?</T>
      </Pressable>
      <ErrorNote>{error}</ErrorNote>
      {networkHint ? <T variant="muted">{networkHint}</T> : null}
      {notice ? <T variant="muted">{notice}</T> : null}
      <Button label="Sign in" pending={pending} onPress={() => submit(email, password)} />
      {appleSignInEnabled() ? (
        <Button label="Sign in with Apple" tone="quiet" onPress={() => {
          setPending(true);
          setError(null);
          setNotice(null);
          Keyboard.dismiss();
          void repo.signInWithApple().catch((err: unknown) => {
            setError(asUserFacing(err, 'sign-in').message);
            setPending(false);
          });
        }} />
      ) : null}
      <Link href="/sign-up">
        <T variant="body" style={{ textDecorationLine: 'underline' }}>Create an account</T>
      </Link>
    </Screen>
  );
}
