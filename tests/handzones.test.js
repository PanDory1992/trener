import test from 'node:test';
import assert from 'node:assert/strict';
import { zoneSpec, noteKey, zoneOf, wrongWords } from '../web/js/handzones.js';
import { silentDrift } from '../web/js/feedback.js';

test('bass and chord: the bass in the left hand, the chord in its register', () => {
  const z = zoneSpec([36], [60, 64, 67]);              // C | C E G
  assert.equal(z.split, 49);
  assert.equal(noteKey(z, 48), 'L0');                  // the bass an octave up: still the left hand
  assert.equal(noteKey(z, 60), 'R0');
  assert.equal(noteKey(z, 76), 'R4');                  // the chord an octave up: fine
  assert.equal(noteKey(z, 92), null);                  // two octaves up: out of register
  assert.equal(noteKey(z, 23), null);
  assert.equal(noteKey(z, 52), 'R4');                  // E just above the middle: right hand
  assert.ok(!z.keys.has(noteKey(z, 40)));              // E in the left hand is not the chord's E
});

test('right hand alone: register only; no hands: nothing to judge', () => {
  const z = zoneSpec([], [60, 64, 67]);
  assert.equal(zoneOf(z, 40), null);
  assert.equal(noteKey(z, 72), 'R0');
  assert.equal(zoneSpec([], []), null);
});

test('words after a wrong note', () => {
  const z = zoneSpec([36], [60, 64, 67]);
  const names = new Map([[0, 'C'], [4, 'E'], [7, 'G']]);
  const foreign = (pc) => ({ 3: 'E♭' }[pc] || '?');
  assert.equal(wrongWords(z, 63, { names, foreign, chord: 'C', missing: ['E'] }), 'E♭ nie należy do C. Brakuje: E.');
  assert.equal(wrongWords(z, 40, { names, foreign, chord: 'C' }), 'E zagrane lewą ręką, a tu ma być w prawej.');
  assert.match(wrongWords(z, 96, { names, foreign }), /^C za wysoko/);
  assert.equal(wrongWords(null, 63, { names, foreign }), 'E♭ nie należy do tego akordu.');
});

test('silent bars: your own time against the click', () => {
  const beat = 0.5;
  const times = Array.from({ length: 8 }, (_, j) => [j * 2, j * 2 + 2]);   // 8 steps of a bar each
  const idx = times.map((_, j) => j);
  const silent = (bar) => Math.floor(bar / 2) % 2 === 1;                   // 2 + 2
  const hits = idx.flatMap((k) => [0, 1].map(() => ({ k, dt: silent(k) ? 0.06 + k * 0.002 : 0.005 })));
  const d = silentDrift({ hits, times, idx, beat, silent });
  assert.ok(d && d.shift > 50 && !d.steady, JSON.stringify(d));
  assert.match(d.line, /zwalniasz/);
  const even = silentDrift({ hits: hits.map((h) => ({ ...h, dt: 0.01 })), times, idx, beat, silent });
  assert.ok(even.steady && /trzymasz tempo sam/.test(even.line));
  assert.equal(silentDrift({ hits, times, idx, beat, silent: () => false }), null);
});

test('a part of the chord (the bass alone) keeps the whole chord’s zones', async () => {
  const { handsOf } = await import('../web/js/handzones.js');
  const z = zoneSpec([36], [], { lh: [36, 43], rh: [60, 64, 67] });
  assert.equal(noteKey(z, 48), 'L0');
  assert.ok(!z.keys.has(noteKey(z, 60)));            // the bass played by the right hand does not count
  assert.deepEqual(handsOf([[36, 'L'], [60, 'R'], [64, 'R'], [60, 'R']]), { lh: [36], rh: [60, 64] });
});

test('detour: the first step not played cleanly, else the worst rush or drag', async () => {
  const { detourStep } = await import('../web/js/feedback.js');
  const steps = [{ state: 'done' }, { state: 'part' }, { state: 'done' }];
  assert.equal(detourStep({ steps, idx: [0, 1, 2] }, {}), 1);
  const clean = steps.map(() => ({ state: 'done' }));
  assert.equal(detourStep({ steps: clean, idx: [0, 1, 2] }, { drag: { k: 2, ms: 90 } }), 2);
  assert.equal(detourStep({ steps: clean, idx: [0, 1, 2] }, { drag: { k: 2, ms: 40 } }), null);
});

test('a scale step: a wrong note says which one comes now', () => {
  assert.equal(wrongWords(null, 60, { names: new Map([[1, 'C♯']]), foreign: () => 'C', missing: ['C♯'], single: true }), 'Zagrane C. Teraz: C♯.');
});
