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

test('2.14 a new style to hear first: cha-cha-chá in D minor, about 16 s, drums bass and keys, every note closed', async () => {
  const { NEW_STYLES, styleDemo } = await import('../web/js/listening.js');
  assert.ok(NEW_STYLES.some((s) => s.id === 'chacha'));
  const d = styleDemo('chacha');
  assert.ok(d.seconds >= 15 && d.seconds <= 24, String(d.seconds));
  const chans = new Set(d.events.map((e) => e.m[0] & 15));
  for (const ch of [9, 1, 2]) assert.ok(chans.has(ch), `channel ${ch + 1}`);
  // the bell on every beat (53)
  assert.ok(d.events.filter((e) => (e.m[0] & 0xf0) === 0x90 && e.m[0] % 16 === 9 && e.m[1] === 53).length >= 24);
  const held = new Map();
  for (const e of d.events) { const k = `${e.m[0] & 15}:${e.m[1]}`; held.set(k, (held.get(k) || 0) + ((e.m[0] & 0xf0) === 0x90 ? 1 : -1)); }
  for (const [k, n] of held) assert.equal(n, 0, k);
});

test('2.15 Jazz 5/4 to hear before Take Five: bars of five beats', async () => {
  const { NEW_STYLES, styleDemo } = await import('../web/js/listening.js');
  const s = NEW_STYLES.find((x) => x.id === 'jazz54');
  assert.equal(s.song, 'Take Five');
  const d = styleDemo('jazz54');
  const bar = 5 * 60 / 172;
  assert.ok(Math.abs(d.seconds / bar - Math.round(d.seconds / bar)) < 1e-6, 'whole bars of five');
  assert.ok(d.seconds >= 15 && d.seconds <= 24, String(d.seconds));
});
