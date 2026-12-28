// Run: python3 test/make_fixture.py /tmp/fixture.zip && node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { listZip, readEntry } from '../js/zip.js';
import { kindOf, parseFile, dedupe, ownerFromName } from '../js/parse.js';
import { compute, sample, yearsIn } from '../js/stats.js';

const blob = await openAsBlob(process.env.FIXTURE || '/tmp/fixture.zip');
const list = await listZip(blob), all = [];
for (const f of list) { const k = kindOf(f.name); if (k) all.push(...parseFile(k, JSON.parse(await readEntry(blob, f)))); }

test('messages are never selected', () => {
  assert.ok(list.some(f => f.name.includes('messages/')));
  assert.equal(kindOf('your_instagram_activity/messages/inbox/a/message_1.json'), null);
  assert.equal(kindOf('your_instagram_activity/messages/inbox/a/posts_1.json'), null);
});
test('both layouts are counted', () => {
  const s = compute(all, 2026);
  assert.deepEqual([s.by.like, s.by.save, s.by.comment, s.by.story, s.by.post], [20, 5, 3, 1, 1]);
  assert.deepEqual(s.accounts[0], { name: 'test.alpha', n: 21 });
  assert.ok(s.accounts.some(a => a.name === 'test.gamma'));
  assert.deepEqual(s.emoji[0], { name: '🔥', n: 6 });
  assert.deepEqual(s.oneWay, ['f2']);
});
test('hashtags are never counted as accounts', () => {
  const s = compute(all, 2026);
  assert.ok(!s.accounts.some(a => ['fyp', 'anime'].includes(a.name)));
  assert.deepEqual(s.tags, [{ name: 'anime', n: 20 }]);
});
test('the owner comes from the file name', () => {
  assert.equal(ownerFromName('instagram-some.user_1-2026-12-28-aB3xYz.zip'), '@some.user_1');
  assert.equal(ownerFromName('export.zip'), '');
});
test('totals agree with each other', () => {
  const ev = sample(), s = compute(ev, yearsIn(ev)[0].year), sum = a => a.reduce((x, y) => x + y, 0);
  for (const a of [s.months, s.hours, s.week, s.days.map(d => d.n), Object.values(s.by)]) assert.equal(sum(a), s.total);
});
test('repeated files are counted once', () => assert.equal(dedupe([...all, ...all]).length, all.length));
