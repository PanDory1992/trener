import test from 'node:test';
import assert from 'node:assert/strict';
import { STYLE_PACKS, PACK } from '../web/js/style-packs.js';
import { GROOVE } from '../web/js/grooves.js';
import { BY_ID } from '../web/js/progs.js';

test('14 equal entry points; every groove and progression exists; no competency ids in the words', () => {
  assert.equal(STYLE_PACKS.length, 14);
  assert.equal(Object.keys(PACK).length, 14);
  for (const p of STYLE_PACKS) {
    assert.ok(p.grooves.length && p.progs.length && p.listen.length && p.tries.length, p.id);
    for (const g of p.grooves) assert.ok(GROOVE[g], `${p.id}: groove ${g}`);
    for (const id of p.progs) assert.ok(BY_ID[id], `${p.id}: prog ${id}`);
    const words = [p.name, p.line, ...p.listen, ...p.tries].join(' ');
    assert.ok(!/\b[OTRHKAISCM]\d\b/.test(words), `${p.id}: ${words}`);
    if (p.tempo) { const r = GROOVE[p.grooves[0]].range; assert.ok(p.tempo >= r[0] && p.tempo <= r[1], p.id); }
  }
});

test('manouche lives in jazz and plays la pompe', () => {
  assert.equal(BY_ID.gypsy.fam, 'jazz');
  const g = GROOVE.manouche;
  assert.deepEqual(g.comp.filter((c) => c[3] > 70).map((c) => c[0]), [4, 12]);   // accents on 2 and 4
  assert.deepEqual(g.bass.map((b) => b[0]), [0, 8]);                               // bass on 1 and 3
});
