// The 3D stage: a receipt printer, and one paper tile for every day of the year.
// The same tiles rebuild themselves into each chart, so nothing on stage is decoration.
import * as THREE from '../vendor/three.module.min.js';

const N = 366, C = { white: '#ffffff', pink: '#ff8fc4', canary: '#ffe03d', blue: '#2b2ff2', ink: '#1b1a5e', dim: '#7f82ff' };
const col = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, new THREE.Color(v)]));
const ease = t => 1 - (1 - t) ** 4;
const calm = matchMedia('(prefers-reduced-motion: reduce)');

export class Stage {
  constructor(canvas) {
    this.r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    this.dpr = Math.min(devicePixelRatio || 1, 2); this.r.setPixelRatio(this.dpr);
    this.r.shadowMap.enabled = true; this.r.shadowMap.type = THREE.PCFSoftShadowMap;
    this.scene = new THREE.Scene();
    this.cam = new THREE.PerspectiveCamera(32, 1, .1, 200);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xb9b4ff, 2.1));
    const sun = new THREE.DirectionalLight(0xffffff, 2.3); sun.position.set(-6, 14, 9); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0006; sun.shadow.normalBias = .03;
    Object.assign(sun.shadow.camera, { left: -13, right: 13, top: 13, bottom: -13, far: 45 });
    this.scene.add(sun);
    this.world = new THREE.Group(); this.scene.add(this.world);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.ShadowMaterial({ color: 0x0c0a5a, opacity: .28 }));
    this.floor.rotation.x = -Math.PI / 2; this.floor.receiveShadow = true; this.world.add(this.floor);

    this.tiles = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial(), N);
    this.tiles.castShadow = this.tiles.receiveShadow = true; this.tiles.frustumCulled = false; this.world.add(this.tiles);
    this.now = this.blank(); this.from = this.blank(); this.to = this.blank(); this.t0 = -1e9; this.dur = 1;
    this.buildPrinter();
    this.labels = new THREE.Group(); this.world.add(this.labels);
    this.view = { w: 9, h: 7, y: 2, tilt: .32, turn: 0 }; this.camNow = { d: 30, y: 2, tilt: .32, turn: 0 };
    this.mouse = { x: 0, y: 0 }; this.lean = { x: 0, y: 0 };
    addEventListener('pointermove', e => { this.mouse.x = e.clientX / innerWidth * 2 - 1; this.mouse.y = e.clientY / innerHeight * 2 - 1; }, { passive: true });
    this.twist = 0; this.info = null; this.off = null;
    addEventListener('resize', () => this.resize()); this.resize();
    this.dummy = new THREE.Object3D(); this.running = false; this.slow = 0; this.lastT = 0;
    this.heap(true); this.start();
    document.addEventListener('visibilitychange', () => document.hidden ? this.stop() : this.wanted && this.start());
  }
  blank() { return { p: new Float32Array(N * 3), s: new Float32Array(N * 3), r: new Float32Array(N * 3), c: new Float32Array(N * 3).fill(1), d: new Float32Array(N) }; }
  start() { this.wanted = true; if (!this.running) { this.running = true; this.lastT = 0; this.r.setAnimationLoop(t => this.frame(t)); } }
  stop(forGood) { if (forGood) this.wanted = false; this.running = false; this.r.setAnimationLoop(null); }
  resize() {
    const el = this.r.domElement, w = el.clientWidth || innerWidth, h = el.clientHeight || innerHeight, was = this.wide;
    if (w === this.W && h === this.H) return;
    this.W = w; this.H = h; this.wide = w > h * 1.05;
    this.r.setSize(w, h, false); this.cam.aspect = w / h;
    this.cam.updateProjectionMatrix(); this.off = null;
    if (!this.view) return; // still being built
    // rebuild a chart only when the phone is turned; an address bar sliding away should not restart it
    if (was !== this.wide && this.redo) this.redo(); else this.fit();
    this.onresize?.();
  }
  // The part of the screen, in pixels, that is free of text. Every scene is framed to sit inside it.
  setArea(x0, y0, x1, y1) { this.area = [x0, y0, Math.max(x0 + 60, x1), Math.max(y0 + 60, y1)]; this.fit(); }
  fit() {
    if (!this.area || !this.view) return;
    const v = this.view, pts = [], box = (x, y, z, a, b, c) => { for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) pts.push([x + i * a, y + j * b, z + k * c]); };
    if (v.printer) { box(0, 1.05, 0, 2.35, 1.05, 1.8); box(0, 2.1 + this.paperGoal * .49, -.3, 1.4, this.paperGoal * .49, .5); if (!this.wide) box(0, .1, 1.8, 3, .1, 1); }
    else { const { p, s } = this.to; for (let i = 0; i < N; i++) if (s[i * 3]) box(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], s[i * 3] / 2, s[i * 3 + 1] / 2, s[i * 3 + 2] / 2); }
    for (const l of this.labels.children) box(l.position.x, l.position.y, l.position.z, l.scale.x / 2, l.scale.y / 2, 0);
    if (!pts.length) return;
    const [x0, y0, x1, y1] = this.area, th = Math.tan(this.cam.fov * Math.PI / 360), kx = th * this.cam.aspect * (x1 - x0) / this.W * .93, ky = th * (y1 - y0) / this.H * .93;
    const E = v.tilt, cE = Math.cos(E), sE = Math.sin(E), swing = v.spin ? [-.6, -.3, 0, .3, .6] : [-.2, 0, .2]; let Y = v.y || 0, d = 10;
    for (let n = 0; n < 5; n++) {
      d = 1; const q = [];
      for (const t of swing) { const A = v.turn + t, cA = Math.cos(A), sA = Math.sin(A);
        for (const [x, y, z] of pts) { const px = x * cA - z * sA, f = x * sA + z * cA, py = (y - Y) * cE - f * sE, pz = (y - Y) * sE + f * cE; q.push([py, pz]); d = Math.max(d, pz + Math.abs(px) / kx, pz + Math.abs(py) / ky); } }
      let hi = -1e9, lo = 1e9; for (const [py, pz] of q) { const e = py / (d - pz); hi = Math.max(hi, e); lo = Math.min(lo, e); }
      Y += (hi + lo) / 2 * d / Math.max(.35, cE);
    }
    v.d = d; v.y = Y; v.ox = this.W / 2 - (x0 + x1) / 2; v.oy = this.H / 2 - (y0 + y1) / 2;
  }
  // Which tile is under the finger, described by whatever the current chart says it means.
  pick(x, y) {
    if (!this.info) return null;
    ray.setFromCamera(new THREE.Vector2(x / this.W * 2 - 1, 1 - y / this.H * 2), this.cam); this.tiles.boundingSphere = null;
    const hit = ray.intersectObject(this.tiles)[0]; return hit ? this.info(hit.instanceId) : null;
  }

  /* printer */
  buildPrinter() {
    const g = this.printer = new THREE.Group(), box = (w, h, d, color, x, y, z, rad = .22) => {
      const s = new THREE.Shape(), a = w / 2 - rad, b = d / 2 - rad;
      s.absarc(a, b, rad, 0, Math.PI / 2); s.absarc(-a, b, rad, Math.PI / 2, Math.PI); s.absarc(-a, -b, rad, Math.PI, Math.PI * 1.5); s.absarc(a, -b, rad, Math.PI * 1.5, Math.PI * 2);
      const geo = new THREE.ExtrudeGeometry(s, { depth: h - .16, bevelSize: .08, bevelThickness: .08, bevelSegments: 4, curveSegments: 10 });
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color })); m.position.set(x, y + .08, z); m.castShadow = m.receiveShadow = true; g.add(m); return m;
    };
    box(4.5, 1.5, 3.4, C.pink, 0, 0, 0, .5); box(3.9, .42, 2.5, C.canary, 0, 1.6, -.1, .35);
    box(3.1, .08, .34, C.ink, 0, 2.05, .1, .1);
    this.lamp = box(.34, .16, .34, C.canary, 1.6, 1.62, 1.35, .12);
    box(.9, .16, .4, C.white, -1.4, 1.62, 1.32, .14);
    this.seg = 60; const geo = new THREE.PlaneGeometry(1, 1, 1, this.seg);
    this.paper = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
    this.paper.castShadow = true; this.paper.frustumCulled = false; g.add(this.paper);
    this.world.add(g); this.paperLen = 0; this.paperGoal = 0; this.show = 1; this.showGoal = 1;
  }
  print(canvas, { speed = 1.5, restart = true, tease = false } = {}) {
    const m = this.paper.material; m.map?.dispose();
    m.map = new THREE.CanvasTexture(canvas); m.map.colorSpace = THREE.SRGBColorSpace; m.map.anisotropy = 4; m.needsUpdate = true;
    this.paperFull = 2.7 * canvas.height / canvas.width; this.paperGoal = tease && !this.wide ? 2.3 : this.paperFull; this.paperSpeed = speed;
    this.fit(); if (restart) this.paperLen = .2; if (calm.matches) this.paperLen = this.paperGoal;
  }
  bend(time) {
    const p = this.paper.geometry.attributes.position, uv = this.paper.geometry.attributes.uv, L = this.paperLen, ds = L / this.seg;
    let y = 2.1, z = .12, a = -.06;
    for (let i = 0; i <= this.seg; i++) {
      const d = i * ds, row = this.seg - i, v = 1 - (L - d) / this.paperFull;
      for (let k = 0; k < 2; k++) { p.setXYZ(row * 2 + k, (k - .5) * 2.7, y, z); uv.setXY(row * 2 + k, k, v); }
      a = -.05 - .012 * d - .5 * Math.max(0, (d / Math.max(L, 3)) - .82) * 4 + Math.sin(time * 1.3 + d * .7) * .018;
      y += Math.cos(a) * ds; z += Math.sin(a) * ds;
    }
    p.needsUpdate = uv.needsUpdate = true; this.paper.geometry.computeVertexNormals();
  }

  /* tiles */
  go(fill, view, { labels = [], printer = false, dur = 1.5, now = false, info = null } = {}) {
    this.info = info; this.twist = 0; this.settled = false;
    for (const k of ['p', 's', 'r', 'c']) this.from[k].set(this.now[k]);
    for (let i = 0; i < N; i++) {
      const q = fill(i) || { s: [0, 0, 0], p: [this.to.p[i * 3], 0, this.to.p[i * 3 + 2]] }, c = q.c || col.white;
      this.to.p.set(q.p, i * 3); this.to.s.set(q.s, i * 3); this.to.r.set(q.r || [0, 0, 0], i * 3); this.to.c.set([c.r, c.g, c.b], i * 3);
      this.to.d[i] = q.d ?? i / N * .7;
    }
    this.t0 = now || calm.matches ? -1e9 : performance.now() / 1000; this.dur = dur;
    this.view = { ...view, printer }; this.showGoal = printer ? 1 : 0;
    for (const s of this.labels.children) { s.material.map.dispose(); s.material.dispose(); } this.labels.clear();
    for (const l of labels) this.labels.add(this.text(l)); this.labelT = 0; this.fit();
  }
  text({ t, x, y, z, size = .7, ink = C.ink, max = 99 }) {
    const c = document.createElement('canvas'), g = c.getContext('2d'), f = '700 64px "Familjen Grotesk", sans-serif';
    g.font = f; c.width = Math.ceil(g.measureText(t).width) + 12; c.height = 84; g.font = f; g.fillStyle = ink; g.textBaseline = 'middle'; g.fillText(t, 6, 44);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity: 0, depthTest: false }));
    const w = Math.min(max, size * c.width / c.height); s.scale.set(w, w * c.height / c.width, 1); s.position.set(x, y, z); return s;
  }
  heat(v) { return v > .5 ? col.canary : v > .12 ? col.pink : col.white; }

  heap(now) {
    this.redo = null;
    const rnd = i => { const x = Math.sin(i * 127.1 + 3) * 43758.5; return x - Math.floor(x); };
    this.go(i => { const a = rnd(i) * 6.283, r = 3.1 + rnd(i + 500) * (this.wide ? 2.6 : 5.5);
      return { p: [Math.cos(a) * r, .05 + rnd(i + 90) * .1, Math.sin(a) * r * .8], s: [.42, .05, .3], r: [0, rnd(i + 40) * 6, 0], c: [col.white, col.dim, col.pink, col.dim, col.canary][i % 5] }; },
      this.wide ? { w: 6.6, h: 11.4, y: 4.7, tilt: .2, turn: -.36 } : { w: 8.2, h: 7.6, y: 4, tilt: .24, turn: -.3 }, { printer: true, now });
  }
  calendar(s) {
    this.redo = () => this.calendar(s);
    const max = Math.max(...s.days.map(d => d.n), 1), W = this.wide, u = W ? .33 : .5;
    this.go(i => { const d = s.days[i]; if (!d) return; const v = d.n / max, h = .06 + v * 3;
      const x = W ? (d.d - 16) * u : (d.m - 5.5) * .62, z = W ? (d.m - 5.5) * .62 : (d.d - 16) * .3;
      return { p: [x, h / 2, z], s: W ? [.26, h, .5] : [.5, h, .23], c: this.heat(v), d: (d.m + d.d / 31) / 12 * .8 }; },
      W ? { w: 11.5, h: 7.6, y: .6, tilt: .72, turn: -.35 } : { w: 10.6, h: 10, y: .2, tilt: .78, turn: -.22 }, { dur: 1.3, info: i => s.days[i] && { day: i } });
  }
  towers(cols, { gap = .85, names, hi, w = .62, height = 6.4 }) {
    this.redo = () => this.towers(cols, { gap, names, hi, w, height });
    // cols: arrays of day weights stacked into columns
    const sum = cols.map(c => c.reduce((a, b) => a + b, 0)), max = Math.max(...sum, 1), at = [];
    cols.forEach((c, x) => { let y = 0; c.forEach((v, k) => { const h = v / max * height; at.push([(x - (cols.length - 1) / 2) * gap, y + h / 2, h, x, k]); y += h; }); });
    const width = cols.length * gap;
    this.go(i => { const a = at[i]; if (!a || !a[2]) return;
      return { p: [a[0], a[1], 0], s: [w, Math.max(.02, a[2] * .86), w], c: a[3] === hi ? col.canary : a[4] % 2 ? col.white : col.dim, d: a[3] / cols.length * .5 + a[4] * .012 }; },
      { w: width + .6, h: height + 2.2, y: height * .42, tilt: .16, turn: -.24 },
      { labels: names.map((t, x) => ({ t, x: (x - (cols.length - 1) / 2) * gap, y: -.42, z: w, size: .6, max: gap * .98, ink: this.label })), info: i => at[i] && { col: at[i][3], cols: cols.length } });
  }
  clock(s) {
    this.redo = () => this.clock(s);
    const share = spread(s.hours, s.days.length), at = [], top = Math.max(...share, 1);
    share.forEach((n, h) => { const a = h / 24 * Math.PI * 2 - Math.PI / 2; for (let k = 0; k < n; k++) at.push([a, k, h]); });
    const step = Math.min(.16, 2.7 / top);
    this.go(i => { const q = at[i]; if (!q) return; const [a, k, h] = q;
      return { p: [Math.cos(a) * 3.3, step * (k + .5), Math.sin(a) * 3.3], s: [.8, step * .8, .56], r: [0, -a, 0], c: h === s.topHour ? col.canary : h < 5 ? col.ink : col.white, d: h / 24 * .7 + k * .006 }; },
      { w: 9, h: 8.6, y: .7, tilt: .95, turn: 0, spin: .12 },
      { labels: [[0, '12 am'], [6, '6 am'], [12, '12 pm'], [18, '6 pm']].map(([h, t]) => { const a = h / 24 * Math.PI * 2 - Math.PI / 2; return { t, x: Math.cos(a) * 1.6, y: .1, z: Math.sin(a) * 1.5, size: .62, ink: this.label }; }), info: i => at[i] && { hour: at[i][2] } });
  }
  stack(s, frac) { // saves: a leaning pile, one tile for each equal share of the saves
    this.redo = () => this.stack(s, frac); const n = s.days.length;
    this.go(i => { if (i >= n) return; const k = i / n, tower = i % 3, lv = Math.floor(i / 3), h = .052, wob = Math.sin(lv * .13 + tower * 2) * .35 * k;
      return { p: [(tower - 1) * 2.1 + wob, h * (lv + .5), wob], s: [1.5, h * .8, 1.9], r: [0, Math.sin(lv * 1.7 + tower) * .16, 0], c: lv / (n / 3) < frac ? col.canary : lv % 2 ? col.white : col.pink, d: k * .8 }; },
      { w: 7.2, h: 8, y: 3, tilt: .28, turn: -.4 });
  }
  shape(draw, view, tint) { // fill any 2D silhouette with the day tiles
    this.redo = () => this.shape(draw, view, tint);
    const S = 34, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); g.fillStyle = '#000'; draw(g, S);
    const px = g.getImageData(0, 0, S, S).data, on = []; for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) if (px[(y * S + x) * 4 + 3] > 120) on.push([x, y]);
    const u = 7.4 / S;
    this.go(i => { const q = on[Math.floor(i / N * on.length)]; if (!q) return;
      return { p: [(q[0] - S / 2) * u, (S - q[1]) * u, Math.sin(i) * .12], s: [u * 1.25, u * 1.05, .3], c: tint ? col[tint(q[0] / S, q[1] / S)] : [col.white, col.canary, col.white, col.blue][i * 7 % 4] }; },
      { w: 8.4, h: 8.6, y: 3.8, tilt: .06, turn: -.3, ...view });
  }
  spiral(s) {
    this.redo = () => this.spiral(s); const { from, len } = s.streak;
    this.go(i => { const d = s.days[i]; if (!d) return; const a = i * .19 + Math.sqrt(i) * .2, r = .8 + i * .0098, on = i >= from && i < from + len, y = on ? .55 : 0;
      return { p: [Math.cos(a) * r, (on ? .5 : .06) + (i - from) / len * (on ? 1.6 : 0), Math.sin(a) * r], s: on ? [.3, .3, .2 + r * .05] : [.24, d.n ? .1 : .03, .2], r: [0, -a, 0], c: on ? col.canary : d.n ? col.white : col.dim, d: i / N * .9 }; },
      { w: 9.6, h: 7.6, y: .7, tilt: .75, turn: 0, spin: .1 }, { info: i => s.days[i] && { day: i } });
  }
  orbit() {
    this.redo = () => this.orbit();
    this.go(i => { const y = 1 - (i + .5) / N * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996, R = 3;
      return { p: [Math.cos(a) * r * R, y * R + 3.4, Math.sin(a) * r * R], s: [.3, .42, .3], r: [Math.acos(y) * Math.sin(a), a, 0], c: [col.white, col.canary, col.blue][i % 3] }; },
      { w: 7.4, h: 8, y: 3.2, tilt: .1, turn: 0, spin: .35 });
  }
  till(tall) {
    this.redo = null; this.heap();
    if (tall) this.view = { ...this.view, tilt: .1, turn: -.16 };
  }

  frame(ms) {
    const T = performance.now() / 1000, dt = Math.min(.05, this.lastT ? T - this.lastT : .016); this.lastT = T;
    // drop resolution before dropping frames
    this.slow = this.slow * .96 + dt * .04; if (this.slow > .024 && this.dpr > 1 && T - (this.cut || 0) > 2) { this.cut = T; this.dpr = Math.max(1, this.dpr - .35); this.r.setPixelRatio(this.dpr); this.r.setSize(this.W, this.H, false); }

    const { p, s, r, c } = this.now, a = this.from, b = this.to, o = this.dummy, still = calm.matches;
    if (T - this.t0 < this.dur + 1.6 || !this.settled) {
      const done = T - this.t0 > this.dur + 1.2; this.settled = done;
      for (let i = 0; i < N; i++) {
        const k = done ? 1 : ease(Math.min(1, Math.max(0, (T - this.t0 - b.d[i]) / this.dur))), j = i * 3, hop = Math.sin(k * Math.PI) * (.35 + (i % 7) * .1);
        for (let q = j; q < j + 3; q++) { p[q] = a.p[q] + (b.p[q] - a.p[q]) * k; s[q] = a.s[q] + (b.s[q] - a.s[q]) * k; r[q] = a.r[q] + (b.r[q] - a.r[q]) * k; c[q] = a.c[q] + (b.c[q] - a.c[q]) * k; }
        o.position.set(p[j], p[j + 1] + hop, p[j + 2]); o.rotation.set(r[j] + hop * .7, r[j + 1], r[j + 2] + hop * .3); o.scale.set(Math.max(s[j], 1e-4), Math.max(s[j + 1], 1e-4), Math.max(s[j + 2], 1e-4));
        o.updateMatrix(); this.tiles.setMatrixAt(i, o.matrix); this.tiles.setColorAt(i, tmp.setRGB(c[j], c[j + 1], c[j + 2]));
      }
      this.tiles.instanceMatrix.needsUpdate = true; this.tiles.instanceColor.needsUpdate = true;
    }
    this.labelT = Math.min(1, (this.labelT || 0) + dt * .9); const lo = Math.max(0, this.labelT * 2 - 1); for (const l of this.labels.children) l.material.opacity = lo;

    // printer: paper feeds in short bursts, the way a thermal head does
    this.show += (this.showGoal - this.show) * Math.min(1, dt * 5); this.printer.visible = this.show > .02; this.printer.scale.setScalar(Math.max(.001, this.show));
    if (this.printer.visible && this.paperFull) {
      const busy = this.paperLen < this.paperGoal; if (busy) this.paperLen = Math.min(this.paperGoal, this.paperLen + dt * this.paperSpeed * (Math.sin(T * 9) > -.55 ? 1.35 : .1));
      this.printer.position.x = busy && !still ? Math.sin(T * 70) * .008 : 0; this.lamp.material.emissive.set(busy && Math.sin(T * 14) > 0 ? 0xff9a00 : 0); this.bend(still ? 0 : T);
    }

    const v = this.view, d = v.d || 30, n = this.camNow, k = still ? 1 : 1 - Math.exp(-dt * 3.2);
    n.d += (d - n.d) * k; n.y += (v.y - n.y) * k; n.tilt += (v.tilt - n.tilt) * k; n.turn += (v.turn - n.turn) * k;
    if (!this.off) this.off = { x: v.ox || 0, y: v.oy || 0 }; this.off.x += ((v.ox || 0) - this.off.x) * k; this.off.y += ((v.oy || 0) - this.off.y) * k;
    this.cam.setViewOffset(this.W, this.H, this.off.x, this.off.y, this.W, this.H);
    this.lean.x += (this.mouse.x * .16 - this.lean.x) * k; this.lean.y += (this.mouse.y * .06 - this.lean.y) * k;
    const A = n.turn + this.twist + (still ? 0 : this.lean.x + Math.sin(T * .35) * .06 + (v.spin ? Math.sin(T * v.spin) * .5 : 0)), E = Math.max(.02, n.tilt + (still ? 0 : this.lean.y));
    this.cam.position.set(Math.sin(A) * Math.cos(E) * n.d, n.y + Math.sin(E) * n.d, Math.cos(A) * Math.cos(E) * n.d); this.cam.lookAt(0, n.y, 0);
    this.r.render(this.scene, this.cam);
  }
}
const tmp = new THREE.Color(), ray = new THREE.Raycaster();

// split `total` tiles between buckets in proportion, without losing any to rounding
export function spread(vals, total) {
  const sum = vals.reduce((a, b) => a + b, 0) || 1, raw = vals.map(v => v / sum * total), out = raw.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left-- > 0) out[i]++; });
  return out;
}
