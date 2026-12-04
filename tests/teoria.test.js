// 1.22: the Teoria tab — numbers, scales, the chord builder, the family, progressions, voicings, tension, rhythm, bass.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../web/js/teoria.js';
import { TOPICS } from '../web/js/teoria-data.js';

const names = (list) => list.map((n) => n.name).join(' ');

test('intervals: semitones, names, spelled notes', () => {
  assert.equal(T.intervalInfo(4).name, 'tercja wielka');
  assert.equal(T.intervalInfo(3).toneWord, '1 i pół tonu');
  assert.equal(T.intervalInfo(7).name, 'kwinta');
  assert.equal(names(T.intervalNotes(0, 4)), 'C E');
  assert.equal(names(T.intervalNotes(5, 3)), 'F A♭');
  assert.equal(names(T.intervalNotes(2, 6)), 'D G♯');
  assert.equal(T.heldInterval([60, 67]).name, 'kwinta');
  assert.equal(T.heldInterval([60]), null);
});

test('scales: variants of major, spelled in every key', () => {
  assert.deepEqual(T.scaleSteps('dur'), [2, 2, 1, 2, 2, 2, 1]);
  assert.equal(names(T.scaleNotes(9, 'blues', { top: false })), 'A C D E♭ E G');
  assert.equal(names(T.scaleNotes(3, 'dorycka', { top: false })), 'E♭ F G♭ A♭ B♭ C D♭');
  assert.equal(names(T.scaleNotes(7, 'pentaDur', { top: false })), 'G A B D E');
  assert.equal(names(T.scaleNotes(0, 'flat3', { top: false })), 'C D E♭ G A');
  assert.deepEqual(T.diffFromMajor('pentaDur'), { removed: [4, 7], altered: [] });
  assert.deepEqual(T.diffFromMajor('miksolidyjska'), { removed: [], altered: ['♭7'] });
  assert.equal(T.matchScale([0, 2, 4, 7, 9]), 'pentaDur');
  assert.equal(T.matchScale([0, 3, 5, 7, 10]), 'pentaMoll');
  assert.equal(T.matchScale([0, 1, 2]), null);
  for (const s of T.T_SCALES) assert.ok(s.how && s.fits.length, s.id);
});

test('chord builder: the five sevenths are one chord with switches', () => {
  assert.deepEqual(T.SEVENTH_CHAIN.map((x) => T.buildChord(0, x.spec).name), ['Cmaj7', 'C7', 'Cm7', 'Cm7♭5', 'C°7']);
  assert.equal(T.buildChord(10, T.SEVENTH_CHAIN[4].spec).parts.map((p) => p.name).join(' '), 'B♭ D♭ F♭ A𝄫');
  assert.equal(T.buildChord(0, { seventh: 'b7', top: '#9' }).name, 'C7♯9');
  assert.equal(T.buildChord(0, { third: '4', seventh: 'b7' }).name, 'C7sus4');
  assert.equal(T.buildChord(0, { seventh: '6' }).name, 'C6');
  assert.equal(T.buildChord(9, { third: 'b3' }).name, 'Am');
  assert.equal(T.buildChord(0, { third: '2', fifth: '-', seventh: '7' }).quality, null);   // no name: shown as numbers
  for (const q of ['maj', 'min', 'dim', 'aug', 'maj7', 'dom7', 'm7', 'm7b5', 'dim7', 'maj6', 'm6', 'sus4', 'dom7sus4', 'dom9', 'maj9', 'm9', 'dom7b9', 'dom7s9']) {
    const spec = T.specOf(q);
    assert.ok(spec, q);
    assert.equal(T.buildChord(0, spec).quality, q, q);
  }
});

test('inversions: bottom note, close position', () => {
  const iv = [0, 4, 7];
  assert.deepEqual(T.voiceInversion(0, iv, 0, 60), [60, 64, 67]);
  assert.deepEqual(T.voiceInversion(0, iv, 1, 60), [64, 67, 72]);
  assert.deepEqual(T.voiceInversion(5, iv, 2, 60), [60, 65, 69]);   // F/C
  assert.equal(T.bottomWord(1), 'tercja na dole');
  assert.equal(T.slashName('F', 'C'), 'F/C');
});

test('the family: degrees, functions, numerals, the wheel', () => {
  const f = T.familyOf(0, 'major', true);
  assert.equal(f.map((x) => x.name).join(' '), 'Cmaj7 Dm7 Em7 Fmaj7 G7 Am7 Bm7♭5');
  assert.equal(f.map((x) => x.roman).join(' '), 'I ii iii IV V vi viiø');
  assert.equal(f.map((x) => x.fn).join(''), 'TSTSDTD');
  assert.equal(T.familyOf(7, 'major').map((x) => x.name).join(' '), 'G Am Bm C D Em F♯°');
  const w = T.wheel();
  assert.equal(w.length, 12);
  assert.equal(`${w[1].major} ${w[1].count}${w[1].sign}`, 'G 1♯');
  assert.equal(`${w[11].major} ${w[11].count}${w[11].sign}`, 'F 1♭');
  assert.equal(w[0].minor, 'Am');
  assert.equal(T.relativeMinorPc(7), 4);
});

test('progressions: chords on any root, motion, guide tones', () => {
  const c = T.progChords(0, 'ii-v-i');
  assert.equal(c.map((x) => x.name).join(' '), 'Dm7 G7 Cmaj7');
  assert.equal(T.rootMotion(c[0], c[1]), 'kwarta w górę: mocny krok');
  // 2→5: the 7th of Dm7 (C) falls a semitone to the 3rd of G7 (B); 5→1: F falls to E
  assert.ok(T.guideMoves(c[0], c[1]).some((m) => m.a === 'C' && m.b === 'B' && m.step === -1));
  assert.ok(T.guideMoves(c[1], c[2]).some((m) => m.a === 'F' && m.b === 'E' && m.step === -1));
  assert.equal(T.progChords(9, 'ii-v-i-moll').map((x) => x.name).join(' '), 'Bm7♭5 E7♭9 Am7');
  assert.equal(T.progChords(2, 'line').map((x) => x.name).join(' '), 'Dm Dm(maj7)/C♯ Dm7/C Dm6/B');
  assert.equal(T.progChords(0, 'sec')[1].name, 'C7/E');
  for (const p of T.PROGS) {
    const ch = T.progChords(5, p.id);
    assert.ok(ch.length && ch.every((x) => x.chord && x.chord.tones.length), p.id);
    if (p.form) assert.equal(T.progBeats(ch) % 4, 0, p.id);
  }
  assert.equal(T.progBeats(T.progChords(0, 'blues')), 48);
  assert.equal(T.progBeats(T.progChords(0, 'bluesJazz')), 48);
});

test('voicings: each way keeps its shape; guide tones move one note at a time in 2–5–1', () => {
  const c = T.progChords(0, 'ii-v-i');
  const tr = T.voiceProg(c, 'tryton');
  assert.ok(tr.every((v) => v.notes.length === 2));
  assert.deepEqual(tr.slice(1).map((v) => v.moved), [1, 1]);
  const rl = T.voiceProg(c, 'rootless');
  assert.ok(rl.every((v) => v.notes.length === 3 && !v.roles.includes('1')));
  assert.deepEqual(rl[1].notes.map((n) => n % 12), [5, 11, 4]);      // G13 without the root: F B E
  const sh = T.voiceProg(c, 'shell');
  assert.deepEqual(sh.map((v) => v.roles.join('')), ['17', '13', '17']);   // R7, R3, R7 alternate
  assert.ok(sh.every((v) => v.notes[0] <= 47));
  const bl = T.voiceProg(c, 'blisko');
  assert.ok(bl.slice(1).every((v) => v.moved <= 2));
  const two = T.voiceProg(c, 'dwie');
  assert.ok(two.every((v) => v.lh.length === 2 && v.rh.length === 2 && v.rh[0] > v.lh[1]));
  for (const [m] of T.VOICINGS) for (const p of T.PROGS) assert.ok(T.voiceProg(T.progChords(3, p.id), m).every((v) => v.notes.length >= 2), `${m} ${p.id}`);
});

test('notes over a chord: safe, colour, avoid', () => {
  assert.equal(T.tensionOf('maj7', 4), 'akord');
  assert.equal(T.tensionOf('maj7', 2), 'barwa');
  assert.equal(T.tensionOf('maj7', 5), 'unikany');     // the 4th over a major chord
  assert.equal(T.tensionOf('dom7', 5), 'unikany');
  assert.equal(T.tensionOf('dom7', 3), 'blues');       // ♯9
  assert.equal(T.tensionOf('m7', 5), 'barwa');         // the 11th sounds fine over minor
  const over = T.scaleOver(0, 'miksolidyjska', 'dom7');
  assert.equal(over.length, 15);
  assert.equal(over.filter((n) => n.kind === 'akord').length, 9);
  assert.deepEqual(T.scalesFor('dom7')[0], 'miksolidyjska');
});

test('rhythm: swing moves only the off-beats, metres', () => {
  assert.equal(T.hitTime(1.5, 0), 1.5);
  assert.ok(Math.abs(T.hitTime(1.5, 1) - (1 + 2 / 3)) < 1e-9);
  assert.equal(T.hitTime(2, 1), 2);
  assert.equal(T.meterClicks('6/8').length, 6);
  assert.equal(T.meterClicks('6/8').filter((c) => c.accent >= 1).length, 2);
  assert.equal(T.meterClicks('3/4').filter((c) => c.accent >= 1).length, 3);
  assert.equal(T.meterClicks('12/8').length, 12);
  for (const r of T.RHYTHMS) assert.ok(r.hits.every((h) => h >= 0 && h < 8), r.id);
});

test('bass lines: two-feel, walking with chromatic approach, no repeated approach note, low register', () => {
  const c = T.progChords(0, 'turn');
  const tf = T.bassLine(c, 'twofeel');
  assert.equal(tf.length, 8);
  assert.deepEqual(tf.filter((n) => n.role === '1').map((n) => n.beat), [0, 4, 8, 12]);
  for (const id of ['turn', 'ii-v-i', 'blues', 'bluesJazz']) {
    const ch = T.progChords(0, id);
    const w = T.bassLine(ch, 'walk');
    assert.ok(w.every((n) => n.midi >= 28 && n.midi <= 55), id);
    w.forEach((n, i) => { if (n.role === '→' && i > 0) assert.notEqual(n.midi, w[i - 1].midi, `${id} ${i}`); });
    // every approach note is a semitone from the next note played
    w.forEach((n, i) => { if (n.role === '→' && i + 1 < w.length) assert.equal(Math.abs(w[i + 1].midi - n.midi), 1, `${id} ${i}`); });
  }
  const hits = T.compHits(T.progChords(0, 'ii-v-i'), 'guide', 'onoff');
  assert.deepEqual(hits.map((h) => h.beat), [0, 1.5, 4, 5.5, 8, 9.5, 12, 13.5]);
  assert.ok(hits.every((h) => h.notes.length === 2));
  const pe = T.progEvents(T.progChords(0, 'blues'), { bass: 'walk', comp: 'akordy', tempo: 120, swing: 1 });
  assert.ok(pe.events.length > 100 && Math.abs(pe.seconds - 24) < 1e-9);
});

test('checking what you play', () => {
  assert.equal(T.checkChord({ pcs: [0, 4, 7] }, [64, 67, 72]).ok, true);
  assert.equal(T.checkChord({ pcs: [0, 4, 7], bass: 4 }, [60, 64, 67]).ok, false);
  assert.deepEqual(T.checkChord({ pcs: [0, 4, 7] }, [60, 63, 67]).missing, [4]);
  assert.equal(T.checkInterval(7, [60, 67]), true);
  assert.equal(T.checkInterval(7, [60, 64]), false);
  const rec = {};
  assert.equal(T.mark(rec, 'seen', 'akord', '2026-12-01'), true);
  assert.equal(T.mark(rec, 'seen', 'akord', '2026-12-02'), false);
});

test('the eight ideas: every topic has an idea, rules, examples and a lab', () => {
  assert.equal(TOPICS.length, 8);
  const ids = TOPICS.map((t) => t.id);
  assert.equal(new Set(ids).size, 8);
  for (const t of TOPICS) {
    assert.ok(t.idea && t.idea.length < 200, t.id);
    assert.ok(t.rules.length >= 3 && t.rules.length <= 6, t.id);
    assert.ok(t.lab && t.examples.length >= 3, t.id);
    for (const r of t.rules) assert.ok(!/[\u{1F300}-\u{1FAFF}]/u.test(r), 'no emoji');
  }
});
