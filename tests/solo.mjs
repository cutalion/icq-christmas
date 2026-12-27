// Check what reaches the real Web Audio sources, including late entry and an
// interrupted double call. No test hooks or alternate clocks in the player.
import assert from 'node:assert/strict';
import {chromium,firefox,webkit} from 'playwright';
import {fileURLToPath} from 'node:url';

const site=process.argv[2] || 'https://card.test/';
const engine=process.argv[3] || 'chromium';
const driver={chromium,firefox,webkit}[engine];
const browser=await driver.launch(driver===chromium ?
  {args:['--autoplay-policy=no-user-gesture-required','--mute-audio']} : {});
async function check(telegram) {
  const route=telegram?'tg/':'';
  const page=await browser.newPage({viewport:{width:393,height:844},hasTouch:true,isMobile:driver!==firefox,locale:'ru-RU'});
  page.setDefaultTimeout(9000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  if (site==='https://card.test/') await page.route('https://card.test/**',r=>{
    if(r.request().resourceType()!=='document') return r.fulfill({status:204});
    return r.fulfill({path:fileURLToPath(new URL('../dist/'+route+'index.html',import.meta.url))});
  });
  if (telegram) await page.route('https://telegram.org/**',r=>r.fulfill({
    contentType:'application/javascript',
    body:'window.Telegram={WebApp:{platform:"android",isVersionAtLeast:()=>false,ready(){},expand(){},onEvent(){}}};'
  }));
  await page.addInitScript(()=>{
    // Choose the four different original animal voices, in order 301, 302, 300, 299.
    Math.random=()=>.00001;
    const monitor=window.monitor={events:[],ended:[]};
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(when,offset,...rest) {
      if (this.loop) {
        if(this.buffer.duration===18) monitor.time=()=>this.context.currentTime-(when-offset);
      } else {
        const id=({2225:336,18844:301,4650:302,2525:300,4350:299})[this.buffer.length];
        const tick=Math.round(24*(monitor.time()+when-this.context.currentTime-offset+(id===299&&offset>=8700/44100?8700/44100:0)));
        monitor.events.push([id,tick]);
        this.addEventListener('ended',()=>monitor.ended.push([id,monitor.time()]));
      }
      return start.call(this,when,offset,...rest);
    };
  });
  await page.goto(site+route);
  await page.locator('body.ready').waitFor();
  // A tap on the empty sky unlocks Web Audio where autoplay is unavailable.
  if (driver!==chromium) await page.touchscreen.tap(121,91);
  const at=sec=>page.waitForFunction(sec=>monitor.time?.()>=sec,sec);
  const tap=async (actor,active)=>{
    const button=page.locator('rect[data-actor="'+actor+'"]');
    const box=await button.boundingBox();
    await page.touchscreen.tap(box.x+box.width/2,box.y+box.height/2);
    assert.equal(await button.getAttribute('aria-pressed'),String(active));
  };
  await at(4.05);
  await tap('deer8',true);
  await tap('deer5',true);
  assert.ok(await page.evaluate(()=>monitor.time()<4.5),'late entrance within the first phrase');
  await at(6.75);
  if(telegram) {
    await tap('deer5',false); // Stop a long sound while it is audible.
    await at(7.4);
    assert.ok(await page.evaluate(()=>monitor.ended.some(([id,t])=>id===301&&t<7.3)));
    await tap('deer5',true);
  }
  await at(11.13);
  if(telegram) {
    await tap('deer5',false); // Cancel the second half of the call.
    await at(11.8);
    await tap('deer5',true);
    await at(13.31);
    await tap('deer8',false); // Stop during the wind-up.
    await at(14.11);
    await tap('deer8',true);
  }
  await at(16.4);
  await at(21.1);
  const expected=[[336,115],[301,157],[336,223],[302,265]];
  if (!telegram) expected.push([302,274],[336,331]);
  expected.push([300,373],[300,382],[336,439],[299,481],[299,490]);
  const actual=await page.evaluate(()=>monitor.events);
  assert.deepEqual(actual,expected);
  assert.deepEqual(errors,[]);
  console.log('PASS',engine,telegram?'tg with interruptions':'web steady playback',actual.map(([id,tick])=>id+'@'+(tick/24).toFixed(3)).join(' '));
  await page.close();
}
try {await Promise.all([check(false),check(true)]);} finally {await browser.close();}
