// Real disposable PostgreSQL regression; never accepts a hosted URL or application database.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { seriousIncidentScenario } from '../src/lib/serious-incident/scenarios.ts';
import { buildSeriousIncidentArtifacts } from '../src/lib/serious-incident/integrations.ts';

const port = Number(process.env.NATIVE_CURRENT_PG_PORT ?? 55643);
assert.ok(port === 55643 || (port === 5432 && process.env.CI === 'true'));
const config = { host: '127.0.0.1', port, user: 'postgres', password: process.env.NATIVE_CURRENT_PG_PASSWORD, database: 'postgres', connectionTimeoutMillis: 3000 };
const suffix = randomUUID().replaceAll('-', '');
const database = 'incident_permissions_' + suffix;
const loginRole = 'incident_service_' + suffix;
const loginPassword = randomBytes(32).toString('hex');
const tables = ['incident_regulatory_assessments', 'incident_responsibility_roles', 'incident_chronology_events', 'incident_evidence_snapshots', 'incident_impact_assessments', 'incident_regulatory_trigger_findings', 'incident_reviewer_decisions', 'incident_submission_packages', 'incident_external_submissions', 'incident_corrective_actions', 'incident_evidence_supersessions', 'incident_evidence_links'];
const source = file => readFileSync(new URL('../supabase/migrations/' + file, import.meta.url), 'utf8');
const repairFile = process.env.INCIDENT_PERMISSION_REPAIR_SQL ?? '20261129171017_rpc_only_incident_write_permissions.sql';
assert.match(repairFile, /^\d{14}_[a-z_]+\.sql$/);
const scenario = seriousIncidentScenario();
// The existing scenario uses documentation references; no upstream rows are fabricated.
scenario.assessment.references.environmentAttestationReference = null;
scenario.assessment.references.scopeContinuityDecisionReference = null;
for (const field of ['scopeAuthorizationLeaseReference', 'declaredEnvironmentReference', 'configuredEnvironmentReference']) scenario.assessment.evidenceSnapshot[field] = null;
scenario.assessment.evidenceSnapshot.observedEnvironmentReferences = [];
// Persisted chronology requires ingestion no earlier than each recorded event;
// the UI scenario's original ingestion clock precedes its later human awareness.
scenario.assessment.clocks.firstCyberSentinelsIngestionAt = '2026-08-01T10:08:00.000Z';
scenario.artifacts = buildSeriousIncidentArtifacts(scenario.assessment, scenario.screening, '66666666-6666-4666-8666-666666666666');
const tenant = scenario.assessment.enterpriseId;
const owner = scenario.assessment.identity.incidentOwner;
const stranger = randomUUID();
let admin, db, service, rpcBefore;
const createdRoles = [];

function canonicalTable(sql, name) {
  const start = sql.indexOf('create table public.' + name + ' (');
  const end = sql.indexOf('\n);', start);
  assert.ok(start >= 0 && end > start, 'Canonical table definition must exist: ' + name);
  return sql.slice(start, end + 3);
}

before(async () => {
  admin = new pg.Client(config); await admin.connect();
  for (const role of ['anon', 'authenticated', 'service_role']) {
    if (!(await admin.query('select 1 from pg_roles where rolname=$1', [role])).rowCount) {
      await admin.query(`create role ${role} nologin`); createdRoles.push(role);
    }
  }
  // A real NOSUPERUSER login inherits the exact service_role SQL grants and models
  // its hosted BYPASSRLS flag without altering any pre-existing cluster role.
  await admin.query(`create role ${loginRole} login nosuperuser nocreatedb nocreaterole bypassrls password '${loginPassword}'`);
  await admin.query(`grant service_role to ${loginRole}`);
  await admin.query(`create database ${database}`);
  db = new pg.Client({ ...config, database }); await db.connect();
  await db.query(`create extension pgcrypto;
    create schema auth;
    create function auth.role() returns text language sql stable as $$select current_setting('request.jwt.claim.role',true)$$;
    grant usage on schema auth to service_role;
    create table public.trust_workspaces(id uuid primary key);
    create table public.evidence_objects(evidence_id uuid primary key,enterprise_id uuid not null);
    create table public.canonical_trust_transactions(enterprise_id uuid,transaction_id uuid,primary key(enterprise_id,transaction_id));
    create table public.api_keys(scopes text[],constraint api_keys_scope_v1_check check(scopes is not null));
    create table public.environment_attestations(enterprise_id uuid,id uuid,primary key(enterprise_id,id));
    create table public.scope_continuity_decisions(enterprise_id uuid,id uuid,primary key(enterprise_id,id));
    create table public.scope_authorization_leases(enterprise_id uuid,id uuid,primary key(enterprise_id,id));
    create table public.execution_context_declarations(enterprise_id uuid,id uuid,primary key(enterprise_id,id));
    create function public.user_can_access_trust_workspace(uuid) returns boolean language sql stable as $$select false$$;`);
  const architecture = source('202607210001_enterprise_trust_architecture.sql');
  for (const name of ['evidence_graph_nodes', 'evidence_graph_edges', 'trust_memory_index', 'trust_architecture_audit_log']) await db.query(canonicalTable(architecture, name));
  await db.query(source('202608010001_ai_serious_incident_regulatory_lineage.sql'));
  await db.query(source('20260909163513_operational_incident_evidence_foundation.sql'));
  // Retain the existing qualified forward repair, rather than testing only the
  // historical function (whose JSON concatenation was repaired in September).
  const executionProof = source('20260929084417_repair_execution_proof_sql_lint.sql');
  const rpcStart = executionProof.indexOf('CREATE OR REPLACE FUNCTION public.persist_serious_incident_case_v1(');
  const rpcEnd = executionProof.indexOf('end $function$;', rpcStart);
  assert.ok(rpcStart >= 0 && rpcEnd > rpcStart, 'Canonical repaired case RPC must exist');
  await db.query(executionProof.slice(rpcStart, rpcEnd + 'end $function$;'.length));
  rpcBefore = (await db.query("select proname,proowner,prosecdef,proacl::text,md5(pg_get_functiondef(oid)) as definition_hash from pg_proc where proname in ('persist_serious_incident_case_v1','append_serious_incident_record_v1') order by proname")).rows;
  await db.query('insert into public.trust_workspaces values($1)', [tenant]);
  service = new pg.Client({ ...config, database, user: loginRole, password: loginPassword }); await service.connect();
  await service.query("set request.jwt.claim.role='service_role'");
});

after(async () => {
  await service?.end(); await db?.end();
  if (admin) {
    await admin.query(`drop database if exists ${database} with (force)`);
    await admin.query(`drop role if exists ${loginRole}`);
    for (const role of createdRoles) await admin.query(`drop role ${role}`);
    await admin.end();
  }
});

test('later blanket grants reproduce unaudited incident writes; forward repair retains validated RPCs', async t => {
  await t.test('original canonical incident schema grants service_role SELECT but no direct mutation', async () => {
    const role = (await service.query('select rolsuper,rolbypassrls from pg_roles where rolname=current_user')).rows[0];
    assert.deepEqual(role, { rolsuper: false, rolbypassrls: true });
    for (const name of tables) {
      const acl = (await db.query("select has_table_privilege('service_role',$1,'SELECT') as read,has_table_privilege('service_role',$1,'INSERT,UPDATE,DELETE,TRUNCATE') as write", ['public.' + name])).rows[0];
      assert.deepEqual(acl, { read: true, write: false }, name);
    }
  });

  await t.test('actual later migration regrants INSERT and permits forged ownership/reviewer decisions without audit', async () => {
    await db.query(source('20261008093614_canonical_application_access_grants.sql'));
    for (const name of tables) assert.equal((await db.query("select has_table_privilege('service_role',$1,'INSERT') as allowed", ['public.' + name])).rows[0].allowed, true, name);
    await service.query('begin');
    try {
      const incident = randomUUID();
      await service.query(`insert into public.incident_regulatory_assessments(id,enterprise_id,ai_system_id,agent_id,incident_category,jurisdiction,initial_state,canonical_case,immutable_hash,created_by,correlation_id,created_at)
        values($1,$2,'synthetic-system','synthetic-agent','execution_boundary_violation','EU','draft','{}',$3,$4,$5,now())`, [incident, tenant, 'a'.repeat(64), stranger, randomUUID()]);
      await service.query(`insert into public.incident_reviewer_decisions(id,enterprise_id,incident_id,reviewer_id,reviewer_role,organizational_authority,decision_type,decision,target_state,rationale,evidence_references,unresolved_issues,conditions,approval_chain,decided_at,correlation_id,record_hash)
        values($1,$2,$3,$4,'legal_reviewer','unassigned:synthetic','reporting_decision','forged reviewer decision','reporting_required','not authorized','[]','[]','[]','[]',now(),$5,$6)`, [randomUUID(), tenant, incident, stranger, randomUUID(), 'b'.repeat(64)]);
      assert.equal((await service.query('select count(*) from public.incident_reviewer_decisions')).rows[0].count, '1');
      assert.equal((await service.query('select count(*) from public.incident_responsibility_roles')).rows[0].count, '0');
      assert.equal((await service.query('select count(*) from public.trust_architecture_audit_log')).rows[0].count, '0');
    } finally { await service.query('rollback'); }
  });

  await t.test('forward repair denies real direct DML on every incident table while retaining SELECT', async () => {
    // Also reproduce independently granted column rights: table REVOKE alone
    // would leave this path open for PUBLIC and the application client roles.
    await db.query('grant insert(id),update(id),references(id) on public.incident_regulatory_assessments to public,anon,authenticated,service_role');
    await db.query(source(repairFile));
    for (const name of tables) {
      assert.equal((await db.query("select has_table_privilege('service_role',$1,'SELECT') as allowed", ['public.' + name])).rows[0].allowed, true, name);
      for (const sql of [`insert into public.${name} default values`, `update public.${name} set id=id where false`, `delete from public.${name} where false`, `truncate public.${name}`]) {
        await assert.rejects(service.query(sql), { code: '42501' }, sql);
      }
      assert.deepEqual((await service.query(`select * from public.${name}`)).rows, []);
      for (const role of ['anon', 'authenticated', 'service_role']) {
        const writes = (await db.query("select has_table_privilege($1,$2,'INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER') as table_write,has_any_column_privilege($1,$2,'INSERT,UPDATE,REFERENCES') as column_write", [role, 'public.' + name])).rows[0];
        assert.deepEqual(writes, { table_write: false, column_write: false }, role + ':' + name);
      }
    }
    const rpcAfter = (await db.query("select proname,proowner,prosecdef,proacl::text,md5(pg_get_functiondef(oid)) as definition_hash from pg_proc where proname in ('persist_serious_incident_case_v1','append_serious_incident_record_v1') order by proname")).rows;
    assert.deepEqual(rpcAfter, rpcBefore, 'Migration must preserve canonical SECURITY DEFINER implementation, ownership and grants');
    assert.deepEqual((await service.query('select * from public.incident_reporting_replay')).rows, []);
    for (const role of ['anon', 'authenticated']) {
      const privileges = (await db.query("select has_function_privilege($1,'public.persist_serious_incident_case_v1(jsonb,jsonb,jsonb,uuid,uuid)','EXECUTE') as create_rpc,has_function_privilege($1,'public.append_serious_incident_record_v1(uuid,uuid,text,jsonb,uuid,uuid)','EXECUTE') as append_rpc", [role])).rows[0];
      assert.deepEqual(privileges, { create_rpc: false, append_rpc: false });
    }
  });

  await t.test('actual case RPC rejects an invalid actor and atomically preserves the empty database', async () => {
    await assert.rejects(service.query('select public.persist_serious_incident_case_v1($1,$2,$3,$4,$5)', [scenario.assessment, scenario.screening, scenario.artifacts, stranger, randomUUID()]), /Creating actor must own the incident/);
    for (const name of [...tables, 'trust_architecture_audit_log', 'evidence_graph_nodes', 'trust_memory_index']) assert.equal((await db.query(`select count(*) from public.${name}`)).rows[0].count, '0', name);
  });

  await t.test('actual authorized RPC persists canonical incident, evidence, Replay, graph, memory and required audit', async () => {
    const correlation = randomUUID();
    const result = (await service.query('select public.persist_serious_incident_case_v1($1,$2,$3,$4,$5) as result', [scenario.assessment, scenario.screening, scenario.artifacts, owner, correlation])).rows[0].result;
    assert.equal(result.incidentId, scenario.assessment.id); assert.equal(result.idempotentReplay, false);
    const root = (await service.query('select canonical_case,created_by from public.incident_regulatory_assessments')).rows[0];
    assert.deepEqual(root.canonical_case, scenario.assessment); assert.equal(root.created_by, owner);
    assert.equal(Number((await service.query('select count(*) from public.incident_responsibility_roles')).rows[0].count), scenario.assessment.responsibilityRoles.length);
    assert.equal((await service.query('select count(*) from public.incident_evidence_snapshots')).rows[0].count, '1');
    assert.ok(Number((await service.query('select count(*) from public.incident_reporting_replay')).rows[0].count) > 0);
    for (const name of ['evidence_graph_nodes', 'evidence_graph_edges', 'trust_memory_index']) assert.ok(Number((await db.query(`select count(*) from public.${name}`)).rows[0].count) > 0, name);
    const audit = (await db.query("select action,actor_reference,target_id,correlation_id from public.trust_architecture_audit_log where action='SERIOUS_INCIDENT_OPENED'")).rows;
    assert.deepEqual(audit, [{ action: 'SERIOUS_INCIDENT_OPENED', actor_reference: 'user:' + owner, target_id: scenario.assessment.id, correlation_id: correlation }]);
  });

  await t.test('actual append RPC rejects an unassigned reviewer after repair without creating a decision or audit', async () => {
    const before = (await db.query('select count(*) from public.trust_architecture_audit_log')).rows[0].count;
    const decision = { id: randomUUID(), reviewerRole: 'legal_reviewer', organizationalAuthority: 'unassigned:synthetic', decisionType: 'reporting_decision', decision: 'not authorized', targetState: 'reporting_required' };
    await assert.rejects(service.query('select public.append_serious_incident_record_v1($1,$2,$3,$4,$5,$6)', [tenant, scenario.assessment.id, 'reviewer_decision', decision, stranger, randomUUID()]), /Reviewer assignment required/);
    assert.equal((await service.query('select count(*) from public.incident_reviewer_decisions')).rows[0].count, '0');
    assert.equal((await db.query('select count(*) from public.trust_architecture_audit_log')).rows[0].count, before);
  });
});
