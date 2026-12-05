-- Community connection-request pushes.
-- After a pending connections insert, a trigger posts to notify-connection-request.
-- The shared secret lives in Vault as connection_request_webhook_secret. Create it
-- outside this file. This migration does not contain a secret or API key.
-- Optional Vault name project_url overrides the default project URL.

create table public.connection_request_push_log (
  connection_id uuid primary key references public.connections (id) on delete cascade,
  sent_at timestamptz not null default now(),
  tickets jsonb
);

revoke all on table public.connection_request_push_log from public, anon, authenticated;
grant all on table public.connection_request_push_log to service_role;

alter table public.connection_request_push_log enable row level security;

comment on table public.connection_request_push_log is
  'One row per community connection request that notify-connection-request tried to send. Service role only. Ticket id, status, and error code only. No token and no name.';

comment on column public.connection_request_push_log.tickets is
  'Expo ticket id, status, and error code only. No token.';

create or replace function public.connection_request_secret_matches(provided text)
returns boolean
language sql
security definer
set search_path = ''
stable
as $$
  select coalesce((
    select provided is not null
      and char_length(provided) > 0
      and decrypted_secret = provided
    from vault.decrypted_secrets
    where name = 'connection_request_webhook_secret'
  ), false);
$$;

revoke all on function public.connection_request_secret_matches(text) from public, anon, authenticated;
grant execute on function public.connection_request_secret_matches(text) to service_role;

comment on function public.connection_request_secret_matches(text) is
  'Service role only. True when the given value matches the Vault webhook secret. Used by notify-connection-request.';

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.notify_connection_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  secret text;
  base_url text;
begin
  if tg_op <> 'INSERT' or new.status is distinct from 'pending' or new.requester_id is not distinct from new.addressee_id then
    return new;
  end if;
  select decrypted_secret into secret
  from vault.decrypted_secrets
  where name = 'connection_request_webhook_secret';
  if secret is null or secret = '' then
    raise warning 'notify_connection_request: vault secret missing';
    return new;
  end if;
  select coalesce(
    (select decrypted_secret from vault.decrypted_secrets where name = 'project_url'),
    'https://jvmmuhljklkahebxdsah.supabase.co'
  ) into base_url;
  perform net.http_post(
    url := rtrim(base_url, '/') || '/functions/v1/notify-connection-request',
    body := jsonb_build_object(
      'type', tg_op,
      'table', tg_table_name,
      'schema', tg_table_schema,
      'record', to_jsonb(new),
      'old_record', null
    ),
    params := '{}'::jsonb,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-connection-request-secret', secret
    ),
    timeout_milliseconds := 5000
  );
  return new;
end;
$$;

revoke all on function private.notify_connection_request() from public, anon, authenticated;

create trigger notify_connection_request
  after insert on public.connections
  for each row
  when (new.status = 'pending' and new.requester_id is distinct from new.addressee_id)
  execute function private.notify_connection_request();
