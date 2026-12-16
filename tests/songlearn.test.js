import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as L from '../web/js/songlearn.js';
import { packFromText } from '../web/js/songpack.js';
import { parseKeyName } from '../web/js/songpack.js';
import { voicing } from '../web/js/theory.js';
import { chordObj } from '../web/js/songs.js';

const PETLA2 = { id: 's-petla2', title: 'Moja pętla 2', text: '| Fmaj7 | Fmaj7 | Em7 | Em7 D#m7 |\n| Dm7 | Dm7 Dm7b5 | Cmaj7 | Cmaj7 Cmaj7 Dm7 Em7 |' };
const load = (slug) => JSON.parse(readFileSync(new URL(`./fixtures/piosenki-nauka/${slug}/piosenka.json`, import.meta.url), 'utf8'));
const DAY = '2026-12-16';

/** Chords of a span as the band plays them: bus seconds from t0 at beatSec per beat, 4 beats a bar. */
function timeline(model, gcis, { t0 = 100, beatSec = 0.5, beats = 4 } = {}) {
  const first = model.chords[gcis[0]].start;
  return gcis.map((g) => { const c = model.chords[g]; return { gci: g, text: c.text, pcs: c.pcs, start: t0 + (c.start - first) * beats * beatSec, end: t0 + (c.start - first + c.len) * beats * beatSec }; });
}
/** A pianist who plays each chord's voicing at its start (+ shift per chord: {k: seconds}, wrong: {k: note}). */
function play(model, tl, { shift = {}, wrong = {}, skip = new Set() } = {}) {
  const out = [];
  tl.forEach((c, k) => {
    if (skip.has(k)) return;
    const v = voicing(chordObj(model.chords[c.gci].c));
    const t = c.start + (shift[k] || 0);
    for (const n of v) out.push({ t, note: n });
    if (wrong[k] != null) out.push({ t, note: wrong[k] });
  });
  return out;
}

test('model and odcinki: Moja pętla 2 is two odcinki of 4 bars; a short section stays whole', () => {
  const m = L.learnModel(packFromText(PETLA2));
  assert.equal(m.bars, 8);
  assert.equal(m.chords.length, 13);
  const cks = L.chunks(m);
  assert.deepEqual(cks.map((c) => [c.from, c.to]), [[0, 4], [4, 8]]);
  assert.equal(cks[0].sig, 'Fmaj7 Fmaj7 Em7 Em7 D#m7');
  // a repeated [Refren] is learned once
  const song = { id: 'x', title: 'x', text: '[Zwrotka]\n| C | Am | F | G |\n| C | Am | F | G |\n| Em | Am |\n[Refren]\n| F | G |\n[Refren]\n| F | G |' };
  const pk = packFromText(song);
  pk.form = [...pk.form, 's2'];          // the chorus again at the end
  const m2 = L.learnModel(pk);
  assert.deepEqual(m2.sections.map((s) => [s.name, s.to - s.from]), [['Zwrotka', 10], ['Refren', 2]]);   // the second [Refren] has the same chords: learned once
  const c2 = L.chunks(m2);
  for (const c of c2) assert.ok(c.to - c.from >= 2 && c.to - c.from <= 4, `${c.id} ${c.to - c.from}`);
  assert.equal(c2.filter((c) => c.si === 0).reduce((s, c) => s + c.to - c.from, 0), 10);
  // a 3/4 pack and a 4/4 one with Dm:3 Am7:1: bars by the meter, cuts only where a chord starts
  for (const slug of ['test-walczyk', 'test-piatka']) {
    const mm = L.learnModel(load(slug));
    for (const c of L.chunks(mm)) {
      assert.ok(mm.chords.some((x) => Math.abs(x.start - c.from) < 1e-6), `${slug} ${c.id} starts on a chord`);
    }
  }
});

test('difficulty: unknown chords and changes per bar count', () => {
  const m = L.learnModel(packFromText(PETLA2));
  const [a, b] = L.chunks(m);
  const da = L.difficulty(a, m), db = L.difficulty(b, m);
  assert.deepEqual(da.fresh, ['Fmaj7', 'Em7', 'D#m7']);
  assert.ok(db.perBar > da.perBar);
  assert.ok(L.difficulty(a, m, new Set(['Fmaj7', 'Em7', 'D#m7'])).score < da.score);
  const st = L.bandStepsOf(m, parseKeyName('C major'), a.chords);
  assert.deepEqual(st.map((s) => s.bars), [1, 1, 1, 0.5, 0.5]);
  assert.equal(st[4].a, 1);     // D♯ is ♯2 in C
});

test('grade: clean, an eighth early is clean, late, wrong note, stop', () => {
  const m = L.learnModel(packFromText(PETLA2));
  const ch = L.chunks(m)[0];
  const tl = timeline(m, ch.chords);
  const clean = L.grade(play(m, tl), tl);
  assert.ok(clean.clean, clean.tip);
  assert.equal(clean.tip, 'Czysto.');
  // Miki plays the change an eighth early: still clean
  const early = L.grade(play(m, tl, { shift: { 3: -0.25, 4: -0.25 } }), tl);
  assert.ok(early.clean, early.tip);
  const late = L.grade(play(m, tl, { shift: { 4: 0.15 } }), tl);
  assert.ok(!late.clean);
  assert.equal(late.late, 1);
  assert.match(late.tip, /D#m7 później o 150 ms/);
  const wrong = L.grade(play(m, tl, { wrong: { 2: 65 } }), tl);   // F over Em7 (F♯ would be its ninth: fine)
  assert.ok(!wrong.clean);
  assert.match(wrong.tip, /^F nie pasuje do Em7/);
  const stop = L.grade(play(m, tl, { shift: { 4: 0.6 } }), tl);
  assert.equal(stop.stops, 1);
  assert.match(stop.tip, /Em7 → D#m7: tu stanąłeś/);
  assert.deepEqual(stop.trouble, [{ gci: 4, kind: 'stop' }]);
  const missing = L.grade(play(m, tl, { skip: new Set([2]) }), tl);
  assert.equal(missing.stops, 1);
  // latency is taken off: 80 ms late everywhere with 80 ms latency is clean
  const lat = L.grade(play(m, tl, { shift: { 0: 0.08, 1: 0.08, 2: 0.08, 3: 0.08, 4: 0.08 } }).map((n) => ({ ...n, t: n.t + 0.05 })), tl, { latency: 0.05 });
  assert.ok(lat.clean, lat.tip);
});

test('Prowadzę: what you hold, hesitations', () => {
  const pcs = new Set([4, 7, 11, 2, 6]);        // Em7 + 9
  assert.equal(L.waitJudge([64, 67, 71], pcs), 'ok');
  assert.equal(L.waitJudge([64], pcs), 'partial');
  assert.equal(L.waitJudge([64, 65], pcs), 'wrong');
  const ok = L.gradeWait([{ gci: 0, text: 'A', wrong: 0, wait: 0 }, { gci: 1, text: 'B', wrong: 0, wait: 1 }, { gci: 2, text: 'C', wrong: 0, wait: 1.2 }]);
  assert.ok(ok.clean);
  const hes = L.gradeWait([{ gci: 0, text: 'A', wrong: 0, wait: 0 }, { gci: 1, text: 'B', wrong: 0, wait: 1 }, { gci: 2, text: 'C', wrong: 0, wait: 1.1 }, { gci: 3, text: 'D', wrong: 0, wait: 4 }]);
  assert.ok(!hes.clean);
  assert.match(hes.tip, /Długo szukałeś D po C/);
});

test('ladder: climbs, two failures step down, rung 5 only cold, gold fades back', () => {
  let r = L.newChunkRec('sig');
  let s = L.ladderStep(r, { heard: true }, { day: DAY });
  assert.equal(s.rec.rung, 1);
  r = s.rec;
  for (let i = 0; i < 3; i++) r = L.ladderStep(r, { clean: true }, { day: DAY }).rec;
  assert.equal(r.rung, 2);
  r = L.ladderStep(r, { clean: false }, { day: DAY }).rec;
  assert.equal(r.rung, 2);             // one failure does not step down
  s = L.ladderStep(r, { clean: false }, { day: DAY });
  assert.equal(s.rec.rung, 1);
  assert.equal(s.change, 'down');
  r = { ...L.newChunkRec(), rung: 4 };
  r = L.ladderStep(r, { clean: true, tempo: 110 }, { day: DAY }).rec;
  s = L.ladderStep(r, { clean: true, tempo: 112 }, { day: DAY });
  assert.equal(s.rec.rung, 5);
  assert.equal(s.rec.tempoMax, 112);
  r = s.rec;
  // the same evening is not cold: nothing moves
  assert.equal(L.isCold(r, DAY), false);
  assert.equal(L.ladderStep(r, { clean: true }, { day: DAY, cold: false }).change, null);
  const tomorrow = L.addDays(DAY, 1);
  assert.equal(L.isCold(r, tomorrow), true);
  s = L.ladderStep(r, { clean: true }, { day: tomorrow, cold: true });
  assert.equal(s.change, 'gold');
  r = s.rec;
  assert.equal(L.goldDue(r, tomorrow), false);
  assert.equal(L.goldDue(r, L.addDays(tomorrow, 1)), true);
  s = L.ladderStep(r, { clean: true }, { day: L.addDays(tomorrow, 1), cold: true });
  assert.equal(s.change, 'kept');
  assert.equal(L.goldDue(s.rec, L.addDays(tomorrow, 2)), false);     // next after 2 days
  assert.equal(L.goldDue(s.rec, L.addDays(tomorrow, 3)), true);
  s = L.ladderStep(s.rec, { clean: false }, { day: L.addDays(tomorrow, 3), cold: true });
  assert.equal(s.change, 'faded');
  assert.equal(s.rec.rung, 4);
  // other chords in the pack: back to rung 3 at most
  assert.equal(L.reconcile({ ...L.newChunkRec('a'), rung: 5, gold: true }, { sig: 'b' }).rung, 3);
});

test('drzazgi: appear after 2 of 4, go out after the drill, stubborn on the second day', () => {
  const m = L.learnModel(packFromText(PETLA2));
  const res = (bad) => ({ entries: [{ gci: 3 }, { gci: 4 }], trouble: bad ? [{ gci: 4, kind: 'stop' }] : [] });
  let tr = {};
  tr = L.noteTrans(tr, res(true), DAY);
  assert.deepEqual(L.splinters(tr, m), []);
  tr = L.noteTrans(tr, res(false), DAY);
  tr = L.noteTrans(tr, res(true), DAY);
  const sp = L.splinters(tr, m);
  assert.equal(sp.length, 1);
  assert.deepEqual([sp[0].from, sp[0].to, sp[0].stubborn], ['Em7', 'D#m7', false]);
  assert.equal(L.mapState({ trans: tr }, m, L.chunks(m)).marks[0].bar, 3);
  tr = L.fixSplinter(tr, 4);
  assert.deepEqual(L.splinters(tr, m), []);
  tr = L.noteTrans(L.noteTrans(tr, res(true), L.addDays(DAY, 1)), res(true), L.addDays(DAY, 1));
  assert.equal(L.splinters(tr, m)[0].stubborn, true);
});

test('session: new song, halfway, all gold, after 10 days; the map and the line', () => {
  const m = L.learnModel(packFromText(PETLA2));
  const cks = L.chunks(m);
  const rng = () => 0.3;
  const fresh = L.planSession({}, m, cks, { day: DAY, rng });
  assert.deepEqual(fresh.map((s) => s.kind), ['listen', 'learn', 'learn', 'final']);
  assert.match(L.todayLine(fresh, m, cks), /^Dziś: posłuchaj całości z zespołem, Całość, takty 1–4 i Całość, takty 5–8\.$/);
  const half = { chunks: { [cks[0].id]: { ...L.newChunkRec(cks[0].sig), rung: 5, lastDay: DAY, lastClean: DAY }, [cks[1].id]: { ...L.newChunkRec(cks[1].sig), rung: 3, lastDay: DAY, lastClean: DAY } },
    trans: { 4: { h: 'xox', days: [DAY], fixed: 0 } } };
  const next = L.planSession(half, m, cks, { day: L.addDays(DAY, 1), rng });
  assert.deepEqual(next.map((s) => s.kind), ['cold', 'learn', 'splinter', 'final']);
  assert.match(L.todayLine(next, m, cks), /na zimno jeden odcinek.*drzazga Em7 → D#m7/);
  assert.deepEqual(L.planSession(half, m, cks, { day: L.addDays(DAY, 1), minutes: 5 }).map((s) => s.kind), ['cold', 'splinter', 'final']);
  const ms = L.mapState(half, m, cks);
  assert.deepEqual([...new Set(ms.bars.map((b) => b.state))], ['lit', 'warm']);
  const gold = { chunks: Object.fromEntries(cks.map((c) => [c.id, { ...L.newChunkRec(c.sig), rung: 5, gold: true, goldAt: DAY, lastDay: DAY, lastClean: DAY }])), records: { tempo: 104 } };
  assert.deepEqual(L.planSession(gold, m, cks, { day: DAY, rng }).map((s) => s.kind), ['mix', 'final']);   // golden ones come back mixed
  assert.equal(L.progressLine(gold, cks, 120), '2 z 2 odcinków złotych · tempo 104 z 120');
  // ten days away: both come back cold, nothing is lost
  const away = L.planSession(gold, m, cks, { day: L.addDays(DAY, 10) });
  assert.deepEqual(away.map((s) => s.kind), ['cold', 'cold', 'final']);
  // mixing: odcinki at rung 3+ from different sections, in a shuffled order
  const two = { chunks: Object.fromEntries(cks.map((c) => [c.id, { ...L.newChunkRec(c.sig), rung: 3 }])) };
  const mix = L.planSession(two, m, cks, { day: DAY, minutes: 30, rng });
  assert.equal(mix.filter((s) => s.kind === 'learn').length, 2);
});

test('longest run without a stop, in bars', () => {
  const m = L.learnModel(packFromText(PETLA2));
  const entries = m.chords.map((c) => ({ gci: c.gci, kind: c.gci === 7 ? "stop" : "ok" }));
  // chord 7 (Dm7b5) starts at bar 5.5: before it 5.5 bars, after it 6..8 = 2 bars
  assert.equal(L.longestRun(entries, m), 6);
  assert.equal(L.longestRun(m.chords.map((c) => ({ gci: c.gci, kind: 'ok' })), m), 8);
});

test('context bars: your notes there do not count, an early change into the next part is not wrong', () => {
  const m = L.learnModel(packFromText(PETLA2));
  const ch = L.chunks(m)[0];
  const span = L.attemptSpan(m, ch, 4);
  assert.deepEqual(span.gcis, [0, 1, 2, 3, 4, 5]);      // the odcinek and the bar after it (Dm7)
  const tl = timeline(m, span.gcis).map((c) => ({ ...c, graded: span.graded.has(c.gci) }));
  // clean in the odcinek, Dm7 an eighth early (inside D#m7's time), and noodling in the context bar
  const notes = play(m, tl, { shift: { 5: -0.25 } });
  notes.push({ t: tl[5].start + 0.7, note: 61 });
  const r = L.grade(notes, tl);
  assert.ok(r.clean, r.tip);
  assert.equal(r.entries.length, 5);
  // the second odcinek starts with the bar before it as context
  assert.equal(L.attemptSpan(m, L.chunks(m)[1], 4).gcis[0], 3);
});

test('2.15 5/4: a vamp under the solo is learned once, a figure is its own odcinek and comes first, grading in five', () => {
  const pack = { v: 1, slug: 'test-piec', artist: 'x', title: 'x', state: 'szkic', key: 'D minor', tempo: 172, meter: '5/4', style: 'jazz54',
    sections: [
      { id: 'vamp', name: 'Vamp', chart: '| Dm:3 Am7:2 | Dm:3 Am7:2 | Dm:3 Am7:2 | Dm:3 Am7:2 |' },
      { id: 'A', name: 'A', chart: '| Dm:3 Am7:2 | Dm:3 Am7:2 | Dm:3 Am7:2 | Dm:3 Am7:2 |' },
      { id: 'B', name: 'Most', chart: '| Bbmaj7:3 Gm7:2 | Em7b5:3 A7:2 | Dm | Dm |' },
      { id: 'solo', name: 'Solo', chart: '|  Dm:3 Am7:2 | Dm:3 Am7:2 | Dm:3 Am7:2 | Dm:3 Am7:2 |' },
    ],
    form: ['vamp', 'A', 'B', 'solo', 'A'],
    figures: [{ id: 'vamp', name: 'Vamp fortepianu', section: 'vamp', startBar: 1, bars: 2 }] };
  const m = L.learnModel(pack);
  assert.deepEqual(m.sections.map((s) => s.id), ['vamp', 'B']);
  assert.equal(m.meter, 5);
  assert.ok(Math.abs(m.chords[1].start - 0.6) < 1e-9);
  const cks = L.chunks(m);
  assert.deepEqual(cks.map((c) => [c.id, c.from, c.to]), [['fig:vamp', 0, 2], ['vamp:3-4', 2, 4], ['B:1-4', 4, 8]]);
  assert.equal(L.chunkName(cks[0], m), 'Vamp fortepianu');
  const steps = L.planSession({ chunks: { 'B:1-4': { ...L.newChunkRec(), rung: 1 } } }, m, cks, { day: DAY });
  assert.equal(steps.find((s) => s.kind === 'learn').chunk, 'fig:vamp');
  // a clean pass of the vamp at 172 in five: Am7 enters on beat 4
  const tl = timeline(m, cks[0].chords, { beatSec: 60 / 172, beats: 5 });
  assert.ok(Math.abs(tl[1].start - tl[0].start - 3 * 60 / 172) < 1e-9);
  const ok = L.grade(play(m, tl), tl, { beatSec: 60 / 172 });
  assert.ok(ok.clean, ok.tip);
  const late = L.grade(play(m, tl, { shift: { 1: 0.2 } }), tl, { beatSec: 60 / 172 });
  assert.equal(late.stops, 1);
  assert.match(late.tip, /Dm → Am7/);
});

test('2.16 melody from the pack MIDI, two hands from the Aranżer, notes graded', async () => {
  const { parseMidi } = await import('../web/js/arranger.js');
  const { validate } = await import('../web/js/songpack.js');
  const dir = new URL('./fixtures/piosenki-nauka/test-melodia/', import.meta.url);
  const pack = JSON.parse(readFileSync(new URL('piosenka.json', dir), 'utf8'));
  assert.deepEqual(validate(pack).errors, []);
  assert.match(validate({ ...pack, melody: { track: 0, sections: { X: 1 } } }).errors.join(' '), /nie ma sekcji „X”/);
  const midi = parseMidi(readFileSync(new URL('melodia.mid', dir)));
  const m = L.learnModel(pack);
  const mel = L.melodyFromMidi(m, midi, pack.melody);
  // A from file bar 2 lands on model bar 0, B from file bar 6 on model bar 4; the pickup in file bar 1 is not in it
  assert.equal(mel[0][0], 72);
  assert.ok(Math.abs(mel[0][1]) < 1e-6);
  assert.equal(mel.filter((n) => n[1] >= 16).length, 6);
  assert.ok(!mel.some((n) => n[0] === 67 && n[1] < 0));
  const h = L.handsOf(m, mel, { bpm: 100 });
  assert.deepEqual(h.bad, []);
  assert.ok(h.notes.some((n) => n.hand === 'L') && h.notes.filter((n) => n.hand === 'R').length === mel.length);
  const right = L.notesIn(m, h.notes, 0, 4, 'prawa');
  assert.ok(right.every((n) => n.hand === 'R') && right.length === 11);
  const groups = L.noteGroups(m, L.notesIn(m, h.notes, 0, 1, 'obie'));
  assert.ok(groups[0].ps.length >= 2, 'bass and melody together on 1');
  assert.equal(L.groupJudge([groups[0].ps[0] + 12, ...groups[0].ps.slice(1)], groups[0].ps), 'ok', 'an octave higher counts');
  assert.equal(L.groupJudge([61], groups[0].ps), 'wrong');
  // grading: written notes at their times (100 BPM, beat 0.6 s)
  const beat = 0.6, T0 = 50;
  const exp = L.notesIn(m, h.notes, 0, 4, 'obie').map((n) => ({ p: n.p, t: T0 + n.b * beat, hand: n.hand, gci: L.chordAtBeat(m, n.b), bar: Math.floor(n.b / 4) }));
  const perfect = exp.map((e) => ({ t: e.t, note: e.p }));
  assert.ok(L.gradeNotes(perfect, exp, { beatSec: beat }).clean);
  const missing = perfect.filter((x, k) => k !== 3);
  const r1 = L.gradeNotes(missing, exp, { beatSec: beat });
  assert.equal(r1.missed, 1);
  assert.match(r1.tip, /^Brakuje .* w takcie 1\./);
  const late = perfect.map((x, k) => (k === 5 ? { ...x, t: x.t + 0.2 } : x));
  assert.match(L.gradeNotes(late, exp, { beatSec: beat }).tip, /później o 200 ms/);
  const wrong = perfect.map((x, k) => (k === 0 ? { ...x, note: x.note + 1 } : x));
  const r3 = L.gradeNotes(wrong, exp, { beatSec: beat });
  assert.ok(!r3.clean && r3.wrong === 1 && r3.missed === 1);
  assert.ok(r3.trouble.length >= 1 && r3.entries.length >= 3);
});

test('2.16 Koncert and the style surprise: the whole form, open only in tempo', () => {
  const pack = JSON.parse(readFileSync(new URL('./fixtures/piosenki-nauka/test-melodia/piosenka.json', import.meta.url), 'utf8'));
  const m = L.learnModel(pack);
  const fc = L.formChords(pack, m);
  // form A A B A: 4 + 4 + 4 + 4 chords
  assert.equal(fc.length, 16);
  assert.deepEqual(fc.slice(0, 5).map((x) => x.gci), [0, 1, 2, 3, 0]);
  const cks = L.chunks(m);
  const song = { chunks: { [cks[0].id]: { ...L.newChunkRec(), rung: 4 } } };
  assert.equal(L.koncertOpen(song, cks), false);
  song.chunks[cks[1].id] = { ...L.newChunkRec(), rung: 5, gold: true };
  assert.equal(L.koncertOpen(song, cks), true);
  assert.equal(L.allGold(song, cks), false);
  const s = L.surpriseStyle('pop', () => 0.5);
  assert.ok(s && s !== 'pop');
  assert.equal(L.surpriseStyle('jazz54'), null);   // nothing else in five
});

test('2.16 melody.shift moves the file\'s melody into the pack\'s key', async () => {
  const { parseMidi } = await import('../web/js/arranger.js');
  const { validate } = await import('../web/js/songpack.js');
  const dir = new URL('./fixtures/piosenki-nauka/test-melodia/', import.meta.url);
  const pack = JSON.parse(readFileSync(new URL('piosenka.json', dir), 'utf8'));
  const midi = parseMidi(readFileSync(new URL('melodia.mid', dir)));
  const m = L.learnModel(pack);
  const a = L.melodyFromMidi(m, midi, pack.melody), b = L.melodyFromMidi(m, midi, { ...pack.melody, shift: -2 });
  assert.deepEqual(b.map((n) => n[0]), a.map((n) => n[0] - 2));
  assert.match(validate({ ...pack, melody: { ...pack.melody, shift: 1.5 } }).errors.join(' '), /shift/);
});
