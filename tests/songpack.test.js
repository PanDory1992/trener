import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../web/js/songpack.js';
import { parseChart } from '../web/js/songs.js';

const load = (slug) => JSON.parse(readFileSync(new URL(`./fixtures/piosenki-nauka/${slug}/piosenka.json`, import.meta.url), 'utf8'));

test('test packs are valid; warnings name the unsure section', () => {
  for (const slug of ['test-walczyk', 'test-piatka']) {
    const r = P.validate(load(slug));
    assert.deepEqual(r.errors, [], slug);
    assert.equal(r.ok, true);
  }
  const w = P.validate(load('test-walczyk')).warnings.join(' ');
  assert.match(w, /„B”.*0\.6.*dwie wersje/);
});

test('bad packs are refused with a reason a person understands', () => {
  const good = load('test-walczyk');
  const bad = (change) => { const p = JSON.parse(JSON.stringify(good)); change(p); return P.validate(p); };
  assert.match(bad((p) => { p.key = 'Xis'; }).errors.join(), /tonacji/);
  assert.match(bad((p) => { p.style = 'nie-ma'; }).errors.join(), /stylu/);
  assert.match(bad((p) => { p.meter = '4/4'; }).errors.join(), /gra w 3\/4/);
  assert.match(bad((p) => { p.sections[1].chart = '| C | Hmm7x |'; }).errors.join(), /nieznane akordy Hmm7x/);
  assert.match(bad((p) => { p.sections[1].chart = '| C:2 | G7 |'; }).errors.join(), /takt 1: 2 uderzeń zamiast 3/);
  assert.match(bad((p) => { p.form.push('C'); }).errors.join(), /nie ma sekcji „C”/);
  assert.match(bad((p) => { p.sections.push({ ...p.sections[0] }); }).errors.join(), /powtarza/);
  assert.match(bad((p) => { p.v = 9; }).errors.join(), /Wersja formatu 9/);
  assert.match(bad((p) => { p.slug = 'Sway Dean'; }).errors.join(), /slug/);
  assert.match(bad((p) => { p.figures[0].track = -1; }).errors.join(), /track/);
  assert.equal(P.validate(null).ok, false);
  assert.equal(P.validate([]).ok, false);
});

test('keys and meters', () => {
  assert.deepEqual(P.parseKeyName('Eb minor'), { li: 2, acc: -1, mode: 'minor', tonicPc: 3 });
  assert.equal(P.parseKeyName('f#m').mode, 'minor');
  assert.equal(P.parseKeyName('c').mode, 'minor');
  assert.equal(P.parseKeyName('H dur').tonicPc, 11);
  assert.equal(P.parseKeyName('C').mode, 'major');
  assert.equal(P.parseKeyName('Q'), null);
  assert.deepEqual(P.parseMeter('5/4'), { num: 5, den: 4 });
  assert.equal(P.parseMeter('5/3'), null);
});

test('form: each section once in the pack, as many times as the recording plays it', () => {
  const p = load('test-walczyk');
  const f = P.formSections(p);
  assert.deepEqual(f.map(P.passName), ['Wstęp', 'A', 'A (2. raz)', 'B', 'A (3. raz)']);
  assert.equal(P.formBars(p), 2 + 8 + 8 + 8 + 8);
  // 34 bars of 3/4 at 132 = 34 * 3 * 60 / 132 s
  assert.ok(Math.abs(P.formSeconds(p) - 34 * 3 * 60 / 132) < 1e-9);
  const lc = P.lengthCheck(p, 46);
  assert.equal(lc.ok, true);
  assert.equal(P.lengthCheck(p, 80).ok, false);
  assert.equal(P.lengthCheck({ ...p, ref: {} }).ok, null);
});

test('a pack as a song: the chart in form order, meter kept, durations kept', () => {
  const p = load('test-piatka');
  const s = P.packToSong(p);
  assert.equal(s.id, 'pack:test-piatka');
  assert.equal(s.meterBeats, 4);
  assert.equal(s.pack.style, 'swing');
  const c = parseChart(s.text, { meterBeats: s.meterBeats });
  assert.deepEqual(c.sections.map((x) => x.name), ['Vamp', 'Vamp (2. raz)', 'Most', 'Vamp (3. raz)']);
  assert.deepEqual(c.sections[0].beats, [3, 1, 3, 1]);
  assert.ok(c.sections.every((x) => x.bars.every((b) => b === 4)));
});

test('a pasted song is a minimal pack that validates once it has a style', () => {
  const m = P.packFromText({ id: 'smojapetla2ab', title: 'Moja pętla 2', text: '[Pętla 2]\n| Fmaj7 | Fmaj7 | Em7 | Em7 D#m7 |\n| Dm7 | Dm7 Dm7b5 | Cmaj7 | Cmaj7 Cmaj7 Dm7 Em7 |' });
  assert.equal(m.minimal, true);
  assert.deepEqual(m.form, ['s1']);
  const r = P.validate({ ...m, artist: 'Miki', key: 'C', tempo: 120, style: 'pop' });
  assert.deepEqual(r.errors, []);
  assert.equal(P.formBars({ ...m, style: 'pop' }), 8);
});

test('migrate keeps a pack and fills the version', () => {
  const p = load('test-piatka');
  const { v, ...old } = p;
  assert.equal(v, 1);
  assert.equal(P.migrate(old).v, 1);
  assert.notEqual(P.migrate(p), p);
});

test('the band plays the whole form of a pack: bars, chords and time as the pack says', async () => {
  const { songBand } = await import('../web/js/bandplay.js');
  const p = load('test-walczyk');
  const { key, steps, where } = P.bandSteps(p);
  assert.equal(key.tonicPc, 0);
  assert.equal(steps.length, where.length);
  assert.deepEqual(where.slice(0, 3), [{ pass: 0, ci: 0 }, { pass: 0, ci: 1 }, { pass: 1, ci: 0 }]);
  const pass = songBand({ key, steps, groove: p.style, tempo: p.tempo, mode: 'calosc', lead: false, rng: () => 0.5 });
  assert.equal(pass.bars, P.formBars(p));
  assert.ok(Math.abs(pass.lapSeconds - P.formSeconds(p)) < 0.01, `${pass.lapSeconds} vs ${P.formSeconds(p)}`);
  assert.equal(pass.chords.length, steps.length);
  // Dm7 G7:1 in 3/4: two beats and one beat
  const d = P.bandSteps(p, P.formSections(p).slice(1, 2)).steps;
  assert.deepEqual(d.slice(6, 8).map((s) => Math.round(s.bars * 300) / 300), [2 / 3, 1 / 3].map((x) => Math.round(x * 300) / 300));
  // uneven bars in the swing pack: Dm 3 beats, Am7 1 beat
  const q = P.bandSteps(load('test-piatka'));
  assert.deepEqual(q.steps.slice(0, 2).map((s) => s.bars), [0.75, 0.25]);
  assert.equal(songBand({ key: q.key, steps: q.steps, groove: 'swing', tempo: 140, lead: false, rng: () => 0.5 }).bars, P.formBars(load('test-piatka')));
});

// 2.14: Miki's real packs live only on the PC (CodexPedalModes/piosenki-nauka, never in this repo); when the folder
// is there, every pack must pass the validator and cut into odcinki for Nauka. Skipped elsewhere (cloud, e2e copies).
test('real packs on the PC: valid, and Nauka can learn them', async (t) => {
  const { existsSync, readdirSync } = await import('node:fs');
  const dir = new URL('../../piosenki-nauka/', import.meta.url);
  if (!existsSync(dir)) { t.skip('no piosenki-nauka folder here'); return; }
  const L = await import('../web/js/songlearn.js');
  for (const slug of readdirSync(dir)) {
    const f = new URL(`${slug}/piosenka.json`, dir);
    if (!existsSync(f)) continue;
    const pack = JSON.parse(readFileSync(f, 'utf8'));
    const r = P.validate(pack);
    assert.deepEqual(r.errors, [], slug);
    assert.equal(pack.slug, slug);
    const lc = P.lengthCheck(pack);
    if (lc.ok != null) assert.ok(lc.ok, `${slug}: form ${Math.round(lc.expected)} s, recording ${lc.actual} s`);
    const cks = L.chunks(L.learnModel(pack));
    assert.ok(cks.length > 0, slug);
    for (const c of cks) assert.ok(c.to - c.from >= 1 && c.to - c.from <= 6, `${slug} ${c.id}`);
  }
});
