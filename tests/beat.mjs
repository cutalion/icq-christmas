// Measure the two rendered hoof positions against the actual Web Audio clock.
// Run on the local build or an explicitly provided hosted URL.
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:391,height:740},hasTouch:true,isMobile:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.addInitScript(()=>{
    const q=window.quality={contacts:[],desync:0};
    const start=AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start=function(when,offset,...extra) {
      if (this.loop && !q.ctx) {
        q.ctx=this.context;
        q.epoch=when-offset;
      }
      return start.call(this,when,offset,...extra);
    };
  });
  const url=process.argv[2]||new URL('../index.html',import.meta.url).href;
  await page.goto(url);
  await page.locator('#mobile-all').tap();
  await page.waitForFunction(()=>quality.ctx?.state==='running');
  const since=await page.evaluate(()=>{
    const q=window.quality;
    const [left,right]=['deer2','deer3'].map(name=>document.querySelector('g[data-actor="'+name+'"]'));
    const read=el=>[el.firstElementChild,el.lastElementChild].map(
      slot=>slot.getAttribute('href')+' '+slot.getAttribute('transform')).join('/');
    const onGround=(el,stage)=>{
      const box=el.getBoundingClientRect();
      return (box.bottom-stage.f)/stage.d>280;
    };
    let last=[true,true];
    const inspect=()=>{
      const now=q.ctx.currentTime-q.epoch;
      if(read(left)!==read(right)) q.desync++;
      const m=document.querySelector('#stage').getScreenCTM();
      const ground=[left.firstElementChild,left.lastElementChild].map(leg=>onGround(leg,m));
      ground.forEach((down,i)=>{
        if (down&&!last[i]) q.contacts.push({time:now,foot:i});
      });
      last=ground;
    };
    q.observer=new MutationObserver(inspect);
    q.observer.observe(left,{subtree:true,attributes:true});
    q.observer.observe(right,{subtree:true,attributes:true});
    inspect();
    return q.ctx.currentTime-q.epoch;
  });
  // Autoplay can start before the tap or even before the load event on a
  // hosted page. Observe 24 complete contacts after attaching the observer.
  const targets=[];
  for (let beat=Math.ceil(since/.375)+1;targets.length<24;beat++) {
    const phase=beat%24;
    if (phase===20 || phase===23) continue; // Mid-air, then a held pose.
    const foot=phase===21?0:phase===22?1:phase%4===3?1:0;
    targets.push({foot,time:beat*.375+1/24});
  }
  await page.waitForFunction(end=>quality.ctx.currentTime-quality.epoch>end,targets.at(-1).time+.2,{timeout:17000});
  const {contacts,desync}=await page.evaluate(()=>{
    quality.observer.disconnect();
    return {contacts:quality.contacts,desync:quality.desync};
  });
  assert.deepEqual(errors,[]);
  assert.equal(desync,0);
  const deltas=[];
  for (const {foot,time:target} of targets) {
    const delta=Math.min(...contacts.filter(hit=>hit.foot===foot).map(hit=>Math.abs(hit.time-target)));
    deltas.push(Math.round(delta*1000));
  }
  const within=deltas.filter(ms=>ms<43).length;
  console.log('Checked',deltas.length,'main contacts •',within,'within one animation frame • max',Math.max(...deltas),'ms');
  if (within!==deltas.length) console.log('Individual deviations in ms',deltas);
  assert.ok(within>=deltas.length-1);
  assert.ok(Math.max(...deltas)<85);
} finally { await browser.close(); }
