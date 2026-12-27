// Flash ran this card at 24 fps. Frames deliberately start at 1, as in the
// authoring timeline. A shared, integer clock keeps both tap dancers in step.
export const FPS = 24;
export const ORDER = ['deer2','deer3','deer1','deer6','deer8','santa','deer7','deer4','deer5'];
export const TRACKS = { santa: 3, deer2: 4, deer3: 1, deer7: 2 };

// The frame before "repeat" is the last visible frame of a dance. Some
// performers wind up and hold a pose before an accent on the soundtrack.
const STEPS = {
  107: { repeat: 50, hold: 61, end: 92, cycle: 9, cue: 7.75, lead: 1 },
  139: { repeat: 53, end: 87, cycle: 9, cue: 4, exit: 94 },
  180: { repeat: 64, exit: 89 },
  212: { tap: true },
  265: { repeat: 58, hold: 78, end: 97, cycle: 9, cue: 8.85, lead: 1 },
  312: { repeat: 55, hold: 66, end: 95, cycle: 4.5, cue: 2, lead: 1 },
  347: { repeat: 61, hold: 72, end: 98, cycle: 4.5, cue: .25, lead: .95 },
  461: { repeat: 67, hold: 96, end: 122, cycle: 18, cue: 7.8, lead: 1 }
};

// Both tap dancers use clip 212. The original loop (10..46) takes 37
// frames, but four beats of the supplied tracks last exactly 36 frames.
// These are source animation poses, with the first contact of each row
// aligned to a pulse. Keep the little double steps between the main hits.
const TAP_BAR = [
  18,19,19,20,21,22,23,24,25,
  26,27,28,29,30,31,32,33,34,
  35,36,36,37,38,39,40,41,42,
  43,44,45,10,11,13,14,15,17
];
// Last five beats of each nine-second phrase. Land the big jump one
// hoof at a time (frames 74 and 79), then spring back into the next bar.
const TAP_JUMP = [
  43,57,58,59,60,61,62,63,64,
  65,66,67,68,69,70,71,72,73,
  74,75,76,76,77,77,78,78,78,
  79,80,81,82,83,84,85,86,87,
  88,89,45,10,11,13,14,15,17
];
const TAP_PERIOD = 9 * FPS;
const TAP_JUMP_START = TAP_PERIOD - TAP_JUMP.length;
const TAP_OFFSET = 1; // Attacks in the recorded loops are ~30–50 ms into the beat.

export function tapFrame(tick) {
  const phase = (tick + TAP_PERIOD - TAP_OFFSET) % TAP_PERIOD;
  if (phase < TAP_JUMP_START) return TAP_BAR[phase % TAP_BAR.length];
  return TAP_JUMP[phase - TAP_JUMP_START];
}

class Performer {
  constructor(name, id, clip, random) {
    this.name = name;
    this.id = id;
    this.labels = clip.labels;
    this.notes = clip.sounds;
    this.steps = STEPS[id];
    this.on = name === 'santa';
    this.mode = this.on ? 'loop' : 'idle';
    this.frame = this.on ? this.labels.loop : 1;
    this.cue = id === 139 ? 4 + random() * 3 : this.steps.cue;
    this.played = -1;
    this.hand = 1;
  }

  dance(tick) {
    this.frame = tapFrame(tick);
    this.mode = this.frame < 57 ? 'loop' : this.frame < 71 ? 'prepare' : 'accent';
    if (!this.on && this.mode === 'loop') this.leave();
  }

  switchTo(on, tick) {
    if (this.on === on) return;
    this.on = on;
    if (!on) {
      // These two solo buttons cancel a queued call as well as the pose.
      if (this.id === 347 || this.id === 312) return this.leave();
      // Finish a flourish in progress. A second tap can cancel the pending exit.
      if (this.mode === 'accent' || this.mode === 'prepare') return;
      this.leave();
      return;
    }
    // Read the shared beat immediately, even when entering mid-jump.
    if (this.steps.tap) return this.dance(tick);
    if (this.mode === 'accent' || this.mode === 'prepare') return;
    this.mode = 'loop';
    this.frame = this.labels.start || this.labels.loop;
    this.hand = 1;
    // SWF button 313 sets playedThisLoop when Rudolph is switched on.
    // For the two seated singers discard an entrance already in the past.
    // This prevents a late tap from squeezing two phrases together.
    const period = this.steps.cycle * FPS;
    if (this.id === 347 ||
        ((this.id === 139 || this.id === 312) && tick % period > this.cue * FPS)) {
      this.played = Math.floor(tick / period);
    }
  }

  leave() {
    this.mode = this.steps.exit ? 'leaving' : 'idle';
    this.frame = this.steps.exit ? this.labels.goIdle : 1;
  }

  step(tick) {
    if (this.mode === 'idle') return;
    if (this.steps.tap) return this.dance(tick);
    const {cycle, lead, repeat, hold, end, exit} = this.steps;
    const label = this.labels;
    if (this.mode === 'leaving') {
      if (++this.frame >= exit) {
        this.mode = 'idle';
        this.frame = 1;
      }
      return;
    }
    if (this.mode === 'accent') {
      if (++this.frame >= end) {
        if (this.on) {
          this.mode = 'loop';
          this.frame = label.loop || label.goRight;
        } else this.leave();
      }
    } else {
      if (this.mode === 'prepare') this.frame = Math.min(this.frame + 1, hold);
      else if (++this.frame >= repeat) this.frame = label.loop || label.goRight;
      if (cycle) {
        const period = cycle * FPS;
        const bar = Math.floor(tick / period);
        const phase = tick % period;
        if (this.played !== bar && phase > this.cue * FPS) {
          this.mode = 'accent';
          this.played = bar;
          this.frame = label.playMe || label.myTurn;
        } else if (lead && this.mode !== 'prepare') {
          // Rudolph's wind-up starts 0.7 s before the previous phrase ends.
          const before = this.cue - lead;
          if (before < 0 ? phase > (cycle + before) * FPS :
              this.played !== bar && phase > before * FPS) {
            this.mode = 'prepare';
            this.frame = label.prepare;
          }
        }
      }
    }
    if (this.id === 180 && this.frame >= label.loop) this.hand = this.hand % 15 + 1;
    return this.notes[this.frame];
  }
}

class Greeting {
  constructor() {
    this.frame = 1;
    this.started = false;
  }
  step() {
    // Hold the invitation until the first tap. The greeting then stays up.
    if (this.frame === 27 && !this.started) return;
    if (this.frame < 67) ++this.frame;
  }
}

export class Score {
  constructor(scene, random) {
    this.scene = scene;
    this.seed = 1 + Math.floor(Math.random()*2147483645);
    if (random) this.random = random;
    this.tick = 0;
    this.greeting = new Greeting();
    this.actors = {};
    for (const [name, id] of scene.actors) {
      this.actors[name] = new Performer(name, id, scene.clips[id], () => this.random());
    }
    this.stars = Array.from({length: 10}, () => this.newStar());
    this.animal = null;
  }

  random() {
    this.seed = this.seed * 16807 % 2147483647;
    return this.seed / 2147483647;
  }

  // Background scheduling can look ahead without moving the live performers.
  // Immutable assets are shared. Each copy has its own playheads and random
  // sequence so a two-part call is consistent across a change of tab.
  fork() {
    const copy = item => Object.assign(Object.create(Object.getPrototypeOf(item)),item);
    const next = copy(this);
    next.actors = Object.fromEntries(ORDER.map(name => [name,copy(this.actors[name])]));
    next.stars = this.stars.map(copy);
    next.greeting = copy(this.greeting);
    return next;
  }

  newStar() {
    return {x: Math.floor(this.random()*460)-230, y: Math.floor(this.random()*200)-140, frame:1};
  }

  set(name, on) {
    this.greeting.started = true;
    this.actors[name].switchTo(on, this.tick);
    if (name === 'deer5' && !on) this.animal = null;
  }

  toggle(name) { this.set(name, !this.actors[name].on); }

  get allOn() { return ORDER.every(name => this.actors[name].on); }

  // Toggle the entire ensemble, including Santa.
  ensemble() {
    const enable = !this.allOn;
    for (const name of ORDER) {
      this.set(name, enable);
      // The new Stop button cuts even a pending call, unlike a single tap.
      const actor = this.actors[name];
      if (!enable && (actor.mode === 'accent' || actor.mode === 'prepare')) actor.leave();
    }
    if (!enable) this.animal = null;
  }

  step(emit) {
    ++this.tick;
    this.greeting.step();
    for (let i = 0; i < this.stars.length; ++i) {
      const star = this.stars[i];
      if (++star.frame === 19) star.frame = 25 + Math.floor(this.random()*75);
      if (star.frame > 113) this.stars[i] = this.newStar();
    }
    for (const actor of Object.values(this.actors)) {
      const event = actor.step(this.tick);
      if (event) emit(event, this.tick / FPS, actor.name);
    }
    // Sprite 303 is a sound-only subclip. Each entrance chooses a separate
    // animal call, including the two-part calls with an in/out trim.
    const animal = this.scene.clips[303];
    const singer = this.actors.deer5;
    if (singer.frame === singer.labels.playMe) {
      this.animal = animal.labels['a'+Math.floor(this.random()*4)];
    } else if (this.animal !== null) {
      this.animal++;
    }
    if (this.animal !== null) {
      if (animal.sounds[this.animal]) emit(animal.sounds[this.animal], this.tick / FPS, 'deer5');
      if ([16,32,72,88].includes(this.animal)) this.animal = null;
    }
  }

  advance(seconds, emit = () => {}) {
    const target = Math.floor(seconds * FPS + 1e-6);
    while (this.tick < target) this.step(emit);
  }
}
