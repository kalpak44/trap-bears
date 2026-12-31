// Music and voices are generated files under /audio; sound effects are synthesised here,
// so the game still sounds right if a file is missing.

const MUSIC = { menu: 'menu', gather: 'gather', hunt: 'hunt', escape: 'escape', fight: 'fight', victory: 'victory' };

export class Audio {
  constructor() {
    this.ctx = null;
    this.muted = localStorageGet('muted') === '1';
    this.track = null;
    this.trackName = null;
    this.voices = {};
    fetch('/audio/voices.json')
      .then((r) => (r.ok ? r.json() : {}))
      .then((v) => (this.voices = v))
      .catch(() => {});
  }

  // Phones only allow sound after a touch, so the context is created on the first one.
  unlock() {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.6;
      this.master.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (this.trackName && this.track?.paused && !this.muted) this.track.play().catch(() => {});
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorageSet('muted', this.muted ? '1' : '0');
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.6;
    if (this.track) this.track.muted = this.muted;
    return this.muted;
  }

  music(name) {
    if (this.trackName === name) return;
    this.trackName = name;
    const old = this.track;
    if (old) fadeOut(old);
    if (!name) {
      this.track = null;
      return;
    }
    const a = new window.Audio(`/audio/${MUSIC[name]}.mp3`);
    a.loop = name !== 'victory';
    a.volume = name === 'victory' ? 0.7 : 0.38;
    a.muted = this.muted;
    a.play().catch(() => {});
    this.track = a;
  }

  voice(text, rate = 1) {
    const file = this.voices[text];
    if (!file || this.muted) return false;
    const a = new window.Audio(`/audio/${file}`);
    a.volume = 0.95;
    a.playbackRate = rate;
    if (rate !== 1) a.preservesPitch = false;
    a.play().catch(() => {});
    return true;
  }

  sfx(name, volume = 1) {
    if (!this.ctx || this.muted) return;
    const fn = SFX[name];
    if (!fn) return;
    const out = this.ctx.createGain();
    out.gain.value = volume;
    out.connect(this.master);
    fn(this.ctx, out);
  }
}

function fadeOut(a) {
  const step = () => {
    a.volume = Math.max(0, a.volume - 0.05);
    if (a.volume > 0) setTimeout(step, 40);
    else a.pause();
  };
  step();
}

function tone(ctx, out, { type = 'sine', from, to = from, dur = 0.15, vol = 0.4, delay = 0 }) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g).connect(out);
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(ctx, out, { dur = 0.2, vol = 0.3, freq = 1200, q = 1, delay = 0, sweep }) {
  const t = ctx.currentTime + delay;
  const buf = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(freq, t);
  if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  src.connect(f).connect(g).connect(out);
  src.start(t);
}

const SFX = {
  pickup: (c, o) => {
    tone(c, o, { type: 'triangle', from: 880, dur: 0.08 });
    tone(c, o, { type: 'triangle', from: 1320, dur: 0.12, delay: 0.07 });
  },
  place: (c, o) => noise(c, o, { dur: 0.15, freq: 400, vol: 0.5 }),
  dig: (c, o) => {
    for (let i = 0; i < 3; i++) noise(c, o, { dur: 0.08, freq: 600, vol: 0.4, delay: i * 0.09 });
  },
  fall: (c, o) => tone(c, o, { type: 'sine', from: 900, to: 120, dur: 0.7, vol: 0.35 }),
  slip: (c, o) => tone(c, o, { type: 'sawtooth', from: 300, to: 1400, dur: 0.4, vol: 0.18 }),
  boing: (c, o) => tone(c, o, { type: 'sine', from: 180, to: 700, dur: 0.3, vol: 0.4 }),
  splat: (c, o) => {
    noise(c, o, { dur: 0.25, freq: 300, vol: 0.7, q: 0.5 });
    tone(c, o, { type: 'square', from: 120, to: 60, dur: 0.2, vol: 0.2 });
  },
  buzz: (c, o) => tone(c, o, { type: 'sawtooth', from: 220, to: 240, dur: 0.6, vol: 0.12 }),
  magnet: (c, o) => tone(c, o, { type: 'square', from: 90, to: 420, dur: 0.6, vol: 0.12 }),
  whoosh: (c, o) => noise(c, o, { dur: 1.2, freq: 300, sweep: 4000, vol: 0.5, q: 0.7 }),
  net: (c, o) => noise(c, o, { dur: 0.3, freq: 2000, sweep: 500, vol: 0.3 }),
  bonk: (c, o) => {
    tone(c, o, { type: 'square', from: 320, to: 90, dur: 0.12, vol: 0.35 });
    noise(c, o, { dur: 0.08, freq: 1500, vol: 0.3 });
  },
  crit: (c, o) => {
    tone(c, o, { type: 'square', from: 520, to: 60, dur: 0.25, vol: 0.4 });
    tone(c, o, { type: 'triangle', from: 1500, to: 2500, dur: 0.2, vol: 0.2, delay: 0.05 });
  },
  block: (c, o) => tone(c, o, { type: 'triangle', from: 1800, to: 1200, dur: 0.12, vol: 0.3 }),
  whiff: (c, o) => noise(c, o, { dur: 0.12, freq: 2500, sweep: 800, vol: 0.2 }),
  footstep: (c, o) => noise(c, o, { dur: 0.075, freq: 460, sweep: 250, vol: 0.32, q: 0.65 }),
  skid: (c, o) => noise(c, o, { dur: 0.19, freq: 1450, sweep: 430, vol: 0.32, q: 0.85 }),
  swing: (c, o) => noise(c, o, { dur: 0.2, freq: 700, sweep: 2650, vol: 0.33, q: 0.7 }),
  rush: (c, o) => {
    noise(c, o, { dur: 0.26, freq: 570, sweep: 1850, vol: 0.32, q: 0.55 });
    tone(c, o, { from: 330, to: 150, dur: 0.16, vol: 0.12 });
  },
  magicShot: (c, o) => {
    tone(c, o, { type: 'sine', from: 360, to: 1500, dur: 0.19, vol: 0.22 });
    noise(c, o, { dur: 0.23, freq: 2100, sweep: 620, vol: 0.25 });
  },
  magicHit: (c, o) => {
    tone(c, o, { type: 'triangle', from: 620, to: 110, dur: 0.2, vol: 0.27 });
    noise(c, o, { dur: 0.12, freq: 1500, vol: 0.22 });
  },
  iceCast: (c, o) => {
    noise(c, o, { dur: 0.23, freq: 1100, sweep: 4700, vol: 0.2, q: 1.4 });
    tone(c, o, { type: 'sine', from: 1700, to: 1100, dur: 0.25, vol: 0.14 });
  },
  iceHit: (c, o) => {
    noise(c, o, { dur: 0.14, freq: 4200, sweep: 1700, vol: 0.35, q: 1.1 });
    tone(c, o, { type: 'triangle', from: 1800, to: 1050, dur: 0.22, vol: 0.14 });
  },
  land: (c, o) => {
    noise(c, o, { dur: 0.11, freq: 390, vol: 0.27, q: 0.6 });
    tone(c, o, { from: 115, to: 55, dur: 0.14, vol: 0.24 });
  },
  beep: (c, o) => tone(c, o, { type: 'square', from: 660, dur: 0.12, vol: 0.2 }),
  go: (c, o) => tone(c, o, { type: 'square', from: 990, dur: 0.35, vol: 0.25 }),
  gong: (c, o) => {
    tone(c, o, { type: 'sine', from: 200, to: 190, dur: 1.4, vol: 0.5 });
    tone(c, o, { type: 'sine', from: 403, to: 396, dur: 1.0, vol: 0.2 });
  },
  door: (c, o) => {
    noise(c, o, { dur: 1.0, freq: 150, vol: 0.5, q: 0.4 });
    [523, 659, 784, 1047].forEach((f, i) => tone(c, o, { type: 'triangle', from: f, dur: 0.4, vol: 0.25, delay: 0.6 + i * 0.12 }));
  },
  ko: (c, o) => [523, 440, 349, 262].forEach((f, i) => tone(c, o, { type: 'triangle', from: f, dur: 0.25, vol: 0.25, delay: i * 0.16 })),
  place_shovel: (c, o) => {
    for (let i = 0; i < 4; i++) noise(c, o, { dur: 0.09, freq: 500 + i * 120, vol: 0.5, delay: i * 0.13 });
    tone(c, o, { type: 'triangle', from: 1400, to: 900, dur: 0.1, vol: 0.15, delay: 0.55 });
  },
  place_leaves: (c, o) => {
    noise(c, o, { dur: 0.6, freq: 4000, sweep: 2500, vol: 0.25, q: 0.6 });
    tone(c, o, { type: 'sine', from: 500, to: 900, dur: 0.25, vol: 0.15, delay: 0.3 });
  },
  place_banana: (c, o) => {
    tone(c, o, { type: 'sine', from: 600, to: 1800, dur: 0.35, vol: 0.25 });
    tone(c, o, { type: 'sine', from: 1800, to: 500, dur: 0.3, vol: 0.2, delay: 0.35 });
    noise(c, o, { dur: 0.08, freq: 900, vol: 0.3, delay: 0.62 });
  },
  place_honey: (c, o) => {
    for (let i = 0; i < 4; i++) tone(c, o, { type: 'sine', from: 260 - i * 20, to: 120, dur: 0.12, vol: 0.35, delay: i * 0.14 });
  },
  place_net: (c, o) => {
    noise(c, o, { dur: 0.25, freq: 1800, sweep: 600, vol: 0.3 });
    tone(c, o, { type: 'triangle', from: 300, to: 900, dur: 0.08, vol: 0.25, delay: 0.3 });
  },
  place_swatter: (c, o) => {
    tone(c, o, { type: 'sine', from: 150, to: 900, dur: 0.18, vol: 0.35 });
    tone(c, o, { type: 'sine', from: 900, to: 300, dur: 0.3, vol: 0.3, delay: 0.18 });
    tone(c, o, { type: 'sine', from: 300, to: 600, dur: 0.2, vol: 0.2, delay: 0.48 });
  },
  place_magnet: (c, o) => {
    noise(c, o, { dur: 0.1, freq: 300, vol: 0.5 });
    tone(c, o, { type: 'square', from: 1200, to: 2400, dur: 0.25, vol: 0.12, delay: 0.1 });
    tone(c, o, { type: 'sawtooth', from: 80, to: 82, dur: 0.4, vol: 0.12, delay: 0.1 });
  },
  place_vacuum: (c, o) => {
    tone(c, o, { type: 'sawtooth', from: 60, to: 220, dur: 0.8, vol: 0.18 });
    noise(c, o, { dur: 0.8, freq: 800, sweep: 3000, vol: 0.25 });
    tone(c, o, { type: 'triangle', from: 880, dur: 0.1, vol: 0.15, delay: 0.85 });
  },
  creak: (c, o) => tone(c, o, { type: 'sawtooth', from: 180, to: 320, dur: 0.35, vol: 0.06 }),
  slam: (c, o) => {
    noise(c, o, { dur: 0.15, freq: 250, vol: 0.5, q: 0.7 });
    tone(c, o, { type: 'sine', from: 110, to: 60, dur: 0.18, vol: 0.3 });
  },
  // Comedy stings after a caught prank: a drum rimshot, or a sad trombone.
  rimshot: (c, o) => {
    tone(c, o, { type: 'sine', from: 180, to: 90, dur: 0.12, vol: 0.4 });
    tone(c, o, { type: 'sine', from: 160, to: 80, dur: 0.12, vol: 0.4, delay: 0.16 });
    noise(c, o, { dur: 0.5, freq: 7000, vol: 0.18, q: 0.5, delay: 0.34 });
  },
  wahwah: (c, o) => {
    [392, 370, 349, 330].forEach((f, i) =>
      tone(c, o, { type: 'sawtooth', from: f, to: i === 3 ? f * 0.92 : f, dur: i === 3 ? 0.8 : 0.32, vol: 0.12, delay: i * 0.36 }),
    );
  },
  splash: (c, o) => {
    noise(c, o, { dur: 0.6, freq: 1200, sweep: 300, vol: 0.5, q: 0.6 });
    tone(c, o, { type: 'sine', from: 500, to: 150, dur: 0.3, vol: 0.2 });
  },
  pop: (c, o) => {
    tone(c, o, { type: 'sine', from: 400, to: 1400, dur: 0.06, vol: 0.4 });
    noise(c, o, { dur: 0.05, freq: 3000, vol: 0.3, delay: 0.05 });
  },
  gulp: (c, o) => {
    for (let i = 0; i < 3; i++) tone(c, o, { type: 'sine', from: 300 + i * 80, to: 120, dur: 0.12, vol: 0.3, delay: i * 0.15 });
    tone(c, o, { type: 'triangle', from: 600, to: 1800, dur: 0.4, vol: 0.12, delay: 0.45 });
  },
  zap: (c, o) => {
    for (let i = 0; i < 6; i++) tone(c, o, { type: 'square', from: 1800 - i * 150, to: 200, dur: 0.07, vol: 0.18, delay: i * 0.07 });
    noise(c, o, { dur: 0.5, freq: 3000, vol: 0.2, q: 2 });
  },
  place_shocker: (c, o) => tone(c, o, { type: 'square', from: 300, to: 1600, dur: 0.25, vol: 0.12 }),
  squeak: (c, o) => {
    tone(c, o, { type: 'sine', from: 900, to: 1500, dur: 0.08, vol: 0.3 });
    tone(c, o, { type: 'sine', from: 1500, to: 800, dur: 0.12, vol: 0.25, delay: 0.08 });
  },
  honk: (c, o) => {
    tone(c, o, { type: 'sawtooth', from: 330, to: 310, dur: 0.18, vol: 0.2 });
    tone(c, o, { type: 'sawtooth', from: 440, to: 415, dur: 0.18, vol: 0.12 });
  },
  slap: (c, o) => {
    noise(c, o, { dur: 0.25, freq: 900, sweep: 300, vol: 0.45, q: 0.5 });
    tone(c, o, { type: 'sine', from: 200, to: 90, dur: 0.2, vol: 0.2 });
  },
  phew: (c, o) => tone(c, o, { type: 'sine', from: 600, to: 300, dur: 0.3, vol: 0.2 }),
  nope: (c, o) => tone(c, o, { type: 'square', from: 200, to: 150, dur: 0.18, vol: 0.15 }),
};

function localStorageGet(k) {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
}

function localStorageSet(k, v) {
  try {
    localStorage.setItem(k, v);
  } catch {
    /* private mode */
  }
}

export { localStorageGet, localStorageSet };
