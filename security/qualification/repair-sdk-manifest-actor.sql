-- Prepared Acceptance-only SDK manifest actor compatibility repair.
-- Explicitly founder-approved and applied 17 December 2026. No capability renewal, Production mutation or permanent grant.
create temporary table execution26_manifest_membership_before on commit drop as
 select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members
 where roleid=(select oid from pg_roles where rolname='qualification31_owner');
create temporary table execution26_manifest_acl_before on commit drop as
 select 'schema' kind,oid::text object_id,nspacl::text acl from pg_namespace where nspname in ('auth','public','qualification31')
 union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb)'::regprocedure;
create temporary table execution26_manifest_binding_before on commit drop as select * from qualification31.bindings;
DO $preflight$ begin
 if current_user<>'postgres' or not exists(select 1 from qualification31.bindings where login_role='qualification31_login' and tenant_id='04d9e415-235b-4e73-b394-4c856a3e51d4'::uuid and owner_id='13e7c241-e918-4bd5-96a2-e6f83a97d757'::uuid and expires_at>clock_timestamp()) then raise exception 'SDK_MANIFEST_BINDING_BASELINE_MISMATCH'; end if;
 if not exists(select 1 from pg_proc where oid='qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb)'::regprocedure and pg_get_userbyid(proowner)='qualification31_owner' and encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='de1b6a7e794649ae62a8ef667837e0990205d7cec25073013a0cf6a67714fa10') then raise exception 'SDK_MANIFEST_FUNCTION_BASELINE_MISMATCH'; end if;
 if has_schema_privilege('qualification31_owner','qualification31','CREATE') or pg_has_role(current_user,'qualification31_owner','SET') then raise exception 'SDK_MANIFEST_UNEXPECTED_OPERATOR_PRIVILEGE'; end if;
end $preflight$;
grant create on schema qualification31 to qualification31_owner;
grant qualification31_owner to current_user with inherit false, set true;
set local role qualification31_owner;
create or replace function qualification31.assert_rpc_scope(b qualification31.bindings,n text,a jsonb) returns void language plpgsql security definer set search_path='' as $$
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

reset role;
revoke create on schema qualification31 from qualification31_owner;
revoke qualification31_owner from current_user;
DO $verify$ begin
 if exists((select * from execution26_manifest_membership_before except select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner')) union all
 (select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner') except select * from execution26_manifest_membership_before)) then raise exception 'SDK_MANIFEST_MEMBERSHIP_RESTORE_FAILED'; end if;
 if exists((select * from execution26_manifest_acl_before except (select 'schema',oid::text,nspacl::text from pg_namespace where nspname in ('auth','public','qualification31') union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb)'::regprocedure)) union all
 ((select 'schema',oid::text,nspacl::text from pg_namespace where nspname in ('auth','public','qualification31') union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb)'::regprocedure) except select * from execution26_manifest_acl_before)) then raise exception 'SDK_MANIFEST_ACL_RESTORE_FAILED'; end if;
 if exists((select * from qualification31.bindings except select * from execution26_manifest_binding_before) union all (select * from execution26_manifest_binding_before except select * from qualification31.bindings)) then raise exception 'SDK_MANIFEST_BINDING_CHANGED'; end if;
 if not exists(select 1 from pg_proc where oid='qualification31.assert_rpc_scope(qualification31.bindings,text,jsonb)'::regprocedure and pg_get_userbyid(proowner)='qualification31_owner' and encode(sha256(convert_to(replace(prosrc,E'\r\n',E'\n'),'UTF8')),'hex')='00c2da40d86b25fc14cdc1bdc9556fab964f5d42fc546f92eb493c1b29764aa0') then raise exception 'SDK_MANIFEST_PATCH_VERIFICATION_FAILED'; end if;
 if has_schema_privilege('qualification31_owner','auth','USAGE') or has_schema_privilege('qualification31_owner','qualification31','CREATE') or pg_has_role(current_user,'qualification31_owner','SET') then raise exception 'SDK_MANIFEST_UNEXPECTED_FINAL_PRIVILEGE'; end if;
end $verify$;
