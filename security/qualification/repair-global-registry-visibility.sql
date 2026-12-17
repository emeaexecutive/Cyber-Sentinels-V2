-- Exact Acceptance-only read visibility repair. No GRANT, role change, or data write.
DO $$ begin
 if not exists(select 1 from qualification31.relations where relation_name='trust_domain_versions' and scope_kind='global' and not writable)
 or not exists(select 1 from pg_class where oid='public.trust_domain_versions'::regclass and relrowsecurity)
 or exists(select 1 from pg_policy where polrelid='public.trust_domain_versions'::regclass and polname in ('qualification31_allow','qualification31_bound'))
 or not has_table_privilege('qualification31_owner','public.trust_domain_versions','SELECT')
 or has_table_privilege('qualification31_owner','public.trust_domain_versions','INSERT,UPDATE,DELETE,TRUNCATE') then raise exception 'REGISTRY_VISIBILITY_BASELINE_MISMATCH'; end if;
end $$;
create policy qualification31_allow on public.trust_domain_versions for select to qualification31_owner using ((qualification31.bound()).tenant_id is not null);
create policy qualification31_bound on public.trust_domain_versions as restrictive for select to qualification31_owner using ((qualification31.bound()).tenant_id is not null);
