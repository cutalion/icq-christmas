// Test the hosted build with a private, synthetic origin or a deployed site.
// The share sheet is captured entirely in the test page.
import {chromium,webkit,firefox} from 'playwright';
import assert from 'node:assert/strict';
import {COPY} from '../src/locale.js';
import {fileURLToPath} from 'node:url';

const base=process.argv[2]||'https://card.test/';
const local=base==='https://card.test/';
const engines={chromium,webkit,firefox};
const files=new Map(['index.html','share.jpg','manifest.webmanifest','manifest-ru.webmanifest','manifest-es.webmanifest',
                     'icon-180.png','icon-192.png','icon-512.png'].map(name=>['/'+name,fileURLToPath(new URL('../dist/'+name,import.meta.url))]));
files.set('/',files.get('/index.html'));

async function pageFor(browser,engine,locale) {
  const page=await browser.newPage({viewport:{width:393,height:740},hasTouch:true,isMobile:engine!=='firefox',locale});
  page.errors=[];
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>page.errors.push(e.message));
  if (local) await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if (url.origin+'/'!==base||!files.has(url.pathname)) {
      page.errors.push('unexpected request '+url);
      return route.abort();
    }
    return route.fulfill({path:files.get(url.pathname)});
  });
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'share',{value:async data=>{window.shared=data}});
  });
  await page.goto(base);
  await page.locator('body.ready').waitFor();
  return page;
}

async function language(page,lang) {
  const t=COPY[lang];
  assert.equal(await page.locator('html').getAttribute('lang'),lang);
  assert.equal(await page.title(),'ICQ · '+t.greeting);
  assert.equal(await page.locator('meta[name=description]').getAttribute('content'),t.description);
  assert.equal(await page.locator('#language-code').textContent(),lang.toUpperCase());
  assert.equal(await page.locator('#more').getAttribute('aria-label'),t.menu);
  assert.equal(await page.locator('#mobile-share span').textContent(),t.share);
  assert.equal(await page.locator('#local-manifest').getAttribute('href'),'/manifest'+(lang==='en'?'':'-'+lang)+'.webmanifest');
  assert.deepEqual(await page.locator('rect.actor').evaluateAll(nodes=>nodes.map(e=>e.getAttribute('aria-label'))),t.actors);
}

async function pin(page) {
  return page.evaluate(()=>{
    const flower=document.getElementById('house-flower').getScreenCTM();
    const letter=document.querySelector('#house-title use[href]').getScreenCTM();
    const m=flower.inverse().multiply(letter);
    return {relative:[m.a,m.b,m.c,m.d,m.e,m.f],x:letter.e,scale:letter.a};
  });
}
async function checkPin(page,from,zoom=false) {
  const next=await pin(page);
  if (zoom) assert.ok(Math.abs(next.scale-from.scale)>.04,'test must change the visible scale');
  else assert.ok(Math.abs(next.x-from.x)>8,'test must move the facade');
  assert.ok(next.relative.every((v,i)=>Math.abs(v-from.relative[i])<.003),'inscription moved relative to ICQ flower');
}
async function scrub(page,right) {
  const r=await page.locator('#rail').boundingBox();
  await page.touchscreen.tap(right?r.x+r.width-1:r.x+1,r.y+r.height/2);
}
async function titleReady(page,lang,greeting) {
  const href='#'+(lang==='en'?'s':lang)+(greeting?'29':'16');
  await page.waitForFunction(href=>{
    const title=document.querySelector('#house-title use');
    return title?.getAttribute('href')===href&&!title.hasAttribute('opacity');
  },href);
}

for (const [engine,driver] of Object.entries(engines)) {
  const browser=await driver.launch();
  try {
    for(const [locale,lang] of [['ru-RU','ru'],['es-MX','es'],['ja-JP','en']]) {
      const page=await pageFor(browser,engine,locale);
      await language(page,lang);
      assert.equal(await page.locator('#mobile-all span').textContent(),COPY[lang].all);
      await titleReady(page,lang,false);
      const welcome=await page.locator('#house-title').boundingBox();
      assert.ok(welcome.x>=0&&welcome.x+welcome.width<=393,'first prompt fits '+locale);
      assert.equal(await page.locator('#fit').textContent(),'100%');
      assert.equal(await page.locator('#rail').isVisible(),false);
      const initial=await pin(page);
      await page.locator('#overview').tap();
      await checkPin(page,initial,true);
      const start=await pin(page);
      await scrub(page,false);
      await checkPin(page,start);
      await page.locator('#mobile-all').tap();
      await titleReady(page,lang,true);
      const after=await pin(page);
      await scrub(page,true);
      await checkPin(page,after);
      await page.locator('#overview').tap();
      await checkPin(page,after,true);
      assert.equal(await page.locator('#mobile-all span').textContent(),COPY[lang].stop);
      await page.locator('#more').tap();
      await page.locator('#mobile-share').tap();
      const payload=await page.evaluate(()=>window.shared);
      assert.equal(payload.url,base);
      assert.equal(payload.text,COPY[lang].shareText);
      const alt=lang==='es'?'ru':'es';
      await page.locator('#language').selectOption(alt);
      await language(page,alt);
      await titleReady(page,alt,true);
      assert.equal(await page.locator('.actor[aria-pressed="true"]').count(),9);
      await page.reload();
      await page.locator('body.ready').waitFor();
      await language(page,alt);
      await page.locator('#more').tap();
      await page.locator('#language').selectOption('auto');
      await language(page,lang);
      await page.locator('#close').tap();
      await page.evaluate(()=>{
        Object.defineProperty(navigator,'languages',{value:['pt-BR','es-AR','ru-RU']});
        window.dispatchEvent(new Event('languagechange'));
      });
      await language(page,'es');
      assert.deepEqual(page.errors,[]);
      console.log('PASS',engine,locale,'→',lang,'pinned sign, share, manual selection and languagechange');
      await page.close();
    }
  } finally { await browser.close(); }
}
