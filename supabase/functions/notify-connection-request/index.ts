import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.117.3';
import { json, preflight } from '../_shared/http.ts';
import { connectionRequestAlert } from '../_shared/buddyPush.ts';
import { pushSenderName } from '../_shared/messagePush.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

type Row = Record<string, unknown>;

Deno.serve(async (req) => {
  const early = preflight(req);
  if (early) return early;
  if (req.method !== 'POST') return json({ ok: false, code: 'method' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !service) return json({ ok: false, code: 'config' }, 500);

  const admin = createClient(url, service, { auth: { persistSession: false } });
  const provided = req.headers.get('x-connection-request-secret') ?? '';
  const match = await admin.rpc('connection_request_secret_matches', { provided });
  if (match.error || match.data !== true) return json({ ok: false, code: 'unauthorised' }, 401);

  const payload = await req.json().catch(() => null) as {
    type?: string;
    connectionId?: unknown;
    record?: { id?: unknown; status?: unknown };
  } | null;
  if (payload?.type && payload.type !== 'INSERT') return json({ ok: true, skipped: 'type' });

  const connectionId = typeof payload?.connectionId === 'string'
    ? payload.connectionId
    : typeof payload?.record?.id === 'string'
      ? payload.record.id
      : '';
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(connectionId)) {
    return json({ ok: false, code: 'connection' }, 400);
  }

  const connection = await admin
    .from('connections')
    .select('id, requester_id, addressee_id, status')
    .eq('id', connectionId)
    .maybeSingle();
  if (connection.error || !connection.data) return json({ ok: false, code: 'connection' }, 404);
  const link = connection.data as Row;
  const requesterId = String(link.requester_id);
  const addresseeId = String(link.addressee_id);

  const people = await admin
    .from('profiles')
    .select('id, display_name, age_confirmed_18, message_notifications, notify_sender_name')
    .in('id', [requesterId, addresseeId]);
  if (people.error || !people.data) return json({ ok: false, code: 'profile' }, 500);
  const requester = (people.data as Row[]).find((person) => String(person.id) === requesterId);
  const addressee = (people.data as Row[]).find((person) => String(person.id) === addresseeId);
  if (!requester || !addressee) return json({ ok: false, code: 'profile' }, 404);

  const blocks = await admin
    .from('blocks')
    .select('blocker_id, blocked_id')
    .or(`blocker_id.eq.${addresseeId},blocked_id.eq.${addresseeId}`);
  if (blocks.error) return json({ ok: false, code: 'blocks' }, 500);
  const blocked = (blocks.data as Row[] | null ?? []).some((row) => {
    const blockerId = String(row.blocker_id);
    const blockedId = String(row.blocked_id);
    return (blockerId === requesterId && blockedId === addresseeId)
      || (blockerId === addresseeId && blockedId === requesterId);
  });

  const decision = connectionRequestAlert({
    requesterId,
    addresseeId,
    connectionId,
    pending: link.status === 'pending',
    blocked,
    requesterAdult: Boolean(requester.age_confirmed_18),
    addresseeAdult: Boolean(addressee.age_confirmed_18),
    notificationsOn: addressee.message_notifications !== false,
    showSenderName: Boolean(addressee.notify_sender_name),
    senderName: pushSenderName(typeof requester.display_name === 'string' ? requester.display_name : ''),
  });
  if (!decision.ok) return json({ ok: true, skipped: decision.reason });

  const tokens = await admin.from('device_tokens').select('expo_push_token').eq('user_id', addresseeId);
  if (tokens.error) return json({ ok: false, code: 'tokens' }, 500);
  const targets = (tokens.data as Row[] | null ?? []).map((token) => String(token.expo_push_token)).filter(Boolean);
  if (!targets.length) return json({ ok: true, skipped: 'tokens' });

  const claimed = await admin.from('connection_request_push_log').insert({ connection_id: connectionId }).select('connection_id');
  if (claimed.error) {
    if (/duplicate|23505/i.test(claimed.error.message)) return json({ ok: true, skipped: 'sent' });
    return json({ ok: false, code: 'log' }, 500);
  }

  const sent = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(targets.map((to) => ({
      to,
      title: decision.title,
      body: decision.body,
      data: decision.data,
      sound: 'default',
    }))),
  });
  const result = await sent.json().catch(() => null) as { data?: { status?: string; message?: string; details?: { error?: string } }[] } | null;
  if (!sent.ok || !result?.data) {
    await admin.from('connection_request_push_log').delete().eq('connection_id', connectionId);
    return json({ ok: false, code: 'push' }, 502);
  }

  const dropped = targets.filter((_, index) => result.data?.[index]?.details?.error === 'DeviceNotRegistered');
  if (dropped.length) await admin.from('device_tokens').delete().eq('user_id', addresseeId).in('expo_push_token', dropped);
  const delivered = result.data.some((ticket) => ticket.status === 'ok');
  await admin.from('connection_request_push_log').update({
    tickets: result.data.map((ticket) => ({
      id: (ticket as { id?: string }).id ?? null,
      status: ticket.status ?? null,
      error: ticket.details?.error ?? null,
    })),
  }).eq('connection_id', connectionId);
  if (!delivered) {
    await admin.from('connection_request_push_log').delete().eq('connection_id', connectionId);
    return json({ ok: false, code: 'push' }, 502);
  }
  return json({ ok: true });
});
