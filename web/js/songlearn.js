// 2.13 Nauka piosenki (wydanie B planu „Nauka piosenki”, N1: akompaniament z akordów). Pure, no DOM; tests in
// songlearn.test.js. A song (a pack, or a pasted song as a minimal pack) → a model of bars and chords, cut into
// odcinki of 2–4 bars; each odcinek climbs a ladder of 6 rungs (usłysz, prowadzę, wolno, z zespołem, w tempie,
// na zimno → złoty); drzazgi are the transitions where you hesitate or miss (2 of the last 4 times); the day's
// session is planned by itself (zimny start, nowa porcja, drzazgi, przeplatanie, finał). Grading reads only MIDI:
// good notes (chord tones, plus the ninth), entries on time (an eighth early counts as clean: that is how Miki
// plays), no stop longer than half a beat.
import { formSections, meterBeats } from './songpack.js';
import { chordObj, degreeIn } from './songs.js';
import { skyline, arrange, checkHands } from './arranger.js';
import { GROOVES } from './grooves.js';
import { familyOf } from './drummer.js';

export const LEARN_V = 1;
const pcOf = (n) => ((n % 12) + 12) % 12;
const EPS = 1e-6;
const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'H'];
export const noteName = (n) => NOTE[pcOf(n)];

/** The ladder of one odcinek: name, what you do (one sentence), clean attempts in a row to climb, tempo share. */
export const RUNGS = [
  { name: 'Usłysz', say: 'Posłuchaj odcinka. Zespół gra, klawisze świecą.', need: 1, tempo: 1 },
  { name: 'Prowadzę', say: 'Graj akord po akordzie. Czekam na każdy, światła świecą.', need: 3, tempo: 1 },
  { name: 'Wolno', say: 'Wolno z zespołem. Światło tylko na pierwszym akordzie.', need: 3, tempo: 0.6 },
  { name: 'Z zespołem', say: 'Z zespołem, z pamięci, bez świateł.', need: 2, tempo: 0.8 },
  { name: 'W tempie', say: 'Pełne tempo, w środku piosenki: zespół gra też takt przed i po.', need: 2, tempo: 1 },
  { name: 'Na zimno', say: 'Pierwszy raz dziś, bez rozgrzewki, z pamięci.', need: 1, tempo: 1 },
];
export const GOLD_DAYS = [1, 2, 4, 7, 15, 30];   // a golden odcinek comes back after these days (as the Album)
export const TOL = 0.09;                          // seconds: an entry this close to the beat is on time

// --- days ---------------------------------------------------------------------------------------------------------
const dayNum = (d) => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5);
export const daysBetween = (a, b) => dayNum(b) - dayNum(a);
export function addDays(day, n) {
  const d = new Date((dayNum(day) + n) * 864e5);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

// --- the song as bars and chords --------------------------------------------------------------------------------------
/** Pitch classes that count as good for a chord: its tones, the written bass and the ninth. */
export function chordPcs(c) {
  const o = chordObj(c);
  const pcs = new Set(o.tones.map((t) => t.pc));
  if (o.bassPc != null) pcs.add(o.bassPc);
  pcs.add(pcOf(o.root.pc + 2));
  return pcs;
}

/**
 * The model of a pack: every section of the form once (a repeat is only playing it again; 2.15: a section with the
 * same chords as an earlier one, e.g. the vamp under a solo, is the same thing to learn), bars numbered from 0
 * across those sections, chords with their place: { sections [{id, name, from, to}], chords [{gci, si, text, c,
 * pcs, start, len}], bars, meter, figures [{id, name, from, to}] }. start and len are in bars.
 */
export function learnModel(pack) {
  const sections = [], chords = [];
  const seenChart = new Set();
  let bar = 0;
  for (const f of formSections(pack).filter((x) => x.n === 1)) {
    const sig = String(f.sec.chart).replace(/\s+/g, ' ').trim();
    if (seenChart.has(sig)) continue;
    seenChart.add(sig);
    const si = sections.length;
    let pos = 0;
    f.chart.chords.forEach((c, ci) => {
      const len = f.chart.beats[ci] / 4;
      if (!(len > 0)) return;
      chords.push({ gci: chords.length, si, text: c.text, c, pcs: chordPcs(c), start: bar + pos, len });
      pos += len;
    });
    const n = Math.max(1, Math.ceil(pos - EPS));
    if (pos > 0) { sections.push({ id: f.sec.id, name: f.sec.name || f.sec.id, from: bar, to: bar + n }); bar += n; }
  }
  // 2.15 figures (a riff, a vamp) inside a section: their own odcinek, learned first
  const figures = (Array.isArray(pack.figures) ? pack.figures : []).map((fg) => {
    const s = sections.find((x) => x.id === fg.section);
    if (!s || !(fg.startBar >= 1) || !(fg.bars > 0)) return null;
    const from = s.from + fg.startBar - 1, to = Math.min(s.to, from + fg.bars);
    return to > from ? { id: fg.id, name: fg.name || fg.id, from, to } : null;
  }).filter(Boolean);
  return { sections, chords, bars: bar, meter: meterBeats(pack), figures };
}

/** Chords sounding in bars [from, to) (a chord that started earlier counts when it still sounds there). */
export const chordsIn = (model, from, to) => model.chords.filter((c) => c.start < to - EPS && c.start + c.len > from + EPS);

/**
 * Odcinki: each section cut into pieces of 2–4 bars, only where a chord starts on the bar line; a section of up to
 * 4 bars stays whole, and a piece of 1 bar only when nothing else fits. [{ id, si, from, to, chords [gci], sig }].
 */
export function chunks(model) {
  const out = [];
  model.sections.forEach((s, si) => {
    const figs = (model.figures || []).filter((f) => f.from >= s.from && f.to <= s.to);
    // a figure is its own odcinek; the bars around it are cut as usual
    const pieces = [];
    let at = s.from;
    for (const f of [...figs].sort((a, b) => a.from - b.from)) {
      if (f.from < at) continue;
      if (f.from > at) pieces.push([at, f.from, null]);
      pieces.push([f.from, f.to, f]);
      at = f.to;
    }
    if (at < s.to) pieces.push([at, s.to, null]);
    for (const [pa, pb, fig] of pieces) {
      if (fig) {
        const cs = chordsIn(model, pa, pb);
        out.push({ id: `fig:${fig.id}`, si, from: pa, to: pb, figure: fig.name, chords: cs.map((c) => c.gci), sig: cs.map((c) => c.text).join(' ') });
        continue;
      }
      cutPiece(si, s, pa, pb);
    }
  });
  return out;

  function cutPiece(si, s, from, to) {
    const n = to - from;
    const cut = new Set([0, n]);
    for (const c of model.chords) if (c.si === si && Math.abs(c.start - Math.round(c.start)) < EPS && c.start > from - EPS && c.start < to + EPS) cut.add(Math.round(c.start) - from);
    const size = (k) => (k >= 2 && k <= 4 ? (4 - k) * 0.3 : k === 1 ? 10 : (k - 4) * 3);
    let parts;
    if (n <= 4) parts = [[0, n]];
    else {
      // the cheapest way through the cut points (dynamic programming; a section has few bars)
      const pts = [...cut].filter((x) => x >= 0 && x <= n).sort((a, b) => a - b);
      const best = new Map([[0, { cost: 0, prev: null }]]);
      for (const b of pts) {
        if (b === 0) continue;
        for (const a of pts) {
          if (a >= b || !best.has(a)) continue;
          const cost = best.get(a).cost + size(b - a);
          if (!best.has(b) || cost < best.get(b).cost) best.set(b, { cost, prev: a });
        }
      }
      parts = [];
      for (let b = n; b > 0; b = best.get(b).prev) parts.unshift([best.get(b).prev, b]);
    }
    for (const [a, b] of parts) {
      const cs = chordsIn(model, from + a, from + b);
      const la = from + a - s.from, lb = from + b - s.from;
      out.push({ id: `${s.id}:${la + 1}-${lb}`, si, from: from + a, to: from + b, chords: cs.map((c) => c.gci), sig: cs.map((c) => c.text).join(' ') });
    }
  }
}

/** How hard an odcinek is: chords you do not know yet, changes per bar, how far the root jumps. */
export function difficulty(chunk, model, known = new Set()) {
  const cs = chunk.chords.map((g) => model.chords[g]);
  const fresh = [...new Set(cs.map((c) => c.text))].filter((t) => !known.has(t));
  const perBar = cs.length / Math.max(1, chunk.to - chunk.from);
  let jumps = 0;
  for (let k = 1; k < cs.length; k++) { const d = pcOf(cs[k].c.pc - cs[k - 1].c.pc); jumps += Math.min(d, 12 - d) / 6; }
  return { score: Math.round((fresh.length + perBar * 0.8 + jumps * 0.5) * 10) / 10, fresh, perBar, jumps };
}

/** Steps for the band (songBand) playing chords of the model in a key (the same shape as songpack.bandSteps). */
export function bandStepsOf(model, key, gcis) {
  return gcis.map((g) => {
    const c = model.chords[g];
    const d = degreeIn(key, c.c);
    const st = { k: 'chord', d: d.deg, a: d.alt, q: c.c.quality, bars: c.len, lock: 1 };
    if (c.c.bass && c.c.bass.pc !== c.c.pc) st.bass = pcOf(c.c.bass.pc - c.c.pc);
    return st;
  });
}

/** What the band plays for one attempt at a rung: the odcinek, at rung 4+ with a bar of context on each side. */
export function attemptSpan(model, chunk, rung) {
  if (rung < 4) return { gcis: chunk.chords, graded: new Set(chunk.chords) };
  const from = Math.max(0, chunk.from - 1), to = Math.min(model.bars, chunk.to + 1);
  return { gcis: chordsIn(model, from, to).map((c) => c.gci), graded: new Set(chunk.chords) };
}

// --- grading -----------------------------------------------------------------------------------------------------
/** Onsets within 40 ms are one hit: [{ t, notes }]. */
export function hitsOf(notes) {
  const out = [];
  for (const n of [...notes].sort((a, b) => a.t - b.t)) {
    const last = out[out.length - 1];
    if (last && n.t - last.t <= 0.04) last.notes.push(n.note); else out.push({ t: n.t, notes: [n.note] });
  }
  return out;
}

const fmtMs = (s) => `${Math.round(Math.abs(s) * 1000)} ms`;

/**
 * One attempt with the band. notes: your onsets [{ t, note }] in seconds (bus time); chords: what sounded [{ gci,
 * text, pcs, start, end, graded? }] (bus time, in order; graded: false = context, where your notes do not count);
 * latency in seconds is taken off your notes.
 * A hit belongs to the chord sounding then, or to the next one when it falls in the last half beat before it and
 * fits it (playing the change early). Returns { clean, wrong, late, stops, offgrid, entries, trouble, tip }.
 */
export function grade(notes, chords, { beatSec = 0.5, latency = 0, swing = 0 } = {}) {
  const res = { clean: false, wrong: 0, late: 0, stops: 0, offgrid: 0, entries: [], trouble: [], wrongNotes: [] };
  const G = chords.filter((c) => c.graded !== false);
  if (!G.length) return { ...res, tip: '' };
  const t0 = G[0].start, tEnd = G[G.length - 1].end;
  const hits = hitsOf(notes.map((n) => ({ ...n, t: n.t - latency }))).filter((h) => h.t >= t0 - beatSec * 0.75 && h.t <= tEnd + beatSec * 0.25);
  const fits = (h, c) => h.notes.every((n) => c.pcs.has(pcOf(n)));
  const first = new Map();
  const owner = (h) => {
    let k = chords.findIndex((c) => h.t >= c.start - EPS && h.t < c.end);
    if (k < 0) k = h.t < t0 ? 0 : chords.length - 1;
    const nx = chords[k + 1];
    // an eighth early: the hit belongs to the next chord when it fits it (and not this one, or this one has sounded)
    if (nx && nx.start - h.t <= beatSec * 0.5 + TOL && fits(h, nx) && (!fits(h, chords[k]) || first.has(k))) return k + 1;
    return k;
  };
  const bad = new Set();
  for (const h of hits) {
    const k = owner(h);
    const c = chords[k];
    if (c.graded === false) continue;           // a note in the context bars (or the change into them) does not count
    const wrong = h.notes.filter((n) => !c.pcs.has(pcOf(n)));
    if (wrong.length) { res.wrong += wrong.length; bad.add(k); res.wrongNotes.push({ gci: c.gci, notes: wrong }); }
    if (h.notes.length - wrong.length > 0 && !first.has(k)) first.set(k, h.t);
    // on the band's grid of eighths (the offbeat later by the band's swing)
    const pos = (h.t - t0) / beatSec;
    const base = Math.floor(pos);
    const grid = [base, base + 0.5 + swing, base + 1].map((g) => Math.abs(pos - g) * beatSec);
    if (Math.min(...grid) > TOL) res.offgrid++;
  }
  chords.forEach((c, k) => {
    if (c.graded === false) return;
    const t = first.get(k);
    let kind = 'ok';
    const same = k > 0 && chords[k - 1].text === c.text;     // the same chord again: holding it on is fine
    if (t == null ? !same : t - c.start > beatSec * 0.5 && !same) kind = 'stop';
    else if (t != null && !same && t - c.start > TOL) kind = 'late';
    if (kind === 'ok' && bad.has(k)) kind = 'wrong';
    if (kind === 'stop') res.stops++;
    if (kind === 'late') res.late++;
    res.entries.push({ gci: c.gci, kind, at: t == null ? null : t - c.start });
    if (kind !== 'ok' || bad.has(k)) res.trouble.push({ gci: c.gci, kind: kind === 'ok' ? 'wrong' : kind });
  });
  res.clean = res.wrong === 0 && res.stops === 0 && res.late === 0 && res.offgrid <= 1;
  res.tip = tipOf(res, G, beatSec);
  return res;
}

function tipOf(res, chords, beatSec) {
  const name = (g) => (chords.find((c) => c.gci === g) || {}).text || '';
  const prev = (g) => { const k = chords.findIndex((c) => c.gci === g); return k > 0 ? chords[k - 1].text : ''; };
  const stop = res.entries.find((e) => e.kind === 'stop');
  if (stop) return prev(stop.gci) ? `Przejście ${prev(stop.gci)} → ${name(stop.gci)}: tu stanąłeś. Wcześniej pomyśl o ${name(stop.gci)}.` : `${name(stop.gci)} nie zabrzmiał na czas. Wejdź od razu na „raz”.`;
  if (res.wrongNotes.length) { const w = res.wrongNotes[0]; return `${noteName(w.notes[0])} nie pasuje do ${name(w.gci)}. Jeszcze raz?`; }
  const late = res.entries.find((e) => e.kind === 'late');
  if (late) return `${name(late.gci)} później o ${fmtMs(late.at)}${late.at > beatSec * 0.3 ? ' (prawie ósemkę)' : ''}. Zmieniaj już na ostatnią ósemkę.`;
  if (res.offgrid > 1) return 'Uderzenia między ósemkami zespołu. Graj z perkusją, nie przed nią.';
  return 'Czysto.';
}

/** Rung 1 (Prowadzę): what you hold against the chord. 'ok' (2+ good notes, nothing else), 'wrong', 'partial'. */
export function waitJudge(held, pcs) {
  const set = new Set([...held].map(pcOf));
  if ([...set].some((p) => !pcs.has(p))) return 'wrong';
  return set.size >= 2 ? 'ok' : 'partial';
}

/**
 * Rung 1 and the splinter drill: log [{ gci, text, wrong, wait }] (wait = seconds from the previous chord to this
 * one). A wait over twice your median (and over 2.5 s) is a hesitation. Returns like grade().
 */
export function gradeWait(log) {
  const waits = log.slice(1).map((x) => x.wait).sort((a, b) => a - b);
  const med = waits.length ? waits[waits.length >> 1] : 0;
  const res = { clean: false, wrong: 0, late: 0, stops: 0, offgrid: 0, entries: [], trouble: [], wrongNotes: [] };
  log.forEach((x, k) => {
    const hes = k > 0 && x.wait > Math.max(2.5, med * 2);
    res.wrong += x.wrong;
    if (hes) res.stops++;
    const kind = hes ? 'stop' : x.wrong ? 'wrong' : 'ok';
    res.entries.push({ gci: x.gci, kind, at: null });
    if (kind !== 'ok') res.trouble.push({ gci: x.gci, kind });
  });
  res.clean = res.wrong === 0 && res.stops === 0;
  const bad = res.entries.find((e) => e.kind !== 'ok');
  const t = bad && log.find((x) => x.gci === bad.gci);
  const k = bad ? log.findIndex((x) => x.gci === bad.gci) : -1;
  res.tip = !bad ? 'Czysto.' : bad.kind === 'stop' ? `Długo szukałeś ${t.text}${k > 0 ? ` po ${log[k - 1].text}` : ''}. Jeszcze raz to przejście.` : `Przy ${t.text} był zły dźwięk. Patrz na światła.`;
  return res;
}

// --- the ladder ------------------------------------------------------------------------------------------------------
export const newChunkRec = (sig = '') => ({ rung: 0, streak: 0, fails: 0, lastDay: null, lastClean: null, readyDay: null, gold: false, goldAt: null, rev: 0, tempoMax: 0, sig });

/** First attempt today, and the last clean one was yesterday or earlier (a cold start is honest only then). */
export const isCold = (rec, day) => !!rec && !!rec.lastClean && rec.lastDay !== day && rec.lastClean < day;

/** A golden odcinek is due again after 1, 2, 4, 7, 15, 30 days. */
export const goldDue = (rec, day) => !!rec && rec.gold && !!rec.goldAt && daysBetween(rec.goldAt, day) >= GOLD_DAYS[Math.min(rec.rev || 0, GOLD_DAYS.length - 1)];

/**
 * One attempt moves the ladder: { rec (a new object), change: 'up' | 'down' | 'gold' | 'kept' | 'faded' | null }.
 * result: { clean, heard? (rung 0), tempo? }. Two failed in a row = one rung down; rung 5 counts only when cold.
 */
export function ladderStep(rec0, result, { day, cold = false } = {}) {
  const rec = { ...newChunkRec(), ...rec0 };
  let change = null;
  const firstToday = rec.lastDay !== day;
  rec.lastDay = day;
  if (rec.gold) {
    // a review of a golden odcinek: clean = it stays (next review later), not = it goes back to rung 4
    if (!cold && !firstToday) return { rec, change };
    if (result.clean) { rec.rev = (rec.rev || 0) + 1; rec.goldAt = day; rec.lastClean = day; change = 'kept'; }
    else { rec.gold = false; rec.rung = 4; rec.streak = 0; rec.fails = 0; change = 'faded'; }
    return { rec, change };
  }
  if (rec.rung === 0) {
    if (result.heard || result.clean) { rec.rung = 1; change = 'up'; }
    return { rec, change };
  }
  if (rec.rung === 5) {
    if (!cold) return { rec, change };
    if (result.clean) { rec.gold = true; rec.goldAt = day; rec.rev = 0; rec.lastClean = day; change = 'gold'; }
    else { rec.fails += 1; if (rec.fails >= 2) { rec.rung = 4; rec.fails = 0; change = 'down'; } }
    return { rec, change };
  }
  if (result.clean) {
    rec.lastClean = day;
    rec.fails = 0;
    rec.streak += 1;
    if (result.tempo && rec.rung >= 4) rec.tempoMax = Math.max(rec.tempoMax || 0, result.tempo);
    if (rec.streak >= RUNGS[rec.rung].need) {
      rec.rung += 1; rec.streak = 0; change = 'up';
      if (rec.rung === 5) rec.readyDay = day;
    }
  } else {
    rec.streak = 0;
    rec.fails += 1;
    if (rec.fails >= 2) { rec.rung = Math.max(1, rec.rung - 1); rec.fails = 0; change = 'down'; }
  }
  return { rec, change };
}

/** The pack changed under an odcinek (other chords): its progress goes back to rung 3 at most. */
export function reconcile(rec, chunk) {
  if (!rec || rec.sig === chunk.sig) return rec;
  return { ...rec, sig: chunk.sig, rung: Math.min(rec.rung, 3), gold: false, streak: 0, fails: 0 };
}

// --- drzazgi -------------------------------------------------------------------------------------------------------------
/** Each transition into a chord (gci) keeps its last 4 outcomes ('o' fine, 'x' trouble) and the days of trouble. */
export function noteTrans(trans, result, day) {
  const out = { ...trans };
  const seen = new Set();
  result.entries.forEach((e, k) => {
    if (k === 0 && !result.withContext) return;    // the first chord after silence is an entry, not a transition
    if (seen.has(e.gci)) return;
    seen.add(e.gci);
    const bad = result.trouble.some((t) => t.gci === e.gci);
    const r = { h: '', days: [], fixed: 0, ...(out[e.gci] || {}) };
    r.h = (r.h + (bad ? 'x' : 'o')).slice(-4);
    if (bad && !r.days.includes(day)) r.days = [...r.days, day].slice(-6);
    out[e.gci] = r;
  });
  return out;
}

/** Drzazgi now: transitions with trouble in at least 2 of the last 4 times; stubborn = trouble on 2+ days. */
export function splinters(trans, model) {
  return Object.entries(trans || {})
    .map(([g, r]) => ({ gci: +g, r }))
    .filter(({ gci, r }) => model.chords[gci] && (r.h.match(/x/g) || []).length >= 2)
    .map(({ gci, r }) => {
      const to = model.chords[gci];
      const from = model.chords[gci > 0 ? gci - 1 : model.chords.length - 1];
      return { gci, from: from.text, to: to.text, fromGci: from.gci, bad: (r.h.match(/x/g) || []).length, stubborn: r.days.length >= 2 };
    })
    .sort((a, b) => b.bad - a.bad || a.gci - b.gci);
}

/** The micro-drill went through: the splinter goes out (its history starts clean). */
export function fixSplinter(trans, gci) {
  const r = trans[gci] || { h: '', days: [], fixed: 0 };
  return { ...trans, [gci]: { ...r, h: 'oo', fixed: (r.fixed || 0) + 1 } };
}

// --- the map -------------------------------------------------------------------------------------------------------------
/** The state of an odcinek for the map: 'dark' (unknown), 'warm' (on the way), 'lit' (in tempo), 'gold'. */
export function chunkState(rec) {
  if (!rec || !rec.rung) return 'dark';
  if (rec.gold) return 'gold';
  return rec.rung >= 5 ? 'lit' : 'warm';
}

/** Every bar's colour and the splinter marks (the bar where the troubled chord starts). */
export function mapState(song, model, cks) {
  const recs = (song && song.chunks) || {};
  const bars = [];
  for (const ch of cks) {
    const rec = recs[ch.id];
    for (let b = ch.from; b < ch.to; b++) bars.push({ bar: b, si: ch.si, chunk: ch.id, state: chunkState(rec), rung: rec ? rec.rung : 0 });
  }
  const marks = splinters(song && song.trans, model).map((s) => ({ ...s, bar: Math.floor(model.chords[s.gci].start + EPS) }));
  return { bars, marks };
}

/** "3 z 8 odcinków złotych · tempo 104 z 120". */
export function progressLine(song, cks, target) {
  const recs = (song && song.chunks) || {};
  const gold = cks.filter((c) => recs[c.id] && recs[c.id].gold).length;
  const best = (song && song.records && song.records.tempo) || 0;
  return `${gold} z ${cks.length} ${cks.length === 1 ? 'odcinka' : 'odcinków'} złotych${best ? ` · tempo ${best} z ${target}` : ''}`;
}

/** The longest run of bars without a stop, in a pass of the whole song (entries of grade()). */
export function longestRun(entries, model) {
  let best = 0, from = null;
  const endOf = (k) => (k < entries.length ? model.chords[entries[k].gci].start : model.bars);
  entries.forEach((e, k) => {
    if (e.kind === 'stop') { if (from != null) best = Math.max(best, model.chords[e.gci].start - from); from = null; }
    else if (from == null) from = model.chords[e.gci].start;
    if (k === entries.length - 1 && from != null) best = Math.max(best, endOf(k + 1) - from);
  });
  return Math.round(best);
}

// --- the day's session ------------------------------------------------------------------------------------------------------
const SIZES = { 5: { cold: 1, fresh: 0, spl: 1, mix: 0 }, 15: { cold: 2, fresh: 2, spl: 3, mix: 3 }, 30: { cold: 3, fresh: 3, spl: 3, mix: 5 } };

function shuffle(a, rng) {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/**
 * The day's session, by itself: [{ kind: 'listen' | 'cold' | 'learn' | 'splinter' | 'mix' | 'final', chunk?, gci?,
 * chunks? }]. A new song starts with listening to the whole; the session always ends with the whole song.
 */
export function planSession(song, model, cks, { minutes = 15, day, rng = Math.random } = {}) {
  const size = SIZES[minutes] || SIZES[15];
  const recs = (song && song.chunks) || {};
  const steps = [];
  const started = cks.some((c) => recs[c.id] && recs[c.id].rung > 0);
  if (!started) steps.push({ kind: 'listen' });
  const cold = cks.filter((c) => { const r = recs[c.id]; return r && ((r.rung === 5 && !r.gold && isCold(r, day)) || goldDue(r, day)); })
    .sort((a, b) => (recs[a.id].lastClean || '').localeCompare(recs[b.id].lastClean || '')).slice(0, size.cold);
  for (const c of cold) steps.push({ kind: 'cold', chunk: c.id });
  const coldIds = new Set(cold.map((c) => c.id));
  const fresh = cks.filter((c) => !coldIds.has(c.id) && (!recs[c.id] || recs[c.id].rung < 5))
    .sort((a, b) => (b.figure ? 1 : 0) - (a.figure ? 1 : 0))     // a figure (the vamp) first: it carries the song
    .slice(0, Math.max(size.fresh, started ? 0 : 1));
  for (const c of fresh) steps.push({ kind: 'learn', chunk: c.id });
  for (const s of splinters(song && song.trans, model).slice(0, size.spl)) steps.push({ kind: 'splinter', gci: s.gci });
  const used = new Set([...coldIds, ...fresh.map((c) => c.id)]);
  const mixable = cks.filter((c) => !used.has(c.id) && recs[c.id] && recs[c.id].rung >= 3);
  if (size.mix && mixable.length >= 2) {
    // different sections first, then the rest, shuffled
    const bySec = new Map();
    for (const c of shuffle(mixable, rng)) if (!bySec.has(c.si)) bySec.set(c.si, c);
    const pick = [...bySec.values(), ...shuffle(mixable.filter((c) => ![...bySec.values()].includes(c)), rng)].slice(0, size.mix);
    steps.push({ kind: 'mix', chunks: shuffle(pick, rng).map((c) => c.id) });
  }
  steps.push({ kind: 'final' });
  return steps;
}

const barsWord = (ch, model) => {
  if (ch.figure) return ch.figure;
  const s = model.sections[ch.si];
  const a = ch.from - s.from + 1, b = ch.to - s.from;
  return `${s.name}, ${a === b ? `takt ${a}` : `takty ${a}–${b}`}`;
};
export const chunkName = barsWord;

/** One sentence over the map: "Dziś: Zwrotka, takty 1–4, i drzazga Em7 → D♯m7." */
export function todayLine(steps, model, cks) {
  const byId = Object.fromEntries(cks.map((c) => [c.id, c]));
  const parts = [];
  if (steps.some((s) => s.kind === 'listen')) parts.push('posłuchaj całości z zespołem');
  const learn = steps.filter((s) => s.kind === 'learn').map((s) => byId[s.chunk]).filter(Boolean);
  if (learn.length) parts.push(learn.map((c) => barsWord(c, model)).join(' i '));
  const sp = steps.filter((s) => s.kind === 'splinter');
  if (sp.length) {
    const s = sp[0];
    const to = model.chords[s.gci], from = model.chords[s.gci > 0 ? s.gci - 1 : model.chords.length - 1];
    parts.push(`${sp.length > 1 ? `${sp.length} drzazgi, pierwsza` : 'drzazga'} ${from.text} → ${to.text}`);
  }
  const cold = steps.filter((s) => s.kind === 'cold').length;
  if (cold) parts.unshift(`na zimno ${cold === 1 ? 'jeden odcinek' : `${cold} odcinki`}`);
  if (!parts.length) parts.push('całość z zespołem');
  return `Dziś: ${parts.join(', ')}.`;
}

// --- 2.16 (wydanie E, N2): the melody and two hands -----------------------------------------------------------------
// pack.melody = { track, sections: { <section id>: <the bar where that section starts in melodia.mid, from 1> }, shift? }
// (shift: semitones from the file's key to the pack's, e.g. -2 for a file in E minor and a song in D minor).
// The melody (one line, the highest note at each onset: arranger.skyline) is cut per section and laid on the model's
// bars. Then the Aranżer makes the easy version for two hands (melody in the right, bass on 1 and 3 in the left).
// Notes: { p, b (beats from the model's bar 0), d (beats), v, hand ('R' | 'L') }.

/** The melody of the model's sections from a parsed MIDI (arranger.parseMidi): [[p, beat, beats, vel]]. */
export function melodyFromMidi(model, midi, map) {
  const tr = map && midi && midi.tracks ? midi.tracks[map.track] : null;
  if (!tr) return [];
  const fileBar = midi.meter ? (midi.meter[0] * 4) / midi.meter[1] : model.meter;
  const line = skyline(tr.notes, midi.tpb);
  const out = [];
  for (const s of model.sections) {
    const sb = map.sections ? map.sections[s.id] : null;
    if (!(sb >= 1)) continue;
    const b0 = (sb - 1) * fileBar, len = (s.to - s.from) * fileBar;
    for (const [p, b, d, v] of line) {
      if (b < b0 - EPS || b >= b0 + len - EPS) continue;
      out.push([p + (map.shift || 0), s.from * model.meter + (b - b0) * (model.meter / fileBar), Math.min(d, b0 + len - b) * (model.meter / fileBar), v]);
    }
  }
  return out.sort((x, y) => x[1] - y[1]);
}

/** Chords of the model for the Aranżer: { b0, b1, root, tones, bassPc } in beats (tones without the added ninth). */
export function arrangerChords(model) {
  return model.chords.map((c) => {
    const o = chordObj(c.c);
    return { b0: c.start * model.meter, b1: (c.start + c.len) * model.meter, root: o.root.pc, tones: o.tones.map((t) => t.pc), bassPc: o.bassPc != null ? o.bassPc : o.root.pc };
  });
}

/** Two hands, easy (Aranżer 'latwa'): [{ p, b, d, v, hand }] and the Aranżer's check (an empty list = playable). */
export function handsOf(model, melody, { level = 'latwa', bpm = 100 } = {}) {
  if (!melody.length) return { notes: [], bad: [] };
  const a = arrange({ melody, chords: arrangerChords(model), barBeats: model.meter, bpm, end: model.bars * model.meter }, { level });
  const notes = [...a.rh.map(([p, b, d, v]) => ({ p, b, d, v, hand: 'R' })), ...a.lh.map(([p, b, d, v]) => ({ p, b, d, v, hand: 'L' }))].sort((x, y) => x.b - y.b || x.p - y.p);
  return { notes, bad: checkHands(a.notes) };
}

/** Notes of bars [from, to) for the hands you play ('obie' | 'prawa' | 'lewa'). */
export function notesIn(model, notes, from, to, hands = 'obie') {
  const want = hands === 'prawa' ? ['R'] : hands === 'lewa' ? ['L'] : ['R', 'L'];
  return notes.filter((n) => want.includes(n.hand) && n.b >= from * model.meter - EPS && n.b < to * model.meter - EPS);
}

/** The chord (gci) sounding at a beat. */
export function chordAtBeat(model, b) {
  const bar = b / model.meter;
  const c = model.chords.find((x) => bar >= x.start - EPS && bar < x.start + x.len - EPS);
  return c ? c.gci : model.chords.length - 1;
}

/** Onsets together (within a sixteenth) for Prowadzę: [{ b, ps (pitches), gci }]. */
export function noteGroups(model, notes) {
  const out = [];
  for (const n of [...notes].sort((a, b) => a.b - b.b)) {
    const last = out[out.length - 1];
    if (last && n.b - last.b < 0.12) { if (!last.ps.includes(n.p)) last.ps.push(n.p); continue; }
    out.push({ b: n.b, ps: [n.p], gci: chordAtBeat(model, n.b) });
  }
  return out;
}

/** Prowadzę with notes: 'ok' (every written pitch class held), 'wrong' (a note not written), 'partial'. */
export function groupJudge(held, ps) {
  const want = new Set(ps.map(pcOf));
  const got = new Set([...held].map(pcOf));
  if ([...got].some((p) => !want.has(p))) return 'wrong';
  return [...want].every((p) => got.has(p)) ? 'ok' : 'partial';
}

const HAND_WORD = { R: 'prawa', L: 'lewa' };

/**
 * One attempt of written notes with the band. expected: [{ p, t (bus seconds), hand, gci, bar }]; played: your
 * onsets [{ t, note }]. Each written note is matched to the nearest unused key of the same pitch class within half a
 * beat; nothing there = missed (a stop at that chord), later or earlier than 100 ms = late. A key nobody wrote, in the
 * range of the hands you play, is wrong. Returns like grade(): { clean, wrong, late, stops, missed, entries, trouble, tip }.
 */
export function gradeNotes(played, expected, { beatSec = 0.5, latency = 0, tol = 0.1 } = {}) {
  const res = { clean: false, wrong: 0, late: 0, stops: 0, missed: 0, offgrid: 0, entries: [], trouble: [], wrongNotes: [] };
  if (!expected.length) return { ...res, tip: '' };
  const hs = expected.filter((e) => e.hand === 'L'), rs = expected.filter((e) => e.hand === 'R');
  const lo = Math.min(...expected.map((e) => e.p)) - 12, hi = Math.max(...expected.map((e) => e.p)) + 12;
  const split = hs.length && rs.length ? Math.floor((Math.max(...hs.map((e) => e.p)) + Math.min(...rs.map((e) => e.p))) / 2) + 1 : null;
  const inRange = (n) => n >= lo && n <= hi && (split == null || (hs.length ? true : n >= split - 12));
  const t0 = expected[0].t, t1 = Math.max(...expected.map((e) => e.t));
  const keys = played.map((n) => ({ t: n.t - latency, note: n.note, used: false }))
    .filter((k) => k.t >= t0 - beatSec * 0.6 && k.t <= t1 + beatSec * 0.6 && inRange(k.note)).sort((a, b) => a.t - b.t);
  const worst = new Map();
  const mark = (gci, kind) => { const order = { ok: 0, late: 1, wrong: 2, stop: 3 }; if ((order[kind] || 0) >= (order[worst.get(gci)] || 0)) worst.set(gci, kind); };
  let tip = '';
  for (const e of [...expected].sort((a, b) => a.t - b.t)) {
    let best = null;
    for (const k of keys) if (!k.used && pcOf(k.note) === pcOf(e.p) && Math.abs(k.t - e.t) <= beatSec * 0.5 && (!best || Math.abs(k.t - e.t) < Math.abs(best.t - e.t))) best = k;
    if (!best) {
      res.missed++; res.stops++; mark(e.gci, 'stop');
      if (!tip) tip = `Brakuje ${noteName(e.p)} (${HAND_WORD[e.hand]} ręka) w takcie ${e.bar + 1}.`;
      continue;
    }
    best.used = true;
    const dt = best.t - e.t;
    if (Math.abs(dt) > tol) {
      res.late++; mark(e.gci, 'late');
      if (!tip) tip = `${noteName(e.p)} w takcie ${e.bar + 1} ${dt > 0 ? 'później' : 'wcześniej'} o ${fmtMs(dt)}.`;
    } else mark(e.gci, 'ok');
  }
  for (const k of keys) {
    if (k.used) continue;
    // a key nobody wrote: the nearest written note in time says where
    const near = expected.reduce((a, e) => (Math.abs(e.t - k.t) < Math.abs(a.t - k.t) ? e : a));
    res.wrong++; mark(near.gci, 'wrong');
    res.wrongNotes.push({ gci: near.gci, notes: [k.note] });
    if (!tip || tip.startsWith(noteName(near.p))) tip = `${noteName(k.note)} zamiast ${noteName(near.p)} w takcie ${near.bar + 1}.`;
  }
  const order = [...new Set([...expected].sort((a, b) => a.t - b.t).map((e) => e.gci))];
  for (const g of order) {
    const kind = worst.get(g) || 'ok';
    res.entries.push({ gci: g, kind, at: null });
    if (kind !== 'ok') res.trouble.push({ gci: g, kind });
  }
  res.clean = res.wrong === 0 && res.missed === 0 && res.late === 0;
  res.tip = res.clean ? 'Czysto.' : tip;
  return res;
}

// --- 2.16 (N3): the whole form, Koncert, the style surprise ------------------------------------------------------
/** The pack's whole form as the model's chords: [{ gci, len }] in the order of the recording (a repeat, or a section
 * with the same chords as a learned one, plays the learned chords again). */
export function formChords(pack, model) {
  const sig = (s) => String(s).replace(/\s+/g, ' ').trim();
  const bySig = new Map(model.sections.map((s, si) => [sig((formSections(pack).find((f) => f.sec.id === s.id) || {}).sec?.chart ?? ''), si]));
  const out = [];
  for (const f of formSections(pack)) {
    const si = bySig.has(sig(f.sec.chart)) ? bySig.get(sig(f.sec.chart)) : model.sections.findIndex((s) => s.id === f.sec.id);
    if (si < 0) continue;
    for (const c of model.chords) if (c.si === si) out.push({ gci: c.gci, si, rel: c.start - model.sections[si].from });
  }
  return out;
}

/** Koncert opens when every odcinek can be played in tempo (rung 4 or more, or golden). */
export const koncertOpen = (song, cks) => cks.length > 0 && cks.every((c) => { const r = song && song.chunks && song.chunks[c.id]; return !!r && (r.rung >= 4 || r.gold); });

/** Every odcinek golden: the band once plays the song in another style (same meter, another family). */
export const allGold = (song, cks) => cks.length > 0 && cks.every((c) => song && song.chunks && song.chunks[c.id] && song.chunks[c.id].gold);
const SURPRISE = ['bossa', 'gospel', 'manouche', 'walc', 'chacha', 'funk', 'reggae', 'swing', 'neosoul', 'tango', 'jazzWalc', 'valseManouche'];
export function surpriseStyle(groove, rng = Math.random) {
  const g = GROOVES.find((x) => x.id === groove);
  const list = SURPRISE.map((id) => GROOVES.find((x) => x.id === id)).filter((x) => x && g && x.beats === g.beats && x.grid / x.beats === g.grid / g.beats && x.id !== g.id && familyOf(x) !== familyOf(g));
  return list.length ? list[Math.floor(rng() * list.length) % list.length].id : null;
}
