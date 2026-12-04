import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {RESTRICTED_POSTGRES_PRIVILEGE_CHECK} from '../lib/qualification/restricted-postgres-connection.ts';

test('actual PostgreSQL column-only direct and PUBLIC grants block both preflight and runtime',async()=>{
 const config={host:'127.0.0.1',port:Number(process.env.NATIVE_CURRENT_PG_PORT??55643),user:'postgres',password:process.env.NATIVE_CURRENT_PG_PASSWORD,database:'postgres'};
 assert.ok(config.port===55643||(config.port===5432&&process.env.CI==='true'));
 const admin=new pg.Client(config);await admin.connect();const database='restricted_columns_'+randomUUID().replaceAll('-','');let db;const created=[];
 try{
  for(const role of ['execution20_gateway_login','execution20_gateway_owner'])if(!(await admin.query('select 1 from pg_roles where rolname=$1',[role])).rowCount){await admin.query(`create role ${role} nologin nosuperuser nobypassrls nocreatedb nocreaterole noreplication`);created.push(role);}
  await admin.query(`create database ${database}`);db=new pg.Client({...config,database});await db.connect();
  await db.query('create table public.column_boundary(secret text); grant usage on schema public to execution20_gateway_login');
  const check=async()=>{await db.query('set session authorization execution20_gateway_login');try{return (await db.query(RESTRICTED_POSTGRES_PRIVILEGE_CHECK)).rows[0].restricted;}finally{await db.query('reset session authorization');}};
  assert.equal(await check(),true);
  const sql=readFileSync('security/qualification/effective-privilege-gate.sql','utf8');
  for(const grantee of ['public','execution20_gateway_login'])for(const privilege of ['SELECT','INSERT','UPDATE','REFERENCES']){
   await db.query(`grant ${privilege}(secret) on public.column_boundary to ${grantee}`);
   try{
    assert.equal((await db.query("select has_table_privilege('execution20_gateway_login','public.column_boundary',$1) as allowed",[privilege])).rows[0].allowed,false,'regression must use column-only grants');
    assert.equal(await check(),false,`${grantee} ${privilege} runtime`);
    const result=await db.query(sql);const rows=result.flatMap(part=>part.rows);assert.ok(rows.some(row=>row.relname==='column_boundary'),`${grantee} ${privilege} preflight`);
   }finally{await db.query(`revoke ${privilege}(secret) on public.column_boundary from ${grantee}`);}
   assert.equal(await check(),true);
  }
  // A restricted login can create temporary tables. Catalog preflights must
  // still detect the real column grant when pg_temp has empty catalog lookalikes.
  await db.query('set session authorization execution20_gateway_login');
  try{for(const catalog of ['pg_class','pg_namespace','pg_proc','pg_roles','pg_auth_members'])await db.query(`create temporary table ${catalog} as select * from pg_catalog.${catalog} with no data`);}
  finally{await db.query('reset session authorization');}
  await db.query('grant select(secret) on public.column_boundary to public');
  assert.equal(await check(),false);
  const shadowed=await db.query(sql);
  assert.ok(shadowed.flatMap(part=>part.rows).some(row=>row.relname==='column_boundary'));
  await db.query('revoke select(secret) on public.column_boundary from public');
  for(const catalog of ['pg_class','pg_namespace','pg_proc','pg_roles','pg_auth_members'])await db.query(`drop table pg_temp.${catalog}`);
  assert.equal(await check(),true);
 }finally{await db?.end();await admin.query(`drop database if exists ${database} with (force)`);for(const role of created)await admin.query(`drop role ${role}`);await admin.end();}
});
