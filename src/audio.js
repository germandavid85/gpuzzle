// Tiny synthesized sound kit — no audio files needed.
let ctx = null;
let master = null;
let enabled = true;
let noiseBuf = null;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.45;
    master.connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

function tone({ type = 'sine', f0 = 440, f1 = null, dur = 0.2, gain = 0.25, delay = 0, attack = 0.01, filter = null }) {
  const c = ac();
  if (!c || !enabled) return;
  const t = c.currentTime + delay;
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = o;
  if (filter) {
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = filter;
    o.connect(f);
    node = f;
  }
  node.connect(g);
  g.connect(master);
  o.start(t);
  o.stop(t + dur + 0.05);
}

function noise({ dur = 0.2, gain = 0.2, freq = 800, delay = 0, type = 'lowpass' }) {
  const c = ac();
  if (!c || !enabled) return;
  const t = c.currentTime + delay;
  const s = c.createBufferSource();
  s.buffer = noiseBuf;
  const f = c.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  const g = c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  s.connect(f);
  f.connect(g);
  g.connect(master);
  s.start(t);
  s.stop(t + dur + 0.05);
}

export const sfx = {
  get enabled() {
    return enabled;
  },
  setEnabled(v) {
    enabled = v;
  },
  unlock() {
    ac();
  },
  tap() {
    tone({ type: 'triangle', f0: 660, f1: 880, dur: 0.06, gain: 0.12 });
  },
  vroom(pitch = 1) {
    tone({ type: 'sawtooth', f0: 70 * pitch, f1: 190 * pitch, dur: 0.55, gain: 0.12, attack: 0.04, filter: 700 });
    tone({ type: 'square', f0: 45 * pitch, f1: 95 * pitch, dur: 0.5, gain: 0.06, attack: 0.04, filter: 400 });
  },
  honk() {
    tone({ type: 'square', f0: 392, dur: 0.22, gain: 0.08, filter: 1800 });
    tone({ type: 'square', f0: 494, dur: 0.22, gain: 0.08, filter: 1800 });
  },
  bump() {
    noise({ dur: 0.16, gain: 0.35, freq: 500 });
    tone({ type: 'sine', f0: 140, f1: 50, dur: 0.2, gain: 0.3 });
    tone({ type: 'square', f0: 392, dur: 0.18, gain: 0.06, delay: 0.08, filter: 1800 });
    tone({ type: 'square', f0: 466, dur: 0.18, gain: 0.06, delay: 0.08, filter: 1800 });
  },
  refuse() {
    tone({ type: 'square', f0: 1000, dur: 0.07, gain: 0.06, filter: 2500 });
    tone({ type: 'square', f0: 1000, dur: 0.07, gain: 0.06, delay: 0.12, filter: 2500 });
  },
  meow() {
    tone({ type: 'sine', f0: 600, f1: 1100, dur: 0.15, gain: 0.12 });
    tone({ type: 'sine', f0: 1100, f1: 520, dur: 0.25, gain: 0.12, delay: 0.14 });
  },
  hiss() {
    noise({ dur: 0.35, gain: 0.2, freq: 3500, type: 'highpass' });
  },
  crane() {
    tone({ type: 'sawtooth', f0: 110, f1: 160, dur: 1.2, gain: 0.05, attack: 0.1, filter: 500 });
    tone({ type: 'triangle', f0: 880, f1: 1320, dur: 0.15, gain: 0.08, delay: 0.5 });
  },
  coin() {
    tone({ type: 'square', f0: 988, dur: 0.08, gain: 0.07, filter: 3000 });
    tone({ type: 'square', f0: 1319, dur: 0.22, gain: 0.07, delay: 0.08, filter: 3000 });
  },
  gate() {
    tone({ type: 'triangle', f0: 1200, dur: 0.05, gain: 0.04 });
  },
  win() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    notes.forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.22, gain: 0.16, delay: i * 0.1 }));
    tone({ type: 'sine', f0: 262, dur: 0.8, gain: 0.1, delay: 0.3 });
  },
  fail() {
    [392, 330, 262].forEach((f, i) => tone({ type: 'triangle', f0: f, f1: f * 0.97, dur: 0.3, gain: 0.15, delay: i * 0.18 }));
  },
  move() {
    tone({ type: 'triangle', f0: 520, dur: 0.035, gain: 0.05 });
  },
  turn() {
    tone({ type: 'triangle', f0: 700, f1: 940, dur: 0.07, gain: 0.07 });
  },
  land() {
    tone({ type: 'sine', f0: 180, f1: 90, dur: 0.12, gain: 0.16 });
  },
  slam() {
    noise({ dur: 0.12, gain: 0.25, freq: 400 });
    tone({ type: 'sine', f0: 120, f1: 45, dur: 0.22, gain: 0.32 });
  },
  clear(n = 1) {
    const base = [523, 659, 784, 1047, 1319, 1568, 2093];
    for (let i = 0; i < Math.min(2 + n, base.length); i++) tone({ type: 'square', f0: base[i], dur: 0.12, gain: 0.07, delay: i * 0.06, filter: 3000 });
    noise({ dur: 0.3, gain: 0.08, freq: 2500, type: 'highpass' });
  },
  levelUp() {
    [392, 523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.18, gain: 0.14, delay: i * 0.08 }));
  },
  warn() {
    [0, 0.25, 0.5].forEach((d) => tone({ type: 'square', f0: 880, dur: 0.12, gain: 0.06, delay: d, filter: 2000 }));
  },
  star(i) {
    tone({ type: 'triangle', f0: 880 * Math.pow(1.26, i), dur: 0.25, gain: 0.14 });
  },
};
