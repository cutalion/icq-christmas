// Real browsers, including genuine two-contact gestures through Chromium CDP.
// Run with npm run test:browser [-- chromium webkit firefox].
import {chromium,webkit,firefox} from 'playwright';
import assert from 'node:assert/strict';
const entry = new URL('../index.html',import.meta.url).href;
const engines = {chromium, webkit, firefox};
const selected = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(engines);
// The rendered SVG now includes extra content outside the visible surface.
const fit = page => page.evaluate(()=>{
  const rect=document.querySelector('#surface').getBoundingClientRect();
  const matrix=document.querySelector('#stage').getScreenCTM();
  return [(rect.left-matrix.e)/matrix.a,(rect.top-matrix.f)/matrix.d,rect.width/matrix.a,rect.height/matrix.d];
});
const active = page => page.locator('.actor[aria-pressed="true"]').evaluateAll(nodes=>nodes.map(n=>n.dataset.actor));
const center = async locator => {
  const b = await locator.boundingBox();
  return {x:b.x+b.width/2,y:b.y+b.height/2};
};

async function open(browser,engine,mobile) {
  const options = mobile ? {viewport:{width:390,height:844}, isMobile:engine!=='firefox', hasTouch:true,
                            deviceScaleFactor:2} : {viewport:{width:1250,height:820}};
  const context = await browser.newContext({...options,offline:engine!=='webkit'});
  const page = await context.newPage();
  await page.route(/^https?:/,route=>route.abort());
  const errors = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror',err=>errors.push(String(err)));
  page.on('console',msg=>{ if (['error','warning'].includes(msg.type())) errors.push(msg.text().slice(0,180)); });
  page.on('request',req=>{if (/^https?:/.test(req.url())) errors.push('external request '+req.url());});
  // Inspect the actual audio graph from the outside. Do not replace playback.
  await page.addInitScript(()=>{
    const qa = window.qa = {loops:[],notes:[]};
    const connect = AudioNode.prototype.connect;
    AudioNode.prototype.connect = function(...args) {
      if (args[0] === this.context.destination) {
        qa.ctx=this.context;
        qa.analyser=this.context.createAnalyser();
        qa.analyser.fftSize=2048;
        connect.call(this,qa.analyser);
      }
      return connect.apply(this,args);
    };
    const original = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function(when,offset,...args) {
      (this.loop ? qa.loops : qa.notes).push({duration:this.buffer?.duration,when,offset});
      return original.call(this,when,offset,...args);
    };
    qa.peak=()=>{
      if (!qa.analyser) return 0;
      const v=new Float32Array(qa.analyser.fftSize);
      qa.analyser.getFloatTimeDomainData(v);
      return Math.max(...v.map(Math.abs));
    };
  });
  await page.goto(entry);
  await page.waitForFunction(()=>document.querySelectorAll('rect.actor').length===9);
  await page.waitForTimeout(180);
  assert.deepEqual(await active(page),['santa']);
  assert.equal(await page.locator('#credit').innerText(),'Copyright © 2002 ICQ Inc. All Rights Reserved');
  assert.equal(await page.locator('#credit').isVisible(),true);
  assert.deepEqual(errors,[]);
  return {page,context,errors};
}

async function verifySound(page) {
  await page.waitForFunction(()=>window.qa.peak()>.002);
  const loops = await page.evaluate(()=>window.qa.loops);
  assert.equal(loops.length,4);
  assert.deepEqual(loops.map(n=>n.duration).sort((a,b)=>a-b),[9,9,9,18]);
  assert.equal(new Set(loops.map(n=>n.when)).size,1);
  const phases=loops.map(n=>n.offset%9);
  assert.ok(phases.every(p=>Math.abs(p-phases[0])<.00001));
}

async function desktop(browser,engine) {
  const {page,context,errors}=await open(browser,engine,false);
  try {
    assert.equal(await page.locator('header').isVisible(),true);
    assert.equal(await page.locator('#mobile-ui').isVisible(),false);
    const click = async name => {
      const {x,y} = await center(page.locator('rect[data-actor="'+name+'"]'));
      await page.mouse.click(x,y);
    };
    await click('deer2');
    assert.deepEqual(await active(page),['deer2','santa']);
    await verifySound(page);
    await click('deer2');
    assert.deepEqual(await active(page),['santa']);
    await page.locator('#ensemble').click();
    assert.equal((await active(page)).length,9);
    await page.waitForFunction(()=>window.qa.notes.length>0);
    await page.locator('#audio').click();
    await page.waitForFunction(()=>window.qa.peak()<.00001);
    await click('deer3');
    await page.waitForTimeout(140);
    assert.ok(await page.evaluate(()=>window.qa.peak() < 1e-6));
    await page.locator('#audio').click();
    await page.waitForFunction(()=>window.qa.peak()>.002);
    await page.locator('#pause').click();
    await page.waitForFunction(()=>window.qa.ctx.state==='suspended');
    const paused = await page.evaluate(()=>window.qa.ctx.currentTime);
    await page.waitForTimeout(160);
    assert.equal(await page.evaluate(()=>window.qa.ctx.currentTime),paused);
    await page.locator('#resume').click();
    await page.waitForFunction(()=>window.qa.ctx.state==='running');
    await page.locator('#restart').click();
    assert.deepEqual(await active(page),['santa']);
    assert.equal(await page.evaluate(()=>window.qa.loops.length),8);
    await page.keyboard.press('8');
    assert.deepEqual(await active(page),['santa','deer4']);
    await page.keyboard.press('8');
    await page.locator('#plus').click();
    assert.ok((await fit(page))[2]<500);
    await page.locator('#fit').click();
    assert.ok((await fit(page))[2]>499);
    const xy=await center(page.locator('#surface'));
    await page.mouse.move(xy.x,xy.y);
    await page.mouse.wheel(0,-160);
    await page.waitForFunction(()=>document.querySelector('#surface').getBoundingClientRect().width/document.querySelector('#stage').getScreenCTM().a<499);
    const before=(await fit(page))[0];
    await page.mouse.down();
    await page.mouse.move(xy.x-110,xy.y,{steps:6});
    await page.mouse.up();
    assert.ok((await fit(page))[0]>before);
    assert.deepEqual(await active(page),['santa']);
    await page.locator('#fullscreen').click();
    await page.locator('#restore').waitFor({state:'visible'});
    await page.locator('#restore').click();
    await page.locator('#fullscreen').waitFor({state:'visible'});
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}

async function gestures(page,context) {
  const session=await context.newCDPSession(page);
  const send=(type,points)=>session.send('Input.dispatchTouchEvent',{
    type,touchPoints:points.map(([x,y],i)=>({x:Math.round(x),y:Math.round(y),id:i+1,radiusX:3,radiusY:3,force:.7}))
  });
  const box = await page.locator('#surface').boundingBox();
  const x=box.x+box.width*.43, y=box.y+box.height/2;
  const before = await fit(page);
  const anchor=before[0]+before[2]*.43;
  await send('touchStart',[[x-49,y],[x+49,y]]);
  for(let i=1;i<=7;i++) await send('touchMove',[[x-49-5*i,y],[x+49+5*i,y]]);
  await send('touchEnd',[]);
  await page.waitForTimeout(130);
  const big=await fit(page);
  assert.ok(big[2]<before[2]*.68, 'pinch zooms in');
  assert.ok(Math.abs(big[0]+big[2]*.43-anchor)<1.1,'pinch stays anchored');
  assert.deepEqual(await active(page),['santa']);
  await send('touchStart',[[x,y]]);
  for(let i=1;i<=6;i++) await send('touchMove',[[x-20*i,y]]);
  await send('touchEnd',[]);
  await page.waitForTimeout(320);
  const right=await fit(page);
  assert.ok(right[0]>big[0]+20,'single finger drag pans');
  assert.deepEqual(await active(page),['santa']);
  await send('touchStart',[[x-110,y],[x+110,y]]);
  for(let i=1;i<=9;i++) await send('touchMove',[[x-110+i*11,y],[x+110-i*11,y]]);
  await send('touchEnd',[]);
  await page.waitForTimeout(130);
  assert.ok((await fit(page))[2]>499.9,'pinch to overview');
  assert.deepEqual(await active(page),['santa']);
  await page.locator('#overview').tap();
  await send('touchStart',[[x,y]]);
  await send('touchCancel',[]);
  assert.deepEqual(await active(page),['santa']);
  const rail=await page.locator('#rail').boundingBox();
  await page.touchscreen.tap(rail.x+1,rail.y+rail.height/2);
  assert.ok(Math.abs((await fit(page))[0])<.01,'left edge reachable');
  await page.touchscreen.tap(rail.x+rail.width-1,rail.y+rail.height/2);
  const last=await fit(page);
  assert.ok(Math.abs(last[0]+last[2]-500)<.01,'right edge reachable');
  assert.deepEqual(await active(page),['santa']);
  await session.detach();
}

async function mobile(browser,engine) {
  const {page,context,errors}=await open(browser,engine,true);
  try {
    assert.equal(await page.locator('header').isVisible(),false);
    assert.equal(await page.locator('#mobile-ui').isVisible(),true);
    assert.ok((await fit(page))[2]>499.9);
    assert.equal(await page.locator('#fit').textContent(),'100%');
    if(engine==='chromium') await gestures(page,context);
    else await page.locator('#overview').tap();
    assert.ok(Math.abs((await fit(page))[2]-250)<.03);
    await page.locator('#overview').tap();
    assert.ok((await fit(page))[2]>499.9);
    const buttons=await page.locator('rect.actor').all();
    for (const button of buttons) {
      const pt=await center(button);
      const was=await button.getAttribute('aria-pressed');
      await page.touchscreen.tap(pt.x,pt.y);
      assert.notEqual(await button.getAttribute('aria-pressed'),was,await button.getAttribute('data-actor'));
      await page.touchscreen.tap(pt.x,pt.y);
      assert.equal(await button.getAttribute('aria-pressed'),was);
    }
    assert.deepEqual(await active(page),['santa']);
    await verifySound(page);
    await page.locator('#mobile-all').tap();
    assert.equal((await active(page)).length,9);
    await page.locator('#mobile-all').tap();
    assert.equal((await active(page)).length,0);
    await page.locator('#more').tap();
    await page.locator('#mobile-restart').tap();
    assert.deepEqual(await active(page),['santa']);
    await page.locator('#more').tap();
    await page.locator('#mobile-pause').tap();
    await page.locator('#resume').tap();
    await page.setViewportSize({width:844,height:390});
    await page.waitForTimeout(250);
    assert.ok((await fit(page))[2]>499);
    await page.locator('#mobile-all').tap();
    assert.equal((await active(page)).length,9);
    await page.setViewportSize({width:390,height:844});
    await page.waitForTimeout(250);
    assert.ok((await fit(page))[2]>499.9);
    assert.equal((await active(page)).length,9);
    assert.deepEqual(errors,[]);
  } finally {await context.close();}
}
for(const engine of selected) {
  const browser=await engines[engine].launch();
  try {
    await mobile(browser,engine);
    console.log('PASS',engine,'touch, zoom, rotation, menu, sound');
    await desktop(browser,engine);
    console.log('PASS',engine,'mouse, keyboard, fullscreen, playback');
  }finally{await browser.close();}
}
