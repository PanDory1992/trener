import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mirrorOf, keyFromRecent, sealSlot, sealFigure, SEAL_NAMES } from '../web/js/mirror.js';
import { ALL_KEYS } from '../web/js/theory.js';

const C = ALL_KEYS.find((k) => k.mode === 'major' && k.tonicPc === 0);

test('the mirror: the chord you hold, its number, every note with its number in the key', () => {
  const m = mirrorOf(new Set([57, 60, 64]), C);
  assert.equal(m.name, 'Am');
  assert.equal(m.number, '6m');
  assert.deepEqual(m.nums, ['A 6', 'C 1', 'E 3']);
  assert.equal(mirrorOf(new Set(), C), null);
});

test('Jak pasuje: the band starts in the key you were just playing (needs 8 notes in 30 s)', () => {
  const now = 100;
  const d = [62, 66, 69, 74, 66, 69, 61, 62, 64, 66, 69, 62].map((p, i) => ({ pc: p % 12, p, t: now - 20 + i }));
  assert.equal(keyFromRecent(d, now).tonicPc, 2);                  // D major
  assert.equal(keyFromRecent(d.slice(0, 5), now), null);            // too little to say
  assert.equal(keyFromRecent(d.map((x) => ({ ...x, t: x.t - 60 })), now), null);   // too long ago
});

test('pieczęć kwintowa (motyw Warszawa nocą): miejsca na kole i figura akordu', () => {
  assert.equal(SEAL_NAMES[sealSlot(69)], 'A');                       // A3 → A
  assert.equal(SEAL_NAMES[sealSlot(66)], 'F♯');
  assert.equal(SEAL_NAMES[sealSlot(58)], 'B♭');
  const f = sealFigure([57, 60, 64, 67, 69], 100, 200);             // Am7, A dwa razy
  assert.deepEqual(f.slots, [0, 1, 3, 4]);                          // C G A E
  assert.deepEqual(f.points[0], [200, 100]);                        // C u góry
  assert.deepEqual(f.points[3], [286.6, 250]);                     // E: 4 miejsca dalej, 30° pod poziomem
  assert.equal(f.points.length, 4);
});
