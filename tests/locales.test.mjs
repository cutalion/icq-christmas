import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {COPY, detectLanguage} from '../src/locale.js';

test('browser languages use the first supported region or fall back to English',()=>{
  for (const [tags,goal] of [
    [[], 'en'], [['es-MX'],'es'], [['es-419','en-GB'],'es'], [['es_ES'],'es'],
    [['ru-KZ','en'],'ru'], [['ja-JP','ru-RU'],'ru'], [['fr-FR','ES'],'es'],
    [['zh-Hans-CN','pt'],'en'], [['en-CA','ru'],'en'], [['constructor','__proto__'],'en']
  ]) assert.equal(detectLanguage(tags),goal);
});

test('all controls, nine performers and installed-app names are translated',()=>{
  for(const [lang,copy] of Object.entries(COPY)) {
    assert.deepEqual(Object.keys(copy).sort(),Object.keys(COPY.en).sort());
    assert.equal(new Set(copy.actors).size,9);
    for (const value of Object.values(copy).flat()) assert.ok(value.trim());
    const manifest=JSON.parse(readFileSync(new URL('../dist/manifest'+(lang==='en'?'':'-'+lang)+'.webmanifest',import.meta.url)));
    assert.equal(manifest.lang,lang);
    assert.equal(manifest.name,'ICQ · '+copy.greeting);
    assert.equal(manifest.description,copy.description);
  }
});

test('only the dedicated Telegram page loads an external script',()=>{
  for(const name of ['index.html','dist/index.html','dist/tg/index.html']){
    const html=readFileSync(new URL('../'+name,import.meta.url),'utf8');
    const sdk=[...html.matchAll(/<script.*?src="(https?:\/\/[^"]+)"/g)].map(m=>m[1]);
    if(name==='dist/tg/index.html') {
      assert.equal(sdk.length,1);
      assert.equal(new URL(sdk[0]).hostname,'telegram.org');
    } else assert.deepEqual(sdk,[]);
    assert.doesNotMatch(html,/friendship\.icq\.com|\.swf\b|<object\b/);
  }
});
