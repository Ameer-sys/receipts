// Every number on screen comes from here, and every one is counted from the export.
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const TAPS = { like: 'Post likes', story: 'Story likes', clike: 'Comment likes', save: 'Saves', comment: 'Comments', post: 'Posts and reels', mystory: 'Stories posted' };

const THEMES = {
  Recipes: /\b(recipes?|ingredients?|tbsp|tsp|cook(ing|ed)?|bak(e|ing)|airfryer|high protein|marinade)\b/i,
  Fitness: /\b(gym|workouts?|exercises?|reps|sets|leg day|abs|hypertrophy|fitness|glutes)\b/i,
  Travel: /\b(travel|itinerary|flights?|hotels?|hidden gems?|things to do|bucket ?list|airbnb)\b/i,
  Style: /\b(outfits?|ootd|fashion|streetwear|thrift(ed)?|sneakers?|skincare|makeup|haircut)\b/i,
  'Tech and design': /\b(code|coding|developers?|programming|software|ai tools?|chatgpt|claude|github|ui|ux|figma|python|javascript|startup)\b/i,
  'Home and decor': /\b(home ?decor|interior|diy|room (tour|makeover)|desk setup|ikea)\b/i,
  Money: /\b(invest(ing|ment)?|side hustle|passive income|budget(ing)?|stocks?)\b/i,
  Memes: /\b(memes?|funny|pov|relatable|lmao|lol)\b/i,
};

// tags people add for reach, which say nothing about the post
const GENERIC = /^(f+y+p*.*|for ?you.*|viral.*|explore.*|reels?.*|trend.*|insta.*|follow.*|like.*|love|video|xyzbca|edit|edits|capcut.*|contentcreator|creator|share)$/i;

// What sits behind one bar or one day: used when someone taps a chart.
export function detail(list) {
  const kinds = rank(list.map(e => e.k)), who = rank(list.filter(e => e.k !== 'clike').map(e => e.u));
  return { n: list.length, kind: kinds[0] && TAPS[kinds[0].name].toLowerCase(), kindN: kinds[0]?.n || 0, who: who[0] && who[0].n > 1 ? who[0] : null };
}

export const fmt = n => Math.round(n).toLocaleString('en-US');
export const hourName = h => `${h % 12 || 12} ${h < 12 ? 'a.m.' : 'p.m.'}`;
const plural = (n, one, many = one + 's') => `${fmt(n)} ${n === 1 ? one : many}`;
const key = d => d.getMonth() * 31 + d.getDate() - 1;

const rank = list => {
  const m = new Map();
  for (const x of list) if (x) m.set(x, (m.get(x) || 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
};

export function yearsIn(events) {
  const m = {};
  for (const e of events) if (TAPS[e.k]) { const y = new Date(e.t).getFullYear(); m[y] = (m[y] || 0) + 1; }
  return Object.entries(m).map(([y, n]) => ({ year: +y, n })).filter(y => y.year > 2009).sort((a, b) => b.year - a.year);
}

export function compute(all, year, missing = false) {
  const ev = all.filter(e => TAPS[e.k] && new Date(e.t).getFullYear() === year);
  const by = {}; for (const k in TAPS) by[k] = 0;
  const months = Array(12).fill(0), hours = Array(24).fill(0), week = Array(7).fill(0);

  const days = [];
  for (let d = new Date(year, 0, 1); d.getFullYear() === year; d = new Date(year, d.getMonth(), d.getDate() + 1)) {
    days.push({ m: d.getMonth(), d: d.getDate(), w: d.getDay(), n: 0 });
  }
  const at = new Map(days.map((d, i) => [d.m * 31 + d.d - 1, i]));
  let last = 0, first = Infinity;
  for (const e of ev) {
    const d = new Date(e.t);
    by[e.k]++; months[d.getMonth()]++; hours[d.getHours()]++; week[d.getDay()]++;
    const i = at.get(key(d)); days[i].n++; last = Math.max(last, i); first = Math.min(first, i);
  }
  const total = ev.length;
  const most = a => a.indexOf(Math.max(...a));
  const topDay = days.reduce((a, d) => d.n > a.n ? d : a, days[0]);

  let streak = { len: 0, from: 0 }, run = 0;
  days.forEach((d, i) => { run = d.n ? run + 1 : 0; if (run > streak.len) streak = { len: run, from: i - run + 1 }; });

  const night = hours.slice(0, 5).reduce((a, b) => a + b, 0);
  const accounts = rank(ev.filter(e => ['like', 'story', 'save', 'comment'].includes(e.k)).map(e => e.u));
  const savedFrom = rank(ev.filter(e => e.k === 'save').map(e => e.u));
  const saves = ev.filter(e => e.k === 'save');
  const captions = saves.filter(e => e.text).length;
  const themes = Object.entries(THEMES).map(([name, re]) => ({ name, n: saves.filter(e => re.test(e.text)).length }))
    .filter(x => x.n).sort((a, b) => b.n - a.n);

  const comments = ev.filter(e => e.k === 'comment' && e.text);
  const seg = Intl.Segmenter && new Intl.Segmenter('en', { granularity: 'grapheme' });
  const EMOJI = /\p{Regional_Indicator}{2}|[0-9#*]\uFE0F?\u20E3|\p{Extended_Pictographic}/u;
  const emoji = rank(comments.flatMap(c => seg ? [...seg.segment(c.text)].map(s => s.segment).filter(g => EMOJI.test(g)) : c.text.match(new RegExp(EMOJI, 'gu')) || []));

  const followers = all.filter(e => e.k === 'follower'), following = all.filter(e => e.k === 'following');
  const start = +new Date(year, 0, 1), end = +new Date(year + 1, 0, 1);
  const inYear = l => l.filter(e => e.t >= start && e.t < end).length;
  // A date-limited export only lists recent followers, so comparing the lists would be wrong. The same goes for a file that could not be read.
  const fullLists = !missing && followers.some(e => e.t && e.t < start) && following.some(e => e.t && e.t < start);
  const back = new Set(followers.map(e => e.u));
  const oneWay = fullLists ? following.filter(e => e.u && !back.has(e.u)).map(e => e.u).sort() : null;

  const tags = rank(ev.flatMap(e => e.tags || [])).filter(t => !GENERIC.test(t.name));
  const s = {
    ev, tags, themeOf: THEMES, year, total, by, months, hours, week, days, last, first, topDay, streak, night, accounts, savedFrom, themes, captions, emoji,
    topMonth: most(months), topHour: most(hours), topWeekday: most(week),
    activeDays: days.filter(d => d.n).length,
    avgComment: comments.length ? comments.reduce((a, c) => a + c.text.length, 0) / comments.length : 0,
    newFollowers: inYear(followers), newFollowing: inYear(following),
    followers: fullLists ? followers.length : null, following: fullLists ? following.length : null, oneWay,
  };
  s.type = typeOf(s);
  s.roasts = roast(s);
  return s;
}

function typeOf(s) {
  const t = Math.max(1, s.total), b = s.by, posted = b.post + b.mystory;
  const options = [
    [s.night / t / .2, 'The Night Shift', `${Math.round(s.night / t * 100)}% of your taps landed between midnight and 5 a.m.`],
    [b.save / t / .18, 'The Archivist', `You saved ${plural(b.save, 'post')}. Someone has to keep the records.`],
    [b.comment / t / .1, 'The Hype Department', `You left ${plural(b.comment, 'comment')}. Every friend group needs one.`],
    [b.story / t / .4, 'The Story Regular', `You liked ${plural(b.story, 'story', 'stories')}. Front row, every time.`],
    [posted / t / .12, 'The Main Character', `You posted ${plural(posted, 'time')}. The feed was yours.`],
    [b.like / t / .85, 'The Quiet Supporter', `${fmt(b.like)} likes given, very few words said.`],
  ].sort((a, b) => b[0] - a[0]);
  return { name: options[0][1], why: options[0][2] };
}

function roast(s) {
  const t = Math.max(1, s.total), b = s.by, theme = n => s.themes.find(x => x.name === n)?.n || 0;
  const top = s.accounts[0], posted = b.post + b.mystory, out = [];
  const add = (score, line) => score > 0 && out.push([score, line]);
  add(theme('Recipes') >= 8 && 9, `You saved ${plural(theme('Recipes'), 'recipe')}. Your kitchen has no record of this.`);
  add(theme('Fitness') >= 8 && 8, `${fmt(theme('Fitness'))} fitness posts saved. Saving is not a set.`);
  add(theme('Travel') >= 12 && 6, `${fmt(theme('Travel'))} travel posts saved. The furthest you went was the next reel.`);
  add(s.night / t > .15 && 8.5, `${fmt(s.night)} taps between midnight and 5 a.m. Your pillow would like a word.`);
  add(b.like > 200 && b.comment < b.like / 60 && 7, `${plural(b.like, 'like')}, ${plural(b.comment, 'comment')}. You clap and leave.`);
  add(top && top.n >= 40 && 7.5, `${plural(top?.n || 0, 'tap')} on one account. That's not a follow, that's a subscription.`);
  add(b.save >= 60 && 5, `${fmt(b.save)} saves for later. Later has not been scheduled.`);
  add(s.topDay.n >= 60 && 6.5, `${fmt(s.topDay.n)} taps on ${MONTHS[s.topDay.m]} ${s.topDay.d}. Whatever you were avoiding, it lost.`);
  add(b.like > 300 && posted < 12 && 5.5, `${plural(b.like, 'like')} given, ${plural(posted, 'post')} made. Professional audience member.`);
  add(s.streak.len >= 30 && 4, `${s.streak.len} days in a row. Name one other habit you kept that long.`);
  add(1, `${fmt(s.total)} taps in ${s.year}. Your thumb deserves the credit.`);
  return out.sort((a, b) => b[0] - a[0]).slice(0, 3).map(x => x[1]);
}

// Invented data for the demo button. Accounts are made up.
export function sample() {
  let seed = 7; const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const now = new Date(), year = now.getMonth() ? now.getFullYear() : now.getFullYear() - 1;
  const end = Math.min(+now, +new Date(year + 1, 0, 1)), out = [];
  const users = ['demo.noodle.club', 'sample_lofi_desk', 'demo.night.drives', 'sample_frame_lab', 'demo.court.vision', 'sample_plant_shop', 'demo_pixel_cat', 'sample.city.walks', 'demo_tiny_kitchen', 'sample_guitar_loops'];
  const caps = ['Easy 15 minute recipe, ingredients below', 'High protein cooking for the week', 'Try this workout: 4 sets of 12 reps', 'Hidden gems and things to do in Lisbon', 'Desk setup tour', 'Python tricks every developer should know', 'pov: you said one more episode', ''];
  const TAGS = ['anime', 'cooking', 'football', 'guitar', 'fyp', 'streetwear', 'coding', 'travel'];
  const say = ['no way 😭😭', 'this is so good 🔥', 'clean!! 🔥🔥', 'need this recipe 😭', 'congrats 👏', 'the lighting is unreal', 'W 🔥', 'okay this is actually me 😭'];
  const mood = [.7, .6, .8, .75, .9, 1, 1.1, 1.2, .8, 1.9, 1.2, 1.3], pick = a => a[Math.floor(r() ** 1.8 * a.length)];
  for (let d = new Date(year, 0, 1); +d < end; d.setDate(d.getDate() + 1)) {
    const n = r() < .06 ? 0 : Math.round((4 + r() * 22) * mood[d.getMonth()] * (r() < .03 ? 4 : 1));
    for (let i = 0; i < n; i++) {
      const h = r() < .3 ? Math.floor(r() * 4) : r() < .6 ? 18 + Math.floor(r() * 6) : 8 + Math.floor(r() * 10);
      const x = r(), k = x < .62 ? 'like' : x < .79 ? 'story' : x < .9 ? 'save' : x < .95 ? 'clike' : x < .985 ? 'comment' : x < .99 ? 'post' : 'mystory';
      const t = +new Date(year, d.getMonth(), d.getDate(), h, Math.floor(r() * 60));
      if (t < end) out.push({ k, t, u: /post|mystory|clike/.test(k) ? '' : pick(users), url: '', tags: /like|save/.test(k) && r() < .4 ? [pick(TAGS)] : [], text: k === 'save' ? pick(caps) : k === 'comment' ? pick(say) : '' });
    }
  }
  return out;
}
