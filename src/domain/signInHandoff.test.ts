import { readFileSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { signInHandoffHolding, signInPendingAfterAttempt, signInRefreshWait } from '@/domain/signInHandoff';

describe('sign-in handoff', () => {
  it('keeps the opening view until the signed-in person has left sign-in', () => {
    expect(signInHandoffHolding('/sign-in', false)).toBe(false);
    expect(signInHandoffHolding('/sign-in', true)).toBe(true);
    expect(signInHandoffHolding('/home', true)).toBe(false);
    expect(signInHandoffHolding('/onboarding', true)).toBe(false);
    expect(signInHandoffHolding('/paywall', true)).toBe(false);
  });

  it('clears the spinner only after a failed attempt', () => {
    expect(signInPendingAfterAttempt(true)).toBe('clear');
    expect(signInPendingAfterAttempt(false)).toBe('keep');
  });

  it('waits for a newer refresh to publish the session', () => {
    expect(signInRefreshWait({ authUserId: null, publishedUserId: null, awaitedIsLatest: false })).toBe('done');
    expect(signInRefreshWait({ authUserId: 'user', publishedUserId: 'user', awaitedIsLatest: false })).toBe('done');
    expect(signInRefreshWait({ authUserId: 'user', publishedUserId: null, awaitedIsLatest: false })).toBe('wait');
    expect(signInRefreshWait({ authUserId: 'user', publishedUserId: null, awaitedIsLatest: true })).toBe('done');
    expect(signInRefreshWait({ authUserId: 'user', publishedUserId: 'other', awaitedIsLatest: false })).toBe('wait');
  });

  it('does not reset the sign-in button when auth succeeds, and holds the shell', () => {
    const signIn = readFileSync('src/app/sign-in.tsx', 'utf8');
    const submit = signIn.slice(signIn.indexOf('async function submit'), signIn.indexOf('async function sendReset'));
    expect(submit).toContain('signInPendingAfterAttempt');
    expect(submit).not.toContain('finally');
    expect(submit).toContain("signInPendingAfterAttempt(true) === 'clear'");
    expect(submit).not.toContain("signInPendingAfterAttempt(false) === 'clear'");
    expect(signIn).toContain('if (pending) return <OpeningDay');
    const apple = signIn.slice(signIn.indexOf('Sign in with Apple'), signIn.indexOf('Create an account'));
    expect(apple).toContain('setPending(true)');
    expect(apple).toContain('setPending(false)');
    expect(apple).not.toContain('finally');

    const layout = readFileSync('src/app/_layout.tsx', 'utf8');
    expect(layout).toContain('signInHandoffHolding(pathname, Boolean(snap.session))');
    expect(layout).toContain('if (!snap.ready || waitingForSubscription)');
    expect(layout).toContain('<OpeningDay background={theme.colors.bg} />');
    const shell = layout.slice(layout.indexOf('const accountGate'), layout.indexOf('function AccountLinkNotice'));
    expect(shell).toContain('handoff ?');
    expect(shell).toContain('<OpeningDay background={theme.colors.bg} />');

    const repo = readFileSync('src/data/supabase-repository.ts', 'utf8');
    const finish = repo.slice(repo.indexOf('private async finishSignIn'), repo.indexOf('private emitSignedIn'));
    expect(finish).toContain('waitForPublishedSignIn');
    expect(finish).toContain('signInRefreshWait');
    expect(finish).toContain('this.refreshTail');
    expect(finish).toContain('emitSignedIn');
    const refresh = repo.slice(repo.indexOf('private async refresh'), repo.indexOf('private async resignOwnerPhotosNow'));
    expect(refresh).toContain('this.refreshTail = run');
    expect(refresh).toContain('loadRefresh');
  });
});
