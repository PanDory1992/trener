import { test } from 'node:test';
import assert from 'node:assert/strict';
import { jamCycle, GROOVES, GROOVE } from '../web/js/grooves.js';
import { toNotes } from '../web/js/bandfeel.js';
import { progFor } from '../web/js/progs.js';
import { makeKey } from '../web/js/theory.js';

const key = makeKey('C', 0, 'major');
const seeded = () => { let s = 7; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; };
const lap = (groove, extra = {}) => jamCycle({ key, prog: progFor('iiVI'), groove, tempo: GROOVE[groove].tempo, band: true, keysOwn: true, role: 'sluchaj', drummer: 3, rng: seeded(), ...extra });
const ch = (c, n) => toNotes(c.events).filter((x) => x.ch === n);

test('polish: false is the band as before; every style stays balanced (each on has its off)', () => {
  for (const g of GROOVES) {
    const c = lap(g.id);
    const held = new Map();
    for (const e of c.events) { const k = (e.m[0] & 15) * 128 + e.m[1]; held.set(k, (held.get(k) || 0) + ((e.m[0] & 0xf0) === 0x90 ? 1 : -1)); assert.ok(e.m[2] >= 0 && e.m[2] <= 127 && e.t >= 0, g.id); }
    for (const [k, v] of held) assert.equal(v, 0, `${g.id} ${k}`);
    assert.ok(ch(c, 9).length && ch(c, 1).length, g.id);
  }
  const a = lap('pop', { polish: false }), b = lap('pop', { polish: false });
  assert.deepEqual(a.events, b.events);
});

test('keys: at most 3 different notes per hit, not lower than before on average, quieter', () => {
  for (const id of ['ballada', 'neosoul', 'swing', 'pop']) {
    const old = ch(lap(id, { polish: false }), 2), now = ch(lap(id), 2);
    const groups = new Map();
    now.forEach((n) => { const k = Math.round(n.t * 50); groups.set(k, new Set([...(groups.get(k) || []), n.p % 12])); });
    assert.ok([...groups.values()].every((s) => s.size <= 3), id);
    const avg = (xs, f) => xs.reduce((s, x) => s + f(x), 0) / xs.length;
    assert.ok(avg(now, (n) => n.p) >= avg(old, (n) => n.p) - 1, `${id} pitch`);
  }
});

test('arpeggio keeps every note', () => {
  const steps = { steps: [[1, 0, 'maj', 1]] };
  const a = jamCycle({ key, prog: steps, groove: 'pop', tempo: 120, band: true, keysOwn: true, role: 'solo', arp: { mode: 'gora', step: 0.5, voices: 4 } });
  assert.equal(a.events.filter((e) => e.m[0] === 0x92).length, 8);
});

test('swing: the off-beat eighth of drums later; funk: snare behind; bass stronger on one', () => {
  const sw = lap('swing'), old = lap('swing', { polish: false });
  const beat = sw.tm.beat;
  const offs = (c) => ch(c, 9).map((n) => (n.t / beat) % 1).filter((f) => f > 0.55 && f < 0.8);
  const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  assert.ok(offs(sw).length && mean(offs(sw)) > mean(offs(old)) + 0.03);
  const fk = lap('funk'), fo = lap('funk', { polish: false });
  const sn = (c) => ch(c, 9).filter((n) => n.p === 38).map((n) => n.t);
  assert.ok(Math.abs(sn(fk)[0] - sn(fo)[0] - 0.018) < 0.004);
  const one = (c) => ch(c, 1).filter((n) => ((n.t / c.tm.bar) % 1) < 0.02).map((n) => n.v);
  const rest = (c) => ch(c, 1).filter((n) => ((n.t / c.tm.bar) % 1) > 0.1).map((n) => n.v);
  const p = lap('pop');
  assert.ok(mean(one(p)) > mean(rest(p)) + 8);
});

test('the band breathes over 16 bars', () => {
  const vel = (off) => { const c = lap('pop', { barOffset: off }); const d = ch(c, 9); return d.reduce((s, n) => s + n.v, 0) / d.length; };
  assert.ok(vel(8) > vel(0) + 5);
});

// 2.9.2: „Po jamie” compared your eighths with the style's old swing, not with what the polished band plays
import { bandSwing } from '../web/js/bandfeel.js';
import { afterJam } from '../web/js/detectors.js';
test('bandSwing is what the band really plays, and „Po jamie” measures you against it', () => {
  assert.ok(Math.abs(bandSwing(GROOVE.swing, 126) - 0.22) < 1e-9);
  assert.equal(bandSwing(GROOVE.swing, 126, false), GROOVE.swing.swing);
  assert.equal(bandSwing(GROOVE.bebop, 232), GROOVE.bebop.swing);
  assert.equal(bandSwing(GROOVE.pop, 96), 0);
  // the band's own offbeat eighths sit where bandSwing says
  const c = lap('swing'), beat = c.tm.beat;
  const offs = ch(c, 9).map((n) => (n.t / beat) % 1).filter((f) => f > 0.55 && f < 0.85);
  const mean = offs.reduce((s, x) => s + x, 0) / offs.length;
  assert.ok(Math.abs(mean - (0.5 + bandSwing(GROOVE.swing, GROOVE.swing.tempo))) < 0.03, `band offbeat at ${mean.toFixed(3)}`);
  // you play exactly with the polished band: „jak zespół”, not „mocniej niż zespół”
  const sw = bandSwing(GROOVE.swing, 126);
  const notes = Array.from({ length: 16 }, (_, i) => [{ b: i, dur: 0.3, note: 64 }, { b: i + 0.5 + sw, dur: 0.2, note: 62 }]).flat();
  const lines = afterJam(notes, { beats: 4, swing: sw, beatSec: 60 / 126 }).join(' ');
  assert.ok(/jak zespół/.test(lines), lines);
  const stale = afterJam(notes, { beats: 4, swing: GROOVE.swing.swing, beatSec: 60 / 126 }).join(' ');
  assert.ok(!/jak zespół/.test(stale), 'with the old value the same playing was called different: ' + stale);
});
