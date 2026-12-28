// Turns Instagram's JSON export into one flat list of events.
// Meta has shipped at least two layouts (string_map_data and label_values) and translates
// the labels into the account's language, so values are found by shape first, label second.

const KINDS = [
  ['like', /(^|\/)liked_posts(_\d+)?\.json$/],
  ['clike', /(^|\/)liked_comments(_\d+)?\.json$/],
  ['comment', /(^|\/)(post_comments|reels_comments)(_\d+)?\.json$/],
  ['save', /(^|\/)saved_posts(_\d+)?\.json$/],
  ['story', /(^|\/)story_likes(_\d+)?\.json$/],
  ['post', /(^|\/)(posts|reels|igtv_videos)(_\d+)?\.json$/],
  ['mystory', /(^|\/)stories(_\d+)?\.json$/],
  ['follower', /(^|\/)followers(_\d+)?\.json$/],
  ['following', /(^|\/)following(_\d+)?\.json$/],
];
// Private chats are never opened, even when the export includes them.
const NEVER = /(^|\/)(messages|threads|personal_information|login_and_profile_creation)\//;

export const kindOf = path => NEVER.test(path) ? null : (KINDS.find(([, re]) => re.test(path)) || [null])[0];

const USER = /^[a-z0-9._]{1,30}$/i;
const POST = /instagram\.com\/(?:[^/]+\/)?(?:p|reel|tv)\//;
const utf8 = new TextDecoder('utf-8', { fatal: true });

// Instagram writes emoji and accents as raw UTF-8 bytes, one character per byte.
export function fix(s) {
  if (typeof s !== 'string' || !/[\x80-\xff]/.test(s) || /[^\x00-\xff]/.test(s)) return s || '';
  try { return utf8.decode(Uint8Array.from(s, c => c.charCodeAt(0))); } catch { return s; }
}

const listOf = j => Array.isArray(j) ? j : j && typeof j === 'object'
  ? Object.values(j).find(Array.isArray) || [j] : [];

const profile = href => {
  const m = /instagram\.com\/(?:_u\/)?([a-z0-9._]{1,30})\/?(?:\?|$)/i.exec(href || '');
  return m && !/^(p|reel|tv|stories|explore)$/i.test(m[1]) ? m[1] : '';
};

// label_values holds plain entries plus groups (an "Owner", "Hashtags"), nested one or two deep.
const leaves = node => Array.isArray(node) ? node.flatMap(leaves)
  : node && typeof node === 'object' ? (node.dict || node.vec ? leaves(node.dict || node.vec) : [node]) : [];

// The innermost groups of plain fields, each one a separate record.
const records = node => {
  const list = Array.isArray(node) ? node : node.dict || node.vec || [];
  const plain = list.filter(x => x && !x.dict && !x.vec);
  return [...(plain.length ? [plain] : []), ...list.filter(x => x && (x.dict || x.vec)).flatMap(records)];
};

function readItem(it, kind) {
  if (!it || typeof it !== 'object') return null;
  const list = it.string_list_data || [];
  const map = Object.entries(it.string_map_data || {});
  const labels = it.label_values || [];
  const flat = labels.filter(l => !l.dict && !l.vec);
  const media = it.media || it.media_list_data || [];

  let t = it.timestamp || it.creation_timestamp || list[0]?.timestamp ||
    map.map(([, v]) => v?.timestamp).find(Boolean) ||
    flat.map(l => l.timestamp_value).find(Boolean) || media[0]?.creation_timestamp;
  t = Number(t);
  if (!t && kind !== 'follower' && kind !== 'following') return null;
  if (t > 1e12) t /= 1000;

  let url = '';
  for (const href of [list[0]?.href, ...map.map(([, v]) => v?.href), ...flat.flatMap(l => [l.href, l.value])]) {
    if (POST.test(href || '')) { url = href.split('?')[0]; break; }
  }

  let u = ''; const tags = [];
  if (kind === 'follower' || kind === 'following') {
    u = list[0]?.value || it.title || profile(list[0]?.href);
  } else if (map.length && kind === 'comment') {
    const owner = map.find(([k]) => /owner/i.test(k)) || map.slice(1).find(([, v]) => USER.test(v?.value || ''));
    u = owner?.[1]?.value || '';
  } else if (labels.length) {
    // An owner is one record with several fields (link, name, username).
    // Hashtags are many records with one field each, and their names look just like usernames.
    const groups = labels.filter(l => l.dict || l.vec), isTags = g => /hashtag/i.test(g.title || g.label || '');
    for (const g of groups.filter(isTags)) for (const l of leaves(g)) if (l.value && !/^https?:/.test(l.value)) tags.push(fix(l.value).replace(/^#/, '').toLowerCase());
    const people = groups.filter(g => !isTags(g)).sort((x, y) => /owner/i.test(y.title || '') - /owner/i.test(x.title || ''));
    for (const g of people) {
      for (const r of records(g)) {
        if (r.length < 2 || r.some(l => /explore\/tags/.test(l.href || l.value || ''))) continue;
        const hit = r.find(l => /user ?name/i.test(l.label || '') && USER.test(l.value || '')) || [...r].reverse().find(l => USER.test(l.value || ''));
        if (hit) { u = hit.value; break; }
      }
      if (u) break;
    }
  } else u = it.title || '';
  u = USER.test(u || '') ? u.toLowerCase() : '';

  let text = '';
  if (kind === 'comment') {
    text = map.length ? (map.find(([k]) => /^comment/i.test(k)) || map[0])?.[1]?.value
      : (flat.find(l => /comment/i.test(l.label || '')) || flat.find(l => l.value && !/^https?:/.test(l.value)))?.value;
  } else if (labels.length) {
    text = flat.map(l => l.value || '').filter(v => !/^https?:/.test(v)).sort((a, b) => b.length - a.length)[0];
  }
  return { k: kind, t: Math.round((t || 0) * 1000), u, url, text: fix(text), tags };
}

export function parseFile(kind, json) {
  return listOf(json).map(it => readItem(it, kind)).filter(Boolean);
}

// Meta names the file instagram-USERNAME-date-code.zip, so the owner is known without opening any profile file.
export function ownerFromName(name) {
  const m = /^instagram-([a-z0-9._]{1,30}?)-\d{4}-\d{2}-\d{2}/i.exec(name); return m ? '@' + m[1].toLowerCase() : '';
}

// Exports split across several ZIPs can repeat files.
export function dedupe(events) {
  const seen = new Set();
  return events.filter(e => {
    const key = [e.k, e.t, e.u, e.url, e.text].join('|');
    return seen.has(key) ? false : seen.add(key);
  });
}
