import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import ts from 'typescript';
const require=createRequire(import.meta.url);

test('account language remains scoped through component mount, selection and unmount',()=>{
 const previousDocument=globalThis.document,previousWindow=globalThis.window;
 try{
  for(const [documentLanguage,locale] of [['en','es'],['es','en']]){
   globalThis.document={documentElement:{lang:documentLanguage},cookie:''};let destination,cleanup;
   globalThis.window={location:{href:'https://synthetic.invalid/account/reset-password?token=retained',assign:value=>{destination=value;}}};
   const source=ts.transpileModule(readFileSync('components/account-language-control.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
   const loaded={exports:{}};new Function('require','module','exports',source)(id=>id==='react'?{...require('react'),useEffect:effect=>{cleanup=effect();}}:id==='@/lib/i18n/account'?{ACCOUNT_LOCALE_COOKIE:'cs-account-locale'}:require(id),loaded,loaded.exports);
   const element=loaded.exports.AccountLanguageControl({locale});
   assert.equal(document.documentElement.lang,documentLanguage);
   const select=element.props.children.find(child=>child?.type==='select');select.props.onChange({target:{value:locale}});
   assert.equal(new URL(destination).searchParams.get('lang'),locale);
   assert.equal(new URL(destination).searchParams.get('token'),'retained');
   assert.equal(document.documentElement.lang,documentLanguage);
   cleanup?.();assert.equal(document.documentElement.lang,documentLanguage);
  }
 }finally{if(previousDocument===undefined)delete globalThis.document;else globalThis.document=previousDocument;if(previousWindow===undefined)delete globalThis.window;else globalThis.window=previousWindow;}
});
