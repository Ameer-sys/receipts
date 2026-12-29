// Anonymous totals: a visit, a sample opened, an export opened. Each sends one fixed word and nothing else.
// This file never sees the export. The words are listed here so no caller can pass anything through.
const WORDS = { visit: 'visit', sample: 'sample-opened', export: 'export-opened' };
const sent = new Set();

export function countUrl(what, from = '') {
  if (!Object.hasOwn(WORDS, what)) return '';
  const q = new URLSearchParams({ p: WORDS[what], t: WORDS[what], rnd: Math.random().toString(36).slice(2, 7) });
  if (what === 'visit') { try { const u = new URL(from); if (/^https?:$/.test(u.protocol)) q.set('r', u.origin); } catch { /* opened directly */ } } // the site only, not the page
  else q.set('e', 'true');
  return `https://ameer-sys.goatcounter.com/count?${q}`;
}

export function count(what) {
  if (location.hostname !== 'ameer-sys.github.io' || navigator.webdriver || sent.has(what)) return; // copies and tests don't count
  const url = countUrl(what, document.referrer); if (!url) return;
  sent.add(what);
  const img = new Image(); img.referrerPolicy = 'no-referrer'; img.src = url; // if it is blocked, the site carries on
}
