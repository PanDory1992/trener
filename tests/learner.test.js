import test from 'node:test';
import assert from 'node:assert/strict';
import { COMPS, COMP, DOMAINS } from '../web/js/competencies.js';
import { emptyModel, addEvidence, level, mastered, frontier, suggestions, canPlay, claimLevel, claimEvidence, claimLink, importHistory, readPhrase, addFreePlay, dropFreePlay, dueList, progTags, grooveTags } from '../web/js/learner.js';
import { RHYTHMS, applyRhythm, RHYTHM_TAGS } from '../web/js/patterns.js';
import { styleMotif, PHRASES } from '../web/js/phrases.js';
import { GROOVE } from '../web/js/grooves.js';
import { jakoscPlan, tonikaPlan, feelPlan, choiceGrade } from '../web/js/prgames.js';
import { RECIPES, runRecipe } from '../web/js/recipes.js';
import { ALL_KEYS } from '../web/js/theory.js';

test('the graph: 51 competencies in 10 domains, prerequisites exist, words without ids', () => {
  assert.equal(COMPS.length, 51);
  assert.equal(Object.keys(DOMAINS).length, 10);
  for (const c of COMPS) {
    for (const p of c.pre) assert.ok(COMP[p], `${c.id} → ${p}`);
    assert.ok(!/\b[OTRHKAISCM]\d\b/.test(c.can + c.way), c.id);
    assert.ok(Array.isArray(c.go) && typeof c.go[0] === 'string', c.id);
  }
  for (const t of [...Object.values(RHYTHM_TAGS).flat()]) assert.ok(COMP[t], t);
});

test('levels: help, on your own, in music, in other keys; mastered after a cold week', () => {
  const m = emptyModel();
  addEvidence(m, { comps: ['K1'], ok: false, day: '2026-12-01' });
  assert.equal(level(m, 'K1'), 1);
  addEvidence(m, { comps: ['K1'], ok: true, help: true, day: '2026-12-01' });
  assert.equal(level(m, 'K1'), 2);
  addEvidence(m, { comps: ['K1'], ok: true, day: '2026-12-01', key: 'C' });
  addEvidence(m, { comps: ['K1'], ok: true, day: '2026-12-02', key: 'C' });
  assert.equal(level(m, 'K1'), 3);
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'jam', day: '2026-12-02', key: 'G' });
  assert.equal(level(m, 'K1'), 5);
  assert.ok(!mastered(m, 'K1'));
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'song', day: '2026-12-10', key: 'F' });
  assert.ok(mastered(m, 'K1'));
  assert.ok(canPlay(m).have.some((x) => x.id === 'K1' && x.mastered));
});

test('suggestions: at most three, as music, from the edge; a cold check after a week', () => {
  const m = emptyModel();
  addEvidence(m, { comps: ['R1', 'O1', 'H1'], ok: true, day: '2026-11-20' });
  addEvidence(m, { comps: ['R1', 'O1', 'H1'], ok: true, day: '2026-11-20' });
  addEvidence(m, { comps: ['K1'], ok: true, help: true, day: '2026-12-03' });
  const s = suggestions(m, { today: '2026-12-04' });
  assert.ok(s.length <= 3 && s.length >= 2);
  assert.equal(s[0].kind, 'deeper');
  assert.ok(s.some((x) => x.kind === 'cold'));
  for (const x of s) assert.ok(!/\b[OTRHKAISCM]\d\b/.test(x.text) && x.go[0]);
  assert.ok(frontier(m).every((c) => level(m, c.id) < 3));
});

test('history import, free play with preview and forgetting, one due list', () => {
  const m = emptyModel();
  importHistory(m, { modes: { akordy: { level: 6.7, hist: [{ d: '2026-12-01', ok: true }, { d: '2026-12-02', ok: true }] }, dynamika: { level: 1.1, hist: [{ d: '2026-12-01', ok: true }, { d: '2026-12-02', ok: true }] } }, mastery: { 'major0|prog|hymn': { stage: 3, last: '2026-12-02' } } }, '2026-12-04');
  assert.ok(level(m, 'K1') >= 3 && level(m, 'H4') >= 3 && m.imported);
  assert.equal(level(m, 'T4'), 2);   // 1.28: a low exercise level is progress with help, not yours yet
  const notes = [];
  for (let i = 0; i < 16; i++) { notes.push([48, i * 0.5, 0.4, 60 + (i % 4) * 12]); if (i % 4 === 0) notes.push([64, i * 0.5, 0.4, 70], [67, i * 0.5 + 0.01, 0.4, 70], [72, i * 0.5 + 0.02, 0.4, 70]); }
  const r = readPhrase({ start: 100, dur: 8, notes });
  assert.ok(r && r.comps.find((c) => c.id === 'R1').ok && r.comps.some((c) => c.id === 'K1'), JSON.stringify(r));
  assert.equal(addFreePlay(m, '2026-12-04', [{ start: 100, dur: 8, notes }]), 1);
  assert.equal(addFreePlay(m, '2026-12-04', [{ start: 100, dur: 8, notes }]), 0);   // each phrase once
  assert.ok(m.free.length === 1 && m.ev.R1.ctx.free);
  dropFreePlay(m);
  assert.ok(!m.free.length && !m.ev.R1.ctx.free);
  const d = dueList({ reviews: [{ title: 'x', go: ['kolo', null] }], cells: 2, cards: 0, debts: [{ mode: 'echo', title: 'Echo' }] });
  assert.deepEqual(d.map((x) => x.kind), ['review', 'cells', 'debt']);
});

test('automatic tags: progressions and styles', () => {
  assert.ok(progTags({ fam: 'blues', steps: [] }).includes('H6'));
  assert.ok(grooveTags(GROOVE.swing).includes('R3'));
  assert.ok(grooveTags(GROOVE.lesnoto).includes('R6'));
  assert.ok(grooveTags(GROOVE.funk).includes('R4'));
});

test('rhythms: la pompe puts the bass on 1 and 3 and the chord on 2 and 4; beats add up', () => {
  const plan = [{ chord: { name: 'Am6' }, bars: 2, lh: [45], rh: [60, 64, 66] }];
  const h = applyRhythm(plan, 'pompe');
  assert.equal(h.length, 8);
  assert.deepEqual(h.slice(0, 4).map((x) => x.part), ['bas', 'akord', 'bas', 'akord']);
  assert.deepEqual(h[2].lh, [52]);                                  // the fifth on 3
  assert.equal(h.reduce((a, x) => a + x.beats, 0), 8);
  for (const r of RHYTHMS) assert.equal(applyRhythm(plan, r.id).reduce((a, x) => a + x.beats, 0), 8, r.id);
  assert.equal(applyRhythm([{ chord: {}, bars: 1, lh: [], rh: [60, 64, 67] }], 'blok').length, 1);
});

test('style phrases, ear games, intro and ending recipes', () => {
  for (const st of Object.keys(PHRASES)) {
    const m = styleMotif(st, { melodia: 6, rytm: 6 }, 3);
    assert.ok(m.notes.length >= 3 && m.notes.every((n) => n.p >= 44 && n.p <= 90), st);
  }
  for (const f of [jakoscPlan, tonikaPlan, feelPlan]) for (const L of [1, 6, 10]) {
    const p = f(L, Math.random);
    assert.ok(p.events.length && p.options.some((o) => o.id === p.answer));
    assert.ok(choiceGrade(p, p.answer).right && !choiceGrade(p, '??').right);
  }
  const C = ALL_KEYS.find((k) => k.mode === 'major' && k.tonicPc === 0);
  for (const id of ['wstep', 'jazzWstep', 'vampKoniec']) assert.ok(runRecipe(RECIPES.find((r) => r.id === id), C).length >= 3, id);
});

test('1.27: free play skips the minutes spent in exercises; 1.26 models start clean once', async () => {
  const { markBusy, isBusy, migrate } = await import('../web/js/learner.js');
  const m = emptyModel();
  const notes = [];
  for (let i = 0; i < 16; i++) notes.push([48 + (i % 5), i * 0.5, 0.4, 70]);
  markBusy(m, '2026-12-04', 1000); markBusy(m, '2026-12-04', 1010); markBusy(m, '2026-12-04', 1040);
  assert.deepEqual(m.busy['2026-12-04'], [[1000, 1010], [1040, 1040]]);
  assert.ok(isBusy(m, '2026-12-04', 1005, 1013) && !isBusy(m, '2026-12-04', 1020, 1030));
  assert.equal(addFreePlay(m, '2026-12-04', [{ start: 1002, dur: 8, notes }]), 0);     // inside an exercise
  assert.equal(addFreePlay(m, '2026-12-04', [{ start: 1100, dur: 8, notes }]), 1);     // free
  const old = { v: 1, ev: { R1: { n: 3, ok: 3, solo: 3, ctx: { free: 3 }, keys: {}, axes: {} } }, free: [{}], freeDone: {}, imported: true };
  migrate(old, '2026-12-04', 5000);
  assert.ok(old.v === 3 && !old.free.length && !Object.keys(old.ev).length && !old.imported && old.freeDone['2026-12-04'] === 5000);
});

test('1.28: every competency can get evidence or is never suggested; the pedal counts', async () => {
  const L = await import('../web/js/learner.js');
  const fs = await import('node:fs');
  const dir = new URL('../web/js/', import.meta.url);
  const src = fs.readdirSync(dir).concat(fs.readdirSync(new URL('modes/', dir)).map((f) => 'modes/' + f))
    .filter((f) => f.endsWith('.js') && f !== 'competencies.js').map((f) => fs.readFileSync(new URL(f, dir), 'utf8')).join('\n')
    .replace(/export const NO_SOURCE.*\n/, '');
  for (const c of COMPS) {
    const fed = new RegExp(`['"]${c.id}['"]`).test(src);
    assert.ok(fed || L.NO_SOURCE.has(c.id), `no evidence for ${c.id}`);
  }
  const m = emptyModel();
  for (const id of COMPS.map((c) => c.id)) assert.ok(!frontier(m).some((c) => L.NO_SOURCE.has(c.id)), id);
  addEvidence(m, { comps: ['T5'], ok: true, ctx: 'free' });
  assert.ok(level(m, 'T5') >= 1);
});

test('1.29: at most 5 reviews a day, the oldest first; the played ones count', async () => {
  const { capDaily, DAILY_REVIEWS } = await import('../web/js/suggest.js');
  const list = Array.from({ length: 24 }, (_, i) => ({ id: i }));
  assert.equal(DAILY_REVIEWS, 5);
  assert.deepEqual(capDaily(list).map((x) => x.id), [0, 1, 2, 3, 4]);
  assert.equal(capDaily(list, 3).length, 2);
  assert.equal(capDaily(list, 9).length, 0);
  assert.equal(capDaily(list.slice(0, 2)).length, 2);
});

test('2.0: honest claims: one busy day is "seen", three days "repeats", stable needs keys, music and a week away', () => {
  const m = emptyModel();
  for (let i = 0; i < 6; i++) addEvidence(m, { comps: ['S1'], ok: true, ctx: 'lab', day: '2026-12-05' });   // six tries, one day
  assert.equal(claimLevel(m, 'S1'), 'widziane');
  assert.equal(claimLevel(m, 'K3'), null);                                                                    // nothing: "nie wiem"
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'drill', key: 'C', day: '2026-12-01' });
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'drill', key: 'C', day: '2026-12-02' });
  addEvidence(m, { comps: ['K1'], ok: true, help: true, ctx: 'guide', key: 'G', day: '2026-12-03' });   // with lights: does not count
  assert.equal(claimLevel(m, 'K1'), 'widziane');
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'drill', key: 'G', day: '2026-12-04' });
  assert.equal(claimLevel(m, 'K1'), 'powtarza');                                                              // 3 days, but only drills
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'free', key: 'F', day: '2026-12-12' });
  assert.equal(claimLevel(m, 'K1'), 'stabilne');                                                              // music, 3 keys, after a week
  assert.match(claimEvidence(m, 'K1'), /4 dni · 3 tonacje · ćwiczenie, swobodna gra · po tygodniu przerwy · ostatnio 12\.12/);
  const cp = canPlay(m);
  assert.deepEqual([cp.stable.map((x) => x.id), cp.seen.map((x) => x.id)], [['K1'], ['S1']]);
});

test('F2: every claim links to its evidence: free play opens Zeszyt on that day, else the place it worked', () => {
  const m = emptyModel();
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'drill', key: 'C', day: '2026-12-01' });
  assert.deepEqual(claimLink(m, 'K1').slice(0, 1), ['akordy']);
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'free', key: 'G', day: '2026-12-06' });
  addEvidence(m, { comps: ['K1'], ok: true, ctx: 'drill', key: 'G', day: '2026-12-07' });
  assert.deepEqual(claimLink(m, 'K1'), ['nuty', { tab: 'zeszyt', day: '2026-12-06' }, 'Zobacz nuty z 06.12']);
  assert.equal(claimLink(m, 'K3'), null);
  assert.ok(canPlay(m).seen.concat(canPlay(m).repeat).every((x) => x.link));
});
