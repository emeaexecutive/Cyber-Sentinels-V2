-- Exact dashboard NOT IS NULL support; no raw SQL operator and no new grants.
-- Transactional helper replacement restores all temporary provisioning rights.
create temporary table execution26_membership_before on commit drop as
 select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members
 where roleid=(select oid from pg_roles where rolname='qualification31_owner');
DO $$ begin if has_schema_privilege('qualification31_owner','qualification31','CREATE') then raise exception 'ADMIN_PIN_UNEXPECTED_CREATE_PRIVILEGE'; end if; end $$;
grant create on schema qualification31 to qualification31_owner;
grant qualification31_owner to current_user with inherit false, set true;
set local role qualification31_owner;
create or replace function qualification31.predicate(filters jsonb) returns text language plpgsql immutable set search_path='' as $$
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
    when 'not_is' then if f-array['op','column','value']<>'{}'::jsonb or f->'value' is distinct from 'null'::jsonb then raise exception 'SCOPED_NOT_DENIED'; end if; expression:=format('%I IS NOT NULL',column_name);
    when 'is' then if f->'value'<>'null'::jsonb and f->'value' not in ('true'::jsonb,'false'::jsonb) then raise exception 'SCOPED_IS_DENIED'; end if; expression:=format('%I is %s',column_name,f->'value');
    when 'in' then if jsonb_typeof(f->'value')<>'array' or jsonb_array_length(f->'value')>501 then raise exception 'SCOPED_IN_DENIED'; end if; select format('%I in (%s)',column_name,coalesce(string_agg(quote_nullable(value),','),'NULL')) into expression from jsonb_array_elements_text(f->'value');
    else raise exception 'SCOPED_FILTER_OPERATION_DENIED';
   end case;
  end if;
  parts:=array_append(parts,expression);
 end loop;
 return coalesce(nullif(array_to_string(parts,' AND '),''),'true');
end $$;
reset role;
revoke create on schema qualification31 from qualification31_owner;
revoke qualification31_owner from current_user;
DO $$ begin
 if exists((select * from execution26_membership_before except select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner')) union all
 (select roleid,member,grantor,admin_option,inherit_option,set_option from pg_auth_members where roleid=(select oid from pg_roles where rolname='qualification31_owner') except select * from execution26_membership_before)) then
 raise exception 'ADMIN_PIN_MEMBERSHIP_RESTORE_FAILED'; end if;
end $$;
