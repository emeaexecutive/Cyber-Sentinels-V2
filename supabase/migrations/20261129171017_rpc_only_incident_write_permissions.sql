-- Restore the audited RPC-only contract established by the serious-incident
-- and operational-incident migrations. The later application-wide CRUD grant
-- accidentally restored direct writes to these append-only security records.
-- Other application tables and their legitimate server write paths are untouched.
begin;

do $incident_permissions$
declare
  table_name text;
  column_name text;
  relation_oid regclass;
  protected_tables constant text[] := array[
    'incident_regulatory_assessments',
    'incident_responsibility_roles',
    'incident_chronology_events',
    'incident_evidence_snapshots',
    'incident_impact_assessments',
    'incident_regulatory_trigger_findings',
    'incident_reviewer_decisions',
    'incident_submission_packages',
    'incident_external_submissions',
    'incident_corrective_actions',
    'incident_evidence_supersessions',
    'incident_evidence_links'
  ];
begin
  foreach table_name in array protected_tables loop
    -- Fail if the expected schema is missing; never silently skip protection.
    relation_oid := format('public.%I', table_name)::regclass;
    execute format(
      'revoke insert,update,delete,truncate,references,trigger on table public.%I from public,anon,authenticated,service_role',
      table_name
    );
    -- Table-level REVOKE does not remove separately granted column privileges.
    for column_name in
      select a.attname from pg_catalog.pg_attribute a
      where a.attrelid=relation_oid and a.attnum>0 and not a.attisdropped
    loop
      execute format(
        'revoke insert (%1$I),update (%1$I),references (%1$I) on table public.%2$I from public,anon,authenticated,service_role',
        column_name,table_name
      );
    end loop;
    execute format('grant select on table public.%I to service_role',table_name);
    if has_table_privilege('service_role',relation_oid,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
      or has_any_column_privilege('service_role',relation_oid,'INSERT,UPDATE,REFERENCES')
      or not has_table_privilege('service_role',relation_oid,'SELECT') then
      raise exception 'Incident RPC-only permissions not established for %',table_name
        using errcode='42501';
    end if;
  end loop;
end
$incident_permissions$;

-- Existing SECURITY DEFINER mutation functions keep their ownership and EXECUTE
-- grants. They retain actor, incident/tenant lineage, reviewer and audit checks.
-- Existing tenant-scoped SELECT policies and all customer data remain unchanged.
commit;
