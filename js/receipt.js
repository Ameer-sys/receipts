// Draws the paper receipt on a 2D canvas. The 3D printer and the saved image share it.
import { MONTHS, TAPS, fmt, hourName } from './stats.js';

const INK = '#1b1a5e';

// Worked out from the year's counts, so two people never share one by accident and yours never changes.
function serial(s) {
  let h = 2166136261; for (const n of [s.year, ...s.days.map(d => d.n), ...Object.values(s.by)]) h = Math.imul(h ^ n, 16777619) >>> 0;
  const t = String(h % 1e8).padStart(8, '0'); return t.slice(0, 4) + '-' + t.slice(4);
}

export function receiptLines(s, { names = false, sample = false, who = '' } = {}) {
  const lastDay = s.days[s.last];
  const top = s.accounts[0];
  return [
    { big: 'RECEIPTS' },
    ...(who ? [{ name: who }] : []),
    { mid: 'your Instagram year, itemized' },
    { mid: 'Receipt no. ' + serial(s) },
    { mid: `Jan 1 to ${MONTHS[lastDay.m].slice(0, 3)} ${lastDay.d}, ${s.year}` },
    ...(sample ? [{ mid: '* sample data *' }] : []),
    { rule: 1 },
    ...Object.entries(TAPS).filter(([k]) => s.by[k]).map(([k, name]) => ({ l: name, r: fmt(s.by[k]) })),
    { rule: 1 },
    { l: 'TOTAL TAPS', r: fmt(s.total), strong: 1 },
    { rule: 1 },
    { l: 'Busiest month', r: MONTHS[s.topMonth] },
    { l: 'Peak hour', r: hourName(s.topHour) },
    { l: 'Longest streak', r: `${s.streak.len} days` },
    ...(top ? [{ l: 'Top account', r: names ? '@' + top.name : `${fmt(top.n)} taps` }] : []),
    { rule: 1 },
    { mid: 'CUSTOMER TYPE' },
    { type: s.type.name },
    { gap: 10 },
    { wrap: s.roasts[0] },
    { rule: 1 },
    { bars: s.months },
    { mid: 'thank you for scrolling' },
    { mid: 'ameer-sys.github.io/receipts' },
  ];
}

export function drawReceipt(ctx, W, lines, paint = true) {
  const u = W / 512, pad = 34 * u, dot = px => `${px * u}px DotGothic16, monospace`;
  let y = 30 * u;
  ctx.fillStyle = INK; ctx.textBaseline = 'top';
  const put = (t, x, align) => { ctx.textAlign = align; if (paint) ctx.fillText(t, x, y); };
  const fit = (t, px, font) => { ctx.font = font(px); while (ctx.measureText(t).width > W - pad * 2 && px > 14) ctx.font = font(--px); return px; };
  for (const n of lines) {
    if (n.big) { fit(n.big, 74, p => `${p * u}px "Dela Gothic One", sans-serif`); put(n.big, W / 2, 'center'); y += 92 * u; }
    else if (n.name) { const p = fit(n.name, 40, p => `700 ${p * u}px "Familjen Grotesk", sans-serif`); put(n.name, W / 2, 'center'); y += (p + 14) * u; }
    else if (n.type) { const p = fit(n.type, 46, p => `${p * u}px "Dela Gothic One", sans-serif`); put(n.type, W / 2, 'center'); y += (p + 18) * u; }
    else if (n.mid) { fit(n.mid, 26, dot); put(n.mid, W / 2, 'center'); y += 36 * u; }
    else if (n.l) {
      const px = n.strong ? 38 : 28; ctx.font = dot(px); put(n.l, pad, 'left');
      const room = W - pad * 2 - ctx.measureText(n.l).width - 14 * u; let p = px;
      while (ctx.measureText(n.r).width > room && p > 13) ctx.font = dot(--p);
      put(n.r, W - pad, 'right'); y += (px + 12) * u;
    } else if (n.wrap) {
      ctx.font = dot(27); let row = '';
      for (const w of n.wrap.split(' ')) {
        if (ctx.measureText(row + ' ' + w).width > W - pad * 2) { put(row, W / 2, 'center'); y += 36 * u; row = w; } else row += (row && ' ') + w;
      }
      put(row, W / 2, 'center'); y += 40 * u;
    } else if (n.rule) { ctx.font = dot(26); if (paint) for (let x = pad; x < W - pad; x += 13 * u) ctx.fillRect(x, y + 12 * u, 8 * u, 3 * u); y += 30 * u; }
    else if (n.bars) { // the barcode is the year: twelve groups, each as heavy as its month
      const max = Math.max(...n.bars, 1), w = (W - pad * 2) / 48;
      n.bars.forEach((v, m) => [1, .55, .8, .35].forEach((k, i) => paint && ctx.fillRect(pad + (m * 4 + i) * w, y + 6 * u, Math.max(1.5 * u, w * (.12 + .8 * k * v / max)), 84 * u)));
      y += 104 * u;
    } else if (n.gap) y += n.gap * u;
  }
  return y + 34 * u;
}

export function receiptCanvas(lines, W) {
  const c = document.createElement('canvas'); c.width = W; c.height = 8;
  let g = c.getContext('2d');
  c.height = Math.ceil(drawReceipt(g, W, lines, false));
  g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, W, c.height);
  drawReceipt(g, W, lines);
  return c;
}

export function shareImage(s, opts) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1920;
  const g = c.getContext('2d');
  g.fillStyle = '#2b2ff2'; g.fillRect(0, 0, 1080, 1920);
  // one square for every day of the year, brighter when busier
  const max = Math.max(...s.days.map(d => d.n), 1);
  s.days.forEach(d => {
    const v = d.n / max; g.fillStyle = v > .5 ? '#ffe03d' : v > .12 ? '#ff8fc4' : '#4549ff';
    g.fillRect(24 + d.m * 87, 22 + (d.d - 1) * 60.6, 75, 48);
  });
  const paper = receiptCanvas(receiptLines(s, opts), 1024);
  const k = Math.min(780 / paper.width, 1690 / paper.height), w = paper.width * k, h = paper.height * k;
  g.translate(540, 960); g.rotate(-.025);
  g.shadowColor = 'rgba(10,8,90,.55)'; g.shadowBlur = 50; g.shadowOffsetY = 26;
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-w / 2, -h / 2);
  const teeth = 26, step = w / teeth;
  for (let i = 0; i < teeth; i++) { g.lineTo(-w / 2 + (i + .5) * step, -h / 2 - 14); g.lineTo(-w / 2 + (i + 1) * step, -h / 2); }
  g.lineTo(w / 2, h / 2);
  for (let i = teeth; i > 0; i--) { g.lineTo(-w / 2 + (i - .5) * step, h / 2 + 14); g.lineTo(-w / 2 + (i - 1) * step, h / 2); }
  g.fill(); g.shadowColor = 'transparent';
  g.drawImage(paper, -w / 2, -h / 2, w, h);
  return c;
}
