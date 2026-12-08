// 1.26 (W-12, W-13, W-16, W-17, W-29): the learner model. Evidence comes from what you play anywhere in Trener and
// lands on competencies (competencies.js) without you seeing any of it. From the evidence: a level per competency,
// suggestions at the edge of what you can (at most three, said as music), a cold check, one review list for the
// whole Trener, and evidence from free playing (the router's log). Pure, no DOM; learner.test.js.
//
// model (data.modes.learner): { v, ev: { id: { n, ok, solo, ctx: {}, keys: {}, first, lastOk, last, cold, axes: {} } },
//   free: [{ day, at, text, comps }], freeDone: { day: lastPhraseStart }, imported }

import { COMPS, COMP } from './competencies.js';

export const LEVEL_WORDS = ['', 'zaczynasz', 'z pomocą', 'sam', 'z zespołem', 'w różnych tonacjach'];
const PLAY_CTX = new Set(['band', 'jam', 'song', 'free']);

export function emptyModel() { return { v: 3, ev: {}, free: [], freeDone: {}, busy: {}, imported: false }; }

/**
 * 1.27: times when you played inside an exercise, with the band or with "Graj ze mną" (busy[day] = [[t0, t1], ...],
 * seconds since 1970, gaps up to 15 s merged). Free-play analysis skips them, so the same notes do not count twice.
 */
export function markBusy(model, day, t) {
  const b = model.busy || (model.busy = {});
  for (const d of Object.keys(b)) if (d < day && Object.keys(b).length > 2) delete b[d];
  const w = b[day] || (b[day] = []);
  const last = w[w.length - 1];
  if (last && t - last[1] <= 15) last[1] = Math.max(last[1], t);
  else w.push([t, t]);
  if (w.length > 400) w.splice(0, w.length - 400);
}
export const isBusy = (model, day, t0, t1, pad = 3) => ((model.busy || {})[day] || []).some(([a, b]) => t0 <= b + pad && t1 >= a - pad);

/** Models from 1.26 counted exercises as free play: forget that once and start clean from now. */
export function migrate(model, day, nowSec) {
  if ((model.v || 1) < 2) {
    dropFreePlay(model);
    model.freeDone = { ...(model.freeDone || {}), [day]: nowSec };
    model.busy = model.busy || {};
    model.v = 2;
  }
  if (model.v < 3) {   // 1.28: the import from old records was too generous: start the model again (it is one day old)
    model.ev = {}; model.free = []; model.imported = false; model.v = 3;
  }
  return model;
}

const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00`) - new Date(`${a}T12:00`)) / 86400000);

/**
 * One piece of evidence for some competencies. ok: it worked; help: lights, Prowadzę, a hint; ctx: drill | guide |
 * band | jam | song | free | lab; axis: W (knowing) | U (ear) | R (hands) | M (music); key: the key it was in.
 */
export function addEvidence(model, { comps = [], ok = false, help = false, ctx = 'drill', axis = 'R', key = '', day }) {
  for (const id of new Set(comps)) {
    if (!COMP[id]) continue;
    const e = model.ev[id] || (model.ev[id] = { n: 0, ok: 0, solo: 0, ctx: {}, keys: {}, first: day, lastOk: null, last: day, cold: false, axes: {} });
    // a cold check: the first success on a day at least a week after the last one, with nothing in between
    if (ok && !help && e.lastOk && daysBetween(e.lastOk, day) >= 7) e.cold = true;
    e.n++; e.last = day;
    const ax = e.axes[axis] || (e.axes[axis] = [0, 0]);
    ax[0]++;
    if (ok) {
      e.ok++; ax[1]++; e.lastOk = day;
      if (!help) {
        e.solo++;
        e.okDays = e.okDays || {};                        // 2.0: on how many different days it worked alone
        if (day) e.okDays[day] = 1;
        e.ctx[ctx] = (e.ctx[ctx] || 0) + 1;
        e.ctxDay = e.ctxDay || {};                        // F2: the last day it worked in each place (for the link)
        if (day) e.ctxDay[ctx] = day;
        if (key) e.keys[key] = (e.keys[key] || 0) + 1;
      }
    }
  }
  return model;
}

/** 0 nothing · 1 started · 2 with help · 3 on your own · 4 with the band / in a piece · 5 in other keys too. */
export function level(model, id) {
  const e = model.ev[id];
  if (!e || !e.n) return 0;
  if (!e.ok) return 1;
  if (e.solo < 2) return 2;
  const inPlay = Object.keys(e.ctx).some((c) => PLAY_CTX.has(c));
  if (!inPlay) return 3;
  const spread = Object.keys(e.keys).length >= 2 || Object.keys(e.ctx).length >= 3;
  return spread ? 5 : 4;
}

/** Yours for good: on your own, in music, in more than one place, and still there after a week. */
export const mastered = (model, id) => level(model, id) >= 5 && !!(model.ev[id] && model.ev[id].cold);

/** 1.28: no exercise or detector shows these yet (posture through MIDI, a whole piece by ear): never suggested. */
export const NO_SOURCE = new Set(['T1', 'S6']);

/** Competencies whose groundwork is in place and that are not yours yet (soft prerequisites). */
export function frontier(model) {
  return COMPS.filter((c) => !NO_SOURCE.has(c.id) && level(model, c.id) < 3 && c.pre.every((p) => level(model, p) >= 2))
    .map((c) => ({ c, score: (level(model, c.id) > 0 ? 2 : 0) + (c.star ? 1 : 0) + (model.ev[c.id] ? 0.5 : 0) }))
    .sort((a, b) => b.score - a.score || a.c.id.localeCompare(b.c.id))
    .map((x) => x.c);
}

/**
 * At most three suggestions, as music: go deeper (something you are on), widen (something new whose ground you
 * have), and one cold check (something yours not played for a week). Each { kind, text, go: [view, preset] }.
 */
export function suggestions(model, { today, n = 3 } = {}) {
  const out = [];
  const on = COMPS.filter((c) => { const l = level(model, c.id); return l >= 1 && l <= 2; })
    .sort((a, b) => (model.ev[b.id].last || '').localeCompare(model.ev[a.id].last || ''));
  if (on[0]) out.push({ kind: 'deeper', text: `Wróć do: ${on[0].way.toLowerCase()}`, go: on[0].go, id: on[0].id });
  const fresh = frontier(model).find((c) => level(model, c.id) === 0 && !out.some((x) => x.id === c.id));
  if (fresh) out.push({ kind: 'wider', text: `Spróbuj: ${fresh.way.toLowerCase()}`, go: fresh.go, id: fresh.id });
  const cold = coldCheck(model, today);
  if (cold) out.push({ kind: 'cold', text: `Na zimno, bez rozgrzewki: ${cold.way.toLowerCase()}`, go: cold.go, id: cold.id });
  if (out.length < n) for (const c of on.slice(1)) { if (out.length >= n) break; out.push({ kind: 'deeper', text: `Dalej: ${c.way.toLowerCase()}`, go: c.go, id: c.id }); }
  return out.slice(0, n);
}

/** One competency that is yours (level ≥ 3) and was last played well at least 7 days ago. */
export function coldCheck(model, today) {
  if (!today) return null;
  const c = COMPS.filter((x) => level(model, x.id) >= 3 && model.ev[x.id].lastOk && daysBetween(model.ev[x.id].lastOk, today) >= 7)
    .sort((a, b) => model.ev[a.id].lastOk.localeCompare(model.ev[b.id].lastOk))[0];
  return c || null;
}

/**
 * 2.0: how sure Trener may be about you, in three steps and never more than the evidence carries.
 * 'widziane' = worked at least once; 'powtarza' = worked on your own on 3 different days;
 * 'stabilne' = that, plus in 2 keys, plus a cold start (after a week away), plus in music (free play, a song,
 * the band), not only in an exercise. Below 'widziane': null = Trener does not know.
 */
export const CLAIM_WORDS = { widziane: 'widziane', powtarza: 'powtarza się', stabilne: 'stabilne' };
export function okDays(e) {
  if (!e || !e.solo) return 0;
  if (e.okDays) return Object.keys(e.okDays).length;
  return e.first && e.lastOk && e.first !== e.lastOk ? 2 : 1;   // older evidence: at most first + last day
}
export function claimLevel(model, id) {
  const e = model.ev[id];
  if (!e || !e.ok) return null;
  if (okDays(e) < 3) return 'widziane';
  const inMusic = Object.keys(e.ctx).some((c) => PLAY_CTX.has(c));
  if (Object.keys(e.keys).length >= 2 && e.cold && inMusic) return 'stabilne';
  return 'powtarza';
}
/** What the claim stands on, in words: days, keys, where, when last. */
const CTX_WORDS = { drill: 'ćwiczenie', guide: 'Graj ze mną', jam: 'Jam', band: 'z zespołem', song: 'piosenka', free: 'swobodna gra', lab: 'Teoria' };
export function claimEvidence(model, id) {
  const e = model.ev[id];
  if (!e) return '';
  const where = Object.keys(e.ctx).map((c) => CTX_WORDS[c] || c);
  const keys = Object.keys(e.keys).length;
  const last = e.lastOk ? e.lastOk.slice(8, 10) + '.' + e.lastOk.slice(5, 7) : null;
  const d = okDays(e);
  return [d ? `${d} ${d === 1 ? 'dzień' : 'dni'}` : null, keys ? `${keys} ${keys === 1 ? 'tonacja' : keys < 5 ? 'tonacje' : 'tonacji'}` : null,
    where.length ? where.join(', ') : 'tylko z pomocą', e.cold ? 'po tygodniu przerwy' : null, last ? `ostatnio ${last}` : null].filter(Boolean).join(' · ');
}

/**
 * F2: where to see the evidence: [view, preset, label] or null. Free play opens Zeszyt on the day it showed (the
 * notes you played are there); a song, the Jam or an exercise opens the place where it worked.
 */
export function claimLink(model, id) {
  const e = model.ev[id];
  if (!e || !e.ok) return null;
  const day = (c) => (e.ctxDay && e.ctxDay[c]) || e.lastOk;
  const dm = (d) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : '');
  if (e.ctx.free) return ['nuty', { tab: 'zeszyt', day: day('free') }, `Zobacz nuty z ${dm(day('free'))}`];
  if (e.ctx.song) return ['piosenki', null, 'Piosenki, gdzie to wyszło'];
  if (e.ctx.jam || e.ctx.band) return ['jam', null, 'Jam, gdzie to wyszło'];
  const c = COMP[id];
  return c && c.go ? [c.go[0], c.go[1] || null, 'Tam, gdzie to wyszło'] : null;
}

/** "Co już umiem zagrać": what is stable, what repeats, what was seen; every sentence with what it stands on. */
export function canPlay(model) {
  const stable = [], repeat = [], seen = [];
  for (const c of COMPS) {
    const claim = claimLevel(model, c.id);
    if (!claim) continue;
    const item = { id: c.id, dom: c.dom, claim, words: CLAIM_WORDS[claim], evidence: claimEvidence(model, c.id), link: claimLink(model, c.id), mastered: claim === 'stabilne' };
    if (claim === 'stabilne') stable.push({ ...item, text: c.can });
    else if (claim === 'powtarza') repeat.push({ ...item, text: c.way });
    else seen.push({ ...item, text: c.way });
  }
  return { stable, repeat, seen, have: stable, way: [...repeat, ...seen] };
}

// --- W-29: automatic tags: what a piece of content trains ---------------------------------------------------------

const WAY_TAGS = { prawa: ['K1', 'K2'], bas: ['A2', 'K1'], oktawa: ['A2', 'T3'], kwinta: ['A2', 'K5'], gospel: ['K4', 'T3'], shell: ['K3'], rootless: ['K3', 'H2'] };
const MODE_TAGS = { echo: ['S1', 'R2'], dynamika: ['T4', 'M5'], akordy: ['K1', 'K2'], docelowe: ['I3', 'I6'], ucho: ['S1'], aksak: ['R6', 'R1'], improv: ['I1', 'R5', 'I4', 'I5'], palce: ['T2', 'O1'], fiszki: ['M4'], nuty: ['C2', 'C3'] };
const MODE_AXIS = { echo: 'U', ucho: 'U', dynamika: 'R', akordy: 'R', docelowe: 'M', aksak: 'R', improv: 'M', palce: 'R', fiszki: 'R', nuty: 'W' };
const TOPIC_TAGS = { numery: ['O2'], akord: ['H1'], tonacja: ['O3'], ruch: ['H3', 'H4'], uklad: ['K2', 'K3'], nad: ['I2', 'H2'], rytm: ['R2', 'R3'], akomp: ['A1', 'K5'] };

/** A progression (catalogue entry): its family and its chords say what it trains. */
export function progTags(p) {
  const t = ['H4', 'H3'];
  if (!p) return t;
  if (p.fam === 'blues') t.push('H6');
  if (p.fam === 'jazz') t.push('H2', 'K3');
  if (p.fam === 'soul') t.push('H2', 'K4');
  if (p.fam === 'klasyka') t.push('K2');
  const qs = JSON.stringify(p.steps || []);
  if (/maj7|m7|"7"|9|13/.test(qs)) t.push('H2');
  if (/dim|aug|"6"|sus/.test(qs)) t.push('H5');
  return t;
}

/** A style (groove): the feel and the meter. */
export function grooveTags(g) {
  if (!g) return ['R1'];
  const t = ['R1', 'M1'];
  if (g.swing) t.push('R3');
  if (g.id === 'manouche') t.push('A2', 'R3');
  if (g.id === 'valseManouche') t.push('A2');
  if (['funk', 'purdie', 'neosoul', 'hiphop', 'disco', 'salsa', 'samba', 'bossa', 'afrobeat', 'reggae', 'rumbaManouche'].includes(g.id)) t.push('R4');
  if (/^(5|7|9|11|13)\//.test(g.meter || '') || ['lesnoto', 'karsilama', 'cocek'].includes(g.id)) t.push('R6');
  return t;
}

export const wayTags = (way) => WAY_TAGS[way] || ['K1'];
export const modeTags = (mode) => MODE_TAGS[mode] || [];
export const modeAxis = (mode) => MODE_AXIS[mode] || 'R';
export const topicTags = (topic) => TOPIC_TAGS[topic] || [];

// --- the past: what Trener already knew before the model existed ----------------------------------------------------

/** Evidence from the old records (exercise history, "umiem" of Koło / Progresje / Piosenki). Runs once. */
export function importHistory(model, data, today) {
  if (model.imported) return model;
  for (const [mode, rec] of Object.entries(data.modes || {})) {
    const comps = modeTags(mode);
    if (!comps.length || !rec || !Array.isArray(rec.hist)) continue;
    // 1.28: a passed exercise at a low level is progress with help, not "on your own": only from level 4 up it counts as yours
    const own = (Number(rec.level) || 1) >= 4;
    for (const h of rec.hist.slice(-20)) addEvidence(model, { comps, ok: !!h.ok, help: !own, ctx: 'drill', axis: modeAxis(mode), day: h.d || today });
  }
  for (const [id, r] of Object.entries(data.mastery || {})) {
    if (!r || typeof r !== 'object') continue;
    const comps = /\|gama\|/.test(id) ? ['O3', 'T2'] : /\|prog\|/.test(id) ? ['H4', 'K2'] : /\|akordy\|/.test(id) ? ['K1', 'K2'] : /\|akomp\|/.test(id) ? ['A1', 'A2'] : /^song\|/.test(id) ? ['M2', 'M4', 'C1'] : [];
    if (!comps.length) continue;
    const day = r.last || today;
    if (r.stage >= 1) addEvidence(model, { comps, ok: true, help: true, ctx: 'guide', day });
    if (r.stage >= 2) addEvidence(model, { comps, ok: true, ctx: 'guide', day, key: id.split('|')[0] });
    if (r.stage >= 3) addEvidence(model, { comps, ok: true, ctx: /^song\|/.test(id) ? 'song' : 'guide', day, key: id.split('|')[0] });
  }
  model.imported = true;
  return model;
}

// --- W-13: evidence from free playing (the router's log) ------------------------------------------------------------

const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 0; };

/**
 * One phrase from /api/phrases ({start, dur, notes: [[pitch, t, d, vel]]}) → what it shows, quietly:
 * steady time (R1), both hands (R5, M3), chords (K1), a melody with air (I1), a dynamic range (T4).
 * Returns { comps: [{id, ok}], text } or null for short phrases.
 */
export function readPhrase(ph) {
  const ns = (ph && ph.notes) || [];
  if (ns.length < 12 || !(ph.dur >= 6)) return null;
  const on = [...new Set(ns.map((n) => Math.round(n[1] * 20) / 20))].sort((a, b) => a - b);
  const gaps = []; for (let i = 1; i < on.length; i++) { const g = on[i] - on[i - 1]; if (g >= 0.1 && g <= 2.5) gaps.push(g); }
  let beat = median(gaps) || 0.5; while (beat < 0.4) beat *= 2; while (beat > 1.1) beat /= 2;
  const half = beat / 2;
  const dev = on.map((t) => { const x = (t - on[0]) / half; return Math.abs(x - Math.round(x)); });
  const steady = median(dev) <= 0.18;
  const left = ns.filter((n) => n[0] < 60).length, right = ns.length - left;
  const both = left >= 4 && right >= 4;
  // chords: three or more notes struck within 50 ms
  let chords = 0;
  for (let i = 0; i < ns.length; i++) { const t = ns[i][1]; if (ns.filter((n) => Math.abs(n[1] - t) <= 0.05).length >= 3 && (i === 0 || Math.abs(ns[i - 1][1] - t) > 0.05)) chords++; }
  const vels = ns.map((n) => n[3]).filter(Number.isFinite);
  const range = vels.length ? Math.max(...vels) - Math.min(...vels) : 0;
  const comps = [{ id: 'R1', ok: steady }];
  if (both) comps.push({ id: 'R5', ok: steady }, { id: 'M3', ok: steady && chords >= 2 });
  if (chords >= 2) comps.push({ id: 'K1', ok: true });
  if (right >= 8 && chords < ns.length / 6) comps.push({ id: 'I1', ok: steady });
  if (vels.length >= 12) comps.push({ id: 'T4', ok: range >= 30 });
  const bpm = Math.round(60 / beat);
  const bits = [steady ? `równe tempo (ok. ${bpm})` : 'tempo pływa', both ? 'obie ręce' : left > right ? 'głównie lewa' : 'głównie prawa', chords >= 2 ? `${chords} akordy` : null, range >= 30 ? 'dynamika' : null].filter(Boolean);
  return { comps, text: `fraza ${Math.round(ph.dur)} s: ${bits.join(', ')}` };
}

/** New phrases of a day into the model (each phrase once). Returns the number read. */
export function addFreePlay(model, day, phrases = []) {
  const done = model.freeDone[day] || 0;
  let n = 0;
  for (const ph of phrases) {
    if (!(ph.start > done)) continue;
    model.freeDone[day] = Math.max(model.freeDone[day] || 0, ph.start);
    if (isBusy(model, day, ph.start, ph.start + (ph.dur || 0))) continue;   // played inside an exercise: already counted there
    const r = readPhrase(ph);
    if (!r) continue;
    n++;
    for (const c of r.comps) addEvidence(model, { comps: [c.id], ok: c.ok, ctx: 'free', axis: 'M', day });
    model.free = [...model.free, { day, at: ph.start, text: r.text, comps: r.comps.map((c) => c.id) }].slice(-40);
  }
  return n;
}

/** Forget everything learned from free playing (Ustawienia → Usuń). */
export function dropFreePlay(model) {
  for (const e of Object.values(model.ev)) {
    const k = e.ctx.free || 0;
    if (!k) continue;
    e.solo = Math.max(0, e.solo - k); e.ok = Math.max(0, e.ok - k); e.n = Math.max(0, e.n - k);
    delete e.ctx.free;
  }
  model.free = [];
  return model;
}

// --- W-17: one list of everything due today ---------------------------------------------------------------------

/**
 * Everything waiting for a repeat, from every corner: Koło / Progresje / Piosenki ("umiem" reviews), the album of
 * cells, the flashcards, the exercises' rematches. lists: { reviews: [{title, go}], cells: n, cards: n, debts: [{mode}] }.
 */
export function dueList({ reviews = [], cells = 0, cards = 0, debts = [] } = {}) {
  const items = reviews.map((r) => ({ kind: 'review', text: r.title, go: r.go }));
  if (cells) items.push({ kind: 'cells', text: `Album komórek: ${cells} do powtórki`, go: ['progresje', { tab: 'album' }] });
  for (const d of debts) items.push({ kind: 'debt', text: `Rewanż: ${d.title}`, go: [d.mode, null] });
  return items;
}
