// Virtual joystick plus A/B, with the keyboard as a fallback for desktop browsers.
// A and B are press counters, not booleans: the server compares them with the last
// value it saw, so a tap shorter than one network tick is never lost.
export class Controls {
  constructor() {
    this.mx = 0;
    this.my = 0;
    this.a = 0;
    this.b = 0;
    this.bHeld = false;
    this.guard = false;
    this.s = 0;
    this.keys = new Set();
    this.onA = () => {};
    this.onB = () => {};
    this.joystick();
    this.pads();
    this.keyboard();
  }

  joystick() {
    const base = document.getElementById('joystick');
    const stick = base.querySelector('.stick');
    let id = null;
    const set = (e) => {
      const r = base.getBoundingClientRect();
      const half = r.width / 2;
      let dx = (e.clientX - (r.left + half)) / half;
      let dy = (e.clientY - (r.top + half)) / half;
      const len = Math.hypot(dx, dy);
      if (len > 1) ((dx /= len), (dy /= len));
      // A small dead zone stops a resting thumb from drifting the bear.
      const live = len < 0.15 ? 0 : 1;
      this.mx = dx * live;
      this.my = dy * live;
      stick.style.transform = `translate(${dx * half * 0.6}px, ${dy * half * 0.6}px)`;
    };
    const reset = () => {
      id = null;
      this.mx = this.my = 0;
      stick.style.transform = '';
    };
    base.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      base.setPointerCapture(id);
      set(e);
    });
    base.addEventListener('pointermove', (e) => e.pointerId === id && set(e));
    base.addEventListener('pointerup', (e) => e.pointerId === id && reset());
    base.addEventListener('pointercancel', reset);
  }

  pads() {
    const a = document.getElementById('btn-a');
    const b = document.getElementById('btn-b');
    a.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.pressA();
    });
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      b.setPointerCapture(e.pointerId);
      this.pressB();
    });
    const release = () => (this.bHeld = false);
    b.addEventListener('pointerup', release);
    b.addEventListener('pointercancel', release);
    document.getElementById('btn-search').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.s++;
    });
    const guard = document.getElementById('btn-guard');
    guard.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      guard.setPointerCapture(e.pointerId);
      this.guard = true;
    });
    for (const ev of ['pointerup', 'pointercancel']) guard.addEventListener(ev, () => (this.guard = false));
  }

  pressA() {
    this.a++;
    this.onA();
  }

  pressB() {
    this.b++;
    this.bHeld = true;
    this.onB();
  }

  keyboard() {
    const map = { ArrowUp: 'u', KeyW: 'u', ArrowDown: 'd', KeyS: 'd', ArrowLeft: 'l', KeyA: 'l', ArrowRight: 'r', KeyD: 'r' };
    window.addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT') return;
      if (map[e.code]) this.keys.add(map[e.code]);
      if (e.repeat) return;
      if (e.code === 'Space' || e.code === 'KeyJ') this.pressA();
      if (e.code === 'KeyK' || e.code === 'ShiftLeft') this.pressB();
      if (e.code === 'KeyL') this.guard = true;
      if (e.code === 'KeyF') this.s++;
    });
    window.addEventListener('keyup', (e) => {
      if (map[e.code]) this.keys.delete(map[e.code]);
      if (e.code === 'KeyK' || e.code === 'ShiftLeft') this.bHeld = false;
      if (e.code === 'KeyL') this.guard = false;
    });
  }

  vector() {
    if (this.keys.size) {
      const x = (this.keys.has('r') ? 1 : 0) - (this.keys.has('l') ? 1 : 0);
      const y = (this.keys.has('d') ? 1 : 0) - (this.keys.has('u') ? 1 : 0);
      const len = Math.hypot(x, y) || 1;
      return { x: x / len, y: y / len };
    }
    return { x: this.mx, y: this.my };
  }
}
