import { ORDER } from './score.js';

const NS = 'http://www.w3.org/2000/svg';
const svg = (tag, attributes = {}) => {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
};
const transform = m => 'matrix(' + m.join(' ') + ')';
const IDENTITY = [1,0,0,1,0,0];

// Expand deltas once. Shared layer objects let us update only paths that moved
// and jump straight to a frame after an input event or a slow animation frame.
function compile(clip) {
  const frames = [new Map()];
  const depths = new Set();
  for (let frame = 1; frame <= clip.length; ++frame) {
    const changes = clip.changes[frame];
    if (!changes) {
      frames.push(frames[frame-1]);
      continue;
    }
    const layers = new Map(frames[frame-1]);
    for (const [depth, id, matrix, color] of changes) {
      if (id === undefined) {
        layers.delete(depth);
        continue;
      }
      // This subclip only emits audio and has no drawing.
      if (id === 303) continue;
      const previous = id ? null : layers.get(depth);
      depths.add(depth);
      layers.set(depth, {
        id: id || previous.id,
        transform: matrix ? transform(matrix) : previous?.transform || transform(IDENTITY),
        color: color ?? previous?.color ?? 0
      });
    }
    frames.push(layers);
  }
  return {frames, depths: [...depths].sort((a,b) => a-b)};
}

function tintStar(color) {
  if (!color || color.length === 1) return '#s69';
  const id = 'tint' + color[1];
  if (!document.getElementById(id)) {
    const group = svg('g', {id});
    const star = document.getElementById('s67').cloneNode(true);
    star.removeAttribute('id');
    for (const path of star.querySelectorAll('path')) {
      const channels = path.getAttribute('fill').slice(1).match(/../g);
      const rgb = channels.map((val,i) => Math.min(255, Math.round(
        parseInt(val,16)*color[1]/256 + color[i+2])));
      path.setAttribute('fill', 'rgb(' + rgb.join(',') + ')');
    }
    const inner = svg('g', {transform: 'translate(.4 .1) scale(.392)'});
    inner.append(star);
    group.append(inner);
    document.getElementById('art').append(group);
  }
  return '#' + id;
}

class Sprite {
  constructor(clip, parent) {
    this.clip = clip;
    this.prefix = 's';
    this.nodes = new Map();
    this.previous = new Map();
    for (const depth of clip.depths) {
      const node = svg('use');
      this.nodes.set(depth, node);
      parent.append(node);
    }
  }

  paint(frame) {
    const layers = this.clip.frames[frame];
    if (layers === this.previous) return;
    for (const [depth, node] of this.nodes) {
      const next = layers.get(depth);
      const last = this.previous.get(depth);
      if (next === last) continue;
      if (!next) {
        node.removeAttribute('href');
        continue;
      }
      if (next.id === 69) node.setAttribute('href', tintStar(next.color));
      else if (next.id !== last?.id) node.setAttribute('href', '#' + this.prefix + next.id);
      if (next.transform !== last?.transform) node.setAttribute('transform', next.transform);
      const opacity = next.color?.[0] ?? 256;
      if (opacity !== 256) node.setAttribute('opacity', opacity/256);
      else node.removeAttribute('opacity');
    }
    this.previous = layers;
  }
}

// Map the original invisible button rectangles through the actor transforms.
function hitBox(matrix, button) {
  const x = matrix[4] + matrix[0]*button[4];
  const y = matrix[5] + matrix[3]*button[5];
  const w = Math.abs(56 * matrix[0] * button[0]);
  const h = Math.abs(73 * matrix[3] * button[3]);
  return {x, y, w, h};
}

export class Artwork {
  constructor(stage, scene) {
    this.stage = stage;
    this.paintSky();
    this.actors = {};
    this.boxes = {};
    this.stars = [];
    const clips = {};
    for (const [id, data] of Object.entries(scene.clips)) clips[id] = compile(data);

    const backdrop = svg('g', {transform:'translate(250 145)', 'pointer-events':'none'});
    stage.append(backdrop);
    for (const layer of clips[72].frames[1].values()) {
      if (layer.id === 70) {
        const group = svg('g');
        this.stars.push({group, sprite: new Sprite(clips[70], group)});
        backdrop.append(group);
      } else {
        backdrop.append(svg('use', {href: '#s'+layer.id, transform: layer.transform}));
      }
    }
    stage.append(svg('use', {href:'#window-glow', 'pointer-events':'none', 'aria-hidden':'true'}));

    // There is one triangle player with an independently looping arm.
    const hand = svg('g', {id:'s179'});
    document.getElementById('art').append(hand);
    this.hand = new Sprite(clips[179], hand);

    for (const [name, id, matrix] of scene.actors) {
      const group = svg('g', {'data-actor':name, transform:transform(matrix)});
      this.actors[name] = new Sprite(clips[id], group);
      this.boxes[name] = hitBox(matrix, scene.clips[id].hit);
      stage.append(group);
    }
    stage.append(svg('use', {id:'house-flower',href:'#s48', transform:'translate(240.35 236.1) scale(.461)',
                             'pointer-events':'none'}));
    // The lettering is fixed to the house, just like the flower above it.
    // Panning and zooming only ever change the parent SVG viewBox.
    const title = svg('g', {id:'house-title', transform:'translate(250 150)', 'pointer-events':'none'});
    this.title = new Sprite(clips[66], title);
    stage.append(title);
    this.buttons = {};
    for (const name of ORDER) {
      const {x, y, w, h} = this.boxes[name];
      // Native SVG focus targets in left-to-right reading order, independent
      // from the painter's order used when the performers overlap.
      const button = svg('rect', {
        x: Math.max(1,x-w/2), y: Math.max(1,y-h/2), width:Math.min(w,499-x+w/2), height:h,
        rx:10, fill:'transparent', class:'actor', 'data-actor':name, role:'button',
        tabindex:0, 'aria-keyshortcuts':ORDER.indexOf(name)+1
      });
      this.buttons[name] = button;
      stage.append(button);
    }
  }

  paintSky() {
    const stars = document.getElementById('sky-stars');
    const tiled = svg('pattern', {id:'deep-sky', patternUnits:'userSpaceOnUse', width:500, height:520});
    let seed = 156;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    // Quadratic star outlines from the original movie, with some smaller
    // glints in between. A seamless tile also covers unusually tall screens.
    for (let r=0; r<11; r++) {
      for (let i=0; i<9; i++) {
        const x = 10 + 55*i + random()*34, y = 12 + 47*r + random()*23;
        const style = random();
        if (style > .26) {
          const size = (style < .58 ? .29 : .55) + random()*.5;
          tiled.append(svg('use', {
            href: style < .47 ? '#sky-spark':'#s67',
            transform: 'translate('+x+' '+y+') rotate('+(random()*84-42)+') scale('+size+')',
            opacity: style < .45 ? .64 : 1
          }));
        }
      }
    }
    for (let i=0; i<175; ++i) {
      tiled.append(svg('circle',{cx:random()*500, cy:random()*520, r:random()*.87+.3,
        fill:i%4 ? '#cedfff' : '#ffe785',opacity:random()*.58+.17}));
    }
    document.getElementById('art').append(tiled);
    stars.append(svg('rect',{x:-10,y:-5900,width:520,height:5895,fill:'url(#deep-sky)'}));
  }

  language(code, strings) {
    this.title.prefix = code === 'en' ? 's' : code;
    this.title.previous = new Map();
    ORDER.forEach((name,i)=>this.buttons[name].setAttribute('aria-label',strings.actors[i]));
  }

  paint(score) {
    for (const name of ORDER) {
      const actor = score.actors[name];
      this.actors[name].paint(actor.frame);
      const button = this.buttons[name];
      if (button.getAttribute('aria-pressed') !== String(actor.on)) {
        button.setAttribute('aria-pressed', actor.on);
      }
    }
    this.hand.paint(score.actors.deer7.hand);
    this.title.paint(score.greeting.frame);
    this.stars.forEach(({group,sprite},i) => {
      const {x,y,frame} = score.stars[i];
      if (frame === 1 || group.x !== x || group.y !== y) {
        group.setAttribute('transform', 'translate('+x+' '+y+')');
        group.x = x;
        group.y = y;
      }
      sprite.paint(frame);
    });
  }

  hit(clientX, clientY, scale, touch) {
    const node = document.elementFromPoint(clientX,clientY);
    const actor = node?.closest('[data-actor]')?.dataset.actor;
    if (actor) return actor;
    if (!touch || !this.stage.contains(node)) return null;
    // A small physical margin makes narrow targets easier to tap when zoomed
    // out. Resolve overlaps by distance to the original hit rectangle.
    const point = new DOMPoint(clientX,clientY).matrixTransform(this.stage.getScreenCTM().inverse());
    let best = null, distance = Math.min(12/scale,16);
    for (const [name, b] of Object.entries(this.boxes)) {
      const dx = Math.max(0, Math.abs(point.x-b.x) - b.w/2);
      const dy = Math.max(0, Math.abs(point.y-b.y) - b.h/2);
      const d = Math.hypot(dx,dy);
      if (d < distance) { distance = d; best = name; }
    }
    return best;
  }
}
