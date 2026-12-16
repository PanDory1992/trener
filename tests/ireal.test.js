import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../tools/ireal.mjs';
import { parseChord } from '../web/js/songs.js';
import * as P from '../web/js/songpack.js';

// own test data (no real song): a made-up tune in 5/4 and 4/4, written as iReal would write it
const MUSIC = '{*AT54Eb-7 Bb-7 |Eb-7 Bb-7 N1Eb-7 Bb-7 |Eb-7 Bb-7 } N2Eb-7 Bb-7 |Eb-7 ]*B[Cb^7 |Ab-7 |x |r|XyQ(Db7)Bb7sus |Bbh7 Eo7 ]*A[Eb-7 Bb-7 |n |W/G Z';
const url = (music, extra = '') => `<a href="irealb://${encodeURIComponent(`Test Tune=Nikt Testowy=Medium Swing=Eb-=n=1r34LbKcu7${I.scramble(music)}=Jazz-Odd=176=3${extra}===Playlist testowa`)}">x</a>`;

test('unscramble undoes the 50-character swap; short tails stay', () => {
  const long = 'abcdefghijklmnopqrstuvwxyz0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ!?@#$%^&*()_+=-[]{};:,.<>/~`|';
  assert.notEqual(I.scramble(long), long);
  assert.equal(I.unscramble(I.scramble(long)), long);
  assert.equal(I.unscramble('krótko'), 'krótko');
  const s51 = 'x'.repeat(49) + 'ab';
  assert.equal(I.unscramble(s51), s51);     // a block followed by 1 character is not swapped
});

test('playlist: songs, fields, playlist name', () => {
  const pl = I.parsePlaylist(url(MUSIC));
  assert.equal(pl.name, 'Playlist testowa');
  assert.equal(pl.songs.length, 1);
  const s = pl.songs[0];
  assert.equal(s.title, 'Test Tune');
  assert.equal(s.composer, 'Nikt Testowy');
  assert.equal(s.key, 'Eb-');
  assert.equal(s.bpm, 176);
  assert.equal(s.music, MUSIC);
  assert.deepEqual(I.parsePlaylist('bez linku').songs, []);
});

test('chart: meter, sections, repeats with endings, bar repeats, alternates left out', () => {
  const c = I.parseChart(MUSIC);
  assert.equal(c.meter, '5/4');
  // { 1 2 N1 3 4 } N2 5 6 = A played twice with two endings: A (1 2 3 4), A (1 2 5 6), then B, A
  assert.deepEqual(c.sections.map((x) => x.mark), ['A', 'A', 'B', 'A']);
  assert.equal(c.sections[0].bars.length, 4);
  assert.equal(c.sections[1].bars.length, 4);
  assert.deepEqual(c.sections[1].bars[3], ['Ebm7']);
  const b = c.sections[2].bars;
  // Cb^7 | Ab-7 | x | r → two bars again | Bb7sus (Db7 left out) | Bbh7 Eo7
  assert.deepEqual(b.map((x) => x.join(' ')), ['Cbmaj7', 'Abm7', 'Abm7', 'Abm7', 'Abm7', 'Bb7sus4', 'Bbm7b5 Edim7']);
  assert.deepEqual(c.sections[3].bars, [['Ebm7', 'Bbm7'], ['N.C.'], ['Bbm7/G']]);
});

test('every converted chord is one Trener knows', () => {
  for (const [ir, tr] of [['C^7', 'Cmaj7'], ['C-7', 'Cm7'], ['C-^7', 'Cmmaj7'], ['Ch7', 'Cm7b5'], ['Ch', 'Cm7b5'], ['Co7', 'Cdim7'], ['Co', 'Cdim'], ['C+', 'Caug'], ['C7sus', 'C7sus4'], ['C7b9', 'C7b9'], ['C-6', 'Cm6'], ['C^', 'Cmaj7'], ['C7alt', 'C7alt'], ['F#-7/E', 'F#m7/E']]) {
    assert.equal(I.chordName(ir), tr, ir);
    assert.ok(parseChord(tr), tr);
  }
  assert.equal(I.keyOf('Eb-'), 'Eb minor');
  assert.equal(I.keyOf('C'), 'C major');
  assert.equal(I.meterOf('12'), '12/8');
});

test('a draft pack from iReal: identical passes merged, valid once completed', () => {
  const d = I.packDraft(I.parsePlaylist(url(MUSIC)).songs[0]);
  assert.equal(d.meter, '5/4');
  assert.equal(d.key, 'Eb minor');
  assert.deepEqual(d.form, ['A', 'A2', 'B', 'A3']);   // two endings and the last A differ: three charts
  // completed by hand: N.C. replaced, a 5/4 style (none yet in 2.12, so here as 4/4 swing for the check)
  const sections = d.sections.map((s) => ({ ...s, chart: s.chart.replace('N.C.', 'Ebm7') }));
  const pack = { v: 1, slug: 'test-tune', artist: 'Nikt', title: d.title, state: 'szkic', key: d.key, tempo: 176, meter: '4/4', style: 'swing', sections, form: d.form };
  assert.deepEqual(P.validate(pack).errors, []);
});
