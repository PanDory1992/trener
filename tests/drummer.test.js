import test from 'node:test';
import assert from 'node:assert/strict';
import { drumBar, familyOf, DRUMMERS } from '../web/js/drummer.js';
import { GROOVES, GROOVE, jamCycle } from '../web/js/grooves.js';
import { keyAt, PROGRESSIONS } from '../web/js/theory.js';

function seeded(seed = 1) { let x = seed; return () => { x = (x * 16807) % 2147483647; return (x - 1) / 2147483646; }; }
const phrase = (g, level, bars = 8, opts = {}) => { const rng = seeded(7); const out = []; for (let b = 0; b < bars; b++) out.push(drumBar(g, { level, bar: b, rng, ...opts })); return out; };

test('four levels for every groove, all valid', () => {
  assert.equal(DRUMMERS.length, 4);
  for (const g of GROOVES) {
    const counts = [1, 2, 3, 4].map((lv) => phrase(g, lv).flat().length);
    for (const bars of [1, 2, 3, 4].map((lv) => phrase(g, lv))) for (const hits of bars) for (const h of hits) {
      assert.ok(h.step >= 0 && h.step < g.grid && Number.isInteger(h.step), `${g.id} step ${h.step}`);
      assert.ok(h.v >= 1 && h.v <= 127, `${g.id} vel`);
      assert.ok(Math.abs(h.dt) < 0.04, `${g.id} dt`);
    }
    assert.ok(counts[3] >= counts[0], `${g.id}: level 4 plays at least as much as level 1 (${counts})`);
  }
});

test('level 1 is the bare pattern, level 2 keeps it and varies only feel', () => {
  const g = GROOVE.funk;
  const l1 = drumBar(g, { level: 1, rng: seeded() });
  assert.ok(!l1.some((h) => h.n === 38 && h.v < 50), 'no ghost notes');
  assert.ok(l1.every((h) => h.dt === 0));
  const l2 = drumBar(g, { level: 2, bar: 0, rng: seeded() });
  assert.ok(l2.some((h) => h.dt !== 0), 'human timing');
});

test('level 3: ghosts, open hat, a fill every 4 bars; level 4: more, fills every 2', () => {
  const g = GROOVE.pop;
  const l3 = phrase(g, 3);
  assert.ok(l3.flat().some((h) => h.n === 38 && h.v < 40), 'ghosts');
  assert.ok(l3[1].some((h) => h.n === 46), 'open hat in bar 2');
  const fillIn = (bar) => bar.filter((h) => h.step >= 12 && (h.n === 38 || [50, 48, 47, 45, 43].includes(h.n))).length >= 3;
  assert.ok(fillIn(l3[3]) && !fillIn(l3[1]), 'level 3: fill on bar 4 only');
  const l4 = phrase(g, 4);
  assert.ok(l4[1].filter((h) => h.step >= 14).length >= 2, 'level 4: a short fill on bar 2 too');
  assert.ok(l3[5].some((h) => h.n === 51), 'ride in the second half of the 8-bar phrase');
});

test('latin keeps the clave; swing ghosts only on the swung "and"', () => {
  for (const id of ['bossa', 'salsa', 'samba']) {
    const g = GROOVE[id];
    assert.equal(familyOf(g), 'latin');
    const clave = (lv) => phrase(g, lv, 4).map((b) => b.filter((h) => h.n === 37).map((h) => h.step).join(',')).join('|');
    assert.equal(clave(4), clave(2), id);
  }
  const sw = GROOVE.swing;
  assert.equal(familyOf(sw), 'swing');
  const ghosts = phrase(sw, 4).flat().filter((h) => h.n === 38 && h.v < 50);
  assert.ok(ghosts.every((h) => h.step % 4 === 2 || h.step >= 12), 'swung ghosts');
});

test('jam cycle with each drummer level stays balanced', () => {
  const C = keyAt(0, 'major');
  const prog = PROGRESSIONS.find((p) => p.id === 'hymn');
  for (const lv of [1, 2, 3, 4]) for (const g of [GROOVE.funk, GROOVE.mazurek, GROOVE.purdie, GROOVE.lesnoto]) {
    const c = jamCycle({ key: C, prog, groove: g, tempo: g.tempo, band: true, role: 'sluchaj', drummer: lv, barOffset: 3, fill: true, crash: true, rng: seeded(3) });
    const held = new Map();
    for (const e of c.events) { const k = `${e.m[0] & 15}:${e.m[1]}`; held.set(k, (held.get(k) || 0) + ((e.m[0] & 0xf0) === 0x90 ? 1 : -1)); }
    for (const [k, n] of held) assert.equal(n, 0, `${g.id} L${lv} ${k}`);
  }
});

test('new grooves and progressions', () => {
  assert.ok(GROOVES.length >= 33);
  for (const id of ['rock', 'country', 'motown', 'hiphop', 'purdie', 'rocknroll', 'jazz2', 'folk', 'powerballad', 'poppunk', 'samba', 'salsa', 'tango', 'afrobeat', 'mazurek']) assert.ok(GROOVE[id], id);
  for (const g of GROOVES) for (const m of ['major', 'minor']) assert.ok(PROGRESSIONS.some((p) => p.id === g.suggest[m] && p.mode === m), `${g.id} suggests ${g.suggest[m]}`);
  assert.ok(PROGRESSIONS.length >= 27);
});

// 1.31: bebop, gypsy waltz and gypsy rumba
test('1.31: new styles play on every drummer level and keep their own pulse', async () => {
  const { GROOVE, GROOVE_GROUPS, jamCycle } = await import('../web/js/grooves.js');
  const { STYLE_PACKS } = await import('../web/js/style-packs.js');
  const { keyAt } = await import('../web/js/theory.js');
  for (const id of ['bebop', 'valseManouche', 'rumbaManouche']) {
    const g = GROOVE[id];
    assert.ok(g, id);
    assert.ok(GROOVE_GROUPS.some(([, ids]) => ids.includes(id)), id + ' in a group');
    for (const s of [...Object.values(g.drums)]) assert.equal(s.length, g.grid, id + ' drum string length');
    for (const lv of [1, 2, 3, 4]) {
      const r = jamCycle({ groove: id, tempo: g.tempo, prog: { id: 't', mode: 'major', steps: [[1, 0, 'maj', 1], [6, 0, 'min', 1]] }, key: keyAt(0, 'major'), band: true, role: 'sluchaj', drummer: lv, rng: () => 0.5 });
      assert.ok(r.events.length > 0, id + ' events at level ' + lv);
    }
  }
  assert.ok(STYLE_PACKS.find((p) => p.id === 'manouche').grooves.includes('valseManouche'));
  // bebop comping never lands on beat one; the gypsy waltz has its accent on two
  assert.ok(GROOVE.bebop.comp.every(([s]) => s % 4 !== 0));
  const vw = GROOVE.valseManouche.comp;
  assert.ok(vw.find(([s]) => s === 4)[3] > vw.find(([s]) => s === 0)[3]);
});

test('cha-cha-chá (2.14): bell on every beat, "cza-cza" on 4 and its "and", bass on 1 and 3, clave untouched by the drummer', () => {
  const g = GROOVE.chacha;
  assert.equal(familyOf(g), 'latin');
  assert.deepEqual([...g.drums[53]].map((c, i) => (c !== '.' ? i : -1)).filter((i) => i >= 0), [0, 4, 8, 12]);
  assert.deepEqual([...g.drums[43]].map((c, i) => (c !== '.' ? i : -1)).filter((i) => i >= 0), [12, 14]);
  assert.deepEqual(g.bass.map(([s]) => s), [0, 8, 14]);
  for (const v of Object.values(g.drums)) assert.equal(v.length, g.grid);
  const cha = (lv) => phrase(g, lv, 4).map((b) => b.filter((h) => h.n === 37).map((h) => h.step).join(',')).join('|');
  assert.equal(cha(4), cha(2));
  const C = keyAt(2, 'minor');
  const prog = PROGRESSIONS.find((p) => p.id === 'jazzMoll');
  for (const lv of [1, 3]) {
    const c = jamCycle({ key: C, prog, groove: g, tempo: 120, band: true, role: 'sluchaj', drummer: lv, fill: true, crash: true, rng: seeded(5) });
    const held = new Map();
    for (const e of c.events) { const k = `${e.m[0] & 15}:${e.m[1]}`; held.set(k, (held.get(k) || 0) + ((e.m[0] & 0xf0) === 0x90 ? 1 : -1)); }
    for (const [k, n] of held) assert.equal(n, 0, `chacha L${lv} ${k}`);
  }
});

test('jazz 5/4 (2.15): five beats on a grid of 20, swing family, a chord on beat 4 gets its bass and keys', async () => {
  const g = GROOVE.jazz54;
  assert.equal(g.beats, 5);
  assert.equal(familyOf(g), 'swing');
  for (const v of Object.values(g.drums)) assert.equal(v.length, g.grid);
  const { makeKey } = await import('../web/js/theory.js');
  const key = makeKey('E', -1, 'minor');
  // Ebm for 3 beats, Bbm7 for 2 (bars 0.6 + 0.4), four times
  const steps = [];
  for (let i = 0; i < 4; i++) steps.push({ k: 'chord', d: 1, a: 0, q: 'min', bars: 0.6, lock: 1 }, { k: 'chord', d: 5, a: 0, q: 'm7', bars: 0.4, lock: 1 });
  const c = jamCycle({ key, prog: { steps }, groove: g, tempo: 172, band: true, role: 'sluchaj', keysOwn: true, drummer: 3, fill: true, rng: seeded(2) });
  assert.equal(c.bars, 4);
  const beat = 60 / 172;
  assert.ok(Math.abs(c.seconds - 4 * 5 * beat) < 1e-6);
  assert.ok(Math.abs(c.chords[1].start - 3 * beat) < 1e-6, 'Bbm7 on beat 4');
  const ons = (ch) => c.events.filter((e) => (e.m[0] & 0xf0) === 0x90 && (e.m[0] & 15) === ch);
  const near = (list, t) => list.some((e) => Math.abs(e.t - t) < 0.06);
  assert.ok(ons(1).some((e) => Math.abs(e.t - 3 * beat) < 0.06 && e.m[1] % 12 === 10), 'bass Bb on beat 4');
  assert.ok(near(ons(2), 3 * beat), 'keys on beat 4');
  const held = new Map();
  for (const e of c.events) { const k = `${e.m[0] & 15}:${e.m[1]}`; held.set(k, (held.get(k) || 0) + ((e.m[0] & 0xf0) === 0x90 ? 1 : -1)); }
  for (const [k, n] of held) assert.equal(n, 0, k);
});
