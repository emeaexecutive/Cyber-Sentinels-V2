-- REVIEW BUNDLE. Apply only to isolated Staging after role/surface review.
-- No passwords, Production grants, Auth-admin grant or synthetic decision algorithm.
begin;
set local createrole_self_grant = '';
create role qualification31_owner nologin noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
create role qualification31_login login noinherit nosuperuser nobypassrls nocreatedb nocreaterole noreplication;
-- Managed PostgreSQL administrators are CREATEROLE, not superusers. These
-- temporary rights permit ownership transfer, and are removed below.
grant qualification31_owner to current_user with inherit false, set true;
alter role qualification31_login set search_path='';
alter role qualification31_login set statement_timeout='5s';
create schema qualification31;
revoke all on schema qualification31 from public;
grant usage on schema qualification31 to qualification31_owner,qualification31_login;
grant create on schema qualification31 to qualification31_owner;
grant usage on schema public to qualification31_owner;
create table qualification31.bindings(login_role name primary key,tenant_id uuid not null unique,owner_id uuid not null,run_id text not null unique check(run_id like 'qualification:%'),expires_at timestamptz not null);
create table qualification31.relations(relation_name name primary key,scope_column name,scope_kind text not null check(scope_kind in ('tenant','owner','global')),writable boolean not null default false);
create table qualification31.rpcs(function_name name primary key,expected_signature text,expected_definition_sha256 text check(expected_definition_sha256 ~ '^[a-f0-9]{64}$'),expected_owner name,enabled boolean not null default false,check(not enabled or (expected_signature is not null and expected_definition_sha256 is not null and expected_owner is not null)));
create table qualification31.function_dependencies(signature text primary key,definition_sha256 text not null check(definition_sha256 ~ '^[a-f0-9]{64}$'),owner_name name not null);
create table qualification31.relation_dependencies(relation_name name primary key,expected_state jsonb not null);
revoke all on all tables in schema qualification31 from public;
grant select on all tables in schema qualification31 to qualification31_owner;
-- Dedicated synthetic tenant only. Readonly owner approval remains the real application gate.
insert into qualification31.relations values
 ('trust_workspaces','id','tenant',true),('workspace_members','workspace_id','tenant',true),('account_access_approvals','user_id','owner',false),('trust_domain_versions',null,'global',false),('consent_receipts','enterprise_id','tenant',false),
 ('api_keys','tenant_id','tenant',true),('public_api_agent_bindings','tenant_id','tenant',true),('public_api_workload_bindings','tenant_id','tenant',true),('public_api_audit_events','tenant_id','tenant',true),('public_api_webhook_events','tenant_id','tenant',true),('public_api_outcome_submissions','tenant_id','tenant',true),
 ('operational_entities','enterprise_id','tenant',true),('operational_entity_native_credentials','enterprise_id','tenant',true),('operational_entity_owner_bindings','enterprise_id','tenant',true),('operational_entity_manifests','enterprise_id','tenant',false),('operational_entity_native_challenges','enterprise_id','tenant',true),('operational_entity_native_verifications','enterprise_id','tenant',false),('operational_entity_native_verification_attempts','enterprise_id','tenant',true),('operational_entity_native_replay_events','enterprise_id','tenant',true),('native_entity_identity_evidence','enterprise_id','tenant',true),
 ('operational_entity_external_identities','enterprise_id','tenant',false),('operational_entity_authority_delegations','enterprise_id','tenant',false),('operational_entity_delegation_acceptances','enterprise_id','tenant',false),
 ('evidence_objects','enterprise_id','tenant',true),('evidence_graph_nodes','enterprise_id','tenant',true),('evidence_graph_edges','enterprise_id','tenant',true),('trust_memory_index','enterprise_id','tenant',true),('trust_architecture_audit_log','enterprise_id','tenant',true),
 ('trust_contracts','enterprise_id','tenant',false),('trust_policy_versions','enterprise_id','tenant',false),('trust_event_chain_heads','enterprise_id','tenant',false),('trust_subjects','enterprise_id','tenant',false),('subject_trust_state','enterprise_id','tenant',false),('enterprise_trust_objects','enterprise_id','tenant',false),
 ('canonical_trust_transactions','enterprise_id','tenant',false),('canonical_trust_transaction_events','enterprise_id','tenant',false),('trust_manual_reviews','tenant_id','tenant',false),('trust_manual_review_history','tenant_id','tenant',false),
 ('incident_regulatory_assessments','enterprise_id','tenant',false),('incident_evidence_links','enterprise_id','tenant',false),('incident_chronology_events','enterprise_id','tenant',false),
 ('identity_signal_evidence','enterprise_id','tenant',false),('provider_execution_records','tenant_id','tenant',false),('hopae_verifications','workspace_id','tenant',false),('normalized_identity_evidence','tenant_id','tenant',false),
 ('external_action_requests','enterprise_id','tenant',false),('external_action_acknowledgements','enterprise_id','tenant',false),('external_action_outcomes','enterprise_id','tenant',false),('native_enforcement_requests','enterprise_id','tenant',false),('native_enforcement_acknowledgements','enterprise_id','tenant',false),('native_execution_claims','enterprise_id','tenant',false),('native_runtime_execution_observations','enterprise_id','tenant',false),('native_destination_observations','enterprise_id','tenant',false),('native_enforcement_outcomes','enterprise_id','tenant',false),('native_execution_contradictions','enterprise_id','tenant',false);
-- Only actual public API/onboarding dependency functions. Their source algorithms run unchanged.
insert into qualification31.rpcs(function_name) values
 ('persist_consent_change_v1'),('public_api_readiness_v1'),('consume_public_api_rate_limit_v1'),('rotate_public_api_key_v1'),
 ('register_native_agent_operational_entity_v1'),('register_native_entity_manifest_v1'),('consume_native_entity_challenge_v1'),
 ('create_trust_policy_version_v1'),('persist_trust_contract_v1'),('persist_public_api_authority_v1'),('revoke_public_api_authority_v1'),('create_public_api_review_v1'),('resolve_public_api_review_v1'),
 ('persist_canonical_trust_transaction_decision_v1'),('extend_canonical_trust_transaction_graph_v1'),('append_canonical_trust_transaction_replay_v1'),('emit_canonical_trust_transaction_memory_v1'),('request_canonical_external_execution_v1'),('persist_operational_incident_v2');

create function qualification31.bound() returns qualification31.bindings language sql stable security definer set search_path='' as $$
 select b from qualification31.bindings b where b.login_role=session_user and b.expires_at>clock_timestamp()
$$;
revoke all on function qualification31.bound() from public;
alter function qualification31.bound() owner to qualification31_owner;

-- RLS enforces the immutable database-side binding in addition to wrapper predicates.
do $$ declare r record; predicate text; kind "char"; begin
 for r in select * from qualification31.relations loop
  select c.relkind into strict kind from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=r.relation_name;
  if kind='v' and r.relation_name='enterprise_trust_objects' and exists(select 1 from pg_catalog.pg_class where oid='public.enterprise_trust_objects'::regclass and 'security_invoker=true'=any(reloptions)) then
   execute format('grant select on public.%I to qualification31_owner',r.relation_name);
   continue;
  end if;
  if kind not in ('r','p') then raise exception 'SCOPED_RELATION_REQUIRES_BASE_TABLE: %',r.relation_name; end if;
  if r.scope_kind='global' then
   execute format('grant select on public.%I to qualification31_owner',r.relation_name);
   -- Existing global manifest entries are read-only; visibility still expires with the binding.
   execute format('create policy qualification31_allow on public.%I for select to qualification31_owner using ((qualification31.bound()).tenant_id is not null)',r.relation_name);
   execute format('create policy qualification31_bound on public.%I as restrictive for select to qualification31_owner using ((qualification31.bound()).tenant_id is not null)',r.relation_name);
  else
   if not exists(select 1 from information_schema.columns where table_schema='public' and table_name=r.relation_name and column_name=r.scope_column) then raise exception 'SCOPED_COLUMN_MISSING: %',r.relation_name; end if;
   predicate:=format('%I=(qualification31.bound()).%I',r.scope_column,case when r.scope_kind='owner' then 'owner_id' else 'tenant_id' end);
   if r.relation_name='consent_receipts' then predicate:='('||predicate||') AND user_id=(qualification31.bound()).owner_id'; end if;
   execute format('alter table public.%I enable row level security',r.relation_name);
   execute format('alter table public.%I force row level security',r.relation_name);
   execute format('create policy qualification31_allow on public.%I to qualification31_owner using (%s) with check (%s)',r.relation_name,predicate,predicate);
   execute format('create policy qualification31_bound on public.%I as restrictive to qualification31_owner using (%s) with check (%s)',r.relation_name,predicate,predicate);
   execute format('grant select on public.%I to qualification31_owner',r.relation_name);
   if r.relation_name='native_entity_identity_evidence' then
    -- Verified evidence is created only by the pinned proof-consumption RPC.
    -- The ordinary server path can only revoke existing evidence.
    grant update(revoked_at,revocation_reason) on public.native_entity_identity_evidence to qualification31_owner;
   elsif r.writable then execute format('grant insert,update on public.%I to qualification31_owner',r.relation_name); end if;
  end if;
 end loop;
end $$;

-- The column grant permits row-level SHARE locking only. The dispatch surface
-- never allows INSERT/UPDATE of approvals, and the login receives no table grant.
grant update(user_id) on public.account_access_approvals to qualification31_owner;

create function qualification31.assert_row_scope(b qualification31.bindings,n name,v jsonb) returns void language plpgsql security definer set search_path='' as $$
declare entity text:=v->>'operational_entity_id'; link text; key_name text;
begin
 if entity is not null and not exists(select 1 from public.operational_entities e where e.enterprise_id=b.tenant_id and e.entity_id=entity and e.accountable_owner_id=b.owner_id::text) then raise exception 'SCOPED_ROW_ENTITY_LINK_DENIED' using errcode='42501'; end if;
 if n='operational_entities' and v ? 'accountable_owner_id' and v->>'accountable_owner_id' is distinct from b.owner_id::text then raise exception 'SCOPED_ROW_OWNER_DENIED' using errcode='42501'; end if;
 if n='api_keys' then
  if v ? 'owner_user_id' and v->>'owner_user_id' is distinct from b.owner_id::text or v ? 'user_id' and v->>'user_id' is distinct from b.owner_id::text then raise exception 'SCOPED_ROW_KEY_OWNER_DENIED' using errcode='42501'; end if;
  if v->>'rotated_from_id' is not null and not exists(select 1 from public.api_keys k where k.tenant_id=b.tenant_id and k.id::text=v->>'rotated_from_id' and k.client_id::text=v->>'client_id' and k.created_by=b.owner_id) then raise exception 'SCOPED_ROW_KEY_ROTATION_DENIED' using errcode='42501'; end if;
 end if;
 if n in ('public_api_agent_bindings','public_api_workload_bindings') and (entity is null or v->>'client_id' is null or not exists(select 1 from public.api_keys k where k.tenant_id=b.tenant_id and k.client_id::text=v->>'client_id' and k.created_by=b.owner_id and k.status='active' and k.revoked_at is null)) then raise exception 'SCOPED_ROW_CLIENT_LINK_DENIED' using errcode='42501'; end if;
 if n='public_api_workload_bindings' and v->>'created_by' is distinct from b.owner_id::text then raise exception 'SCOPED_ROW_WORKLOAD_OWNER_DENIED' using errcode='42501'; end if;
 if n='operational_entity_native_credentials' and v->>'rotated_from_credential_id' is not null and not exists(select 1 from public.operational_entity_native_credentials cr where cr.enterprise_id=b.tenant_id and cr.operational_entity_id=entity and cr.credential_id::text=v->>'rotated_from_credential_id') then raise exception 'SCOPED_ROW_ROTATION_LINK_DENIED' using errcode='42501'; end if;
 if n='operational_entity_native_challenges' then
  if v->>'manifest_digest' is null or v->>'signing_key_id' is null or not exists(
   select 1 from public.operational_entity_manifests m join public.operational_entity_native_credentials cr
    on cr.enterprise_id=m.enterprise_id and cr.operational_entity_id=m.operational_entity_id and cr.signing_key_id=m.signing_key_id
   where m.enterprise_id=b.tenant_id and m.operational_entity_id=entity and m.manifest_digest=v->>'manifest_digest'
    and m.signing_key_id=v->>'signing_key_id' and m.status='ACTIVE' and m.expires_at>clock_timestamp()
    and cr.state in ('ACTIVE','PENDING') and cr.revoked_at is null and cr.valid_from<=clock_timestamp()
    and (cr.expires_at is null or cr.expires_at>clock_timestamp())
  ) then raise exception 'SCOPED_ROW_CHALLENGE_LINK_DENIED' using errcode='42501'; end if;
 end if;
 if n='operational_entity_owner_bindings' then
  if v->>'accountable_owner_id' is distinct from b.owner_id::text
   or v->>'approved_by' is not null and v->>'approved_by' is distinct from b.owner_id::text and not exists(
    select 1 from public.api_keys k where k.tenant_id=b.tenant_id and k.created_by=b.owner_id
     and k.client_id::text=v->>'approved_by' and k.status='active' and k.revoked_at is null
     and (k.expires_at is null or k.expires_at>clock_timestamp()) and left(k.key_prefix,8)='cs_test_'
     and 'agents:write'=any(k.scopes)
   ) then raise exception 'SCOPED_ROW_OWNER_BINDING_DENIED' using errcode='42501'; end if;
  if not exists(select 1 from public.operational_entities e where e.enterprise_id=b.tenant_id and e.entity_id=entity
   and e.accountable_owner_id=b.owner_id::text and e.organization_reference=v->>'organization_id') then raise exception 'SCOPED_ROW_OWNER_ORGANIZATION_DENIED' using errcode='42501'; end if;
  if v->>'supersedes_owner_binding_id' is not null and not exists(select 1 from public.operational_entity_owner_bindings prior where prior.enterprise_id=b.tenant_id and prior.operational_entity_id=entity and prior.owner_binding_id::text=v->>'supersedes_owner_binding_id') then raise exception 'SCOPED_ROW_OWNER_HISTORY_DENIED' using errcode='42501'; end if;
 end if;
 if n in ('evidence_objects','trust_memory_index') and (v->>'subject_id' is null or not exists(select 1 from public.operational_entities e where e.enterprise_id=b.tenant_id and e.entity_id=v->>'subject_id' and e.accountable_owner_id=b.owner_id::text)) then raise exception 'SCOPED_ROW_SUBJECT_LINK_DENIED' using errcode='42501'; end if;
 if n='evidence_objects' then
  if v->>'envelope_id' is not null then raise exception 'SCOPED_ROW_ENVELOPE_UNSUPPORTED' using errcode='42501'; end if;
  if v->>'superseded_by_evidence_id' is not null and not exists(select 1 from public.evidence_objects e where e.enterprise_id=b.tenant_id and e.evidence_id::text=v->>'superseded_by_evidence_id') then raise exception 'SCOPED_ROW_EVIDENCE_LINK_DENIED' using errcode='42501'; end if;
 end if;
 if n='evidence_graph_edges' then
  foreach key_name in array array['from_node_id','to_node_id'] loop
   link:=v->>key_name;
   if link is null or not exists(select 1 from public.evidence_graph_nodes node where node.enterprise_id=b.tenant_id and node.node_id::text=link) then raise exception 'SCOPED_ROW_GRAPH_LINK_DENIED' using errcode='42501'; end if;
  end loop;
  if v->>'evidence_id' is not null and not exists(select 1 from public.evidence_objects e where e.enterprise_id=b.tenant_id and e.evidence_id::text=v->>'evidence_id') then raise exception 'SCOPED_ROW_GRAPH_EVIDENCE_DENIED' using errcode='42501'; end if;
 end if;
end $$;
revoke all on function qualification31.assert_row_scope(qualification31.bindings,name,jsonb) from public;
alter function qualification31.assert_row_scope(qualification31.bindings,name,jsonb) owner to qualification31_owner;

create function qualification31.predicate(filters jsonb) returns text language plpgsql immutable set search_path='' as $$
declare f jsonb; term jsonb; parts text[]:='{}'; alternatives text[]; expression text; column_name text;
begin
 if jsonb_typeof(filters)<>'array' or jsonb_array_length(filters)>32 then raise exception 'SCOPED_FILTER_DENIED'; end if;
 for f in select * from jsonb_array_elements(filters) loop
  if f->>'op'='consent_cursor' then
   if f-array['op','occurredAt','receiptId']<>'{}'::jsonb or coalesce(f->>'occurredAt','')!~'^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}[.][0-9]{3}Z$' or coalesce(f->>'receiptId','')!~'^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then raise exception 'SCOPED_CONSENT_CURSOR_DENIED'; end if;
   expression:=format('(occurred_at,receipt_id)<(%L::timestamptz,%L::uuid)',f->>'occurredAt',f->>'receiptId');
  elsif f->>'op'='or' then
   if jsonb_array_length(f->'terms')<>2 then raise exception 'SCOPED_OR_DENIED'; end if;
   alternatives:='{}';
   for term in select * from jsonb_array_elements(f->'terms') loop alternatives:=array_append(alternatives,qualification31.predicate(jsonb_build_array(term))); end loop;
   expression:='('||array_to_string(alternatives,' OR ')||')';
  else
   column_name:=f->>'column';
   if column_name is null or column_name!~'^[a-z][a-z0-9_]{0,79}$' then raise exception 'SCOPED_COLUMN_DENIED'; end if;
   case f->>'op'
    when 'eq' then expression:=format('%I=%L',column_name,f->>'value');
    when 'gt' then expression:=format('%I>%L',column_name,f->>'value');
    when 'ilike' then expression:=format('%I ilike %L',column_name,f->>'value');
    when 'is' then if f->'value'<>'null'::jsonb and f->'value' not in ('true'::jsonb,'false'::jsonb) then raise exception 'SCOPED_IS_DENIED'; end if; expression:=format('%I is %s',column_name,f->'value');
    when 'in' then if jsonb_typeof(f->'value')<>'array' or jsonb_array_length(f->'value')>501 then raise exception 'SCOPED_IN_DENIED'; end if; select format('%I in (%s)',column_name,coalesce(string_agg(quote_nullable(value),','),'NULL')) into expression from jsonb_array_elements_text(f->'value');
    else raise exception 'SCOPED_FILTER_OPERATION_DENIED';
   end case;
  end if;
  parts:=array_append(parts,expression);
 end loop;
 return coalesce(nullif(array_to_string(parts,' AND '),''),'true');
end $$;
revoke all on function qualification31.predicate(jsonb) from public;
alter function qualification31.predicate(jsonb) owner to qualification31_owner;

create function qualification31.assert_rpc_scope(b qualification31.bindings,n text,a jsonb) returns void language plpgsql security definer set search_path='' as $$
declare tenant text; actor text; client text; entity text; tx text; contract text; expected_subject text; event jsonb; event_index integer:=0; action_event text; expected_event text;
begin
 -- Authenticated consent uses the existing immutable receipt and Trust Event RPC.
 -- The restricted login may act only for its independently approved bound owner.
 if n='persist_consent_change_v1' then
  expected_subject:='user:'||encode(sha256(convert_to('consent-user-v1:'||b.owner_id::text,'UTF8')),'hex');
  if jsonb_typeof(a->'p_receipt') is distinct from 'object'
   or a->'p_receipt'->>'enterpriseId' is distinct from b.tenant_id::text
   or a->'p_receipt'->>'userId' is distinct from b.owner_id::text
   or a->'p_receipt'->'anonymousId' is distinct from 'null'::jsonb
   or a->>'p_subject_key' is distinct from expected_subject
   or jsonb_typeof(a->'p_trust_events') is distinct from 'array' then
   raise exception 'SCOPED_CONSENT_OWNER_DENIED' using errcode='42501';
  end if;
  action_event:=case a->'p_receipt'->>'consentAction' when 'ACCEPT_ALL' then 'consent.accept_all' when 'REJECT_OPTIONAL' then 'consent.reject_optional' when 'SAVE_PREFERENCES' then 'consent.preferences.saved' when 'WITHDRAW' then 'consent.withdrawn' when 'POLICY_RECONSENT' then 'consent.policy.reconsent_required' else null end;
  if action_event is null or jsonb_array_length(a->'p_trust_events')<>2 then raise exception 'SCOPED_CONSENT_EVENTS_DENIED' using errcode='42501'; end if;
  for event in select value from jsonb_array_elements(a->'p_trust_events') loop
   event_index:=event_index+1;
   expected_event:=case when event_index=1 then action_event else 'consent.receipt.created' end;
   if event->>'enterpriseId' is distinct from b.tenant_id::text
    or event#>>'{subject,type}' is distinct from 'HUMAN' or event#>>'{subject,id}' is distinct from expected_subject
    or event#>>'{actor,type}' is distinct from 'USER' or event#>>'{actor,id}' is distinct from expected_subject
    or event->>'eventType' is distinct from expected_event
    or event#>>'{provider,key}' is distinct from 'cyber_sentinels_consent'
    or event#>>'{provider,eventId}' is distinct from a->'p_receipt'->>'receiptId'
    or event#>>'{provider,transactionId}' is distinct from a->>'p_idempotency_key'
    or event#>>'{normalizedFacts,receiptReference}' is distinct from 'consent-receipt:'||(a->'p_receipt'->>'receiptId')
    or event#>'{normalizedFacts,categories}' is distinct from a->'p_receipt'->'categories'
    or event#>>'{normalizedFacts,policyVersion}' is distinct from a->'p_receipt'->>'policyVersion'
    or event->'evidenceReferences' is distinct from jsonb_build_array('consent-receipt:'||(a->'p_receipt'->>'receiptId')) then
    raise exception 'SCOPED_CONSENT_EVENT_BINDING_DENIED' using errcode='42501';
   end if;
  end loop;
  return;
 end if;
 if n='public_api_readiness_v1' then if a<>'{}'::jsonb then raise exception 'SCOPED_READINESS_ARGUMENTS_DENIED'; end if; return; end if;
 tenant:=coalesce(a->>'p_tenant_id',a->>'p_enterprise_id',a->'p_transaction'->>'enterpriseId');
 if tenant is distinct from b.tenant_id::text then raise exception 'SCOPED_RPC_TENANT_REQUIRED' using errcode='42501'; end if;
 actor:=coalesce(a->>'p_actor_user_id',a->>'p_actor_id',a->>'p_registered_by',a->>'p_client_id',a->'p_transaction'->>'actorId');
 if actor is null or (actor<>b.owner_id::text and not exists(select 1 from public.api_keys k where k.tenant_id=b.tenant_id and k.created_by=b.owner_id and k.client_id::text=actor and k.status='active' and k.revoked_at is null)) then raise exception 'SCOPED_RPC_ACTOR_REQUIRED' using errcode='42501'; end if;
 client:=a->>'p_client_id';
 if a ? 'p_key_id' and (a->>'p_key_id' is null or not exists(select 1 from public.api_keys k where k.id::text=a->>'p_key_id' and k.tenant_id=b.tenant_id and k.created_by=b.owner_id and (client is null or k.client_id::text=client))) then raise exception 'SCOPED_RPC_KEY_DENIED' using errcode='42501'; end if;
 if n='rotate_public_api_key_v1' and a->>'p_actor_user_id' is distinct from b.owner_id::text then raise exception 'SCOPED_RPC_OWNER_DENIED' using errcode='42501'; end if;
 if n='register_native_entity_manifest_v1' and a->>'p_registered_by' is distinct from b.owner_id::text
  and not exists(select 1 from public.api_keys k where k.tenant_id=b.tenant_id and k.created_by=b.owner_id
   and k.client_id::text=a->>'p_registered_by' and k.status='active' and k.revoked_at is null
   and (k.expires_at is null or k.expires_at>clock_timestamp()) and left(k.key_prefix,8)='cs_test_'
   and 'agents:write'=any(k.scopes)) then raise exception 'SCOPED_RPC_OWNER_DENIED' using errcode='42501'; end if;
 if n='register_native_agent_operational_entity_v1' then
  if a->'p_entity'->>'accountableOwnerId' is distinct from b.owner_id::text or a->'p_entity'->>'entityId' is null then raise exception 'SCOPED_RPC_CREATION_OWNER_DENIED' using errcode='42501'; end if;
 else
  entity:=coalesce(a->>'p_operational_entity_id',a->>'p_agent_id');
  if a ?| array['p_operational_entity_id','p_agent_id'] and (entity is null or not exists(select 1 from public.operational_entities e where e.enterprise_id=b.tenant_id and e.entity_id=entity and e.accountable_owner_id=b.owner_id::text)) then raise exception 'SCOPED_RPC_ENTITY_DENIED' using errcode='42501'; end if;
 end if;
 if n='consume_native_entity_challenge_v1' and (a->>'p_challenge_id' is null or not exists(select 1 from public.operational_entity_native_challenges ch where ch.enterprise_id=b.tenant_id and ch.operational_entity_id=entity and ch.challenge_id::text=a->>'p_challenge_id')) then raise exception 'SCOPED_RPC_CHALLENGE_DENIED' using errcode='42501'; end if;
 if n='consume_native_entity_challenge_v1' then
  -- Lock before validating links. A waiting lock must see and validate the newly
  -- committed row, rather than trust an earlier snapshot of rotation ancestry.
  perform 1 from public.operational_entity_native_credentials cr where cr.enterprise_id=b.tenant_id and cr.operational_entity_id=entity and cr.credential_id::text=a->'p_verification'->>'credentialId' for update;
  if a->'p_verification'->>'manifestId' is null or not exists(select 1 from public.operational_entity_manifests m where m.enterprise_id=b.tenant_id and m.operational_entity_id=entity and m.manifest_id::text=a->'p_verification'->>'manifestId')
   or a->'p_verification'->>'credentialId' is null or not exists(select 1 from public.operational_entity_native_credentials cr where cr.enterprise_id=b.tenant_id and cr.operational_entity_id=entity and cr.credential_id::text=a->'p_verification'->>'credentialId') then raise exception 'SCOPED_RPC_NATIVE_LINK_DENIED' using errcode='42501'; end if;
  if exists(select 1 from public.operational_entity_native_credentials cr where cr.enterprise_id=b.tenant_id and cr.operational_entity_id=entity and cr.credential_id::text=a->'p_verification'->>'credentialId' and cr.rotated_from_credential_id is not null and not exists(select 1 from public.operational_entity_native_credentials prior where prior.enterprise_id=b.tenant_id and prior.operational_entity_id=entity and prior.credential_id=cr.rotated_from_credential_id)) then raise exception 'SCOPED_RPC_ROTATION_LINK_DENIED' using errcode='42501'; end if;
  perform 1 from public.operational_entity_native_credentials cr where cr.enterprise_id=b.tenant_id and cr.operational_entity_id=entity and (cr.credential_id::text=a->'p_verification'->>'credentialId' or cr.credential_id=(select rotated_from_credential_id from public.operational_entity_native_credentials where enterprise_id=b.tenant_id and operational_entity_id=entity and credential_id::text=a->'p_verification'->>'credentialId')) for update;
  if a->'p_evidence'->>'enterpriseId' is distinct from b.tenant_id::text or a->'p_evidence'->>'operationalEntityId' is distinct from entity
   or a->'p_evidence'->>'verificationId' is distinct from a->'p_verification'->>'verificationId' then raise exception 'SCOPED_RPC_EVIDENCE_LINK_DENIED' using errcode='42501'; end if;
 end if;
 if n='revoke_public_api_authority_v1' and (a->>'p_authority_id' is null or not exists(select 1 from public.trust_contracts ct where ct.enterprise_id=b.tenant_id and ct.contract_id::text=a->>'p_authority_id' and ct.subject_id=entity)) then raise exception 'SCOPED_RPC_AUTHORITY_DENIED' using errcode='42501'; end if;
 if n='resolve_public_api_review_v1' and (a->>'p_review_id' is null or not exists(select 1 from public.trust_manual_reviews rv where rv.tenant_id=b.tenant_id and rv.id::text=a->>'p_review_id' and rv.requested_client_id::text=client)) then raise exception 'SCOPED_RPC_REVIEW_DENIED' using errcode='42501'; end if;
 if a ? 'p_transaction_id' then
  tx:=a->>'p_transaction_id';
  if tx is null or not exists(select 1 from public.canonical_trust_transactions tr where tr.enterprise_id=b.tenant_id and tr.transaction_id::text=tx and tr.actor_id::text=coalesce(client,actor)) then raise exception 'SCOPED_RPC_TRANSACTION_DENIED' using errcode='42501'; end if;
 end if;
 if n='persist_canonical_trust_transaction_decision_v1' then
  if a->'p_transaction'->>'accountableOwnerId' is distinct from b.owner_id::text
   or a->'p_transaction'->>'decisionId' is null or a->'p_transaction'->>'decisionId' is distinct from a->'p_decision'->>'decisionId'
   or a->'p_transaction'->>'subjectId' is null or a->'p_transaction'->>'subjectId' is distinct from a->'p_decision'->'subject'->>'id'
   or a->'p_transaction'->>'subjectType' is distinct from a->'p_decision'->'subject'->>'type' then raise exception 'SCOPED_RPC_DECISION_LINK_DENIED' using errcode='42501'; end if;
  entity:=a->'p_transaction'->>'operationalEntityId';
  if entity is null or not exists(select 1 from public.operational_entities e where e.enterprise_id=b.tenant_id and e.entity_id=entity and e.accountable_owner_id=b.owner_id::text) then raise exception 'SCOPED_RPC_DECISION_ENTITY_DENIED' using errcode='42501'; end if;
  contract:=a->'p_transaction'->>'authorityReference';
  if contract is null or not exists(select 1 from public.trust_contracts ct where ct.enterprise_id=b.tenant_id and ct.contract_id::text=contract and ct.subject_id=entity) then raise exception 'SCOPED_RPC_DECISION_AUTHORITY_DENIED' using errcode='42501'; end if;
 end if;
 if n='persist_operational_incident_v2' then
  if a->>'p_incident_id' is null or a->>'p_operation' is null then raise exception 'SCOPED_RPC_INCIDENT_REQUIRED' using errcode='42501'; end if;
  if a->>'p_operation'<>'open' and not exists(select 1 from public.incident_regulatory_assessments i where i.enterprise_id=b.tenant_id and i.id::text=a->>'p_incident_id' and i.created_by::text=client) then raise exception 'SCOPED_RPC_INCIDENT_DENIED' using errcode='42501'; end if;
  tx:=a->'p_record'->>'transaction_id';
  if a->>'p_operation' in ('open','append') and (tx is null or not exists(select 1 from public.canonical_trust_transactions tr where tr.enterprise_id=b.tenant_id and tr.transaction_id::text=tx and tr.actor_id::text=client)) then raise exception 'SCOPED_RPC_INCIDENT_TRANSACTION_DENIED' using errcode='42501'; end if;
 end if;
end $$;
revoke all on function qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb) from public;
alter function qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb) owner to qualification31_owner;

create function qualification31.relation_state(relation_name name) returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('name',c.relname,'owner',pg_get_userbyid(c.relowner),'kind',c.relkind,'rls',c.relrowsecurity,'forceRls',c.relforcerowsecurity,'options',to_jsonb(c.reloptions),
 'columns',(select jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'notNull',a.attnotnull,'default',replace(pg_get_expr(d.adbin,d.adrelid),'public.','')) order by a.attnum) from pg_catalog.pg_attribute a left join pg_catalog.pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped),
 'policies',(select jsonb_agg(jsonb_build_object('name',p.polname,'command',p.polcmd,'permissive',p.polpermissive,'roles',(select jsonb_agg(role_name order by role_name collate "C") from (select case when role_oid=0 then 'public' else pg_get_userbyid(role_oid) end role_name from unnest(p.polroles) role_oid) roles),'using',replace(pg_get_expr(p.polqual,p.polrelid),'public.',''),'check',replace(pg_get_expr(p.polwithcheck,p.polrelid),'public.','')) order by p.polname collate "C") from pg_catalog.pg_policy p where p.polrelid=c.oid and p.polname not in ('qualification31_allow','qualification31_bound')),
 'triggers',(select jsonb_agg(jsonb_build_object('name',t.tgname,'enabled',t.tgenabled,'definition',replace(pg_get_triggerdef(t.oid),'public.','')) order by t.tgname collate "C") from pg_catalog.pg_trigger t where t.tgrelid=c.oid and not t.tgisinternal))
 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relname=relation_name
$$;
revoke all on function qualification31.relation_state(name) from public;
alter function qualification31.relation_state(name) owner to qualification31_owner;

create function qualification31.assert_privileges() returns void language plpgsql security definer set search_path='' as $$
declare who name;
begin
 if exists(select 1 from pg_catalog.pg_roles where rolname in ('qualification31_login','qualification31_owner') and (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication)) or exists(select 1 from pg_catalog.pg_auth_members m join pg_catalog.pg_roles platform_admin on platform_admin.oid=m.member where m.member in(select oid from pg_catalog.pg_roles where rolname in('qualification31_login','qualification31_owner')) or m.roleid in(select oid from pg_catalog.pg_roles where rolname in('qualification31_login','qualification31_owner')) and (not m.admin_option or m.inherit_option or m.set_option or not (platform_admin.rolsuper or platform_admin.rolcreaterole and platform_admin.rolbypassrls))) or exists(select 1 from pg_catalog.pg_class where relnamespace='public'::regnamespace and relowner in(select oid from pg_catalog.pg_roles where rolname in('qualification31_login','qualification31_owner'))) then raise exception 'SCOPED_PRIVILEGE_DENIED' using errcode='42501'; end if;
 if exists(select 1 from qualification31.function_dependencies d left join (pg_catalog.pg_proc p join pg_catalog.pg_namespace dependency_schema on dependency_schema.oid=p.pronamespace) on d.signature=format('%I.%I(%s)',dependency_schema.nspname,p.proname,oidvectortypes(p.proargtypes)) where p.oid is null or d.definition_sha256 is distinct from encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') or d.owner_name is distinct from pg_get_userbyid(p.proowner)) then raise exception 'SCOPED_FUNCTION_DEPENDENCY_DRIFT' using errcode='42501'; end if;
 if exists(select 1 from qualification31.relation_dependencies d where d.expected_state is distinct from qualification31.relation_state(d.relation_name)) then raise exception 'SCOPED_RELATION_DEPENDENCY_DRIFT' using errcode='42501'; end if;
 if exists(select 1 from qualification31.relations r join pg_catalog.pg_class c on c.relname=r.relation_name and c.relnamespace='public'::regnamespace where r.scope_kind<>'global' and c.relkind in ('r','p') and (not c.relrowsecurity or not c.relforcerowsecurity or (select count(*) from pg_catalog.pg_policy p where p.polrelid=c.oid and p.polroles=array[(select oid from pg_catalog.pg_roles where rolname='qualification31_owner')] and p.polcmd='*' and p.polqual is not null and p.polwithcheck=p.polqual and pg_get_expr(p.polqual,p.polrelid)=case when r.relation_name='consent_receipts' then format('((%I = (qualification31.bound()).tenant_id) AND (user_id = (qualification31.bound()).owner_id))',r.scope_column) else format('(%I = (qualification31.bound()).%I)',r.scope_column,case when r.scope_kind='owner' then 'owner_id' else 'tenant_id' end) end and (p.polname='qualification31_allow' and p.polpermissive or p.polname='qualification31_bound' and not p.polpermissive))<>2)) then raise exception 'SCOPED_POLICY_DEPENDENCY_DRIFT' using errcode='42501'; end if;
 -- Explicit catalog targets: provisioning can inspect these roles without
 -- impersonating their session identity. execute() separately binds session_user.
 foreach who in array array['qualification31_login'::name,'qualification31_owner'::name] loop
  if exists(select 1 from pg_catalog.pg_namespace n where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' and has_schema_privilege(who,n.oid,'CREATE'))
   or exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' and has_schema_privilege(who,n.oid,'USAGE') and case when c.relkind='S' then has_sequence_privilege(who,c.oid,'SELECT,UPDATE,USAGE') else false end)
   or exists(select 1 from pg_catalog.pg_namespace n where n.nspname not in ('pg_catalog','information_schema','public','qualification31','auth','extensions') and n.nspname not like 'pg_%' and has_schema_privilege(who,n.oid,'USAGE'))
   or exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' and c.relkind in ('r','v','m','p') and has_schema_privilege(who,n.oid,'USAGE') and (
    has_table_privilege(who,c.oid,'DELETE,TRUNCATE,REFERENCES,TRIGGER')
    or has_table_privilege(who,c.oid,'INSERT,UPDATE') and not (who='qualification31_owner' and n.nspname='public' and exists(select 1 from qualification31.relations r where r.relation_name=c.relname and r.writable))
   ))
   or exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' and c.relkind in ('r','v','m','p') and has_schema_privilege(who,n.oid,'USAGE') and (
    has_any_column_privilege(who,c.oid,'REFERENCES')
    or has_any_column_privilege(who,c.oid,'INSERT,UPDATE') and not (who='qualification31_owner' and n.nspname='public' and (exists(select 1 from qualification31.relations r where r.relation_name=c.relname and r.writable) or c.relname='account_access_approvals' and not has_table_privilege(who,c.oid,'INSERT,UPDATE') and not exists(select 1 from pg_catalog.pg_attribute a where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped and (has_column_privilege(who,c.oid,a.attnum,'INSERT') or a.attname<>'user_id' and has_column_privilege(who,c.oid,a.attnum,'UPDATE')))))
    or has_any_column_privilege(who,c.oid,'SELECT') and not (who='qualification31_owner' and (n.nspname='qualification31' and c.relname in ('bindings','relations','rpcs','function_dependencies','relation_dependencies') or n.nspname='public' and exists(select 1 from qualification31.relations r where r.relation_name=c.relname)))
   ))
   or exists(select 1 from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid=c.relnamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' and c.relkind in ('r','v','m','p') and has_schema_privilege(who,n.oid,'USAGE') and has_table_privilege(who,c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') and not (who='qualification31_owner' and (n.nspname='qualification31' and c.relname in ('bindings','relations','rpcs','function_dependencies','relation_dependencies') or n.nspname='public' and exists(select 1 from qualification31.relations r where r.relation_name=c.relname))))
   or exists(select 1 from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace where n.nspname not in ('pg_catalog','information_schema') and n.nspname not like 'pg_%' and has_schema_privilege(who,n.oid,'USAGE') and has_function_privilege(who,p.oid,'EXECUTE') and not (
    n.nspname='auth' and p.proname in ('uid','role','email','jwt') and p.pronargs=0 and not p.prosecdef
    or n.nspname='qualification31' and (p.oid in ('qualification31.execute(uuid,uuid,text,jsonb)'::regprocedure,'qualification31.assert_privileges()'::regprocedure) or who='qualification31_owner' and p.proname in ('bound','predicate','assert_rpc_scope','assert_privileges','relation_state','assert_row_scope'))
    or who='qualification31_owner' and n.nspname='public' and exists(select 1 from qualification31.rpcs r where r.enabled and r.expected_signature=format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)) and r.expected_owner=pg_get_userbyid(p.proowner) and r.expected_definition_sha256=encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'))
   )) then raise exception 'SCOPED_EFFECTIVE_PRIVILEGE_DRIFT' using errcode='42501'; end if;
 end loop;
end $$;
revoke all on function qualification31.assert_privileges() from public;
alter function qualification31.assert_privileges() owner to qualification31_owner;

create function qualification31.execute(t uuid,o uuid,r text,c jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare b qualification31.bindings; surface qualification31.relations; proc record; item jsonb; nested jsonb; row_value jsonb; key_name text; col text; cols text; expressions text; predicate text; statement text; ordering text; result jsonb; total bigint; amount integer; current_role_claim text; current_claims text;
begin
 select * into strict b from qualification31.bindings where login_role=session_user and expires_at>clock_timestamp();
 if t is distinct from b.tenant_id or o is distinct from b.owner_id or r is distinct from b.run_id then raise exception 'SCOPED_BINDING_DENIED' using errcode='42501'; end if;
 -- SHARE conflicts with approval, ownership and membership UPDATE. A revoke
 -- committed before these locks is observed; a later revoke waits for this RPC.
 perform 1 from public.account_access_approvals approval where approval.user_id=b.owner_id for share;
 perform 1 from public.trust_workspaces w where w.id=b.tenant_id for share;
 perform 1 from public.workspace_members m where m.workspace_id=b.tenant_id and m.user_id=b.owner_id for share;
 if not exists(select 1 from public.account_access_approvals approval where approval.user_id=b.owner_id and approval.status='APPROVED') then raise exception 'SCOPED_CURRENT_OWNER_APPROVAL_REQUIRED' using errcode='42501'; end if;
 if not exists(select 1 from public.trust_workspaces w where w.id=b.tenant_id and w.created_by=b.owner_id)
  and not exists(select 1 from public.workspace_members m where m.workspace_id=b.tenant_id and m.user_id=b.owner_id and m.role in ('owner','admin'))
  and not (not exists(select 1 from public.trust_workspaces w where w.id=b.tenant_id) and (
   c->>'rpc'='public_api_readiness_v1' or c->>'relation' in ('trust_domain_versions','trust_workspaces','workspace_members','account_access_approvals','api_keys') and (c->>'action'='select' or c->>'relation'='trust_workspaces' and c->>'action'='insert')
  )) then raise exception 'SCOPED_CURRENT_OWNER_MEMBERSHIP_REQUIRED' using errcode='42501'; end if;
 if exists(select 1 from pg_catalog.pg_roles where rolname in (session_user,current_user) and (rolsuper or rolbypassrls or rolcreatedb or rolcreaterole or rolreplication))
  or exists(select 1 from pg_catalog.pg_auth_members where member in(select oid from pg_catalog.pg_roles where rolname in(session_user,current_user)))
  or exists(select 1 from pg_catalog.pg_class where relnamespace='public'::regnamespace and relowner in(select oid from pg_catalog.pg_roles where rolname in(session_user,current_user))) then raise exception 'SCOPED_PRIVILEGE_DENIED' using errcode='42501'; end if;
 if jsonb_typeof(c)<>'object' or octet_length(c::text)>262144 then raise exception 'SCOPED_COMMAND_DENIED'; end if;
 perform qualification31.assert_privileges();
 if c ? 'rpc' then
  if c-array['rpc','args']<>'{}'::jsonb or not exists(select 1 from qualification31.rpcs where function_name=c->>'rpc' and enabled) or jsonb_typeof(c->'args')<>'object' then raise exception 'SCOPED_RPC_DENIED'; end if;
  perform qualification31.assert_rpc_scope(b,c->>'rpc',c->'args');
  -- Validate all nested tenant and actor claims before calling the real fixed function.
  for nested in select value from jsonb_path_query(c->'args','$.**') value where jsonb_typeof(value)='object' loop
   for key_name,item in select * from jsonb_each(nested) loop
    if key_name in ('p_tenant_id','p_enterprise_id','tenant_id','enterprise_id','tenantId','enterpriseId') and item<>'null'::jsonb and item#>>'{}' is distinct from b.tenant_id::text then raise exception 'SCOPED_RPC_TENANT_DENIED'; end if;
    if key_name in ('p_actor_id','p_client_id','actorId','actor_id') and item<>'null'::jsonb and item#>>'{}' is distinct from b.owner_id::text
      and not exists(select 1 from public.api_keys k where k.tenant_id=b.tenant_id and k.created_by=b.owner_id and k.client_id::text=item#>>'{}') then raise exception 'SCOPED_RPC_ACTOR_DENIED'; end if;
   end loop;
  end loop;
  select p.*,n.nspname into strict proc from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid=p.pronamespace join qualification31.rpcs manifest on manifest.function_name=p.proname and manifest.enabled and manifest.expected_signature=format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)) and manifest.expected_owner=pg_get_userbyid(p.proowner) and manifest.expected_definition_sha256=encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex') where n.nspname='public' and p.proname=c->>'rpc';
  if not proc.prosecdef or proc.proretset or proc.provariadic<>0 then raise exception 'SCOPED_RPC_SHAPE_DENIED'; end if;
  if (select count(*) from jsonb_object_keys(c->'args'))<>proc.pronargs or not (c->'args' ?& coalesce(proc.proargnames,array[]::text[])) then raise exception 'SCOPED_RPC_ARGUMENTS_DENIED'; end if;
  select string_agg(format('%I => %s',a.name,case when typ.typname in ('json','jsonb') then format('($1->%L)::%s',a.name,format_type(typ.oid,null)) else format('($1->>%L)::%s',a.name,format_type(typ.oid,null)) end),',' order by a.ordinality) into expressions from unnest(proc.proargnames,proc.proargtypes::oid[]) with ordinality a(name,type_oid,ordinality) join pg_catalog.pg_type typ on typ.oid=a.type_oid;
  current_role_claim:=current_setting('request.jwt.claim.role',true); current_claims:=current_setting('request.jwt.claims',true);
  perform set_config('request.jwt.claim.role','service_role',true); perform set_config('request.jwt.claims',jsonb_build_object('role','service_role','sub',b.owner_id)::text,true);
  execute format('select to_jsonb(public.%I(%s))',proc.proname,coalesce(expressions,'')) into result using c->'args';
  perform set_config('request.jwt.claim.role',coalesce(current_role_claim,''),true); perform set_config('request.jwt.claims',coalesce(current_claims,''),true);
  return jsonb_build_object('data',result,'error',null);
 end if;
 if c-array['relation','action','columns','rows','filters','order','limit','single','returning','count','head','conflict']<>'{}'::jsonb then raise exception 'SCOPED_COMMAND_FIELDS_DENIED'; end if;
 select * into strict surface from qualification31.relations where relation_name=c->>'relation';
 if surface.relation_name<>'consent_receipts' and exists(select 1 from jsonb_path_query(coalesce(c->'filters','[]'::jsonb),'$.**') f where f->>'op'='consent_cursor') then raise exception 'SCOPED_CONSENT_CURSOR_RELATION_DENIED'; end if;
 predicate:=qualification31.predicate(coalesce(c->'filters','[]'::jsonb));
 if surface.scope_kind<>'global' then predicate:=format('(%s) AND %I=%L',predicate,surface.scope_column,case when surface.scope_kind='owner' then b.owner_id else b.tenant_id end); end if;
 cols:=coalesce(c->>'columns','*');
 if cols<>'*' and cols!~'^[a-z][a-z0-9_]*(,[a-z][a-z0-9_]*)*$' then raise exception 'SCOPED_COLUMNS_DENIED'; end if;
 if cols<>'*' then select string_agg(quote_ident(value),',') into cols from unnest(string_to_array(cols,',')) value; end if;
 amount:=coalesce((c->>'limit')::integer,501); if amount<1 or amount>501 then raise exception 'SCOPED_LIMIT_DENIED'; end if;
 if c->>'action'='select' then
  ordering:='';
  for item in select * from jsonb_array_elements(coalesce(c->'order','[]'::jsonb)) loop
   if item->>'column'!~'^[a-z][a-z0-9_]{0,79}$' then raise exception 'SCOPED_ORDER_DENIED'; end if;
   ordering:=ordering||case when ordering='' then ' order by ' else ',' end||format('%I %s',item->>'column',case when item->>'ascending'='false' then 'desc' else 'asc' end);
  end loop;
  statement:=format('select coalesce(jsonb_agg(to_jsonb(x)),''[]''::jsonb) from (select %s from public.%I where %s%s limit %s) x',cols,surface.relation_name,predicate,ordering,amount);
  execute statement into result;
  if c->>'count'='true' then execute format('select count(*) from public.%I where %s',surface.relation_name,predicate) into total; end if;
 elsif c->>'action' in ('insert','update') and surface.writable and surface.scope_kind='tenant' then
  if jsonb_typeof(c->'rows')<>'array' or jsonb_array_length(c->'rows') not between 1 and 100 or (c->>'action'='update' and jsonb_array_length(c->'rows')<>1) then raise exception 'SCOPED_ROWS_DENIED'; end if;
  result:='[]'::jsonb;
  for row_value in select * from jsonb_array_elements(c->'rows') loop
   if row_value->>surface.scope_column is distinct from b.tenant_id::text and not (c->>'action'='update' and not row_value ? surface.scope_column) and not (surface.relation_name='trust_workspaces' and not row_value ? 'id') then raise exception 'SCOPED_WRITE_TENANT_DENIED'; end if;
   if surface.relation_name='trust_workspaces' then row_value:=row_value||jsonb_build_object('id',b.tenant_id); end if;
   if surface.relation_name in ('trust_workspaces','api_keys') and c->>'action'='insert' and row_value->>'created_by' is distinct from b.owner_id::text then raise exception 'SCOPED_OWNER_DENIED'; end if;
   if surface.relation_name='workspace_members' and (row_value->>'user_id' is distinct from b.owner_id::text or row_value->>'role' is distinct from 'owner') then raise exception 'SCOPED_MEMBERSHIP_DENIED'; end if;
   if c->>'action'='update' and (row_value ?| array[surface.scope_column::text,'created_by','owner_user_id','user_id','client_id']) then raise exception 'SCOPED_IMMUTABLE_BINDING_DENIED'; end if;
   if c->>'action'='update' and exists(select 1 from jsonb_object_keys(row_value) key where key ~ '(^|_)id$') then raise exception 'SCOPED_IMMUTABLE_RESOURCE_LINK_DENIED'; end if;
   if c->>'action'='update' and (surface.relation_name='operational_entity_native_credentials' and row_value ?| array['credential_id','operational_entity_id','rotated_from_credential_id','public_jwk','credential_fingerprint','signing_key_id'] or surface.relation_name='operational_entity_native_challenges' and row_value ?| array['challenge_id','operational_entity_id','manifest_id','credential_id','nonce_hash','expires_at']) then raise exception 'SCOPED_IMMUTABLE_NATIVE_BINDING_DENIED'; end if;
   if surface.relation_name='native_entity_identity_evidence' and (
    c->>'action'<>'update' or row_value-array['revoked_at','revocation_reason']<>'{}'::jsonb
    or row_value->>'revoked_at' is null or nullif(btrim(row_value->>'revocation_reason'),'') is null
    or (row_value->>'revoked_at')::timestamptz>clock_timestamp()
   ) then raise exception 'SCOPED_RPC_ONLY_WRITE_DENIED' using errcode='42501'; end if;
   if c->>'action'='update' and (
    surface.relation_name='operational_entity_native_credentials' and (row_value-array['state','revoked_at','updated_at']<>'{}'::jsonb or row_value->>'state' is distinct from 'REVOKED' or row_value->>'revoked_at' is null)
    or surface.relation_name='operational_entity_native_challenges' and (row_value-array['status','consumed_at']<>'{}'::jsonb or coalesce(row_value->>'status','') not in ('EXPIRED','REJECTED') or row_value->>'consumed_at' is null)
   ) then raise exception 'SCOPED_RPC_ONLY_WRITE_DENIED' using errcode='42501'; end if;
   if c->>'action'='insert' then perform qualification31.assert_row_scope(b,surface.relation_name,row_value); end if;
   if c->>'action'='insert' and (
    surface.relation_name='operational_entity_native_credentials' and row_value->>'state' is distinct from case when row_value->>'rotated_from_credential_id' is null then 'ACTIVE' else 'PENDING' end
    or surface.relation_name='operational_entity_native_challenges' and (row_value->>'status' is distinct from 'ISSUED' or row_value->>'consumed_at' is not null)
   ) then raise exception 'SCOPED_RPC_ONLY_WRITE_DENIED' using errcode='42501'; end if;
   cols:=''; expressions:='';
   for key_name in select jsonb_object_keys(row_value) loop
    if key_name!~'^[a-z][a-z0-9_]{0,79}$' then raise exception 'SCOPED_COLUMN_DENIED'; end if;
    cols:=cols||case when cols='' then '' else ',' end||quote_ident(key_name);
    expressions:=expressions||case when expressions='' then '' else ',' end||case when c->>'action'='update' then format('%I=',key_name) else '' end||format('(jsonb_populate_record(null::public.%I,$1)).%I',surface.relation_name,key_name);
   end loop;
   if cols='' then raise exception 'SCOPED_EMPTY_WRITE_DENIED'; end if;
   if c ? 'conflict' and (surface.relation_name<>'evidence_graph_nodes' or c->>'conflict'<>'enterprise_id,node_type,external_id') then raise exception 'SCOPED_CONFLICT_DENIED'; end if;
   statement:=case when c->>'action'='insert' then format('insert into public.%I(%s) select %s%s returning *',surface.relation_name,cols,expressions,case when c ? 'conflict' then ' on conflict(enterprise_id,node_type,external_id) do nothing' else '' end) else format('update public.%I set %s where %s returning *',surface.relation_name,expressions,predicate) end;
   execute 'with changed as ('||statement||') select coalesce(jsonb_agg(to_jsonb(changed)),''[]''::jsonb) from changed' into item using row_value;
   result:=result||item;
  end loop;
 else raise exception 'SCOPED_OPERATION_DENIED'; end if;
 if c->>'single' in ('required','optional') then
  if jsonb_array_length(result)>1 or (c->>'single'='required' and jsonb_array_length(result)<>1) then return jsonb_build_object('data',null,'error',jsonb_build_object('code','PGRST116','message','Scoped single row cardinality mismatch.')); end if;
  result:=result->0;
 end if;
 if c->>'head'='true' or (c->>'action'<>'select' and c->>'returning'<>'true') then result:=null; end if;
 return jsonb_build_object('data',result,'error',null,'count',total);
end $$;
revoke all on function qualification31.execute(uuid,uuid,text,jsonb) from public;
grant execute on function qualification31.execute(uuid,uuid,text,jsonb) to qualification31_login;
alter function qualification31.execute(uuid,uuid,text,jsonb) owner to qualification31_owner;
-- All underlying RPC grants must be individually reviewed against their exact immutable
-- function definitions before grant to qualification31_owner. This bundle intentionally
-- does not grant a SECURITY DEFINER RPC from its name alone. Missing grant fails closed.
-- Bindings and password are provisioned separately; neither role owns application tables.
-- Read-only catalog helper for the existing platform administrator's activation
-- assertion. It returns schema metadata only and is never granted to the login.
set local role qualification31_owner;
grant execute on function qualification31.relation_state(name) to session_user;
reset role;
revoke create on schema qualification31 from qualification31_owner;
-- Retain ADMIN-only lifecycle control for the existing platform administrator.
-- PostgreSQL 17 requires it for later password rotation. Neither INHERIT nor SET
-- is retained, and no platform administrator credential enters Preview.
-- This revokes the self-granted SET membership. PostgreSQL's separate automatic
-- bootstrap-superuser grant of ADMIN-only membership remains for lifecycle control.
revoke qualification31_owner from current_user;
commit;
