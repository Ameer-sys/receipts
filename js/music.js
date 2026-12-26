// The soundtrack, written as code: no audio files, no licences, nothing to download.
// Eight bars at 120 bpm, split into four layers that loop together.
export const RATE = 32000, BEAT = .5, LOOP = 16;
const N = RATE * LOOP, TAU = Math.PI * 2;
const hz = m => 440 * 2 ** ((m - 69) / 12);
const CHORDS = [[53, 57, 60, 64], [52, 55, 59, 62], [57, 60, 64, 67], [55, 60, 64, 67], [53, 57, 60, 64], [55, 59, 62, 65], [57, 60, 64, 71], [55, 59, 62, 67]];
const ROOTS = [41, 40, 45, 48, 41, 43, 45, 43];

const layer = () => [new Float32Array(N), new Float32Array(N)];
// Tails wrap round to the start, so the loop has no seam.
function add([L, R], at, len, pan, f) {
  const s = Math.round(at * RATE), n = Math.round(len * RATE), l = Math.cos((pan + 1) * Math.PI / 4), r = Math.sin((pan + 1) * Math.PI / 4);
  for (let i = 0; i < n; i++) { const v = f(i / RATE, i), k = (s + i) % N; L[k] += v * l; R[k] += v * r; }
}
function noise(seed) { let x = seed; return () => (x = (x * 16807) % 2147483647) / 1073741823.5 - 1; }

const LAYERS = {
  chords() { // soft electric piano, pushed ahead of the beat
    const o = layer();
    CHORDS.forEach((c, b) => [[0, 1.3, .9], [1.25, .7, .6], [2.5, 1.1, .8]].forEach(([beat, len, g]) => c.forEach((m, k) => {
      const f = hz(m), at = (b * 4 + beat) * BEAT + k * .006, d = len * BEAT * 1.6;
      add(o, at, d + .5, (k - 1.5) * .35, t => {
        const e = Math.min(1, t / .006) * Math.exp(-t * 2.6) * (t > d ? Math.exp(-(t - d) * 14) : 1);
        return g * .115 * e * Math.sin(TAU * f * t + 1.5 * Math.exp(-t * 6) * Math.sin(TAU * f * t) + .35 * Math.exp(-t * 18) * Math.sin(TAU * f * 7 * t));
      });
    })));
    return o;
  },
  bass() {
    const o = layer();
    ROOTS.forEach((m, b) => [[0, .7, 0], [.75, .4, 0], [1.5, .45, 12], [2.5, .7, 0], [3.25, .3, 7], [3.5, .4, 12]].forEach(([beat, len, up]) => {
      const f = hz(m + up), d = len * BEAT; let y = 0;
      add(o, (b * 4 + beat) * BEAT, d + .06, 0, t => {
        const e = Math.min(1, t / .004) * (t > d ? Math.max(0, 1 - (t - d) / .06) : 1) * (.65 + .35 * Math.exp(-t * 9)), p = (f * t) % 1;
        y += (.05 + .22 * Math.exp(-t * 12)) * ((p * 2 - 1) - y); return .2 * e * (Math.sin(TAU * f * t) * .9 + y * .6);
      });
    }));
    return o;
  },
  drums() {
    const o = layer(), r = noise(11);
    for (let q = 0; q < 32; q++) {
      add(o, q * BEAT, .32, 0, t => .36 * Math.exp(-t * 11) * Math.sin(TAU * (48 * t + 4.2 * (1 - Math.exp(-t * 38)))));
      if (q % 2) { let h = 0; add(o, q * BEAT, .2, .08, t => { const n = r(); h += .3 * (n - h); return .19 * (n - h) * (Math.exp(-t * 24) + (t < .024 ? .6 * Math.exp(-(t % .012) * 260) : 0)); }); }
      for (const [off, g, d] of [[0, .035, 70], [.25, .025, 90], [.5, .085, 24], [.77, .035, 80]]) { let h = 0; add(o, (q + off) * BEAT, .16, -.25, t => { const n = r(); h += .7 * (n - h); return g * (n - h) * Math.exp(-t * d) * 1.6; }); }
    }
    return o;
  },
  melody() { // toy mallet
    const o = layer(), line = [[0, 76], [.75, 79], [1.5, 81], [3, 79], [4, 74], [5.5, 71], [6.25, 74], [8, 72], [8.75, 76], [9.5, 79], [11, 76], [12, 79], [13.5, 76], [14.25, 72], [16, 76], [16.75, 79], [17.5, 84], [19, 81], [20, 79], [21.5, 77], [22.25, 74], [24, 76], [24.75, 79], [25.5, 83], [27, 81], [28, 79], [29, 74], [30, 71]];
    for (const [beat, m] of line) for (const [dl, g, pan] of [[0, 1, .15], [.375, .32, -.6], [.75, .13, .6]]) {
      const f = hz(m); add(o, beat * BEAT + dl, .9, pan, t => g * .18 * Math.min(1, t / .002) * (Math.exp(-t * 6) * Math.sin(TAU * f * t) + .3 * Math.exp(-t * 22) * Math.sin(TAU * f * 3.93 * t)));
    }
    return o;
  },
};
export const NAMES = Object.keys(LAYERS);
export const make = name => {
  const o = LAYERS[name]();
  if (name === 'chords' || name === 'melody') { // duck under the kick for bounce
    const depth = name === 'chords' ? .55 : .2;
    for (const c of o) for (let i = 0; i < N; i++) c[i] *= 1 - depth * Math.exp(-((i / RATE) % BEAT) * 9);
  }
  return o;
};
// Thermal printer: bursts of stepper motor and paper hiss.
export function printer(sec) {
  const n = Math.round(sec * RATE), o = new Float32Array(n), r = noise(5); let h = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE, on = Math.sin(t * 9) > -.55 ? 1 : .08, x = r(); h += .35 * (x - h);
    o[i] = on * Math.min(1, t / .03, (sec - t) / .08) * (.06 * h + .035 * Math.sign(Math.sin(TAU * 186 * t)) * (.6 + .4 * Math.sin(TAU * 31 * t)));
  }
  return o;
}

export class Music {
  constructor() {
    this.on = true; try { this.on = localStorage.getItem('receipts-sound') !== 'off'; } catch {}
    this.mix = {}; this.gains = {};
  }
  // Browsers only allow sound after a tap, so this runs from a click.
  async wake() {
    if (this.ctx) return this.ctx.resume();
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    const c = this.ctx = new A(); c.resume();
    this.out = c.createGain(); this.out.gain.value = this.on ? .8 : 0; this.out.connect(c.destination);
    const bufs = {};
    for (const name of NAMES) { await new Promise(r => setTimeout(r, 30)); bufs[name] = this.buffer(make(name)); }
    const at = c.currentTime + .08;
    for (const name of NAMES) {
      const s = c.createBufferSource(), g = this.gains[name] = c.createGain(); s.buffer = bufs[name]; s.loop = true;
      g.gain.value = 0; s.connect(g).connect(this.out); s.start(at);
    }
    this.set(this.mix, .6);
  }
  buffer(chs) { const b = this.ctx.createBuffer(chs.length, chs[0].length, RATE); chs.forEach((c, i) => b.copyToChannel(c, i)); return b; }
  set(mix, time = 1.2) {
    this.mix = mix; if (!this.ctx) return;
    for (const n in this.gains) this.gains[n].gain.setTargetAtTime(mix[n] || 0, this.ctx.currentTime, time / 3);
  }
  print(sec) {
    if (!this.ctx || !this.on) return;
    const s = this.ctx.createBufferSource(); s.buffer = this.buffer([printer(sec)]); s.connect(this.out); s.start(); this.stopPrint(); this.job = s;
  }
  stopPrint() { try { this.job?.stop(); } catch {} this.job = null; }
  toggle() {
    this.on = !this.on; try { localStorage.setItem('receipts-sound', this.on ? 'on' : 'off'); } catch {}
    if (!this.ctx) { if (this.on) this.wake(); } else this.out.gain.setTargetAtTime(this.on ? .8 : 0, this.ctx.currentTime, .08);
    return this.on;
  }
}
