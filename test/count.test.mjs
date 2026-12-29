import test from 'node:test';
import assert from 'node:assert/strict';
import { countUrl } from '../js/count.js';

test('only the three known words can be sent', () => {
  for (const w of ['visit', 'sample', 'export']) assert.match(countUrl(w), /^https:\/\/ameer-sys\.goatcounter\.com\/count\?p=/);
  for (const w of ['@someone', '', 'toString', '__proto__', undefined]) assert.equal(countUrl(w), '');
});
test('a visit carries the referring site but not the page', () => {
  const q = new URL(countUrl('visit', 'https://www.linkedin.com/feed/update/123?x=me')).searchParams;
  assert.equal(q.get('r'), 'https://www.linkedin.com');
  assert.equal(new URL(countUrl('visit', '')).searchParams.has('r'), false);
  assert.equal(new URL(countUrl('visit', 'android-app://com.linkedin.android/')).searchParams.has('r'), false);
});
test('opening an export sends only fixed fields', () => {
  const q = new URL(countUrl('export', 'https://a.example/')).searchParams;
  assert.deepEqual([...q.keys()].sort(), ['e', 'p', 'rnd', 't']);
  assert.equal(q.get('p'), 'export-opened');
});
