import test from 'node:test';
import assert from 'node:assert/strict';
import {renderToStaticMarkup} from 'react-dom/server';
import {harness} from './fixtures/sign-out-session.mjs';
for(const locale of ['en','es'])for(const expanded of [true,false])test('CIPHER '+locale+' '+(expanded?'page':'homepage')+' preserves honest role, assets and localized destinations',async()=>{
 const h=harness({locale}),pageModule=h.load(expanded?'app/cipher/page.tsx':'app/page.tsx'),html=renderToStaticMarkup(await pageModule.default());
 assert.ok(html.includes('CIPHER'));assert.ok(html.includes('MONITOR'));assert.ok(html.includes('cipher-security-hud.png'));
 assert.ok(html.includes(locale==='es'?'solo lectura':'read-only'));assert.ok(html.includes(locale==='es'?'pendiente':'pending'));
 if(expanded){assert.ok(html.includes('<h1 id="cipher-heading"'));assert.ok(html.includes('cipher-security-intelligence.png'));assert.ok(html.includes(locale==='es'?'no está cualificada':'has not been qualified'));}
 else assert.ok(html.includes('href="'+(locale==='es'?'/es':'')+'/cipher"'));
 const {localizedPublicHref}=h.load('lib/i18n/public-locales.ts');assert.equal(localizedPublicHref('/cipher',locale),(locale==='es'?'/es':'')+'/cipher');
 if(expanded){const metadata=await pageModule.generateMetadata();assert.equal(metadata.alternates.languages.en,'/cipher');assert.equal(metadata.alternates.languages.es,'/es/cipher');}
});
