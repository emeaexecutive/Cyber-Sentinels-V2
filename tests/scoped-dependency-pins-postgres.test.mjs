import assert from 'node:assert/strict';
import test from 'node:test';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
const paths=['scoped-application.sql','scoped-application-activate.sql','pin-staging-admin-capability.sql'];
const scripts=await Promise.all(paths.map(p=>readFile(new URL('../security/qualification/'+p,import.meta.url),'utf8')));
const checks=scripts.map(s=>s.split('\n').find(l=>l.includes("raise exception 'SCOPED_FUNCTION_DEPENDENCY_DRIFT'")).trim());
assert.ok(checks.every(s=>s===checks[0]));
test('real PostgreSQL dependency pins work without schema USAGE and reject body, owner and missing-function drift',async()=>{
 assert.equal(process.env.TENENTE_LOCAL_PG_PORT,'55473');
 const suffix=randomUUID().replaceAll('-',''),database='pin_test_'+suffix,role='pin_reader_'+suffix;
 const settings={host:'127.0.0.1',port:55473,user:'postgres',database:'postgres'};
 const admin=new pg.Client(settings);await admin.connect();let db;
 try {
  await admin.query('create role '+role+' nologin');await admin.query('create database '+database);
  db=new pg.Client({...settings,database});await db.connect();
  await db.query(`create schema auth; create schema qualification31; create function auth.uid() returns integer language sql as 'select 1'; create function auth.uid(integer) returns integer language sql as 'select 2'; create table qualification31.function_dependencies(signature text,definition_sha256 text,owner_name text); insert into qualification31.function_dependencies select 'auth.uid()',encode(sha256(convert_to(pg_get_functiondef('auth.uid()'::regprocedure),'UTF8')),'hex'),'postgres'; grant usage on schema qualification31 to ${role}; grant select on qualification31.function_dependencies to ${role}`);
  const acl=await db.query("select nspacl::text from pg_namespace where nspname='auth'");
  await db.query('set role '+role);
  await assert.rejects(db.query("select to_regprocedure('auth.uid()')"),{code:'42501'});
  const check=checks[0].trim();
  const verify=()=>db.query('do $$ begin '+check+' end $$');
  await verify();assert.equal((await db.query("select has_schema_privilege(current_user,'auth','USAGE') allowed")).rows[0].allowed,false);
  await db.query('reset role');await db.query("create or replace function auth.uid() returns integer language sql as 'select 9'");await db.query('set role '+role);
  await assert.rejects(verify(),/SCOPED_FUNCTION_DEPENDENCY_DRIFT/);
  await db.query('reset role');await db.query("update qualification31.function_dependencies set definition_sha256=encode(sha256(convert_to(pg_get_functiondef('auth.uid()'::regprocedure),'UTF8')),'hex'),owner_name='wrong_owner'");await db.query('set role '+role);
  await assert.rejects(verify(),/SCOPED_FUNCTION_DEPENDENCY_DRIFT/);
  await db.query('reset role');await db.query('drop function auth.uid()');await db.query('set role '+role);
  await assert.rejects(verify(),/SCOPED_FUNCTION_DEPENDENCY_DRIFT/);
  await db.query('reset role');assert.deepEqual((await db.query("select nspacl::text from pg_namespace where nspname='auth'")).rows,acl.rows);
 } finally {if(db)await db.end();await admin.query('drop database if exists '+database);await admin.query('drop role if exists '+role);await admin.end();}
});
