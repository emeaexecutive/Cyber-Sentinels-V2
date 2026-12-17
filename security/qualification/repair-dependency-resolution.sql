-- Acceptance-only repair of metadata identity resolution; no capability renewal.
-- The existing owner, ACLs, schema permissions and role memberships must be restored.
create temporary table execution26_dependency_acl_before on commit drop as
 select 'schema' kind,oid::text object_id,nspacl::text acl from pg_namespace where nspname in ('auth','public','qualification31')
 union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_privileges()'::regprocedure;
DO $preflight$ begin
 if current_database()<>'postgres' or not exists(select 1 from pg_proc where oid='qualification31.assert_privileges()'::regprocedure and pg_get_userbyid(proowner)='qualification31_owner' and encode(sha256(convert_to(pg_get_functiondef(oid),'UTF8')),'hex')='bb293f00f95ebc3a0cf30b3e92bc1302abe8c2736297da3f671c857734a6d7a9') then raise exception 'DEPENDENCY_REPAIR_BASELINE_MISMATCH'; end if;
end $preflight$;
-- Only the reviewed, exact-body Acceptance admin capability is recognized.
-- No additional execution or table grant; every unrelated privilege still fails closed.
create temporary table execution26_membership_before on commit drop as
 select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members
 where roleid=(select oid from pg_roles where rolname='qualification31_owner');
DO $$ begin if has_schema_privilege('qualification31_owner','qualification31','CREATE') then raise exception 'ADMIN_PIN_UNEXPECTED_CREATE_PRIVILEGE'; end if; end $$;
grant create on schema qualification31 to qualification31_owner;
grant qualification31_owner to current_user with inherit false, set true;
set local role qualification31_owner;
create or replace function qualification31.assert_privileges() returns void language plpgsql security definer set search_path='' as $$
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
    or who='qualification31_login' and n.nspname='qualification31' and p.oid=to_regprocedure('qualification31.admin_approval(uuid,text,uuid,text,text)') and p.prosecdef and not p.proretset and p.prorettype='jsonb'::regtype and p.proconfig=array['search_path=""']::text[] and p.proargnames=array['a','operation','target','status','reason']::text[] and pg_get_userbyid(p.proowner)='postgres' and encode(sha256(convert_to(replace(p.prosrc,E'\r\n',E'\n'),'UTF8')),'hex')='a90994de2527efd588ba98fbb74928a86b29227a715b120298749219be9e10bc'
    or who='qualification31_owner' and n.nspname='public' and exists(select 1 from qualification31.rpcs r where r.enabled and r.expected_signature=format('%I.%I(%s)',n.nspname,p.proname,oidvectortypes(p.proargtypes)) and r.expected_owner=pg_get_userbyid(p.proowner) and r.expected_definition_sha256=encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex'))
   )) then raise exception 'SCOPED_EFFECTIVE_PRIVILEGE_DRIFT' using errcode='42501'; end if;
 end loop;
end $$;
reset role;
revoke create on schema qualification31 from qualification31_owner;
revoke qualification31_owner from current_user;
DO $$ begin
 if exists((select * from execution26_membership_before except select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner')) union all
 (select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner') except select * from execution26_membership_before)) then
 raise exception 'ADMIN_PIN_MEMBERSHIP_RESTORE_FAILED'; end if;
end $$;

DO $verify$ begin
 if exists((select * from execution26_dependency_acl_before except (select 'schema',oid::text,nspacl::text from pg_namespace where nspname in ('auth','public','qualification31') union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_privileges()'::regprocedure)) union all
 ((select 'schema',oid::text,nspacl::text from pg_namespace where nspname in ('auth','public','qualification31') union all select 'function',oid::text,proacl::text from pg_proc where oid='qualification31.assert_privileges()'::regprocedure) except select * from execution26_dependency_acl_before)) then raise exception 'DEPENDENCY_REPAIR_ACL_CHANGED'; end if;
 if has_schema_privilege('qualification31_owner','auth','USAGE') or has_schema_privilege('qualification31_login','auth','USAGE') then raise exception 'DEPENDENCY_REPAIR_UNEXPECTED_AUTH_ACCESS'; end if;
end $verify$;
