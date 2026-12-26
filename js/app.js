import { listZip, readEntry } from './zip.js';
import { kindOf, parseFile, dedupe } from './parse.js';
import { compute, yearsIn, sample, fmt, hourName, MONTHS, DAYS, TAPS } from './stats.js';
import { receiptLines, receiptCanvas, shareImage } from './receipt.js';
import { Stage, spread } from './stage.js';
import { Music } from './music.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const pct = (a, b) => b ? Math.round(a / b * 100) : 0;
const pause = ms => new Promise(r => setTimeout(r, ms));
const few = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;

const music = new Music();
let stage = null, events = [], years = [], s = null, demo = false, scenes = [], at = 0;
try { stage = new Stage($('stage')); } catch (e) { console.warn('3D is unavailable, continuing without it', e); }

function show(view) {
  document.body.dataset.view = view; scrollTo(0, 0);
  if (view === 'dash') stage?.stop(true); else stage?.start();
  if (view === 'dash') { music.play(''); scrollMix(); } else if (view !== 'story') music.set({});
  labelSound();
}

/* music: the band plays throughout and leans in as the story goes on or the dashboard scrolls */
function storyMix(i) {
  music.play(scenes[i].sound);
  music.set({ chords: 1, bass: i ? 1 : .6, drums: Math.min(1, .35 + i * .33), melody: Math.min(1, i * .45) }, 2.4);
}
function scrollMix() {
  const f = Math.min(1, scrollY / Math.max(1, document.body.scrollHeight - innerHeight));
  music.set({ chords: .7, melody: .25 + .4 * f, bass: .35 + .35 * f, drums: .15 + .45 * f }, 1.5);
}
function labelSound() { document.querySelectorAll('[data-sound]').forEach(b => { b.textContent = music.on ? 'Sound on' : 'Sound off'; b.setAttribute('aria-pressed', music.on); }); }
function paint(bg, fg) {
  const st = document.documentElement.style; st.setProperty('--bg', bg); st.setProperty('--fg', fg);
  if (stage) stage.label = fg;
}
async function printSample() {
  try { await Promise.all(['40px "Dela Gothic One"', '20px DotGothic16', '700 20px "Familjen Grotesk"'].map(f => document.fonts.load(f))); } catch {}
  const all = sample(); stage?.print(receiptCanvas(receiptLines(compute(all, yearsIn(all)[0].year), { sample: true }), 768), { speed: 1.6, tease: true });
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
  const jobs = []; let html = false, zips = 0;
  try {
    for (const f of files) {
      const path = f.webkitRelativePath || f.name;
      if (/\.json$/i.test(path)) { const k = kindOf(path); if (k) jobs.push({ k, name: path, size: f.size, read: () => f.text() }); continue; }
      if (!/\.zip$/i.test(path) && !/zip/.test(f.type)) continue;
      zips++;
      if (!('DecompressionStream' in window)) return fail('old');
      for (const e of await listZip(f)) {
        const k = kindOf(e.name); if (k) jobs.push({ k, name: e.name, size: e.size, read: () => readEntry(f, e) });
        if (/(liked_posts|saved_posts|followers_1|post_comments_1)\.html$/.test(e.name)) html = true;
      }
    }
  } catch (e) { console.warn(e); return fail('zip'); }
  if (!jobs.length) return fail(html ? 'html' : zips ? 'none' : 'type');

  const all = [], total = jobs.reduce((a, j) => a + j.size, 0) || 1; let done = 0, broken = 0;
  for (const j of jobs) {
    $('readfile').textContent = j.name.split('/').pop();
    await pause(90); // lets the file name paint before a long parse
    try { for (const e of parseFile(j.k, JSON.parse(await j.read()))) all.push(e); } catch (e) { broken++; console.warn('Skipped', j.name, e); }
    done += j.size; $('bar').value = done / total;
  }
  const clean = dedupe(all);
  if (!yearsIn(clean).length) return fail('none');
  await pause(350); begin(clean, false, broken);
}

function begin(list, isDemo, broken = 0) {
  events = list; demo = isDemo; years = yearsIn(events); years.broken = broken;
  const most = Math.max(...years.map(y => y.n));
  pickYear((years.find(y => y.n >= Math.min(50, most)) || years[0]).year); play();
}
function pickYear(y) { s = compute(events, y); }

/* story */
function buildScenes() {
  const b = s.by, out = [], add = (bg, fg, title, text, act, sound) => out.push({ bg, fg, title, text, act, sound });
  add('#2b2ff2', '#fff', `You tapped ${few(s.total, 'time')} in ${s.year}`, 'Likes, comments, saves, stories and posts, all counted. Each tile is one day. Taller means busier.', g => g.calendar(s), 'calendar');
  const perMonth = MONTHS.map((_, m) => s.days.filter(d => d.m === m).map(d => d.n));
  add('#ff8fc4', '#1b1a5e', `${MONTHS[s.topMonth]} was your biggest month`, `${few(s.months[s.topMonth], 'tap')}, which is ${pct(s.months[s.topMonth], s.total)}% of your whole year.`,
    g => g.towers(perMonth, { gap: .78, names: MONTHS.map(m => m[0]), hi: s.topMonth }), 'towers');
  add('#5b5eff', '#fff', `Your thumb peaks at ${hourName(s.topHour)}`, s.night ? `${few(s.night, 'tap')} came between midnight and 5 a.m. Those are the dark tiles.` : 'Not one tap between midnight and 5 a.m. Suspiciously healthy.', g => g.clock(s), 'clock');
  const top = s.accounts.slice(0, 5);
  if (top.length) add('#2b2ff2', '#fff', `@${top[0].name} got the most of you`, `${few(top[0].n, 'tap')} across likes, story likes, saves and comments.` + (top[1] ? ` Next was @${top[1].name} with ${fmt(top[1].n)}.` : ''),
    g => g.towers(spread(top.map(a => a.n), s.days.length).map(n => Array(n).fill(1)), { gap: 1.7, w: 1.2, names: top.map(a => fmt(a.n)), hi: 0, height: 5.6 }), 'top');
  if (b.save) { const th = s.themes[0]; add('#ff8fc4', '#1b1a5e', `You saved ${few(b.save, 'post')} for later`, th ? `${fmt(th.n)} look like ${th.name.toLowerCase()}, going by their captions. Those are the yellow layers.` : 'Later has yet to be scheduled.', g => g.stack(s, th ? th.n / b.save : 0), 'stack'); }
  if (b.comment) { const e = s.emoji[0]; add('#5b5eff', '#fff', e ? `Your signature is ${e.name}` : `You left ${few(b.comment, 'comment')}`, e ? `Used ${few(e.n, 'time')} across ${few(b.comment, 'comment')}.` : `They averaged ${Math.round(s.avgComment)} characters. Brief, but present.`,
    g => g.shape((c, S) => { c.beginPath(); c.ellipse(S / 2, S * .43, S * .47, S * .34, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(S * .2, S * .62); c.lineTo(S * .14, S * .95); c.lineTo(S * .5, S * .72); c.fill(); }), 'blocks'); }
  if (s.streak.len > 2) { const a = s.days[s.streak.from], z = s.days[s.streak.from + s.streak.len - 1]; add('#2b2ff2', '#fff', `${s.streak.len} days without missing one`, `Your longest streak ran from ${MONTHS[a.m]} ${a.d} to ${MONTHS[z.m]} ${z.d}.`, g => g.spiral(s), 'spiral'); }
  add('#ff8fc4', '#1b1a5e', s.type.name, s.type.why, g => g.orbit(), 'blocks');
  add('#2b2ff2', '#fff', 'Your total comes to', s.roasts[0], g => { g.till(true); g.print(receiptCanvas(receiptLines(s, { sample: demo }), 768), { speed: 3.4 }); }, 'receipt');
  return out;
}
function play() {
  scenes = buildScenes(); at = 0;
  $('ticks').innerHTML = scenes.map(() => '<i></i>').join(''); $('tag').textContent = demo ? 'Sample data' : '';
  show('story'); scene(0);
}
function scene(i) {
  if (i < 0) return; if (i >= scenes.length) return openDash();
  at = i; storyMix(i); const c = scenes[i]; paint(c.bg, c.fg); if (stage) { stage.label = c.fg; c.act(stage); }
  const longest = Math.max(...c.title.split(' ').map(w => w.length)); // long usernames shrink instead of breaking
  $('say').innerHTML = `<h2 style="--fit:${Math.min(1, 10.5 / longest)}">${c.title.split(' ').map((w, k) => `<span style="--i:${k}">${esc(w)}</span>`).join(' ')}</h2><p>${esc(c.text)}</p>`;
  [...$('ticks').children].forEach((t, k) => t.classList.toggle('on', k <= i));
  $('back').disabled = !i; $('next').textContent = i === scenes.length - 1 ? 'Open dashboard' : 'Next';
}

/* dashboard */
const bars = (vals, names, hi, cls = '') => { const m = Math.max(...vals, 1); return `<div class="cols watch ${cls}">${vals.map((v, i) => `<div class="${i === hi ? 'hi' : ''}" title="${esc(names[i][1])}: ${fmt(v)}">${i === hi ? `<em>${fmt(v)}</em>` : ''}<i style="--v:${v / m * 82};--k:${i}"></i><span class="${names[i][2] ? 'k' : ''}">${names[i][0]}</span></div>`).join('')}</div>`; };
const rows = (list, at = '') => { const m = Math.max(...list.map(x => x.n), 1); return `<ul class="rows watch">${list.map((x, i) => `<li><span>${at}${esc(x.name)}</span><b>${fmt(x.n)}</b><i style="--v:${x.n / m * 100};--k:${i}"></i></li>`).join('')}</ul>`; };

function openDash() {
  paint('#fff', '#1b1a5e');
  const b = s.by, sorted = s.days.map(d => d.n).filter(Boolean).sort((a, z) => a - z), q = p => sorted[Math.floor(sorted.length * p)] || 1;
  const shade = n => !n ? '' : n >= q(.95) ? 'd' : n >= q(.7) ? 'c' : n >= q(.35) ? 'b' : 'a';
  const dayText = d => `${DAYS[d.w]}, ${MONTHS[d.m]} ${d.d}: ${few(d.n, 'tap')}`;
  const cals = MONTHS.map((name, m) => { const ds = s.days.map((d, i) => ({ ...d, i })).filter(d => d.m === m);
    return `<div><h3>${name}</h3><div class="cal">${ds.map((d, k) => `<button data-i="${d.i}" class="${shade(d.n)}${d.i > s.last ? ' none' : ''}" aria-label="${dayText(d)}"${k ? '' : ` style="grid-column:${d.w + 1}"`} tabindex="${d.n && d.i === s.days.indexOf(s.topDay) ? 0 : -1}"></button>`).join('')}</div></div>`; }).join('');
  const people = [
    s.newFollowers && [s.newFollowers, 'followed you this year and stayed'], s.newFollowing && [s.newFollowing, 'you followed this year and kept'],
    s.oneWay && [s.oneWay.length, "you follow who don't follow back"]].filter(Boolean);

  $('dash').innerHTML = `
  <section class="top">
    <div class="bar"><b>Receipts</b><div>${years.slice(0, 8).map(y => `<button data-year="${y.year}" class="${y.year === s.year ? 'on' : ''}" aria-pressed="${y.year === s.year}">${y.year}</button>`).join('')}</div>
    <div><button data-sound></button><button data-do="replay">Replay story</button><button data-do="share">Get receipt</button><button data-do="new">New file</button></div></div>
    <h1>${few(s.total, 'tap')}, ${few(s.activeDays, 'active day')}</h1>
    <p>${demo ? 'This is sample data with made-up accounts. ' : ''}You were ${esc(s.type.name)}. ${esc(s.type.why)}</p>
    <dl class="facts">${Object.entries(TAPS).filter(([k]) => b[k]).map(([k, n]) => `<div><dt>${n}</dt><dd>${fmt(b[k])}</dd></div>`).join('')}</dl>
  </section>
  <section class="band"><h2>${MONTHS[s.topDay.m]} ${s.topDay.d} was your loudest day</h2><p>${few(s.topDay.n, 'tap')} in one day, against ${fmt(s.total / Math.max(1, s.activeDays))} on a normal active one. Darker means busier. Tap any day.</p>
    <div class="year">${cals}</div><p id="daynote" aria-live="polite">${dayText(s.topDay)}</p></section>
  <section class="band canary"><div class="two">
    <div><h2>${MONTHS[s.topMonth]} ran the year</h2><p>Taps in each month.</p>${bars(s.months, MONTHS.map(m => [m[0], m, 1]), s.topMonth)}</div>
    <div><h2>${hourName(s.topHour)} is your hour</h2><p>${pct(s.night, s.total)}% of taps came between midnight and 5 a.m. Your busiest weekday is ${DAYS[s.topWeekday]}.</p>${bars(s.hours, s.hours.map((_, h) => [h % 6 ? '' : hourName(h).replace(/\.| /g, ''), hourName(h), !(h % 6)]), s.topHour, 'day')}</div></div></section>
  ${s.accounts.length ? `<section class="band"><div class="two"><div><h2>Who got your attention</h2><p>Likes, story likes, saves and comments together.</p>${rows(s.accounts.slice(0, 10), '@')}</div>
    ${b.save ? `<div><h2>${few(b.save, 'post')} saved for later</h2>${s.themes.length ? `<p>Guessed from keywords in the captions, so treat it as a rough sort. A post can count twice.</p>${rows(s.themes)}` : `<p>Accounts you saved from the most.</p>${rows(s.savedFrom.slice(0, 8), '@')}`}</div>` : ''}</div></section>` : ''}
  ${b.comment || people.length ? `<section class="band pinkb"><div class="two">
    ${b.comment ? `<div><h2>${few(b.comment, 'comment')} left</h2><p>They averaged ${few(Math.round(s.avgComment), 'character')}.${s.emoji.length ? ' Your most used emoji:' : ''}</p><div class="emo">${s.emoji.slice(0, 6).map(e => `<div><span style="--v:${e.n / s.emoji[0].n * 100}">${esc(e.name)}</span><b>${fmt(e.n)}</b></div>`).join('')}</div></div>` : ''}
    ${people.length ? `<div><h2>Your people</h2><p>From the follower lists in your export.</p><dl class="facts">${people.map(([n, t]) => `<div><dd>${fmt(n)}</dd><dt>${t}</dt></div>`).join('')}</dl>
      ${s.oneWay?.length ? `<details><summary>Show who doesn't follow back</summary><ul class="names">${s.oneWay.map(u => `<li>@${esc(u)}</li>`).join('')}</ul></details>` : ''}</div>` : ''}</div></section>` : ''}
  <section class="band inkb"><h2>The fine print</h2><ul class="roasts">${s.roasts.map(r => `<li>${esc(r)}</li>`).join('')}</ul><button class="btn main" data-do="share">Get receipt</button></section>
  <section class="band foot"><p>Counts cover only what your export contains, and Instagram may leave some activity out. Times use this device's time zone. ${years.broken ? `${few(years.broken, 'file')} could not be read and ${years.broken === 1 ? 'was' : 'were'} skipped. ` : ''}Closing this page forgets everything. Not affiliated with Instagram or Meta.</p></section>`;
  show('dash');
  const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('grow'); io.unobserve(e.target); } }), { threshold: .2 });
  document.querySelectorAll('.watch').forEach(e => io.observe(e));
}

let shotUrl = '';
async function drawShare() {
  const c = shareImage(s, { names: $('names').checked, sample: demo });
  const blob = await new Promise(r => c.toBlob(r, 'image/png')); URL.revokeObjectURL(shotUrl); shotUrl = URL.createObjectURL(blob);
  $('shot').src = $('save').href = shotUrl;
}

/* events */
$('file').addEventListener('change', e => { open(e.target.files); e.target.value = ''; });
$('demo').addEventListener('click', () => { music.wake(); begin(sample(), true); });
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
const note = e => { const c = e.target.closest?.('.cal button'); if (c) $('daynote').textContent = c.getAttribute('aria-label'); };
$('dash').addEventListener('pointerover', note); $('dash').addEventListener('focusin', note);
$('dash').addEventListener('keydown', e => { const c = e.target.closest('.cal button'), step = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: 7, ArrowUp: -7 }[e.key]; if (!c || !step) return; e.preventDefault(); $('dash').querySelector(`[data-i="${+c.dataset.i + step}"]`)?.focus(); });
$('dash').addEventListener('click', e => {
  note(e); const t = e.target.closest('[data-do],[data-year]'); if (!t) return;
  if (t.dataset.year) { pickYear(+t.dataset.year); return openDash(); }
  if (t.dataset.do === 'replay') play();
  if (t.dataset.do === 'share') { drawShare(); $('share').showModal(); }
  if (t.dataset.do === 'new') { events = []; s = null; paint('#2b2ff2', '#fff'); show('home'); stage?.heap(); printSample(); }
});
