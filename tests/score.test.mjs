import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import {Score, ORDER, TRACKS, FPS} from '../src/score.js';
const assets = new URL('../assets/',import.meta.url);
const scene = JSON.parse(readFileSync(new URL('scene.json',assets)));
const create = (seed=.4) => new Score(scene,()=>seed);

test('the complete cast, sample trims and vector references are present',()=>{
  const model = create();
  assert.deepEqual(Object.keys(model.actors).sort(),[...ORDER].sort());
  assert.equal(Object.keys(scene.samples).length,12);
  assert.equal(scene.actors.length,9);
  const raw=readFileSync(new URL('audio.pcm',assets));
  const art=readFileSync(new URL('art.svg',assets),'utf8');
  const ids = new Set([...art.matchAll(/id="(.+?)"/g)].map(m=>m[1]));
  for(const [,ref] of art.matchAll(/href="#(.+?)"/g)) assert.ok(ids.has(ref),ref);
  for (const clip of Object.values(scene.clips)) {
    for (const [,id] of Object.values(clip.changes).flat()) {
      if (id) assert.ok(ids.has('s'+id) || scene.clips[id], 'sprite '+id);
    }
  }
  for(const [id,[start,length,rate]] of Object.entries(scene.samples)) {
    const sample=raw.subarray(start*2,(start+length)*2);
    assert.equal(sample.length,2*length);
    assert.ok(sample.some(n=>n>22));
    if(Object.values(TRACKS).includes(+id)) assert.equal(length/rate,+id===3?18:9);
  }
});

test('only Santa starts on and the opening message waits for an interaction',()=>{
  const game=create();
  game.advance(200);
  assert.deepEqual(ORDER.filter(n=>game.actors[n].on),['santa']);
  assert.equal(game.greeting.frame,27);
  game.toggle('deer2');
  game.advance(202);
  assert.equal(game.greeting.frame,67);
  game.toggle('deer3');
  game.advance(207);
  assert.equal(game.greeting.frame,67);
});

test('the permanent credit survives without either promotional animation',()=>{
  const game=create();
  game.advance(2);
  game.toggle('deer7');
  for (const time of [4,20,35,50,65,80,86,180,601]) {
    game.advance(time);
    assert.equal(game.greeting.frame,67);
  }
  assert.equal(scene.clips[66].length,67);
  const output=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.match(output,/Copyright © 2002 ICQ Inc. All Rights Reserved/);
  assert.doesNotMatch(output,/friendship[.]icq[.]com|promoIn|promoOut|logoIn|logoOut|id="s(43|47|49|50|54|59|65)"/i);
});

test('the tap dancers join in phase even from an intro or held pose',()=>{
  for(const t of [.02,.24,.9,6.98,7.17,7.78,7.85,8.55,9,13.7]) {
    const game=create();
    game.toggle('deer3');
    game.advance(t);
    game.toggle('deer2');
    for(let step=0; step<300; step++) {
      game.step(()=>{});
      assert.equal(game.actors.deer2.frame,game.actors.deer3.frame);
      assert.equal(game.actors.deer2.mode,game.actors.deer3.mode);
    }
  }
});

test('special effects keep their phrase positions across long dropped frames',()=>{
  const game=create();
  const hits={};
  game.ensemble();
  game.advance(180,(event,when,name)=>{(hits[name]??=[]).push([event.id,Math.round(when*FPS)])});
  for(const [name,id,period,count] of [['deer6',6,9,20],['deer4',246,9,20],['deer1',5,9,20],['deer8',336,4.5,39]]) {
    assert.equal(hits[name].length,count,name);
    for(let i=1; i<count; i++) {
      assert.equal(hits[name][i][0],id);
      assert.equal(hits[name][i][1]-hits[name][i-1][1],period*FPS);
    }
  }
  assert.equal(hits.deer5.length,80);
});

test('all four variants of the animal call keep the right sample ranges',()=>{
  for (const [i,ids] of [[0,[299,299]],[1,[300,300]],[2,[301]],[3,[302,302]]]){
    const game=create((i+.1)/4);
    game.toggle('deer5');
    const events=[];
    game.advance(4,(s,t)=>events.push([s,t]));
    assert.deepEqual(events.map(e=>e[0].id),ids);
    if (ids.length===2) assert.equal(events[1][1]-events[0][1],9/FPS);
    if (i===0) assert.equal(events[1][0].inPoint,8700/44100);
  }
});

test('turning off mid-phrase always returns each character to idle',()=>{
  for(const time of [.2,.45,1.7,2.2,3.95,4.7,5.8,6.9,7.4,7.98,8.4,8.99,9.1,17.3]) {
    const game=create();
    game.ensemble();
    game.advance(time);
    game.ensemble();
    game.advance(time+3.5);
    for(const actor of Object.values(game.actors)) {
      assert.equal(actor.mode,'idle',actor.name+' at '+time);
      assert.equal(actor.on,false);
      assert.equal(actor.frame,1);
    }
  }
});

test('repeated taps and random seeks never select a missing animation frame',()=>{
  let n=85;
  const rand=()=> (n=(n*16807)%2147483647)/2147483647;
  const game=new Score(scene,rand);
  for(let t=0;t<12000;t++) {
    if(rand()<.17) game.toggle(ORDER[Math.floor(rand()*ORDER.length)]);
    game.step(()=>{});
    for(const a of Object.values(game.actors)) {
      assert.ok(a.frame>0 && a.frame<=scene.clips[a.id].length,a.name+' '+a.frame);
    }
  }
  for(const n of ORDER)game.set(n,false);
  game.advance(game.tick/FPS+5);
  assert.ok(ORDER.every(n=>game.actors[n].mode==='idle'));
});

test('left pair land on the audio grid through late taps, skips and restarts',()=>{
  const game=create();
  for (let bar=0;bar<120;bar++) {
    for (let beat=0;beat<24;beat++) {
      const seconds = bar*9 + beat*.375 + 1/FPS;
      game.advance(seconds);
      if ((bar+beat)%5===0) game.set('deer2',false);
      if ((bar+beat)%7===0) game.set('deer3',false);
      game.set('deer2',true);
      game.set('deer3',true);
      const goal = beat<19 ? [18,26,35,43][beat%4] : [43,65,74,79,88][beat-19];
      for (const name of ['deer2','deer3']) {
        assert.equal(game.actors[name].frame,goal,name+' beat '+beat+' at '+seconds);
      }
    }
  }
});

test('looking ahead for a hidden tab does not move actors or change future notes',()=>{
  const game=new Score(scene);
  game.ensemble();
  game.advance(1.32);
  const original=JSON.stringify(game.actors);
  const future=game.fork();
  const hidden=[],live=[];
  future.advance(121,(note,time,name)=>hidden.push([name,note.id,time]));
  assert.equal(JSON.stringify(game.actors),original);
  game.advance(121,(note,time,name)=>live.push([name,note.id,time]));
  assert.deepEqual(live,hidden);
  assert.deepEqual(game.stars,future.stars);
  assert.deepEqual(game.actors,future.actors);
});

test('two soloists never catch up missed calls when entering partway through a phrase',()=>{
  const period=4.5*FPS;
  for(let entry=0;entry<period*3;entry++) {
    const game=create(.1);
    game.advance(entry/FPS);
    game.toggle('deer5');
    game.toggle('deer8');
    const actual={deer5:[],deer8:[]};
    game.advance((entry+period*2)/FPS,(_,t,name)=>actual[name].push(Math.round(t*FPS)));
    const bar=Math.floor(entry/period);
    const calls=[];
    for (let b=bar;b<=bar+2;b++) {
      const cue=b*period+49;
      if (cue>entry&&cue<=entry+period*2) {
        calls.push(cue);
        if (cue+9<=entry+period*2) calls.push(cue+9);
      }
    }
    assert.deepEqual(actual.deer5,calls,'animal voice at frame '+entry);
    const expected=[(bar+1)*period+7,(bar+2)*period+7].filter(t=>t<=entry+period*2);
    assert.deepEqual(actual.deer8,expected,'nose at frame '+entry);
  }
});

test('silencing a soloist cancels the pending cue and the second half of its call',()=>{
  for(const [name,t] of [['deer8',4.2],['deer8',4.77],['deer5',1.7],['deer5',2.12],['deer5',2.4]]) {
    const game=create(.1);
    game.toggle(name);
    game.advance(t);
    game.toggle(name);
    const late=[];
    game.advance(t+16,(e,time)=>late.push([e.id,time]));
    assert.deepEqual(late,[],name+' at '+t);
    assert.equal(game.actors[name].mode,'idle');
  }
});

test('an hour of repeated solo taps never adds a note outside its slot',()=>{
  const game=new Score(scene);
  game.seed=2002;
  let seed=17, noseFrom=0, second=null;
  const random=()=> (seed=seed*16807%2147483647)/2147483647;
  const pending=[];
  for (let tick=0;tick<3600*FPS;tick++) {
    for (const name of ['deer5','deer8']) {
      if (random()>=.023) continue;
      game.toggle(name);
      if (name==='deer5') second=null;
      else if (game.actors.deer8.on) noseFrom=Math.floor(tick/108)+1;
    }
    const bar=Math.floor((tick+1)/108), phase=(tick+1)%108;
    const {deer8,deer5}=game.actors;
    if (phase===7 && deer8.on && bar>=noseFrom) pending.push(['deer8',336]);
    if (phase===49 && deer5.on) pending.push(['deer5',null]);
    if (phase===58 && second!==null) pending.push(['deer5',second]);
    game.step(({id},time,actor)=>{
      const slot=pending.shift();
      assert.ok(slot,'extra '+actor+' call at '+time);
      assert.equal(actor,slot[0]);
      if (slot[1]!==null) assert.equal(id,slot[1]);
      if (actor==='deer5') second=phase===49 && id!==301 ? id : null;
    });
    assert.equal(pending.length,0,'missing note at frame '+(tick+1));
  }
});
