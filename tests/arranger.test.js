import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMidi } from '../web/js/midi.js';
import { parseMidi, mainBpm, guessParts, skyline, songFrom, arrange, checkHands, STYLES, LIMITS } from '../web/js/arranger.js';

// a little piece at 120 BPM (a beat = 0.5 s): a melody on channel 1 and block chords on channel 2,
// C | F | G7 | C, a half bar each, twice
const CH = [[48, 52, 55, 60], [53, 57, 60, 65], [55, 59, 62, 65], [48, 52, 55, 60]];
const MEL = [76, 74, 72, 74, 77, 76, 74, 72, 79, 77, 76, 74, 72, 71, 72, 72];
function piece() {
  const ev = [];
  for (let rep = 0; rep < 2; rep++) {
    CH.forEach((ch, k) => ch.forEach((p) => {
      const t = rep * 4 + k * 1;           // 2 beats = 1 s
      ev.push({ t, m: [0x91, p, 70] }, { t: t + 0.95, m: [0x81, p, 0] });
    }));
    MEL.slice(0, 8).forEach((p, k) => {
      const t = rep * 4 + k * 0.5;
      ev.push({ t, m: [0x90, p + (rep ? 0 : 0), 90] }, { t: t + 0.45, m: [0x80, p, 0] });
    });
  }
  return buildMidi({ tempo: 120, beats: 4, events: ev, name: 'Test' });
}

test('a MIDI file is read back: tracks, notes in ticks, tempo, meter', () => {
  const m = parseMidi(piece());
  assert.equal(mainBpm(m), 120);
  assert.deepEqual(m.meter, [4, 4]);
  assert.equal(m.tracks.length, 2);
  assert.equal(m.tracks[0].notes.length, 16);
  assert.equal(m.tracks[1].notes.length, 32);
  assert.equal(m.tracks[0].notes[0][1], 0);
  assert.equal(m.tracks[0].notes[1][1], m.tpb);         // the second melody note on beat 2
  assert.throws(() => parseMidi(new Uint8Array([1, 2, 3, 4])), /nie jest plik MIDI/);
});

test('the melody is guessed: the higher, single-line track', () => {
  const m = parseMidi(piece());
  assert.deepEqual(guessParts(m), { melody: 0, harmony: [1] });
  const sk = skyline([[60, 0, 480, 80], [64, 0, 480, 80], [62, 480, 960, 80]], 480);
  assert.deepEqual(sk.map((n) => n[0]), [64, 62]);        // the top of a chord, then the next note
});

test('chords in time: C F G7 C, a half bar each', () => {
  const s = songFrom(parseMidi(piece()));
  assert.deepEqual(s.chords.slice(0, 4).map((c) => c.name), ['C', 'F', 'G7', 'C']);
  assert.deepEqual(s.chords.slice(0, 4).map((c) => c.b0), [0, 2, 4, 6]);
  assert.equal(s.bpm, 120);
});

test('easy: one melody line on the right, one bass note on 1 and 3 on the left, in the 6.12 ranges', () => {
  const s = songFrom(parseMidi(piece()));
  const a = arrange(s, { level: 'latwa' });
  const rhAt = new Map();
  a.notes.filter((n) => n[4] === 1).forEach((n) => rhAt.set(n[1], (rhAt.get(n[1]) || 0) + 1));
  assert.ok([...rhAt.values()].every((x) => x === 1), 'one note at a time');
  const lh = a.notes.filter((n) => n[4] === 0);
  assert.ok(lh.every((n) => n[0] >= LIMITS.bassLow && n[0] <= LIMITS.bassHigh), 'bass C2–D3');
  assert.deepEqual(lh.slice(0, 4).map((n) => n[1]), [0, 1, 2, 3]);          // beats 1 and 3 (a beat = 0.5 s)
  assert.deepEqual(lh.slice(0, 4).map((n) => n[0] % 12), [0, 5, 7, 0]);      // C F G C
  assert.deepEqual(checkHands(a.notes), []);
});

test('full, in every style: chord tones under the melody, a hand never over an octave, no crossing', () => {
  const s = songFrom(parseMidi(piece()));
  for (const st of STYLES) {
    const a = arrange(s, { level: 'pelna', style: st.id });
    assert.deepEqual(checkHands(a.notes), [], st.id);
    const rh0 = a.notes.filter((n) => n[4] === 1 && n[1] === 0);
    assert.ok(rh0.length >= 2 && rh0.length <= 3, `${st.id}: melody + up to two under it`);
    assert.ok(a.notes.some((n) => n[4] === 0 && n[0] > LIMITS.bassHigh), `${st.id}: the left hand plays chords too`);
  }
  const pompe = arrange(s, { level: 'pelna', style: 'pompe' }).notes.filter((n) => n[4] === 0);
  const beats = [...new Set(pompe.map((n) => n[1]))].slice(0, 4);
  assert.deepEqual(beats, [0, 0.5, 1, 1.5]);                                    // bass, chord, bass, chord
});

test('the checker sees a stretched hand, a crossing and a left hand too high', () => {
  assert.equal(checkHands([[48, 0, 1, 70, 0], [64, 0, 1, 70, 0]]).length >= 2, true);
  assert.ok(checkHands([[60, 0, 1, 70, 0], [58, 0, 1, 70, 1]]).length >= 1);
});
