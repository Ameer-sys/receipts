// The soundtrack: a small acoustic band recorded in four looping layers, plus a sound for each object.
const url = b64 => Uint8Array.from(atob(b64), c => c.charCodeAt(0)).buffer;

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
    this.out = c.createGain(); this.out.gain.value = this.on ? .8 : 0; 
    const guard = c.createDynamicsCompressor(); guard.threshold.value = -6; guard.ratio.value = 8; // keeps loud moments from distorting
    this.out.connect(guard).connect(c.destination);
    this.band = c.createGain(); this.band.connect(this.out);
    try {
      const { PAD, LOOP, PARTS, FX, LOOPS } = await import('./sounds.js');
      const names = Object.keys(LOOPS), decode = b => new Promise((ok, no) => c.decodeAudioData(url(b), ok, no));
      const [fx, ...bufs] = await Promise.all([FX, ...names.map(n => LOOPS[n])].map(decode));
      this.fx = fx; this.parts = PARTS; const at = c.currentTime + .08;
      names.forEach((name, i) => {
        const s = c.createBufferSource(), g = this.gains[name] = c.createGain();
        // each file has spare music at both ends, so the loop point is never silent
        s.buffer = bufs[i]; s.loop = true; s.loopStart = PAD / 2; s.loopEnd = PAD / 2 + LOOP; g.gain.value = 0; s.connect(g).connect(this.band); s.start(at, PAD);
      });
      this.set(this.mix, .6); if (this.next) this.play(this.next);
    } catch (e) { console.warn('Sound is unavailable, continuing without it', e); }
  }
  set(mix, time = 1.2) {
    this.mix = mix; if (!this.ctx) return;
    for (const n in this.gains) this.gains[n].gain.setTargetAtTime(mix[n] || 0, this.ctx.currentTime, time / 3);
  }
  // One sound per object. Leaving a scene early fades its sound out instead of cutting it.
  play(name) {
    this.next = name; if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime; if (this.job) { this.job.g.gain.setTargetAtTime(0, t, .05); this.job.s.stop(t + .3); this.job = null; }
    const p = this.parts?.[name]; if (!p) return; this.next = null;
    const s = c.createBufferSource(), g = c.createGain(); s.buffer = this.fx; g.gain.value = 1.55; s.connect(g).connect(this.out); s.start(t, p[0] + .025, p[1]); this.job = { s, g };
    this.band.gain.setTargetAtTime(.8, t, .05); this.band.gain.setTargetAtTime(1, t + Math.min(p[1], 1.4), .3); // the band leans back a little
  }
  toggle() {
    this.on = !this.on; try { localStorage.setItem('receipts-sound', this.on ? 'on' : 'off'); } catch {}
    if (!this.ctx) { if (this.on) this.wake(); } else this.out.gain.setTargetAtTime(this.on ? .8 : 0, this.ctx.currentTime, .08);
    return this.on;
  }
}
