import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TESTS, pair, toNotes, toEvents } from '../web/js/listening.js';

const byCh = (ev, ch) => toNotes(ev).filter((n) => n.ch === ch);
const sig = (ns) => ns.map((n) => `${n.p}@${n.t.toFixed(3)}:${n.v}`).join(',');
const WHO = { akcenty: [9], swing: [9, 1], luz: [9, 1], bas: [1], uklad: [2], mniej: [2], balans: [1, 2], luk: [9, 1, 2] };

test('notes and events go there and back unchanged', () => {
  const ev = [{ t: 0, m: [0x91, 40, 90] }, { t: 0.5, m: [0x81, 40, 0] }, { t: 0.5, m: [0x99, 38, 100] }, { t: 0.6, m: [0x89, 38, 0] }];
  assert.deepEqual(toEvents(toNotes(ev)), ev);
});

test('eight A/B pairs: B changes only what it says, A is the band as it is', () => {
  assert.equal(TESTS.length, 8);
  for (const t of TESTS) {
    const { a, b, seconds } = pair(t.id);
    assert.ok(seconds > 4 && a.length > 20, t.id);
    assert.deepEqual(pair(t.id).a, a, `${t.id}: the same loop every time`);
    const changed = [9, 1, 2].filter((ch) => sig(byCh(a, ch)) !== sig(byCh(b, ch)));
    assert.ok(changed.length, `${t.id}: B differs`);
    for (const ch of changed) assert.ok(WHO[t.id].includes(ch), `${t.id}: channel ${ch + 1} should stay`);
    assert.ok(seconds < 30, `${t.id}: short enough to compare`);
  }
});

test('the changes themselves: fewer keys hits, thinner keys chords, louder bass', () => {
  const m = pair('mniej');
  const hits = (ev) => new Set(byCh(ev, 2).map((n) => Math.round(n.t * 100))).size;
  assert.ok(hits(m.b) <= Math.ceil(hits(m.a) / 2));
  const u = pair('uklad');
  const groups = new Map();
  byCh(u.b, 2).forEach((n) => groups.set(Math.round(n.t * 100), (groups.get(Math.round(n.t * 100)) || 0) + 1));
  assert.ok([...groups.values()].every((x) => x <= 3));
  const bl = pair('balans');
  const avg = (ns) => ns.reduce((s, n) => s + n.v, 0) / ns.length;
  assert.ok(avg(byCh(bl.b, 1)) > avg(byCh(bl.a, 1)) + 10);
});
