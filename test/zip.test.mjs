import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openAsBlob } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { listZip, readEntry } from '../js/zip.js';
import { compute } from '../js/stats.js';

const path = process.env.FIXTURE || '/tmp/fixture.zip', raw = await readFile(path), end = raw.length - 22;
const edit = fn => { const b = Buffer.from(raw); return new Blob([fn(b) || b]); };

test('a lookalike end record inside the comment is ignored', async () => {
  const note = Buffer.alloc(60); note.writeUInt32LE(0x06054b50, 10);
  const b = Buffer.concat([raw, note]); b.writeUInt16LE(60, end + 20);
  assert.equal((await listZip(new Blob([b]))).length, (await listZip(new Blob([raw]))).length);
});
test('a file list that stops early is refused', async () => {
  const n = raw.readUInt16LE(end + 10);
  await assert.rejects(listZip(edit(b => { b.writeUInt16LE(n + 1, end + 10); })), /incomplete-directory/);
  await assert.rejects(listZip(edit(b => { b.writeUInt32LE(0, b.indexOf(Buffer.from([0x50, 0x4b, 1, 2]), b.readUInt32LE(end + 16) + 4)); })), /incomplete-directory/);
});
test('impossible list sizes are refused before anything is read', async () => {
  await assert.rejects(listZip(edit(b => { b.writeUInt32LE(0xfffffffe, end + 12); })), /bad-directory/);
  await assert.rejects(listZip(edit(b => { b.writeUInt32LE(0xffffffff, end + 16); })), /zip64-record-missing/);
});
test('a ZIP that lies about its size is stopped while unpacking', async () => {
  const blob = await openAsBlob(path), f = (await listZip(blob)).find(x => x.name.endsWith('liked_posts.json'));
  await assert.rejects(readEntry(blob, { ...f, size: 10 }, 5000), /entry-too-big/);
  assert.ok((await readEntry(blob, f)).length > 5000);
});
const at = (k, u, y) => ({ k, u, t: +new Date(y, 5, 1) });
test('flags and keycaps count as emoji', () => {
  const text = '🇺🇸🇺🇸🔥 1️⃣ 2026', want = [['🇺🇸', 2], ['🔥', 1], ['1️⃣', 1]], Real = Intl.Segmenter;
  const count = () => compute([{ k: 'comment', t: +new Date(2026, 5, 1), text }], 2026).emoji.map(e => [e.name, e.n]);
  assert.deepEqual(count(), want);
  try { Intl.Segmenter = undefined; assert.deepEqual(count(), want); } finally { Intl.Segmenter = Real; } // older browsers
});
test('follower comparison is dropped when a file was unreadable', () => {
  const ev = [at('like', 'a', 2026), at('follower', 'a', 2024), at('following', 'a', 2024), at('following', 'b', 2024)];
  assert.deepEqual(compute(ev, 2026).oneWay, ['b']);
  assert.equal(compute(ev, 2026, true).oneWay, null);
});
