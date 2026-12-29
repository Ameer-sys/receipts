import { listZip, readEntry, MAX_TEXT } from './zip.js';
import { kindOf, parseFile, dedupe, ownerFromName } from './parse.js';
import { compute, detail, yearsIn, sample, fmt, hourName, MONTHS, DAYS, TAPS } from './stats.js';
import { receiptLines, receiptCanvas, shareImage } from './receipt.js';
import { Stage, spread } from './stage.js';
import { Music } from './music.js';
import { count } from './count.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const pause = ms => new Promise(r => setTimeout(r, ms));
const few = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;

const music = new Music();
let stage = null, events = [], years = [], s = null, demo = false, scenes = [], at = 0;
try { stage = new Stage($('stage')); } catch (e) { console.warn('3D is unavailable, continuing without it', e); }

let who = '', reading = 0;
function show(view) {
  if (view !== 'reading') reading++; // leaving retires any import still running
  document.body.dataset.view = view; scrollTo(0, 0); $('chip').hidden = true;
  if (view === 'dash') stage?.stop(true); else stage?.start();
  if (view === 'dash') { music.play(''); scrollMix(); } else if (view !== 'story') music.set({});
  $('resume').hidden = !s || demo; labelSound(); frame();
  // the phone's own Back button moves between screens instead of leaving the site
  const hash = { home: '', reading: '', story: '#story', dash: '#dashboard' }[view];
  if (view !== 'reading' && location.hash !== hash) history.pushState(null, '', hash || location.pathname + location.search);
}
addEventListener('popstate', () => {
  const v = document.body.dataset.view, want = location.hash;
  if ($('share').open) $('share').close();
  if (want === '#story' && s) { if (v !== 'story') play(); } else if (want === '#dashboard' && s) { if (v !== 'dash') openDash(); } else if (v !== 'home') goHome();
});
function goHome() { music.play(''); paint('#2b2ff2', '#fff'); show('home'); stage?.heap(); printSample(); frame(); }

// Tells the 3D stage which part of the screen has no words on it.
function frame() {
  if (!stage) return; const W = stage.W, H = stage.H, v = document.body.dataset.view, pad = 10;
  const under = el => el.getBoundingClientRect().bottom;
  if (v === 'story') { const nav = document.querySelector('#story nav').getBoundingClientRect(), say = $('say').lastElementChild;
    if (stage.wide) stage.setArea(W * .46, 90, W - 30, H - 50); else stage.setArea(pad, (say ? under(say) : 160) + 14, W - pad, nav.top - 8); }
  else if (v === 'home') { const last = document.querySelector('.hero .small'); if (stage.wide) stage.setArea(W * .48, 40, W - 30, H - 20); else stage.setArea(pad, Math.min(under(last) + scrollY + 14, H - 130), W - pad, H - 4); }
  else if (v === 'reading') { if (stage.wide) stage.setArea(W * .48, 40, W - 30, H - 20); else stage.setArea(pad, H * .4, W - pad, H - 10); }
}
if (stage) stage.onresize = frame;
document.fonts?.ready.then(frame);

/* music: the band plays throughout and leans in as the story goes on or the dashboard scrolls */
function storyMix(i) {
  music.play(scenes[i].sound);
  music.set({ chords: 1, bass: i ? 1 : .6, drums: Math.min(1, .35 + i * .33), melody: Math.min(1, i * .45) }, 2.4);
}
function scrollMix() {
  const f = Math.min(1, scrollY / Math.max(1, document.body.scrollHeight - innerHeight));
  music.set({ chords: .7, melody: .25 + .4 * f, bass: .35 + .35 * f, drums: .15 + .45 * f }, 1.5);
}
const SPEAKER = '<path d="M4 9.500h3.500L12 5.500v13l-4.500-4H4z" stroke-linejoin="round"/>';
function labelSound() {
  document.querySelectorAll('[data-sound]').forEach(b => {
    b.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">${SPEAKER}${music.on ? '<path d="M15.500 9.200a4 4 0 0 1 0 5.600M18 6.500a7.800 7.800 0 0 1 0 11" fill="none"/>' : '<path d="m16 9.500 5 5m0-5-5 5" fill="none"/>'}</svg>`;
    b.setAttribute('aria-label', music.on ? 'Turn sound off' : 'Turn sound on'); b.title = b.getAttribute('aria-label');
  });
}
function paint(bg, fg) {
  const st = document.documentElement.style; st.setProperty('--bg', bg); st.setProperty('--fg', fg);
  if (stage) stage.label = fg;
}
async function printSample() {
  try { await Promise.all(['40px "Dela Gothic One"', '20px DotGothic16', '700 20px "Familjen Grotesk"'].map(f => document.fonts.load(f))); } catch {}
  const all = sample(); stage?.print(receiptCanvas(receiptLines(compute(all, yearsIn(all)[0].year), { sample: true, who: '@yourname' }), 768), { speed: 1.6, tease: true }); frame();
}
printSample();

/* reading files */
const PROBLEMS = {
  html: 'This export is in HTML format. Request a new one from Instagram and set the format to JSON.',
  none: 'No Instagram activity was found in there. Check that your export includes likes, comments or saved posts, and that the format is JSON.',
  zip: 'That file could not be opened as a ZIP. If the download was interrupted, download it from Instagram again.',
  type: 'Choose the ZIP that Instagram gave you, or the JSON files inside it.',
  old: 'This browser is too old to open ZIP files. Update it, or unzip the export and choose the JSON files.',
};
function fail(k) { show('home'); paint('#2b2ff2', '#fff'); $('error').textContent = PROBLEMS[k]; $('error').hidden = false; $('error').scrollIntoView({ block: 'center' }); }

async function open(files) {
  files = [...files]; if (!files.length) return;
  $('error').hidden = true; $('bar').value = 0; $('readfile').textContent = 'Opening the ZIP'; show('reading');
  const mine = ++reading, stale = () => mine !== reading;
  const jobs = []; let html = false, zips = 0;
  try {
    for (const f of files) {
      const path = f.webkitRelativePath || f.name;
      if (/\.json$/i.test(path)) { const k = kindOf(path); if (k) jobs.push({ k, name: path, size: f.size, read: () => { if (f.size > MAX_TEXT) throw new Error('entry-too-big'); return f.text(); } }); continue; }
      if (!/\.zip$/i.test(path) && !/zip/.test(f.type)) continue;
      zips++;
      if (!('DecompressionStream' in window)) return fail('old');
      for (const e of await listZip(f)) {
        const k = kindOf(e.name); if (k) jobs.push({ k, name: e.name, size: e.size, read: () => readEntry(f, e) });
        if (/(liked_posts|saved_posts|followers_1|post_comments_1)\.html$/.test(e.name)) html = true;
      }
    }
  } catch (e) { console.warn(e); return stale() ? undefined : fail('zip'); }
  if (stale()) return;
  if (!jobs.length) return fail(html ? 'html' : zips ? 'none' : 'type');

  const all = [], total = jobs.reduce((a, j) => a + j.size, 0) || 1; let done = 0, broken = 0;
  for (const j of jobs) {
    $('readfile').textContent = j.name.split('/').pop();
    await pause(90); // lets the file name paint before a long parse
    if (stale()) return;
    try { for (const e of parseFile(j.k, JSON.parse(await j.read()))) all.push(e); } catch (e) { broken++; console.warn('Skipped', j.name, e); }
    done += j.size; $('bar').value = done / total;
  }
  if (stale()) return;
  const clean = dedupe(all);
  if (!yearsIn(clean).length) return fail('none');
  await pause(350); if (stale()) return;
  who = files.map(f => ownerFromName(f.name)).find(Boolean) || ''; count('export'); begin(clean, false, broken);
}

function begin(list, isDemo, broken = 0) {
  events = list; demo = isDemo; years = yearsIn(events); years.broken = broken;
  const most = Math.max(...years.map(y => y.n));
  pickYear((years.find(y => y.n >= Math.min(50, most)) || years[0]).year); play();
}
function pickYear(y) { s = compute(events, y, !!years.broken); }

/* words for whatever was tapped */
const dayName = d => `${DAYS[d.w]}, ${MONTHS[d.m]} ${d.d}`;
const inMonth = m => s.ev.filter(e => new Date(e.t).getMonth() === m), inHour = h => s.ev.filter(e => new Date(e.t).getHours() === h), inWeek = w => s.ev.filter(e => new Date(e.t).getDay() === w);
const onDay = d => s.ev.filter(e => { const t = new Date(e.t); return t.getMonth() === d.m && t.getDate() === d.d; });
function describe(name, list) {
  const x = detail(list); if (!x.n) return [name + ': no taps', 'Nothing in your export for this one.'];
  return [`${name}: ${few(x.n, 'tap')}`, `${pct(x.n, s.total) || 'Under 1'}% of your year. Mostly ${x.kind} (${fmt(x.kindN)}).${x.who ? ` Top account: @${x.who.name}, ${few(x.who.n, 'tap')}.` : ''}`];
}

/* story */
function buildScenes() {
  const b = s.by, out = [], add = (bg, fg, title, text, act, o = {}) => out.push({ bg, fg, title, text, act, ...o });
  add('#2b2ff2', '#fff', `You tapped ${few(s.total, 'time')} in ${s.year}`, 'A tap is a like, comment, save, story like or post. Each tile is one day, and taller means busier.', g => g.calendar(s), { sound: 'calendar', tip: d => describe(dayName(s.days[d.day]), onDay(s.days[d.day])), hint: 'Drag to spin it. Tap a tile to see that day.' });
  const perMonth = MONTHS.map((_, m) => s.days.filter(d => d.m === m).map(d => d.n));
  add('#ff8fc4', '#1b1a5e', `${MONTHS[s.topMonth]} was your biggest month`, `${few(s.months[s.topMonth], 'tap')}, or ${pct(s.months[s.topMonth], s.total)}% of your whole year.`,
    g => g.towers(perMonth, { gap: .78, names: MONTHS.map(m => m[0]), hi: s.topMonth }), { tip: d => describe(MONTHS[d.col], inMonth(d.col)), hint: 'Tap any month to compare.' });
  add('#5b5eff', '#fff', `You tap most around ${hourName(s.topHour)}`, s.night ? `This is a 24-hour clock. The dark tiles are midnight to 5 a.m., when you tapped ${few(s.night, 'time')}.` : 'This is a 24-hour clock. You never tapped between midnight and 5 a.m., which is suspiciously healthy.', g => g.clock(s), { tip: d => describe(hourName(d.hour), inHour(d.hour)), hint: 'Tap any hour.' });
  const top = s.accounts.slice(0, 5);
  if (top.length && top[0].n > 1) add('#2b2ff2', '#fff', `Your number one account: @${top[0].name}`, `You liked, saved or commented on their posts ${few(top[0].n, 'time')}.` + (top[1] ? ` Second was @${top[1].name}, with ${fmt(top[1].n)}.` : ''),
    g => g.towers(spread(top.map(a => a.n), s.days.length).map(n => Array(n).fill(1)), { gap: 1.7, w: 1.2, names: top.map((a, i) => '#' + (i + 1)), hi: 0, height: 5.6 }), { tip: d => top[d.col] && ['@' + top[d.col].name, few(top[d.col].n, 'tap')], hint: 'Tap a tower to see whose it is.' });
  const tags = s.tags.slice(0, 5);
  if (tags.length > 1 && tags[0].n > 2) add('#ff8fc4', '#1b1a5e', `Your feed was full of #${tags[0].name}`, `${few(tags[0].n, 'post')} you liked or saved used that hashtag. Next came #${tags[1].name}, with ${fmt(tags[1].n)}.`,
    g => g.towers(spread(tags.map(a => a.n), s.days.length).map(n => Array(n).fill(1)), { gap: 1.7, w: 1.2, names: tags.map((a, i) => '#' + (i + 1)), hi: 0, height: 5.6 }), { tip: d => tags[d.col] && ['#' + tags[d.col].name, few(tags[d.col].n, 'post')], hint: 'Tap a tower to see the hashtag.' });
  if (b.save) { const th = s.themes[0]; add('#5b5eff', '#fff', `You saved ${few(b.save, 'post')} for later`, th ? `${fmt(th.n)} look like ${th.name.toLowerCase()}, judging by their captions. Those are the yellow layers.` : 'Each layer is a share of your saves. Later has yet to be scheduled.', g => g.stack(s, th ? th.n / b.save : 0)); }
  if (b.comment) { const e = s.emoji[0]; add('#2b2ff2', '#fff', e ? `Your most used emoji is ${e.name}` : `You left ${few(b.comment, 'comment')}`, e ? `You used it ${few(e.n, 'time')} across ${few(b.comment, 'comment')}.` : `They averaged ${Math.round(s.avgComment)} characters. Brief, but present.`,
    g => g.shape((c, S) => { c.beginPath(); c.ellipse(S / 2, S * .43, S * .47, S * .34, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(S * .2, S * .62); c.lineTo(S * .14, S * .95); c.lineTo(S * .5, S * .72); c.fill(); })); }
  if (s.streak.len > 2) { const a = s.days[s.streak.from], z = s.days[s.streak.from + s.streak.len - 1]; add('#ff8fc4', '#1b1a5e', `${s.streak.len} days without missing one`, `Your longest streak ran from ${MONTHS[a.m]} ${a.d} to ${MONTHS[z.m]} ${z.d}. The yellow tiles are those days.`, g => g.spiral(s), { tip: d => describe(dayName(s.days[d.day]), onDay(s.days[d.day])) }); }
  add('#5b5eff', '#fff', `You are ${s.type.name}`, s.type.why, g => g.orbit());
  add('#2b2ff2', '#fff', 'Here is your receipt', s.roasts[0], g => { g.till(true); g.print(receiptCanvas(receiptLines(s, { who }), 768), { speed: 3.4 }); }, { sound: 'receipt' });
  return out;
}
function play() {
  scenes = buildScenes(); at = 0; $('ticks').innerHTML = scenes.map(() => '<i></i>').join(''); show('story'); scene(0);
}
function scene(i) {
  if (i < 0) return goHome(); if (i >= scenes.length) return openDash();
  at = i; storyMix(i); const c = scenes[i]; paint(c.bg, c.fg); $('chip').hidden = true;
  const longest = Math.max(...c.title.split(' ').map(w => w.length)); // long usernames shrink instead of breaking
  $('say').innerHTML = `<h2 style="--fit:${Math.min(1, 11 / longest)}">${c.title.split(' ').map((w, k) => `<span style="--i:${k}">${esc(w)}</span>`).join(' ')}</h2><p>${esc(c.text)}</p>${c.hint && stage ? `<p class="hint">${c.hint}</p>` : ''}`;
  [...$('ticks').children].forEach((t, k) => t.classList.toggle('on', k <= i));
  $('back').textContent = i ? 'Back' : 'Home'; const end = i === scenes.length - 1; $('next').textContent = end ? 'Dashboard' : 'Next'; $('next').classList.toggle('main', !end); $('send').hidden = !end; $('skip').hidden = end;
  if (stage) { stage.label = c.fg; c.act(stage); frame(); }
}
// drag to spin, tap to ask
let grab = null;
$('story').addEventListener('pointerdown', e => { if (stage && !e.target.closest('button')) grab = { x: e.clientX, y: e.clientY, twist: stage.twist, moved: 0 }; });
addEventListener('pointermove', e => { if (!grab) return; const dx = e.clientX - grab.x; grab.moved = Math.max(grab.moved, Math.abs(dx), Math.abs(e.clientY - grab.y)); if (grab.moved > 8) { stage.twist = grab.twist - dx * .008; $('chip').hidden = true; } });
addEventListener('pointercancel', () => grab = null);
addEventListener('pointerup', e => {
  const g = grab; grab = null; if (!g || g.moved > 8 || document.body.dataset.view !== 'story') return;
  let hit = null; if (scenes[at].tip) for (const [x, y] of [[0, 0], [0, 9], [9, 0], [-9, 0], [0, -9], [0, 18], [16, 8], [-16, 8]]) if (hit = stage.pick(e.clientX + x, e.clientY + y)) break; // fingers are wider than tiles
  const words = hit && scenes[at].tip(hit), chip = $('chip');
  chip.hidden = !words; if (!words) return;
  chip.textContent = words.join('. ').replace(/\.\. /, '. '); chip.style.left = chip.style.top = '0';
  const r = chip.getBoundingClientRect(); chip.style.left = Math.min(innerWidth - r.width - 10, Math.max(10, e.clientX - r.width / 2)) + 'px'; chip.style.top = Math.max(70, e.clientY - r.height - 22) + 'px';
});

/* dashboard */
const CHARTS = {
  month: { get: () => s.months, top: () => s.topMonth, name: i => MONTHS[i], short: i => MONTHS[i][0], list: inMonth },
  hour: { get: () => s.hours, top: () => s.topHour, name: hourName, short: i => i % 6 ? '' : hourName(i).replace(/\.| /g, ''), list: inHour },
  week: { get: () => s.week, top: () => s.topWeekday, name: i => DAYS[i], short: i => DAYS[i].slice(0, 3), list: inWeek },
};
function chart(id) {
  const c = CHARTS[id], v = c.get(), m = Math.max(...v, 1);
  return `<div class="cols watch ${id === 'hour' ? 'day' : ''}" data-chart="${id}">${v.map((n, i) => `<button data-n="${i}" aria-pressed="${i === c.top()}" aria-label="${c.name(i)}: ${few(n, 'tap')}" tabindex="${i === c.top() ? 0 : -1}"><i style="--v:${n / m * 86};--k:${i}"></i><span>${c.short(i)}</span></button>`).join('')}</div><div class="note" aria-live="polite">${noteFor(id, c.top())}</div>`;
}
const noteFor = (id, i) => { const [a, b] = describe(CHARTS[id].name(i), CHARTS[id].list(i)); return `<b>${esc(a)}</b>${esc(b)}`; };
function pickBar(box, i, focus) {
  const bars = [...box.children]; i = Math.max(0, Math.min(bars.length - 1, i)); if (bars[i].getAttribute('aria-pressed') === 'true' && !focus) return;
  bars.forEach((b, k) => { b.setAttribute('aria-pressed', k === i); b.tabIndex = k === i ? 0 : -1; }); if (focus) bars[i].focus();
  box.nextElementSibling.innerHTML = noteFor(box.dataset.chart, i);
}
const rows = (list, kind, sign = '') => { const m = Math.max(...list.map(x => x.n), 1); return `<ul class="rows watch">${list.map((x, i) => `<li><button aria-expanded="false" data-more="${kind}" data-name="${esc(x.name)}"><span>${sign}${esc(x.name)}</span><b>${fmt(x.n)}</b><i style="--v:${x.n / m * 100};--k:${i}"></i></button></li>`).join('')}</ul>`; };
function more(kind, name) {
  if (kind === 'account') {
    const l = s.ev.filter(e => e.u === name && e.k !== 'clike'), by = {}; for (const e of l) by[e.k] = (by[e.k] || 0) + 1;
    const m = MONTHS.map((_, i) => l.filter(e => new Date(e.t).getMonth() === i).length), t = m.indexOf(Math.max(...m));
    return `<p>${Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${TAPS[k]}: ${fmt(n)}`).join(', ')}.</p><p>Busiest in ${MONTHS[t]} (${fmt(m[t])}).</p>${demo ? '' : `<p><a href="https://www.instagram.com/${encodeURIComponent(name)}/" target="_blank" rel="noopener noreferrer">Open @${esc(name)} on Instagram</a></p>`}`;
  }
  const l = kind === 'tag' ? s.ev.filter(e => e.tags?.includes(name)) : s.ev.filter(e => e.k === 'save' && s.themeOf[name].test(e.text));
  return l.slice(-4).reverse().map(e => { const t = esc((e.text || 'Post' + (e.u ? ' by @' + e.u : '')).replace(/\s+/g, ' ').slice(0, 80)); return `<p>${/^https:\/\/www\.instagram\.com\//.test(e.url) ? `<a href="${esc(e.url)}" target="_blank" rel="noopener noreferrer">${t}</a>` : t}</p>`; }).join('');
}

function openDash() {
  paint('#fff', '#1b1a5e');
  const b = s.by, sorted = s.days.map(d => d.n).filter(Boolean).sort((a, z) => a - z), q = p => sorted[Math.floor(sorted.length * p)] || 1;
  const shade = n => !n ? '' : n >= q(.95) ? 'd' : n >= q(.7) ? 'c' : n >= q(.35) ? 'b' : 'a', topI = s.days.indexOf(s.topDay);
  const cals = MONTHS.map((name, m) => { const ds = s.days.map((d, i) => ({ ...d, i })).filter(d => d.m === m);
    return `<div><h3>${name}</h3><div class="cal">${ds.map((d, k) => `<button data-i="${d.i}" class="${shade(d.n)}${d.i > s.last ? ' none' : ''}${d.i === topI ? ' sel' : ''}" aria-label="${dayName(d)}: ${few(d.n, 'tap')}"${k ? '' : ` style="grid-column:${d.w + 1}"`} tabindex="${d.i === topI ? 0 : -1}"></button>`).join('')}</div></div>`; }).join('');
  const people = [
    s.newFollowers && [s.newFollowers, 'followed you this year and stayed'], s.newFollowing && [s.newFollowing, 'you followed this year and kept'],
    s.oneWay && [s.oneWay.length, "you follow who aren't in your follower list"]].filter(Boolean);
  const name = who && !demo ? esc(who) : '';

  $('dash').innerHTML = `
  <section class="top">
    <div class="bar"><button class="brand" data-home aria-label="Receipts, back to home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11.500 12 4l8 7.500V20h-5.500v-5h-5v5H4z"/></svg>Receipts</button><button class="icon" data-sound></button>
    ${years.length > 1 ? `<div>${years.map(y => `<button data-year="${y.year}" class="${y.year === s.year ? 'on' : ''}" aria-pressed="${y.year === s.year}">${y.year}</button>`).join('')}</div>` : ''}
    <div><button data-do="share" class="on">Share receipt</button><button data-do="replay">Replay story</button><button data-do="new">${demo ? 'Use my data' : 'New file'}</button></div></div>
    <h1>${name ? `${name} in ${s.year}: ` : ''}${few(s.total, 'tap')}</h1>
    <p>${demo ? 'This is sample data with made-up accounts. ' : ''}A tap is a like, comment, save, story like or post. You were active on ${few(s.activeDays, 'day')}, and you are ${esc(s.type.name)}. ${esc(s.type.why)}</p>
    <dl class="facts">${Object.entries(TAPS).filter(([k]) => b[k]).map(([k, n]) => `<div><dt>${n}</dt><dd>${fmt(b[k])}</dd></div>`).join('')}</dl>
  </section>
  <section class="band"><h2>${MONTHS[s.topDay.m]} ${s.topDay.d} was your busiest day</h2><p>Every square is a day, and darker means more taps. A normal active day for you is about ${fmt(s.total / Math.max(1, s.activeDays))}. Tap any day.</p>
    <div class="year">${cals}</div><div id="daynote" class="note" aria-live="polite"></div></section>
  <section class="band canary"><div class="two">
    <div><h2>${MONTHS[s.topMonth]} was your biggest month</h2><p>Taps in each month. Tap or slide across the bars.</p>${chart('month')}</div>
    <div><h2>You tap most around ${hourName(s.topHour)}</h2><p>Taps in each hour, midnight to midnight. ${pct(s.night, s.total)}% came between midnight and 5 a.m.</p>${chart('hour')}</div></div></section>
  <section class="band pale"><div class="two">
    <div><h2>${DAYS[s.topWeekday]} is your day</h2><p>Taps on each day of the week, added up over the year.</p>${chart('week')}</div>
    ${s.accounts.length ? `<div><h2>Accounts you tapped most</h2><p>Likes, story likes, saves and comments together. Tap one for the breakdown.</p>${rows(s.accounts.slice(0, 8), 'account', '@')}</div>` : ''}</div></section>
  ${s.tags.length > 1 || b.save ? `<section class="band"><div class="two">
    ${s.tags.length > 1 ? `<div><h2>What your feed was about</h2><p>Hashtags on posts you liked or saved. Reach tags such as #fyp are left out. Tap one to see posts.</p>${rows(s.tags.slice(0, 8), 'tag', '#')}</div>` : ''}
    ${b.save ? `<div><h2>${few(b.save, 'post')} saved for later</h2>${s.themes.length ? `<p>Sorted by keywords in the captions, so treat it as a rough guess. Tap one to see posts.</p>${rows(s.themes, 'theme')}` : s.savedFrom.length ? `<p>Accounts you saved from the most.</p>${rows(s.savedFrom.slice(0, 8), 'account', '@')}` : '<p>Your export has no captions for these, so they can\'t be sorted.</p>'}</div>` : ''}</div></section>` : ''}
  ${b.comment || people.length ? `<section class="band pinkb"><div class="two">
    ${b.comment ? `<div><h2>${few(b.comment, 'comment')} left</h2><p>They averaged ${few(Math.round(s.avgComment), 'character')}.${s.emoji.length ? ' Your most used emoji:' : ''}</p><div class="emo">${s.emoji.slice(0, 6).map(e => `<div><span style="--v:${e.n / s.emoji[0].n * 100}">${esc(e.name)}</span><b>${fmt(e.n)}</b></div>`).join('')}</div></div>` : ''}
    ${people.length ? `<div><h2>Your people</h2><p>From the follower lists in your export.</p><dl class="facts">${people.map(([n, t]) => `<div><dd>${fmt(n)}</dd><dt>${t}</dt></div>`).join('')}</dl>
      ${s.oneWay?.length ? `<details><summary>Show who isn't in your follower list</summary><ul class="names">${s.oneWay.map(u => `<li>@${esc(u)}</li>`).join('')}</ul></details>` : ''}</div>` : ''}</div></section>` : ''}
  <section class="band inkb"><h2>The fine print</h2><ul class="roasts">${s.roasts.map(r => `<li>${esc(r)}</li>`).join('')}</ul><button class="btn main" data-do="share">Share receipt</button></section>
  <section class="band foot"><p>Counts cover only what your export contains, and Instagram may leave some activity out. Times use this device's time zone. ${years.broken ? `${few(years.broken, 'file')} could not be read and ${years.broken === 1 ? 'was' : 'were'} skipped. ` : ''}Closing this page forgets everything. Not affiliated with Instagram or Meta.</p></section>`;
  show('dash'); pickDay(topI);
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('grow'); io.unobserve(e.target); } }), { threshold: .2 });
  document.querySelectorAll('.watch').forEach(e => io.observe(e));
}
function pickDay(i, focus) {
  const c = $('dash').querySelector(`.cal [data-i="${i}"]`); if (!c) return;
  $('dash').querySelectorAll('.cal .sel').forEach(x => { x.classList.remove('sel'); x.tabIndex = -1; }); c.classList.add('sel'); c.tabIndex = 0; if (focus) c.focus();
  const [a, b] = describe(dayName(s.days[i]), onDay(s.days[i])); $('daynote').innerHTML = `<b>${esc(a)}</b>${esc(b)}`;
}

let typing = 0, shotUrl = '', shot = null, drawn = 0;
// the picture on screen no longer matches the choices, so it can't be saved or shared until it is redrawn
function staleShare() { drawn++; clearTimeout(typing); shot = null; $('direct').disabled = true; $('save').removeAttribute('href'); $('share').classList.add('busy'); }
async function drawShare() {
  staleShare(); const turn = drawn;
  const c = shareImage(s, { names: $('names').checked, sample: demo, who });
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); if (turn !== drawn) return; // a newer name won
  shot = new File([blob], 'my-receipt.png', { type: 'image/png' }); URL.revokeObjectURL(shotUrl); shotUrl = URL.createObjectURL(blob);
  $('shot').src = $('save').href = shotUrl; $('direct').disabled = false; $('share').classList.remove('busy');
}
const canShare = !!navigator.canShare?.({ files: [new File([''], 'a.png', { type: 'image/png' })] });
$('direct').hidden = !canShare; $('save').classList.toggle('main', !canShare);
function openShare() { $('who').value = who; drawShare(); $('share').showModal(); }
// the phone's own share sheet; image only, because some apps drop the picture when text comes with it
$('direct').addEventListener('click', async () => {
  if (!shot) return;
  try { await navigator.share({ files: [shot] }); }
  catch (e) { if (e.name !== 'AbortError') $('sharenote').textContent = 'Sharing did not open here. Save the image, then post it from your photos.'; }
});
$('send').addEventListener('click', openShare);

/* events */
$('file').addEventListener('change', e => { open(e.target.files); e.target.value = ''; });
$('demo').addEventListener('click', () => { music.wake().catch(() => {}); /* no sound is fine */ who = '@yourname'; count('sample'); begin(sample(), true); });
$('resume').addEventListener('click', () => { music.wake(); openDash(); });
$('file').addEventListener('click', () => music.wake());
document.addEventListener('click', e => { if (e.target.closest('[data-sound]')) { music.toggle(); labelSound(); } else if (music.ctx?.state === 'suspended') music.ctx.resume(); });
addEventListener('scroll', () => { if (document.body.dataset.view === 'dash') scrollMix(); }, { passive: true });
document.addEventListener('visibilitychange', () => document.hidden ? music.ctx?.suspend() : music.ctx?.resume());
$('next').addEventListener('click', () => scene(at + 1)); $('back').addEventListener('click', () => scene(at - 1)); $('skip').addEventListener('click', openDash);
addEventListener('keydown', e => { if (document.body.dataset.view !== 'story') return; if (e.key === 'ArrowRight') scene(at + 1); if (e.key === 'ArrowLeft') scene(at - 1); });
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('over'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('over'); open(e.dataTransfer.files); });
$('names').addEventListener('change', drawShare);
$('who').addEventListener('input', e => { who = e.target.value.trim(); staleShare(); typing = setTimeout(drawShare, 250); });

const D = $('dash'); let sliding = null;
D.addEventListener('pointerdown', e => { sliding = e.target.closest('.cols'); slide(e); });
D.addEventListener('pointermove', e => { if (sliding) slide(e); else if (e.pointerType === 'mouse') { const c = e.target.closest('.cal button'); if (c) pickDay(+c.dataset.i); } });
addEventListener('pointerup', () => sliding = null); addEventListener('pointercancel', () => sliding = null);
function slide(e) { if (!sliding) return; const r = sliding.getBoundingClientRect(); pickBar(sliding, Math.floor((e.clientX - r.left) / r.width * sliding.children.length)); }
D.addEventListener('keydown', e => {
  const step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key]; if (!step) return;
  const day = e.target.closest('.cal button'), bar = e.target.closest('.cols button');
  if (day) { e.preventDefault(); pickDay(+day.dataset.i + step, true); } else if (bar && Math.abs(step) === 1) { e.preventDefault(); pickBar(bar.parentElement, +bar.dataset.n + step, true); }
});
document.addEventListener('click', e => { if (e.target.closest('[data-home]')) goHome(); });
D.addEventListener('click', e => {
  const day = e.target.closest('.cal button'), m = e.target.closest('[data-more]'), t = e.target.closest('[data-do],[data-year]');
  if (day) return pickDay(+day.dataset.i);
  if (m) { const open = m.getAttribute('aria-expanded') === 'true'; m.setAttribute('aria-expanded', !open); if (open) m.nextElementSibling.remove(); else m.insertAdjacentHTML('afterend', `<div class="more">${more(m.dataset.more, m.dataset.name)}</div>`); return; }
  if (!t) return;
  if (t.dataset.year) { pickYear(+t.dataset.year); return openDash(); }
  if (t.dataset.do === 'replay') play();
  if (t.dataset.do === 'share') openShare();
  if (t.dataset.do === 'new') { events = []; s = null; demo = false; who = ''; goHome(); }
});
count('visit');
