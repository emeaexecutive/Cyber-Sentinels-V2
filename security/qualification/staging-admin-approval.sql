-- Acceptance-only capability. No general table/RPC grant, Auth-admin port or customer approval is performed here.
create table qualification31.admin_approval_bindings (
 login_role name primary key, actor_id uuid not null references auth.users(id),
 target_id uuid not null references public.account_access_approvals(user_id),
 expires_at timestamptz not null, check(actor_id<>target_id)
);
revoke all on qualification31.admin_approval_bindings from public,anon,authenticated,service_role,qualification31_login;
create function qualification31.admin_approval(a uuid, operation text, target uuid default null, status text default null, reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b qualification31.admin_approval_bindings; result jsonb;
begin
 select * into strict b from qualification31.admin_approval_bindings where login_role=session_user and expires_at>clock_timestamp() for share;
 if a is distinct from b.actor_id or a=b.target_id or not exists(select 1 from auth.users where id=a and email_confirmed_at is not null) then
  raise exception 'STAGING_ADMIN_ACTOR_DENIED' using errcode='42501';
 end if;
 if operation='read' and target is null and status is null and reason is null then
  select jsonb_build_object('data',coalesce((select jsonb_agg(to_jsonb(x)) from public.account_access_approvals x where x.user_id=b.target_id),'[]'::jsonb),
   'events',coalesce((select jsonb_agg(to_jsonb(e)) from (select ev.id,ev.user_id,ev.event_type,ev.actor_user_id,ev.reason,ev.metadata,ev.created_at from public.account_access_approval_events ev where ev.user_id=b.target_id order by ev.created_at desc limit 50)e),'[]'::jsonb),'error',null) into result;
  return result;
 elsif operation='transition' and target=b.target_id and target<>a and status in ('APPROVED','REJECTED','SUSPENDED','REVOKED') and nullif(btrim(reason),'') is not null and length(reason)<=1000 then
  return jsonb_build_object('data',public.set_account_access_status(target,status,a,reason),'error',null);
 end if;
 raise exception 'STAGING_ADMIN_OPERATION_DENIED' using errcode='42501';
end $$;
revoke all on function qualification31.admin_approval(uuid,text,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function qualification31.admin_approval(uuid,text,uuid,text,text) to qualification31_login;
