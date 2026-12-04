// 1.23: chord tones are spelled by letters stacked on the root; every pitch class has a degree in all 24 keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chordNames, chordTone, CHORDS } from '../web/js/music.js';
import { nameInKey, keyAt } from '../web/js/theory.js';

const L = 'CDEFGAB';

test('chord tones use stacked letters for every chord type and root', () => {
  for (const [type, c] of Object.entries(CHORDS)) {
    const roles = c.roles || ['1', '3', '5', '7'];
    for (let r = 0; r < 12; r++) for (const flat of [false, true]) {
      const names = chordNames(r, type, flat);
      const li = L.indexOf(names[0][0]);
      names.forEach((n, i) => assert.equal(n[0], L[(li + parseInt(roles[i], 10) - 1) % 7], `${type} ${r} ${flat}: ${names.join(' ')}`));
    }
  }
});

test('the cases the old engine got wrong', () => {
  assert.deepEqual(chordNames(5, 'm7'), ['F', 'A♭', 'C', 'E♭']);
  assert.deepEqual(chordNames(0, 'dom7'), ['C', 'E', 'G', 'B♭']);
  assert.deepEqual(chordNames(7, 'min'), ['G', 'B♭', 'D']);
  assert.equal(chordTone(5, 'm7', false, 8), 'A♭');
  assert.equal(chordTone(5, 'm7', false, 4), 'E'); // a wrong note is named on the chord's (flat) side... E is natural
  assert.equal(chordTone(5, 'm7', false, 1), 'D♭');
});

test('every pitch class gets a degree in all 24 keys (no "?", no "undefined")', () => {
  for (let i = 0; i < 12; i++) for (const m of ['major', 'minor']) for (let pc = 0; pc < 12; pc++) {
    const n = nameInKey(keyAt(i, m), pc);
    assert.notEqual(n.deg, '?'); assert.ok(!/undefined/.test(n.name), n.name);
  }
  const am = keyAt(0, 'minor');
  assert.equal(nameInKey(am, 1).deg, '3');
  assert.equal(nameInKey(am, 6).deg, '6');
});
