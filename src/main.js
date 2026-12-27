import {Score, ORDER} from './score.js';
import {Artwork} from './art.js';
import {COPY, browserLanguage} from './locale.js';
import {Camera} from './camera.js';
import {Platform} from './platform.js';
import {Soundtrack} from './audio.js';

const el = id => document.getElementById(id);
let preference = 'auto';
try { preference = localStorage.getItem('icq.language') || 'auto'; } catch {}
const requested = new URLSearchParams(location.search).get('lang');
if (requested && Object.hasOwn(COPY,requested)) preference = requested;
if (!Object.hasOwn(COPY,preference)) preference = 'auto';
let language = preference === 'auto' ? browserLanguage() : preference;
let t = COPY[language];
const platform = new Platform();
const data = JSON.parse(el('data').textContent);
const art = new Artwork(el('stage'),data);
art.language(language,t);
let score = new Score(data);
let paused = false, raf = 0;
const sound = new Soundtrack(data.samples, el('samples').textContent, updateControls);
const surface = el('surface');
const board = el('board');
const scene = el('scene');
const playNote = (event, when, owner) => sound.play(event,when,owner);

function setButton(id, label, title, icon, text) {
  const button = el(id);
  button.setAttribute('aria-label',label);
  button.title = title;
  if (icon) button.querySelector('use').setAttribute('href','#i-'+icon);
  if (text) button.querySelector('span').textContent = text;
}

function updateControls() {
  const playing = sound.enabled;
  const enabled = playing ? t.soundOff : t.soundOn;
  const message = playing ? t.live : sound.state === 'unavailable' ? t.unavailable : t.muted;
  for (const id of ['audio','mobile-sound']) {
    el(id).setAttribute('aria-pressed',playing);
    setButton(id,enabled,enabled+(id === 'audio' ? ' (M)' : ''),playing ? 'loud' : 'silent',
      id === 'audio' ? message : null);
  }
  el('audio').classList.toggle('initial', playing);
  const all = score.allOn;
  const group = all ? t.stopAll : t.all;
  setButton('ensemble',group,group+' (A)',null,group);
  el('ensemble').setAttribute('aria-pressed',all);
  setButton('mobile-all',group,group,all ? 'stop':'play',all ? t.stop:t.all);
  el('mobile-all').setAttribute('aria-pressed',all);
  const pause = paused ? t.resume : t.pause;
  setButton('pause',pause,pause+' ('+t.space+')',paused ? 'play' : 'pause');
  setButton('mobile-pause',pause,pause,paused ? 'play':'pause',pause);
  el('resume-layer').hidden = !paused;
}

function localize() {
  language = preference === 'auto' ? browserLanguage() : preference;
  t = COPY[language];
  document.documentElement.lang = language;
  document.title = 'ICQ · '+t.greeting;
  document.querySelector('meta[name="description"]').content = t.description;
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = document.title;
  const manifest = document.getElementById('local-manifest');
  if (manifest) manifest.href = '/manifest' + (language === 'en' ? '' : '-'+language) + '.webmanifest';
  el('title').lang = el('menu-label').lang = language;
  el('menu-label').textContent = document.title;
  document.querySelector('.name').textContent = t.greeting;
  document.querySelector('.hint').textContent = t.hint;
  document.querySelector('.sheet p').textContent = t.tips;
  el('instructions').textContent = t.tips+' '+t.keys;
  el('status').textContent = '';
  for (const [selector,label] of Object.entries({
    main:t.card, '#surface':t.stage, '#dock':t.controls, '.zoom':t.zoom, '#rail':t.pan,
    '#close':t.close, '#more':t.menu
  })) document.querySelector(selector).setAttribute('aria-label',label);
  for (const [id,label,key] of [
    ['restart',t.restart,'R'], ['fullscreen',t.full,'F'], ['restore',t.exit,'Esc'],
    ['fit',t.fit,'0'], ['minus',t.minus,'−'], ['plus',t.plus,'+'], ['resume',t.resume],
    ['mobile-restart',t.restart], ['mobile-full',t.full], ['close',t.close],
    ['share',t.share], ['mobile-share',t.share]
  ]) setButton(id,label,key ? label+' ('+key+')' : label,null,id.startsWith('mobile-') ? label : null);

  document.querySelector('.language-row span').textContent = t.language;
  el('language-code').textContent = language.toUpperCase();
  for (const id of ['desktop-language','language']) {
    const select = el(id);
    select.replaceChildren();
    select.setAttribute('aria-label',t.language);
    select.title = t.language;
    for (const [value,name] of Object.entries({auto:t.auto,en:'English',es:'Español',ru:'Русский'})) {
      select.add(new Option(name,value));
    }
    select.value = preference;
    select.onchange = () => {
      preference = select.value;
      try { localStorage.setItem('icq.language',preference); } catch {}
      localize();
    };
  }
  art.language(language,t);
  refreshView(camera);
  updateControls();
  paint();
}

function paint() {
  art.paint(score);
}

function loop() {
  raf = 0;
  if (paused || document.hidden || platform.inactive) return;
  const tick = score.tick;
  score.advance(sound.time(),playNote);
  if (score.tick !== tick) paint();
  raf = requestAnimationFrame(loop);
}

// A hidden page may lose animation frames and have its timers throttled.
// Keep the audio clock and loops running, and queue the short sounds on
// that same clock. Only an explicit pause or navigation stops playback.
let lookahead = null, backgroundTimer = 0, away = false;
function queueBackground() {
  const now = sound.time();
  lookahead.advance(now+24,playNote);
  score.advance(now);
  backgroundTimer = setTimeout(queueBackground,6000);
}

function syncPlayback() {
  if (away) return;
  cancelAnimationFrame(raf);
  sound.pause(paused);
  const hidden = document.hidden || platform.inactive;
  const background = hidden && !paused && sound.state === 'live';
  if (background && !lookahead) {
    lookahead = score.fork();
    queueBackground();
  } else if (!background && lookahead) {
    clearTimeout(backgroundTimer);
    const now = sound.time();
    // Do not cut off a note already sounding, or replay it on the next frame.
    score.advance(now);
    sound.stopNotes(sound.epoch + now);
    lookahead = null;
    paint();
  }
  if (!paused && !hidden) loop();
}

function playPause() {
  paused = !paused;
  syncPlayback();
  updateControls();
}

function playSound() {
  sound.toggle(score);
  if (paused && sound.enabled) {
    paused = false;
    syncPlayback();
    updateControls();
  }
}

function perform(name) {
  platform.feedback();
  if (paused) {
    paused = false;
    syncPlayback();
  }
  score.advance(sound.time(),playNote);
  if (name) {
    score.toggle(name);
    if (!score.actors[name].on && (name === 'deer5' || name === 'deer8')) {
      sound.stopNotes(-Infinity,name);
    }
    el('status').textContent = t.actors[ORDER.indexOf(name)]+' '+(score.actors[name].on ? t.on : t.off);
  } else {
    score.ensemble();
    if (!score.allOn) sound.stopNotes();
    el('status').textContent = score.allOn ? t.everyone : t.nobody;
  }
  if (sound.state === 'waiting') sound.enable(score);
  sound.sync(score);
  paint();
  updateControls();
}

function tap(x,y,scale,touch) {
  const name = art.hit(x,y,scale,touch);
  if (!name) return false;
  perform(name);
  return true;
}

const viewUI = {};
function refreshView(view) {
  const zoom = view.zoom;
  if (viewUI.zoom !== zoom || viewUI.lang !== language) {
    const percent = Math.round(zoom*100)+'%';
    if (el('fit').textContent !== percent) el('fit').textContent = percent;
    el('minus').disabled = zoom <= 1;
    el('plus').disabled = zoom >= view.maxZoom;
    const overview = zoom <= 1.001 ? t.plus : t.overview;
    if (viewUI.overview !== overview) {
      setButton('overview',overview,overview,zoom <= 1.001 ? 'zoom' : 'fit');
      viewUI.overview = overview;
    }
    viewUI.zoom = zoom;
    viewUI.lang = language;
  }
  const width = view.width / view.scale;
  const left = view.x - width/2;
  const rail = el('rail');
  if (viewUI.width !== width) {
    el('thumb').style.width = (width/5)+'%';
    rail.setAttribute('aria-disabled',width > 499.9);
    viewUI.width = width;
  }
  const offset = 100 * left / width;
  if (viewUI.offset !== offset) {
    el('thumb').style.transform = 'translate3d('+offset+'%,0,0)';
    viewUI.offset = offset;
  }
  const value = Math.round(100 * left / Math.max(.01,500-width));
  if (viewUI.value !== value) {
    rail.setAttribute('aria-valuenow',value);
    viewUI.value = value;
  }
}

const camera = new Camera(el('mount'),board,surface,scene,tap,refreshView);

function restart() {
  score = new Score(data);
  sound.restart(score);
  paused = false;
  syncPlayback();
  camera.cancel();
  camera.x = 250;
  camera.y = 150;
  camera.zoomTo(1);
  paint();
  updateControls();
  el('status').textContent = t.started;
}

function setImmersive(active) {
  document.body.classList.toggle('immersive',active);
  platform.backButton?.();
  camera.resize();
  if (!active) {
    const button = camera.layout === 'desktop' ? el('fullscreen') : el('more');
    button.focus({preventScroll:true});
  }
}

async function fullscreen() {
  const doc = document.documentElement;
  if (document.body.classList.contains('immersive')) {
    setImmersive(false);
    if (platform.fullscreen(false)) return;
    if (document.fullscreenElement) await document.exitFullscreen().catch(()=>{});
    else if (document.webkitFullscreenElement) document.webkitExitFullscreen?.();
  } else {
    if (platform.supports('8.0')) {
      setImmersive(true);
      platform.fullscreen(true);
      return;
    }
    // A fast second tap must not race a pending browser fullscreen request.
    // The fullscreenchange event will reveal the exit control after entry.
    try {
      if (doc.requestFullscreen) {
        await doc.requestFullscreen({navigationUI:'hide'});
        return;
      }
      doc.webkitRequestFullscreen?.();
    } catch { /* Use the edge-to-edge layout when native fullscreen is denied. */ }
    setImmersive(true);
  }
}

for (const type of ['fullscreenchange','webkitfullscreenchange']) {
  document.addEventListener(type, () => setImmersive(!!(document.fullscreenElement || document.webkitFullscreenElement)));
}

el('pause').onclick = el('resume').onclick = playPause;
el('audio').onclick = playSound;
el('restart').onclick = restart;
el('ensemble').onclick = () => perform();
el('fullscreen').onclick = el('restore').onclick = fullscreen;
el('minus').onclick = () => camera.zoomTo(camera.zoom/1.25);
el('plus').onclick = () => camera.zoomTo(camera.zoom*1.25);
el('fit').onclick = () => camera.zoomTo(1);
el('mobile-sound').onclick = playSound;
el('mobile-all').onclick = () => perform();
el('overview').onclick = () => {
  if (camera.zoom > 1.001) camera.zoomTo(1);
  else {
    camera.x = 250;
    camera.zoomTo(2);
  }
};

const menu = el('menu');
el('more').onclick = () => menu.showModal();
for (const id of ['share','mobile-share']) {
  const button = el(id);
  button.hidden = !['http:','https:'].includes(location.protocol);
  button.onclick = () => platform.share(t,button);
}
el('close').onclick = () => menu.close();
menu.addEventListener('click',e => { if (e.target === menu) menu.close(); });
for (const [id,action] of Object.entries({'mobile-restart':restart, 'mobile-pause':playPause, 'mobile-full':fullscreen})) {
  el(id).onclick = () => { menu.close(); action(); };
}
let startSheet;
menu.addEventListener('pointerdown', e => { startSheet = e.clientY; });
menu.addEventListener('pointerup', e => {
  if (e.clientY - startSheet > 58) menu.close();
  startSheet = null;
});

const rail = el('rail');
let railOffset, railBox;
function scrub(e) {
  camera.x = (e.clientX - railBox.left - railOffset) * 500 / railBox.width;
  camera.render(e.type === 'pointermove');
}
rail.addEventListener('pointerdown', e => {
  camera.stop();
  rail.setPointerCapture(e.pointerId);
  railBox = el('scroll-track').getBoundingClientRect();
  const thumb = el('thumb').getBoundingClientRect();
  railOffset = e.clientX >= thumb.left && e.clientX <= thumb.right ?
    e.clientX - thumb.left - thumb.width/2 : 0;
  scrub(e);
});
rail.addEventListener('pointermove', e => { if (rail.hasPointerCapture(e.pointerId)) scrub(e); });
rail.addEventListener('keydown', e => {
  if (['Home','End'].includes(e.key)) { camera.x = e.key === 'Home' ? 0 : 500; camera.render(); }
});
document.addEventListener('visibilitychange',syncPlayback);
window.addEventListener('pagehide',() => {
  away = true;
  clearTimeout(backgroundTimer);
  cancelAnimationFrame(raf);
  lookahead = null;
  if (sound.context) sound.stopNotes(sound.context.currentTime);
  sound.pause(true);
});
window.addEventListener('pageshow',() => { away = false; syncPlayback(); });

for (const [name, button] of Object.entries(art.buttons)) {
  button.addEventListener('focus',() => {
    if (button.matches(':focus-visible')) camera.center(art.boxes[name]);
  });
  // An assistive technology can dispatch a click without any pointer events.
  button.addEventListener('click',e => {
    if (e.detail === 0) perform(name);
  });
}
document.addEventListener('keydown',e => {
  if (e.ctrlKey || e.metaKey || e.altKey || menu.open || e.target.closest('select')) return;
  const key = e.code;
  if ((key === 'Enter' || key === 'Space') && e.target.closest('button')) return;
  if (key === 'Escape' && document.body.classList.contains('immersive')) {
    e.preventDefault();
    fullscreen();
    return;
  }
  if (e.repeat && !key.startsWith('Arrow')) return;
  const target = e.target.closest('[data-actor]');
  if ((key === 'Space' || key === 'Enter') && target) {
    perform(target.dataset.actor);
  } else if (/^(Digit|Numpad)[1-9]$/.test(key)) {
    const name = ORDER[Number(key.slice(-1))-1];
    if (camera.zoom > 1) camera.center(art.boxes[name]);
    perform(name);
  } else {
    const actions = {
      Space:playPause, KeyM:playSound, KeyR:restart, KeyF:fullscreen, KeyA:() => perform(),
      Equal:el('plus').onclick, NumpadAdd:el('plus').onclick,
      Minus:el('minus').onclick, NumpadSubtract:el('minus').onclick,
      Digit0:el('fit').onclick, Numpad0:el('fit').onclick,
      ArrowLeft:() => camera.pan(60,0), ArrowRight:() => camera.pan(-60,0),
      ArrowUp:() => camera.pan(0,60), ArrowDown:() => camera.pan(0,-60)
    };
    if (!actions[key]) return;
    actions[key]();
  }
  e.preventDefault();
});

// Sound is enabled from launch. Where autoplay is restricted, the first
// ordinary interaction starts the soundtrack. A first tap on mute stays quiet.
function unlockSound(event) {
  if (sound.state !== 'waiting' || paused || !event.isTrusted) return;
  if (event.type === 'pointerdown' && event.pointerType !== 'mouse') return;
  if (event.target.closest?.('#audio,#mobile-sound,#pause,#mobile-pause')) return;
  if (event.code === 'KeyM' || event.code === 'Space' || event.ctrlKey || event.metaKey || event.altKey) return;
  sound.enable(score);
}
for (const type of ['pointerdown','pointerup','touchend','click','keydown']) {
  document.addEventListener(type,unlockSound,{capture:true,passive:true});
}

// A quiet extension of the night sky around the original art.
let seed = 2002;
const random = () => (seed = (seed*16807)%2147483647) / 2147483647;
for (let i=0; i<165; ++i) {
  const star = document.createElement('i');
  const large = i%10 === 0;
  const size = large ? 6+random()*6 : 1+random()*1.65;
  star.style.cssText = 'left:'+random()*100+'%;top:'+random()*100+'%;width:'+size+'px;height:'+size+'px;opacity:'+(.2+random()*.48);
  if (large) star.className = 'twinkle';
  el('night').append(star);
}

window.addEventListener('languagechange',() => { if (preference === 'auto') localize(); });
localize();
document.body.classList.add('ready');
platform.connect({resize:camera.resize,visibility:syncPlayback,immersive:setImmersive,menu});
sound.enable(score,true);
syncPlayback();
