import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { midiFacts, midiSeconds } from '../tools/midi_facts.mjs';
import { buildMidi } from '../web/js/midi.js';
import { parseMidi } from '../web/js/arranger.js';
import { songBand } from '../web/js/bandplay.js';
import * as P from '../web/js/songpack.js';

const load = (slug) => JSON.parse(readFileSync(new URL(`./fixtures/piosenki-nauka/${slug}/piosenka.json`, import.meta.url), 'utf8'));

/** The band plays a test pack, the result is written as MIDI: the facts must read the pack back. */
function packAsMidi(p) {
  const { key, steps } = P.bandSteps(p);
  const pass = songBand({ key, steps, groove: p.style, tempo: p.tempo, mode: 'calosc', lead: false, rng: () => 0.5, polish: false });
  const events = pass.events.filter((e) => (e.m[0] & 15) !== 9);       // without drums
  return { bytes: buildMidi({ tempo: p.tempo, beats: P.meterBeats(p), events, name: p.title }), pass };
}

test('tempo, meter and length of a file the band wrote', () => {
  const p = load('test-walczyk');
  const { bytes, pass } = packAsMidi(p);
  const f = midiFacts(bytes);
  assert.equal(f.bpm, p.tempo);
  assert.equal(f.meter, '3/4');
  assert.ok(Math.abs(f.seconds - pass.lapSeconds) < 1.5, `${f.seconds} vs ${pass.lapSeconds}`);
  assert.ok(Math.abs(midiSeconds(parseMidi(bytes)) - f.seconds) < 0.1);
});

test('the chords read back from MIDI agree with the pack (the third source works)', () => {
  const p = load('test-walczyk');
  const bytes = packAsMidi(p).bytes;
  // the band's file has no melody: every track is harmony (a real file names its melody track; guessParts finds it)
  const all = parseMidi(bytes).tracks.map((_, k) => k);
  const f = midiFacts(bytes, { melody: -1, harmony: all });
  assert.equal(f.key, 'C-dur');
  const want = P.formSections(p).flatMap((x) => x.chart.chords.map((c) => c.text));
  const got = f.bars.flat();
  // the A section's turnaround: C Am Dm7 G7 (with the band's voicings the 7 may be dropped: compare roots)
  const root = (n) => n.replace(/^([A-G][b#♭♯]?).*$/, '$1').replace('♭', 'b').replace('♯', '#');
  const wantRoots = want.map(root).filter((x, i, a) => i === 0 || x !== a[i - 1]);
  const gotRoots = got.map(root).filter((x, i, a) => i === 0 || x !== a[i - 1]);
  // longest common sequence: a one-beat chord inside a 3/4 bar (Dm7 G7:1) can be lost, the order must hold
  const L = Array.from({ length: wantRoots.length + 1 }, () => new Array(gotRoots.length + 1).fill(0));
  for (let i = 1; i <= wantRoots.length; i++) for (let j = 1; j <= gotRoots.length; j++) L[i][j] = wantRoots[i - 1] === gotRoots[j - 1] ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
  const same = L[wantRoots.length][gotRoots.length];
  assert.ok(same / wantRoots.length >= 0.85, `roots ${same}/${wantRoots.length}: ${gotRoots.join(' ')} vs ${wantRoots.join(' ')}`);
  assert.ok(gotRoots.length <= wantRoots.length + 2, 'no invented chords');
});
