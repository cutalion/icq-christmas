import { TRACKS } from './score.js';

const wallClock = () => performance.now() / 1000;

// All four continuous parts run on the same audio clock, including the silent
// ones. Bringing a musician in is just a gain change, never a fresh start.
export class Soundtrack {
  constructor(samples, pcm, notify) {
    this.samples = samples;
    this.pcm = pcm;
    this.notify = notify;
    this.state = 'waiting';
    this.context = null;
    this.pending = null;
    this.buffers = {};
    this.tracks = {};
    this.effects = new Map();
    this.epoch = wallClock();
    this.hold = null;
  }

  clock() {
    return this.context ? this.context.currentTime : wallClock();
  }

  time() {
    return this.hold ?? Math.max(0, this.clock() - this.epoch);
  }

  get enabled() {
    return this.state === 'live' || this.state === 'waiting';
  }

  // A browser can keep a new context suspended until a user gesture.
  // Use the wall clock until it actually runs, then join the current beat.
  connect(context) {
    const elapsed = this.time();
    const bus = context.createDynamicsCompressor();
    bus.threshold.value = -5;
    bus.knee.value = 5;
    bus.ratio.value = 12;
    bus.attack.value = .002;
    bus.release.value = .13;
    const master = context.createGain();
    master.gain.value = 0;
    bus.connect(master);
    master.connect(context.destination);
    const bytes = atob(this.pcm.trim());
    for (const [id, [start,count,rate]] of Object.entries(this.samples)) {
      const buffer = context.createBuffer(1, count, rate);
      const values = buffer.getChannelData(0);
      for (let i = 0, j = 2*start; i < count; i++, j += 2) {
        const word = bytes.charCodeAt(j) | (bytes.charCodeAt(j+1) << 8);
        values[i] = (word << 16 >> 16) / 32768;
      }
      this.buffers[id] = buffer;
    }
    this.pcm = null;
    this.context = context;
    this.bus = bus;
    this.master = master;
    this.epoch = context.currentTime - elapsed;
    this.pending = null;
    this.startLoops(this.score);
  }

  startLoops(score) {
    const ctx = this.context;
    const start = ctx.currentTime + .018;
    for (const [name, id] of Object.entries(TRACKS)) {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = this.buffers[id];
      source.loop = true;
      source.loopEnd = source.buffer.duration;
      source.connect(gain);
      gain.connect(this.bus);
      gain.gain.value = score.actors[name].on ? 1 : 0;
      source.start(start, Math.max(0, start-this.epoch) % source.buffer.duration);
      this.tracks[name] = {source, gain};
    }
  }

  sync(score) {
    if (!this.context) return;
    for (const [name, {gain}] of Object.entries(this.tracks)) {
      gain.gain.setTargetAtTime(score.actors[name].on ? 1 : 0, this.context.currentTime, .006);
    }
  }

  interrupted() {
    if (!this.enabled || this.hold !== null) return;
    this.state = 'waiting';
    this.notify();
  }

  activate(ctx) {
    if (ctx.state !== 'running' || this.state !== 'waiting' || this.hold !== null) return;
    if (!this.context) this.connect(ctx);
    this.state = 'live';
    this.master.gain.setTargetAtTime(.84,ctx.currentTime,.01);
    this.notify();
  }

  enable(score, initial = false) {
    this.score = score;
    this.state = 'waiting';
    try {
      const policy = initial ? navigator.getAutoplayPolicy?.('audiocontext') : null;
      if (initial && policy && policy !== 'allowed') return;
      let ctx = this.context || this.pending;
      if (!ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        ctx = this.pending = new Audio({latencyHint:'interactive'});
        ctx.onstatechange = () => {
          if (ctx.state === 'running') this.activate(ctx);
          else if (ctx.state === 'interrupted') this.interrupted();
        };
      }
      // Contexts with autoplay permission start on creation. Resume blocked
      // ones synchronously in a gesture, including Safari's touchend event.
      if (ctx.state === 'running') this.activate(ctx);
      else if (!initial || policy === 'allowed') {
        ctx.resume().then(()=>this.activate(ctx)).catch(()=>this.interrupted());
      }
    } catch (error) {
      if (error.name !== 'NotAllowedError') this.state = 'unavailable';
    }
    this.notify();
  }

  toggle(score) {
    if (!this.enabled) return this.enable(score);
    this.state = 'muted';
    this.master?.gain.setTargetAtTime(0,this.context.currentTime,.008);
    this.notify();
  }

  // A late display frame must not shift the next accent. Enter the sample at
  // its current position, accounting for the original in/out points.
  play(event, at, owner) {
    if (!this.context || this.state !== 'live' || this.hold !== null) return;
    const ctx = this.context;
    const buffer = this.buffers[event.id];
    const when = this.epoch + at;
    const offset = (event.inPoint || 0) + Math.max(0, ctx.currentTime - when);
    const duration = Math.min(event.outPoint ?? Infinity, buffer.duration) - offset;
    if (duration <= 0) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = event.level ?? 1;
    source.connect(gain);
    gain.connect(this.bus);
    this.effects.set(source,{when,owner,gain});
    source.onended = () => {
      this.effects.delete(source);
      source.disconnect();
      gain.disconnect();
    };
    source.start(Math.max(ctx.currentTime,when), offset, duration);
  }

  pause(paused) {
    if (paused === (this.hold !== null)) return;
    if (paused) {
      this.hold = this.time();
      this.context?.suspend().catch(() => this.interrupted());
    } else {
      this.epoch = this.clock() - this.hold;
      this.hold = null;
      if (this.state === 'waiting') this.enable(this.score);
      else this.context?.resume().catch(() => this.interrupted());
    }
  }

  stopNotes(after = -Infinity, only = null) {
    if (!this.effects.size) return;
    const now = this.context.currentTime;
    for (const [source,{when,owner,gain}] of this.effects) {
      if (when <= after || (only && owner !== only)) continue;
      if (when <= now && this.context.state === 'running') {
        // A brief fade avoids a click when muting a long animal call.
        gain.gain.setTargetAtTime(0,now,.002);
        source.stop(now+.012);
      } else source.stop();
      this.effects.delete(source);
    }
  }

  restart(score) {
    this.score = score;
    this.epoch = this.clock();
    if (this.hold !== null) this.hold = 0;
    if (!this.context) return;
    for (const {source,gain} of Object.values(this.tracks)) {
      source.stop();
      gain.disconnect();
    }
    this.stopNotes();
    this.startLoops(score);
  }
}
