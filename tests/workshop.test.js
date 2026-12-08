import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handSplit, setFeel, shape, toEvents } from '../web/js/workshop.js';

// bass C2 E2 under a right hand C4 D4 E4 F4, eighths at 120 BPM (a beat = 0.5 s)
const N = [[36, 0, 1, 70], [40, 1, 1, 70], [60, 0, 0.25, 80], [62, 0.25, 0.25, 80], [64, 0.5, 0.25, 80], [65, 0.75, 0.25, 80]];

test('the hands part in the gap between them', () => {
  assert.equal(handSplit(N), 60);
  assert.equal(handSplit([[48, 0, 1, 70], [50, 0, 1, 70], [52, 0, 1, 70]]), 60);   // no gap: middle C
});

test('a loop, slower, in another key', () => {
  const s = shape(N, { from: 0.5, to: 2, tempo: 0.5, shift: 2 });
  assert.deepEqual(s.play.map((n) => n[0]), [42, 66, 67]);       // E2+2, E4+2, F4+2
  assert.deepEqual(s.play.map((n) => n[1]), [1, 0, 0.5]);         // from 0.5 s, twice as slow
});

test('hands apart: Trener plays one, the other is yours', () => {
  const s = shape(N, { hands: 'left' });
  assert.deepEqual(s.play.map((n) => n[0]), [36, 40]);
  assert.deepEqual(s.yours.map((n) => n[0]), [60, 62, 64, 65]);
});

test('swing and straight', () => {
  const sw = setFeel(N, 120, 2 / 3);
  assert.equal(sw[3][1], 0.333);           // the "and" of beat 1 moves late
  assert.equal(sw[4][1], 0.5);             // the beat stays
  const back = setFeel(sw, 120, 0.5);
  assert.equal(back[3][1], 0.25);
});

test('silence: every second bar is yours', () => {
  const long = [[60, 0, 0.4, 80], [62, 2.1, 0.4, 80], [64, 4.2, 0.4, 80]];   // bars of 2 s at 120
  const s = shape(long, { silence: true, bpm: 120 });
  assert.deepEqual(s.play.map((n) => n[0]), [60, 64]);
  assert.deepEqual(s.yours.map((n) => n[0]), [62]);
});

test('an arrangement keeps its hands even where they overlap in pitch', () => {
  const arr = [[55, 0, 1, 70, 0], [52, 0, 1, 80, 1], [64, 0.5, 0.5, 80, 1]];
  const s = shape(arr, { hands: 'left', shift: 2 });
  assert.deepEqual(s.play.map((n) => n[0]), [57]);            // the left hand's G3, higher than the right's E3
  assert.deepEqual(s.yours.map((n) => n[0]), [54, 66]);
  assert.equal(setFeel([[60, 0.25, 0.2, 80, 1]], 120, 2 / 3)[0][4], 1);
});

test('events for the bus', () => {
  const ev = toEvents([[60, 0.5, 0.2, 90]], 1);
  assert.deepEqual(ev, [{ t: 1.5, m: [0x90, 60, 90] }, { t: 1.7, m: [0x80, 60, 0] }]);
});
