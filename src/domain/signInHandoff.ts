/**
 * Sign-in publishes a session, then the shell still has to load the profile,
 * subscription, and onboarding gate before it can show Today. The opening
 * view stays up for that whole handoff so the sign-in form does not sit still.
 */
export function signInHandoffHolding(pathname: string, hasSession: boolean): boolean {
  return hasSession && pathname === '/sign-in';
}

/**
 * The button spinner stops only when sign-in failed. A successful auth call
 * keeps it until the next screen replaces this one.
 */
export function signInPendingAfterAttempt(failed: boolean): 'clear' | 'keep' {
  return failed ? 'clear' : 'keep';
}

/**
 * The refresh sign-in awaited can return early: the auth listener starts a
 * newer reload that takes the epoch, and that newer one is what publishes
 * the session. `done` means stop waiting.
 */
export function signInRefreshWait(input: {
  authUserId: string | null;
  publishedUserId: string | null;
  awaitedIsLatest: boolean;
}): 'done' | 'wait' {
  if (!input.authUserId) return 'done';
  if (input.publishedUserId === input.authUserId) return 'done';
  if (input.awaitedIsLatest) return 'done';
  return 'wait';
}
