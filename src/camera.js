const clamp = (v, low, high) => Math.min(high, Math.max(low, v));
const distance = (p, q) => Math.hypot(p.x - q.x, p.y - q.y);
const midpoint = (p, q) => ({x:(p.x+q.x)/2, y:(p.y+q.y)/2});

// The camera is expressed in the 500 x 300 coordinate system of the postcard.
// Draw a little extra at the current resolution. Most motion is a translation
// of that layer, so dragging does not re-layout the entire vector drawing.
export class Camera {
  constructor(mount, board, surface, scene, tap, change) {
    this.mount = mount;
    this.board = board;
    this.surface = surface;
    this.scene = scene;
    this.layer = scene.parentElement;
    this.pending = 0;
    this.tap = tap;
    this.change = change;
    this.zoom = 1;
    this.maxZoom = 5;
    this.x = 250;
    this.y = 150;
    this.points = new Map();
    this.stop = () => {
      cancelAnimationFrame(this.inertia);
      this.inertia = 0;
    };
    this.resize = () => {
      this.cancel();
      const phone = matchMedia('(max-width:630px), (pointer:coarse) and (max-width:1180px)').matches;
      const portrait = phone && matchMedia('(orientation:portrait)').matches;
      const layout = !phone ? 'desktop' : portrait ? 'portrait' : 'landscape';
      const switchLayout = layout !== this.layout;
      this.layout = layout;
      document.body.classList.toggle('phone',phone);
      document.body.classList.toggle('portrait',portrait);
      const outside = board.offsetHeight - surface.offsetHeight;
      const border = board.offsetWidth - surface.offsetWidth;
      this.maxWidth = Math.max(1, mount.clientWidth - border);
      this.maxHeight = Math.max(1, mount.clientHeight - outside);
      this.fit = Math.min(this.maxWidth/500, this.maxHeight/300);
      if (switchLayout) {
        this.zoom = 1;
        this.x = 250;
        this.y = 150;
      }
      this.buffer = null;
      this.size();
      if (switchLayout || this.zoom <= 1.001) this.y = this.homeY();
      this.render();
    };
    this.resize();
    this.observer = new ResizeObserver(this.resize);
    this.observer.observe(mount);
    window.addEventListener('resize', this.resize);
    window.addEventListener('blur', () => this.cancel());
    // The extended sky above the roof also accepts a pinch or swipe.
    const canvasEvent = e => !e.target.closest('button,header,footer,#resume-layer') &&
      (this.layout === 'portrait' || surface.contains(e.target));
    mount.addEventListener('pointerdown', e => { if (canvasEvent(e)) this.down(e); });
    mount.addEventListener('pointermove', e => this.move(e));
    mount.addEventListener('pointerup', e => this.up(e));
    mount.addEventListener('pointercancel', () => this.cancel());
    mount.addEventListener('lostpointercapture', e => {
      if (this.points.has(e.pointerId)) this.cancel();
    });
    mount.addEventListener('wheel', e => { if (canvasEvent(e)) this.wheel(e); }, {passive:false});
    for (const type of ['dblclick','gesturestart','gesturechange','gestureend','contextmenu','dragstart']) {
      mount.addEventListener(type, e => { if (canvasEvent(e)) e.preventDefault(); }, {passive:false});
    }
  }

  size() {
    this.scale = this.zoom * this.fit;
    const width = Math.min(this.maxWidth, 500 * this.scale);
    const height = this.layout === 'portrait' ? this.maxHeight : Math.min(this.maxHeight, 300 * this.scale);
    if (width !== this.width) this.board.style.setProperty('--scene-width', width+'px');
    if (height !== this.height) this.board.style.setProperty('--scene-height', height+'px');
    this.width = width;
    this.height = height;
  }

  homeY() {
    const h = this.height / this.scale;
    const extra = Math.max(h - 300, 0);
    // At the opening scale show the snow under the house. As more of the
    // world comes into view, let the night sky take most of the extra space.
    const below = Math.min(extra * .72, 158 + Math.max(0,extra-220) * .23);
    return 300 + below - h/2;
  }

  render(defer = false) {
    const w = this.width / this.scale;
    const h = this.height / this.scale;
    this.x = clamp(this.x, w/2, 500-w/2);
    if (this.layout === 'portrait') {
      const home = this.homeY();
      const low = Math.min(home, h/2 - Math.max(38, h-282));
      const high = Math.max(home, 465-h/2);
      this.y = this.zoom === 1 ? home : clamp(this.y, low, high);
    } else this.y = clamp(this.y, h/2, 300-h/2);
    // A touch screen can deliver several input events for one display frame.
    if (defer) {
      if (!this.pending) this.pending = requestAnimationFrame(() => {
        this.pending = 0;
        this.present();
      });
    } else {
      if (this.pending) cancelAnimationFrame(this.pending);
      this.pending = 0;
      this.present();
    }
  }

  present() {
    const scale = this.scale;
    const w = this.width / scale, h = this.height / scale;
    const left = this.x - w/2, top = this.y - h/2;
    let b = this.buffer;
    // While pinching, resample only after a substantial scale change. At
    // release render at native resolution, including on high-DPI displays.
    const changed = b && scale !== b.scale;
    if (!b || (changed && (!this.pinch || scale > b.scale*1.6 || scale < b.scale*.7)) ||
        left < b.x-.001 || top < b.y-.001 || left+w > b.x+b.w+.001 || top+h > b.y+b.h+.001) {
      // Bound the extra layer in screen pixels, independent of the zoom.
      // At 2x the entire horizontal panorama of a typical phone fits.
      const dpr = window.devicePixelRatio || 1;
      const extraX = this.zoom === 1 ? 0 : Math.min(this.width, 1250/dpr, (500-w)*scale);
      const extraY = this.zoom === 1 ? 0 : Math.min(this.height*.34, 690/dpr);
      const bw = Math.min(500, w + extraX/scale);
      const bh = h + extraY/scale;
      const x = clamp(this.x-bw/2,0,500-bw);
      const y = this.y-bh/2;
      b = this.buffer = {x,y,w:bw,h:bh,scale};
      this.layer.style.width = (bw*scale)+'px';
      this.layer.style.height = (bh*scale)+'px';
      this.scene.setAttribute('viewBox',[x,y,bw,bh].join(' '));
    }
    const dx = (b.x-left)*scale;
    const dy = (b.y-top)*scale;
    this.layer.style.transform = this.zoom === 1 && scale === b.scale ? 'none' :
      'translate3d('+dx+'px,'+dy+'px,0) scale('+(scale/b.scale)+')';
    this.surface.classList.toggle('can-pan', this.zoom > 1.001);
    this.change(this);
  }

  local(point) {
    const r = this.pinch?.rect || this.surface.getBoundingClientRect();
    return {x:point.x-r.left-r.width/2, y:point.y-r.top-r.height/2};
  }

  world(point) {
    const off = this.local(point);
    return {x:this.x + off.x/this.scale, y:this.y + off.y/this.scale};
  }

  zoomTo(value, point, anchor) {
    this.stop();
    if (point && !anchor) anchor = this.world(point);
    this.zoom = clamp(value, 1, this.maxZoom);
    if (this.zoom < 1.002) this.zoom = 1;
    this.size();
    if (this.layout === 'portrait' && (!point || this.zoom === 1)) {
      this.y = this.homeY();
    } else if (point) {
      const off = this.local(point);
      this.x = anchor.x - off.x/this.scale;
      this.y = anchor.y - off.y/this.scale;
    }
    this.render(!!this.pinch);
  }

  pan(dx, dy, defer = false) {
    if (this.zoom === 1) return;
    this.x -= dx / this.scale;
    this.y -= dy / this.scale;
    this.render(defer);
  }

  center(box) {
    this.stop();
    this.x = box.x;
    this.y = box.y;
    this.render();
  }

  wheel(event) {
    event.preventDefault();
    this.stop();
    const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? this.width : 1;
    if (!event.ctrlKey && (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)*.4)) {
      this.pan(-(event.deltaX || event.deltaY)*unit, event.shiftKey ? 0 : -event.deltaY*unit);
    } else {
      const delta = clamp(event.deltaY*unit, -150, 150);
      const speed = event.ctrlKey ? .009 : .0025;
      this.zoomTo(this.zoom*Math.exp(-delta*speed), {x:event.clientX, y:event.clientY});
    }
  }

  beginGesture() {
    const [first,second] = this.points.values();
    if (!first) return;
    this.last = first;
    this.vx = this.vy = 0;
    if (second) {
      this.dragged = true;
      this.double = null;
      this.pinch = {
        gap: Math.max(1, distance(first,second)),
        zoom: this.zoom,
        rect: this.surface.getBoundingClientRect(),
        anchor: this.world(midpoint(first,second))
      };
    } else this.pinch = null;
  }

  down(e) {
    if (e.button !== 0 || e.isPrimary === false && e.pointerType === 'mouse') return;
    e.preventDefault();
    this.stop();
    this.mount.setPointerCapture(e.pointerId);
    const p = {x:e.clientX, y:e.clientY, t:e.timeStamp};
    if (this.points.size === 0) {
      this.start = p;
      this.dragged = false;
      this.wasMulti = false;
    } else this.wasMulti = true;
    this.points.set(e.pointerId,p);
    this.beginGesture();
  }

  move(e) {
    if (!this.points.has(e.pointerId)) return;
    const p = {x:e.clientX,y:e.clientY,t:e.timeStamp};
    this.points.set(e.pointerId,p);
    if (this.pinch) {
      const [a,b] = this.points.values();
      this.zoomTo(this.pinch.zoom * distance(a,b)/this.pinch.gap, midpoint(a,b),this.pinch.anchor);
      return;
    }
    if (!this.dragged && distance(p, this.start) < (e.pointerType === 'mouse' ? 4 : 8)) return;
    if (!this.dragged) this.surface.classList.add('dragging');
    this.dragged = true;
    this.double = null;
    const dt = Math.max(8, p.t - this.last.t);
    const dx = p.x-this.last.x, dy = p.y-this.last.y;
    this.pan(dx,dy,true);
    this.vx = this.vx*.55 + .45*dx/dt;
    this.vy = this.vy*.55 + .45*dy/dt;
    this.last = p;
  }

  up(e) {
    if (!this.points.has(e.pointerId)) return;
    this.points.delete(e.pointerId);
    if (this.pinch || this.pending) {
      this.pinch = null;
      this.render();
    }
    if (this.points.size) {
      this.beginGesture();
      return;
    }
    this.surface.classList.remove('dragging');
    const point = {x:e.clientX,y:e.clientY,t:e.timeStamp};
    if (this.dragged || this.wasMulti || distance(point,this.start) > 9) {
      if (e.pointerType === 'touch' && !this.wasMulti && point.t - this.last.t < 75) this.glide();
      return;
    }
    if (point.t - this.start.t > 850) return;
    const hit = this.tap(point.x, point.y, this.scale, e.pointerType !== 'mouse');
    if (hit) { this.double = null; return; }
    if (this.double && point.t-this.double.t < 330 && distance(point,this.double) < 28) {
      this.zoomTo(this.zoom > 1.01 ? 1 : 2, point);
      this.double = null;
    } else this.double = point;
  }

  glide() {
    this.stop();
    let last = performance.now();
    const next = now => {
      const dt = clamp(now-last, 1, 34);
      last = now;
      const decay = Math.exp(-dt/155);
      this.vx *= decay;
      this.vy *= decay;
      const x = this.x, y = this.y;
      this.pan(this.vx*dt,this.vy*dt);
      if (this.x === x) this.vx = 0;
      if (this.y === y) this.vy = 0;
      if (Math.hypot(this.vx,this.vy) > .035) this.inertia = requestAnimationFrame(next);
    };
    if (this.zoom > 1 && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
      this.inertia = requestAnimationFrame(next);
    }
  }

  cancel() {
    this.stop();
    this.points.clear();
    const settle = this.pinch || this.pending;
    this.double = this.pinch = null;
    if (settle) this.render();
    this.surface.classList.remove('dragging');
  }
}
