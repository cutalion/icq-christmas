// Test real Chromium autoplay policy decisions and inspect the signal sent to
// the output bus, without starting a bot, sending messages, or feeding audio.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {fileURLToPath} from 'node:url';

const site=process.argv[2]||'https://card.test/';
for(const allow of [true,false]) {
  const policy=allow?'no-user-gesture-required':'document-user-activation-required';
  const browser=await chromium.launch({args:['--autoplay-policy='+policy,'--mute-audio']});
  try {
    for (const version of ['web','tg']) for (const first of allow?['listen']:['zoom','mute']) {
      const telegram=version==='tg';
      const page=await browser.newPage({viewport:{width:393,height:740},hasTouch:true,isMobile:true,locale:'ru-RU'});
      page.setDefaultTimeout(6000);
      const errors=[];
      page.on('pageerror',e=>errors.push(String(e)));
      if(site==='https://card.test/') await page.route('https://card.test/**',r=>{
        const file=telegram?'tg/index.html':'index.html';
        if(r.request().resourceType()!=='document')return r.fulfill({status:204});
        return r.fulfill({path:fileURLToPath(new URL('../dist/'+file,import.meta.url))});
      });
      if (telegram) await page.route('https://telegram.org/**',route=>route.fulfill({
        contentType:'application/javascript',
        body:"window.Telegram={WebApp:{platform:'android',isVersionAtLeast:()=>false,ready(){},expand(){},onEvent(){}}};"
      }));
      await page.addInitScript(()=>{
        window.testAudio={loops:0,peak:()=>0};
        const connect=AudioNode.prototype.connect;
        AudioNode.prototype.connect=function(...args) {
          if(args[0]===this.context.destination) {
            const a=this.context.createAnalyser();
            const samples=new Float32Array(a.fftSize);
            connect.call(this,a);
            testAudio.peak=()=>{
              a.getFloatTimeDomainData(samples);
              return Math.max(...samples.map(Math.abs));
            };
          }
          return connect.apply(this,args);
        };
        const play=AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start=function(when,offset,...extra){
          if (this.loop) {
            testAudio.loops++;
            if (this.buffer.duration===18) testAudio.phase=offset;
          }
          return play.call(this,when,offset,...extra);
        };
      });
      await page.goto(site+(telegram?'tg/':''));
      await page.locator('body.ready').waitFor();
      const button=page.locator('#mobile-sound');
      assert.equal(await button.getAttribute('aria-pressed'),'true');
      await page.waitForTimeout(750);
      const loops=()=>page.evaluate(()=>testAudio.loops);
      const signal=()=>page.waitForFunction(()=>testAudio.peak()>.002);
      assert.ok(await page.locator('#house-title use[href]').count(),'animation clock must be running');
      if (allow) {
        await signal();
        assert.equal(await loops(),4);
        assert.ok(await page.evaluate(()=>testAudio.phase<.5));
      } else {
        assert.equal(await loops(),0,'policy should defer the graph');
        if (first==='mute') {
          await button.tap();
          assert.equal(await button.getAttribute('aria-pressed'),'false');
          await page.locator('#mobile-all').tap();
          await page.waitForTimeout(100);
          assert.equal(await page.evaluate(()=>testAudio.peak()),0);
          await button.tap();
        } else await page.locator('#overview').tap();
        await signal();
        assert.equal(await loops(),4);
        assert.ok(await page.evaluate(()=>testAudio.phase>.6),'join the existing animation clock');
      }
      await button.tap();
      await page.waitForFunction(()=>testAudio.peak()<.00001);
      await page.locator('#more').tap();
      await page.locator('#mobile-restart').tap();
      await page.waitForTimeout(200);
      assert.equal(await button.getAttribute('aria-pressed'),'false');
      assert.ok(await page.evaluate(()=>testAudio.peak()<.00001));
      assert.deepEqual(errors,[]);
      console.log('PASS',version,policy,first);
      await page.close();
    }
  } finally { await browser.close(); }
}
