import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import {
  GENERIC_BUDDY_ALERT,
  connectionRequestAlert,
  type ConnectionRequestPushInput,
} from '../../supabase/functions/_shared/buddyPush';

const CONNECTION = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';

function input(overrides: Partial<ConnectionRequestPushInput> = {}): ConnectionRequestPushInput {
  return {
    requesterId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    addresseeId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    connectionId: CONNECTION,
    pending: true,
    blocked: false,
    requesterAdult: true,
    addresseeAdult: true,
    notificationsOn: true,
    showSenderName: false,
    senderName: 'Alex Hart',
    ...overrides,
  };
}

describe('community connection request push', () => {
  it('uses the generic line unless the recipient opts in to the sender name', () => {
    const alert = connectionRequestAlert(input());
    expect(alert).toEqual({
      ok: true,
      title: 'IronFire',
      body: GENERIC_BUDDY_ALERT,
      data: { kind: 'connectionRequest' },
    });
    expect(alert.ok && alert.body).toBe('New buddy request on IronFire');
    expect(JSON.stringify(alert)).not.toContain(CONNECTION);
    expect(JSON.stringify(alert)).not.toContain('Alex');
    const named = connectionRequestAlert(input({
      showSenderName: true,
      senderName: 'Alex\nMeet at the side door',
    }));
    expect(named.ok && named.body).toBe('Buddy request from Alex Meet at the side door');
    const blank = connectionRequestAlert(input({ showSenderName: true, senderName: '   ' }));
    expect(blank.ok && blank.body).toBe(GENERIC_BUDDY_ALERT);
  });

  it('skips a self request, an accept, a block, under-18, and the notifications switch', () => {
    expect(connectionRequestAlert(input({
      requesterId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
      addresseeId: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
    }))).toEqual({ ok: false, reason: 'self' });
    expect(connectionRequestAlert(input({ pending: false }))).toEqual({ ok: false, reason: 'closed' });
    expect(connectionRequestAlert(input({ blocked: true }))).toEqual({ ok: false, reason: 'blocked' });
    expect(connectionRequestAlert(input({ requesterAdult: false }))).toEqual({ ok: false, reason: 'age' });
    expect(connectionRequestAlert(input({ addresseeAdult: false }))).toEqual({ ok: false, reason: 'age' });
    expect(connectionRequestAlert(input({ notificationsOn: false }))).toEqual({ ok: false, reason: 'notifications' });
  });

  it('sends from a database trigger, not the app, and does not open a chat', () => {
    const fn = readFileSync('supabase/functions/notify-connection-request/index.ts', 'utf8');
    expect(fn).toContain("rpc('connection_request_secret_matches'");
    expect(fn).toContain("from('device_tokens')");
    expect(fn).toContain('exp.host/--/api/v2/push/send');
    expect(fn).toContain('showSenderName: Boolean(addressee.notify_sender_name)');
    expect(fn).not.toContain('showSenderName: true');
    expect(fn).not.toContain('data: { connectionId');
    expect(fn).toContain('connectionRequestAlert');
    const sql = readFileSync('supabase/migrations/20261202202450_connection_request_push.sql', 'utf8');
    expect(sql).toContain('create table public.connection_request_push_log');
    expect(sql).toContain('after insert on public.connections');
    expect(sql).toContain("new.status = 'pending'");
    expect(sql).toContain('x-connection-request-secret');
    expect(sql).toContain('connection_request_webhook_secret');
    expect(sql).not.toContain('sb_secret_');
    expect(sql).not.toContain('eyJ');
    const repo = readFileSync('src/data/supabase-repository.ts', 'utf8');
    const request = repo.slice(repo.indexOf('async requestConnection'), repo.indexOf('async respondConnection'));
    expect(request).toContain("from('connections').insert");
    expect(request).not.toContain('notify-connection-request');
    const invite = readFileSync('supabase/functions/notify-buddy-invite/index.ts', 'utf8');
    expect(invite).toContain("skipped: 'messages-only'");
    const config = readFileSync('supabase/config.toml', 'utf8');
    expect(config).toContain('[functions.notify-connection-request]\nverify_jwt = false');
  });
});
