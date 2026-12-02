create schema if not exists system_demo;
revoke all on schema system_demo from public, anon, authenticated;

create table system_demo.gateway_credential (
  singleton boolean primary key default true check (singleton),
  digest text not null check (digest ~ '^[a-f0-9]{64}$')
);

create table system_demo.session (
  token_digest text primary key,
  session_id uuid not null unique default gen_random_uuid(),
  client_key text not null,
  created_at timestamptz not null,
  expires_at timestamptz not null,
  revision bigint not null default 0,
  state jsonb not null check (jsonb_typeof(state) = 'object' and octet_length(state::text) <= 155000)
);
create index system_demo_session_expiry on system_demo.session (expires_at);
create index system_demo_session_client on system_demo.session (client_key, created_at);
alter table system_demo.session enable row level security;
alter table system_demo.gateway_credential enable row level security;
revoke all on all tables in schema system_demo from public, anon, authenticated;

-- The gateway uses a dedicated random credential, scoped to this function.
-- Its digest is provisioned separately from the source and migration.
create function system_demo.session_rpc(
  p_gateway text, p_token text, p_action text,
  p_client text default null, p_state jsonb default null, p_revision bigint default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  found_session system_demo.session;
  hashed_token text;
  current_time_utc timestamptz;
begin
  if coalesce(p_gateway, '') !~ '^[a-f0-9]{64}$'
     or coalesce(p_token, '') !~ '^[a-f0-9]{64}$'
     or not exists (
       select 1 from system_demo.gateway_credential
       where digest = encode(sha256(convert_to(p_gateway, 'UTF8')), 'hex')
     ) then
    return jsonb_build_object('status', 'forbidden');
  end if;

  hashed_token := encode(sha256(convert_to(p_token, 'UTF8')), 'hex');
  if p_action = 'start' then
    if coalesce(p_client, '') !~ '^[a-f0-9]{64}$' or p_state is null then
      return jsonb_build_object('status', 'invalid');
    end if;
    perform pg_advisory_xact_lock(hashtextextended('system_demo:' || p_client, 0));
    current_time_utc := clock_timestamp();
    if (select count(*) from system_demo.session where client_key = p_client
        and created_at > current_time_utc - interval '1 minute') >= 10 then
      return jsonb_build_object('status', 'limited');
    end if;
    insert into system_demo.session (token_digest, client_key, created_at, expires_at, state)
      values (hashed_token, p_client, current_time_utc, current_time_utc + interval '15 minutes', p_state)
      returning * into found_session;
  elsif p_action in ('read', 'write', 'exit') then
    if p_action = 'read' then
      select * into found_session from system_demo.session where token_digest = hashed_token;
    else
      select * into found_session from system_demo.session where token_digest = hashed_token for update;
    end if;
    current_time_utc := clock_timestamp();
    if found_session.session_id is null or found_session.expires_at <= current_time_utc then
      return jsonb_build_object('status', 'expired');
    end if;
    if p_action = 'exit' then
      update system_demo.session
        set expires_at = current_time_utc, state = '{}'::jsonb where token_digest = hashed_token;
      return jsonb_build_object('status', 'closed');
    end if;
    if p_action = 'write' then
      if found_session.revision is distinct from p_revision then
        return jsonb_build_object('status', 'conflict');
      end if;
      update system_demo.session set state = p_state, revision = revision + 1
        where token_digest = hashed_token returning * into found_session;
    end if;
  else
    return jsonb_build_object('status', 'invalid');
  end if;

  return jsonb_build_object(
    'status', 'active',
    'session_id', found_session.session_id,
    'state', found_session.state,
    'revision', found_session.revision,
    'expires_at', floor(extract(epoch from found_session.expires_at) * 1000)::bigint,
    'server_now', floor(extract(epoch from clock_timestamp()) * 1000)::bigint
  );
end;
$$;
revoke execute on function system_demo.session_rpc(text, text, text, text, jsonb, bigint)
  from public, anon, authenticated;
grant usage on schema system_demo to anon;
grant execute on function system_demo.session_rpc(text, text, text, text, jsonb, bigint) to anon;

create function public.system_demo_session(
  p_gateway text, p_token text, p_action text,
  p_client text default null, p_state jsonb default null, p_revision bigint default null
)
returns jsonb
language sql security invoker set search_path = ''
as $$
  select system_demo.session_rpc(p_gateway, p_token, p_action, p_client, p_state, p_revision);
$$;
revoke execute on function public.system_demo_session(text, text, text, text, jsonb, bigint)
  from public, anon, authenticated;
grant execute on function public.system_demo_session(text, text, text, text, jsonb, bigint) to anon;

create extension if not exists pg_cron;
select cron.schedule(
  'system-demo-expired-sessions', '*/5 * * * *',
  $cleanup$delete from system_demo.session where expires_at <= clock_timestamp();$cleanup$
);
