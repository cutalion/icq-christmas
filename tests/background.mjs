import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
// Use an empty temporary profile with real tab visibility. Playwright's normal
// test context emulates foreground focus even when a new tab is selected.
const profile=await mkdtemp(join(tmpdir(),'icq-tabs-'));
const chrome=spawn(chromium.executablePath(),['--headless=new','--user-data-dir='+profile,'--remote-debugging-port=0',
  '--remote-debugging-address=127.0.0.1','--no-first-run','--no-default-browser-check','--disable-sync',
  '--disable-background-networking','--disable-component-update','--mute-audio','about:blank'],
  {stdio:['ignore','ignore','pipe']});
const closed = once(chrome,'exit');
let browser;
try {
 let endpoint;
 for await (const line of createInterface({input:chrome.stderr})) {
   if (line.includes('DevTools listening on ')){endpoint=line.split('listening on ')[1];break;}
   if (line.includes('FATAL:')) console.error(line.slice(0,200));
 }
 assert.ok(endpoint,'could not start isolated Chromium');
 browser=await chromium.connectOverCDP(endpoint,{noDefaults:true});
 const [ctx]=browser.contexts();
 const [p]=ctx.pages();
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message))
 await p.addInitScript(()=>{
   Math.random=()=>.18; // Three consecutive two-part animal calls.
   const audit=window.audit={events:[],notes:[],loops:[]};
   document.addEventListener('visibilitychange',()=>audit.events.push(document.visibilityState))
   const connect=AudioNode.prototype.connect
   AudioNode.prototype.connect=function(...args) {
     if (args[0]===this.context.destination) {
       audit.ctx=this.context
       const a=audit.analyser=this.context.createAnalyser()
       a.fftSize=8192
       connect.call(this,a)
       const f=new Float32Array(a.fftSize)
       audit.level=()=>{a.getFloatTimeDomainData(f);return Math.max(...f.map(Math.abs))}
     }
     return connect.apply(this,args)
   }
   const notes=new WeakMap()
   const start=AudioBufferSourceNode.prototype.start
   AudioBufferSourceNode.prototype.start=function(when,offset,...rest) {
     const note={when,hidden:document.hidden};
     if(this.loop) {
       audit.epoch=when-offset;
       audit.loops.push(note);
     } else {
       note.id=({2225:336,18844:301,4650:302,2525:300,4350:299})[this.buffer.length];
       note.tick=Math.round(24*(when-offset-audit.epoch));
       audit.notes.push(note);
       notes.set(this,note);
     }
     return start.call(this,when,offset,...rest)
   }
   const stop=AudioBufferSourceNode.prototype.stop
   AudioBufferSourceNode.prototype.stop=function(...args) {
     const note=notes.get(this);
     // A future note cancelled before it starts is not an audible repeat.
     if(note&&this.context.currentTime<note.when) note.cancelled=true;
     return stop.apply(this,args)
   }
 })
 const url=process.argv[2]||new URL('../index.html',import.meta.url).href
 await p.goto(url)
 await p.locator('#ensemble').click()
 await p.waitForFunction(()=>window.audit.level()>.001)
 const state=()=>p.evaluate(()=>({hidden:document.hidden,events:window.audit.events,state:window.audit.ctx.state,time:window.audit.ctx.currentTime,peak:window.audit.level(),notes:window.audit.notes.length,loops:window.audit.loops.length}))
 const before=await state()
 const other=await ctx.newPage()
 await other.bringToFront()
 await other.waitForTimeout(200)
 const hidden=await state()
 assert.ok(hidden.hidden)
 assert.equal(hidden.state,'running')
 assert.ok(hidden.notes>4)
 assert.equal(hidden.loops,4)
 await other.waitForTimeout(8550)
 const after=await state()
 assert.equal(after.state,'running')
 assert.ok(after.time-before.time>8)
 assert.ok(after.peak>.001)
 assert.ok(after.notes>hidden.notes)
 await p.bringToFront()
 await p.waitForTimeout(250)
 const returned=await state()
 assert.ok(!returned.hidden)
 assert.equal(returned.loops,4)
 assert.ok(returned.peak>.001)
 assert.ok(returned.time>after.time)
 await p.waitForFunction(()=>audit.ctx.currentTime-audit.epoch>11.8);
 const calls=await p.evaluate(()=>audit.notes
   .filter(note=>note.id&&!note.cancelled&&note.tick<288)
   .map(note=>[note.id,note.tick]));
 assert.deepEqual(calls,[[302,49],[302,58],[336,115],[300,157],[300,166],[336,223],[300,265],[300,274]]);
 await p.locator('#pause').click()
 await p.waitForFunction(()=>audit.ctx.state==='suspended')
 const paused=await state()
 await other.bringToFront()
 await other.waitForTimeout(500)
 const manual=await state()
 assert.ok(manual.hidden)
 assert.equal(manual.state,'suspended')
 assert.equal(manual.time,paused.time)
 await p.bringToFront()
 await p.waitForTimeout(150)
 assert.equal((await state()).state,'suspended')
 await p.locator('#resume').click()
 await p.waitForFunction(()=>audit.ctx.state==='running')
 assert.deepEqual(errors,[]);
 console.log('PASS background playback, no repeated or missed solo calls, explicit pause')
}finally{
 await browser?.close();
 chrome.kill('SIGTERM');
 await closed;
 await rm(profile,{recursive:true,force:true,maxRetries:3});
}
