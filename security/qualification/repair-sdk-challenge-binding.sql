-- Prepared Acceptance-only challenge canonical-reference repair. Apply only after approved owner-binding correction.
-- PREPARED, NOT APPLIED. Requires exact bounded security-function authorization. No capability renewal, Production mutation or permanent grant.
create temporary table execution26_challenge_membership_before on commit drop as
 select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members
 where roleid=(select oid from pg_roles where rolname='qualification31_owner');
create temporary table execution26_challenge_acl_before on commit drop as
 select 'schema' kind,oid::text object_id,nspacl::text acl from pg_namespace where nspname in ('auth','public','qualification31')
 union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_row_scope(qualification31.bindings,name,jsonb)'::regprocedure;
create temporary table execution26_challenge_binding_before on commit drop as select * from qualification31.bindings;
DO $preflight$ begin
 if current_user<>'postgres' or not exists(select 1 from qualification31.bindings where login_role='qualification31_login' and tenant_id='04d9e415-235b-4e73-b394-4c856a3e51d4'::uuid and owner_id='13e7c241-e918-4bd5-96a2-e6f83a97d757'::uuid and expires_at>clock_timestamp()) then raise exception 'SDK_CHALLENGE_BINDING_BASELINE_MISMATCH'; end if;
 if not exists(select 1 from pg_proc where oid='qualification31.assert_row_scope(qualification31.bindings,name,jsonb)'::regprocedure and pg_get_userbyid(proowner)='qualification31_owner' and encode(sha256(convert_to(replace(prosrc,E'\r\n',E'\n'),'UTF8')),'hex')='094b07ba5e56aa84c221c229e7a490105581709aad99a62744d1399f50b8b209') then raise exception 'SDK_CHALLENGE_FUNCTION_BASELINE_MISMATCH'; end if;
 if has_schema_privilege('qualification31_owner','qualification31','CREATE') or pg_has_role(current_user,'qualification31_owner','SET') then raise exception 'SDK_CHALLENGE_UNEXPECTED_OPERATOR_PRIVILEGE'; end if;
end $preflight$;
grant create on schema qualification31 to qualification31_owner;
grant qualification31_owner to current_user with inherit false, set true;
set local role qualification31_owner;
create or replace function qualification31.assert_row_scope(b qualification31.bindings,n name,v jsonb) returns void language plpgsql security definer set search_path='' as $$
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


reset role;
revoke create on schema qualification31 from qualification31_owner;
revoke qualification31_owner from current_user;
DO $verify$ begin
 if exists((select * from execution26_challenge_membership_before except select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner')) union all
 (select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner') except select * from execution26_challenge_membership_before)) then raise exception 'SDK_CHALLENGE_MEMBERSHIP_RESTORE_FAILED'; end if;
 if exists((select * from execution26_challenge_acl_before except (select 'schema',oid::text,nspacl::text from pg_namespace where nspname in ('auth','public','qualification31') union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_row_scope(qualification31.bindings,name,jsonb)'::regprocedure)) union all
 ((select 'schema',oid::text,nspacl::text from pg_namespace where nspname in ('auth','public','qualification31') union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_row_scope(qualification31.bindings,name,jsonb)'::regprocedure) except select * from execution26_challenge_acl_before)) then raise exception 'SDK_CHALLENGE_ACL_RESTORE_FAILED'; end if;
 if exists((select * from qualification31.bindings except select * from execution26_challenge_binding_before) union all (select * from execution26_challenge_binding_before except select * from qualification31.bindings)) then raise exception 'SDK_CHALLENGE_BINDING_CHANGED'; end if;
 if not exists(select 1 from pg_proc where oid='qualification31.assert_row_scope(qualification31.bindings,name,jsonb)'::regprocedure and pg_get_userbyid(proowner)='qualification31_owner' and encode(sha256(convert_to(replace(prosrc,E'\r\n',E'\n'),'UTF8')),'hex')='89f78d42a35e3ec372ba8e039f3ba82df1d6a5428ca4c0d071c8e4466662bccf') then raise exception 'SDK_CHALLENGE_PATCH_VERIFICATION_FAILED'; end if;
 if has_schema_privilege('qualification31_owner','auth','USAGE') or has_schema_privilege('qualification31_owner','qualification31','CREATE') or pg_has_role(current_user,'qualification31_owner','SET') then raise exception 'SDK_CHALLENGE_UNEXPECTED_FINAL_PRIVILEGE'; end if;
end $verify$;
