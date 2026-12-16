import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runChecks, report, withReport, rootAgreement, eventsToNotes } from '../tools/songpack_check.mjs';
import { buildMidi } from '../web/js/midi.js';
import { songBand } from '../web/js/bandplay.js';
import * as P from '../web/js/songpack.js';

const load = (slug) => JSON.parse(readFileSync(new URL(`./fixtures/piosenki-nauka/${slug}/piosenka.json`, import.meta.url), 'utf8'));
const byName = (cs) => Object.fromEntries(cs.map((c) => [c.name, c]));

test('a pack whose recording is longer than the form stays a draft; with the right length it passes', () => {
  const p = load('test-walczyk');
  const bad = byName(runChecks(p));
  assert.equal(bad['Długość'].ok, false);
  assert.equal(bad['Format'].ok, true);
  assert.equal(bad['Zespół'].ok, true);
  assert.equal(bad['Tonacja'].ok, true);
  const good = runChecks({ ...p, ref: { seconds: 46 } });
  assert.ok(good.every((c) => c.ok !== false), JSON.stringify(good));
  assert.match(report(p, good), /stan „sprawdzona”/);
  assert.match(report(p, runChecks(p)), /zostaje szkicem/);
});

test('a wrong key and a broken pack are caught', () => {
  const p = load('test-piatka');
  assert.equal(byName(runChecks({ ...p, key: 'E major' }))['Tonacja'].ok, false);
  const broken = runChecks({ ...p, form: ['X'] });
  assert.equal(broken.length, 1);
  assert.equal(broken[0].ok, false);
});

test('with a MIDI file: chords, tempo and meter compared', () => {
  const p = { ...load('test-walczyk'), ref: { seconds: 46 } };
  const { key, steps } = P.bandSteps(p);
  const pass = songBand({ key, steps, groove: p.style, tempo: p.tempo, mode: 'calosc', lead: false, rng: () => 0.5, polish: false });
  const bytes = buildMidi({ tempo: p.tempo, beats: 3, events: pass.events.filter((e) => (e.m[0] & 15) !== 9) });
  const c = byName(runChecks(p, { midiBytes: bytes }));
  assert.equal(c['MIDI: akordy'].ok, true, c['MIDI: akordy'].detail);
  assert.equal(c['MIDI: tempo'].ok, true);
  assert.equal(c['MIDI: metrum'].ok, true);
  const other = byName(runChecks({ ...load('test-piatka') }, { midiBytes: bytes }));
  assert.equal(other['MIDI: akordy'].ok, false);
  assert.equal(other['MIDI: metrum'].ok, false);
});

test('helpers: enharmonic roots agree, notes from events, the report replaces only its part', () => {
  assert.equal(rootAgreement(['C#', 'F', 'Bb'], ['Db', 'F', 'A#']), 1);
  assert.equal(rootAgreement(['C', 'G', 'C'], ['C', 'C']), 2 / 3);
  const n = eventsToNotes([{ t: 0, m: [0x92, 60, 80] }, { t: 1, m: [0x82, 60, 0] }, { t: 0, m: [0x99, 36, 90] }], [2]);
  assert.deepEqual(n, [[60, 0, 1, 80]]);
  const md = '# T\n\n## Źródła\n- a\n\n## Sprawdzenia automatyczne (2026-01-01)\n- stare\n\n## Historia\n- h\n';
  const out = withReport(md, '## Sprawdzenia automatyczne (2026-12-16)\n- nowe\n');
  assert.match(out, /## Źródła\n- a/);
  assert.match(out, /- nowe/);
  assert.doesNotMatch(out, /stare/);
  assert.match(out, /## Historia\n- h/);
  assert.match(withReport('# T\n', '## Sprawdzenia automatyczne (x)\n'), /# T\n\n## Sprawdzenia/);
});

test('2.16 a pack with a melody: the melody against the chords and the hands are checked, not the file\'s harmony', async () => {
  const { readFileSync } = await import('node:fs');
  const dir = new URL('./fixtures/piosenki-nauka/test-melodia/', import.meta.url);
  const pack = JSON.parse(readFileSync(new URL('piosenka.json', dir), 'utf8'));
  const checks = runChecks({ ...pack, tempo: 100 }, { midiBytes: new Uint8Array(readFileSync(new URL('melodia.mid', dir))) });
  const by = Object.fromEntries(checks.map((c) => [c.name, c]));
  assert.equal(by.Melodia.ok, true, by.Melodia.detail);
  assert.match(by.Melodia.detail, /A: 11, B: 6/);
  assert.equal(by['Melodia a akordy'].ok, true, by['Melodia a akordy'].detail);
  assert.equal(by['Ręce'].ok, true);
  assert.equal(by.MIDI.ok, null);
  assert.ok(!by['MIDI: akordy']);
  // a melody that does not belong: shifted a tritone, it fights the chords
  const wrong = { ...pack, melody: { track: 0, sections: { A: 6, B: 2 } } };
  const w = Object.fromEntries(runChecks(wrong, { midiBytes: new Uint8Array(readFileSync(new URL('melodia.mid', dir))) }).map((c) => [c.name, c]));
  assert.ok(w['Melodia a akordy'].detail.length > 0);
});
