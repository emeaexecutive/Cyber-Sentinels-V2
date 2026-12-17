import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
test('global registry read policies retain RLS, deny writes, and expire with the existing binding',async()=>{
 assert.equal(process.env.TENENTE_LOCAL_PG_PORT,'55473');
 const suffix=randomUUID().replaceAll('-',''),database='registry_test_'+suffix,role='registry_reader_'+suffix;
 const settings={host:'127.0.0.1',port:55473,user:'postgres',database:'postgres'},admin=new pg.Client(settings);await admin.connect();let db;
 try {
  await admin.query('create role '+role+' nologin');await admin.query('create database '+database);db=new pg.Client({...settings,database});await db.connect();
  await db.query(`create schema qualification31;create table qualification31.bindings(tenant_id uuid,expires_at timestamptz);insert into qualification31.bindings values ('04d9e415-235b-4e73-b394-4c856a3e51d4',now()+interval '1 hour');create function qualification31.bound() returns qualification31.bindings language sql security definer set search_path='' as 'select b from qualification31.bindings b where b.expires_at>clock_timestamp()';create table public.trust_domain_versions(domain_key text,active boolean);insert into public.trust_domain_versions select 'domain-'||i,true from generate_series(1,10) i;alter table public.trust_domain_versions enable row level security;grant usage on schema qualification31 to ${role};grant select on public.trust_domain_versions to ${role}`);
  await db.query('set role '+role);assert.equal((await db.query('select count(*)::int n from public.trust_domain_versions')).rows[0].n,0);await db.query('reset role');
  const policy=`using ((qualification31.bound()).tenant_id is not null)`;
  await db.query(`create policy qualification31_allow on public.trust_domain_versions for select to ${role} ${policy};create policy qualification31_bound on public.trust_domain_versions as restrictive for select to ${role} ${policy}`);
  await db.query('set role '+role);assert.equal((await db.query('select count(*)::int n from public.trust_domain_versions')).rows[0].n,10);await assert.rejects(db.query("insert into public.trust_domain_versions values ('bad',true)"),{code:'42501'});await assert.rejects(db.query('update public.trust_domain_versions set active=false'),{code:'42501'});
  await db.query('reset role');await db.query("update qualification31.bindings set expires_at=now()-interval '1 hour'");await db.query('set role '+role);assert.equal((await db.query('select count(*)::int n from public.trust_domain_versions')).rows[0].n,0);
 } finally {if(db)await db.end();await admin.query('drop database if exists '+database);await admin.query('drop role if exists '+role);await admin.end();}
});
