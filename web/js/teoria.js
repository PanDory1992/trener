// Teoria (1.22): the theory of Beginning Jazz Piano 1–2, put in order around eight ideas, each with one lab.
// Pure (no DOM): numbers and intervals, scales as variants of major, the chord as a stack of numbers with switches,
// the key's family, how chords move, ways to voice them, what sounds over a chord, rhythm in the bar, bass lines,
// checking what you play. Tested in node (tests/teoria.test.js).
import { keyByTonic, keyName, spellPc, degreeOf, degLabel, chord as makeChord, QUALITY, family, keyAt, keySignature, WHEEL_MAJOR, WHEEL_MINOR } from './theory.js';
import './chords.js';   // adds the catalogue's chord kinds (7♯9, 7♭9, 7(13)…) to QUALITY
import { fnOf } from './colors.js';

export const mod12 = (x) => ((x % 12) + 12) % 12;
const MAJ = [0, 2, 4, 5, 7, 9, 11];

// --- roots and keys -----------------------------------------------------------------------------------------------
/** The key used to spell everything on a root: its major key (or minor, for minor things). */
export function rootKey(pc, mode = 'major') { return keyByTonic(mod12(pc), mode); }
export function rootName(pc) { return keyName(rootKey(pc)); }
export const ROOTS = [...Array(12).keys()];
/** MIDI of the root pc at or above `lo`. */
export function rootMidi(pc, lo = 60) { let m = lo; while (mod12(m) !== mod12(pc)) m++; return m; }

// --- 1. Numery: semitones and intervals -------------------------------------------------------------------------
// [semitones, name, short, letter steps]
export const INTERVALS = [
  [0, 'pryma', '1', 0], [1, 'sekunda mała', '♭2', 1], [2, 'sekunda wielka', '2', 1], [3, 'tercja mała', '♭3', 2],
  [4, 'tercja wielka', '3', 2], [5, 'kwarta', '4', 3], [6, 'tryton', '♯4 / ♭5', 3], [7, 'kwinta', '5', 4],
  [8, 'seksta mała', '♭6', 5], [9, 'seksta wielka', '6', 5], [10, 'septyma mała', '♭7', 6], [11, 'septyma wielka', '7', 6],
  [12, 'oktawa', '8', 7],
];
export function intervalInfo(n) {
  const [semis, name, short] = INTERVALS[Math.max(0, Math.min(12, n))];
  const tones = semis / 2;
  const toneWord = tones === 0 ? '' : tones === 0.5 ? 'pół tonu' : tones === 1 ? '1 cały ton' : Number.isInteger(tones) ? `${tones} całe tony` : `${Math.floor(tones)} i pół tonu`;
  return { semis, name, short, tones, toneWord: tones >= 5 && Number.isInteger(tones) ? `${tones} całych tonów` : toneWord };
}
/** Two spelled notes `n` semitones apart, from the root pc at `base`. */
export function intervalNotes(rootPc, n, base = 60) {
  const k = rootKey(rootPc);
  const lo = rootMidi(rootPc, base);
  const top = spellPc(k.li + INTERVALS[n][3], rootPc + n);
  return [{ midi: lo, name: spellPc(k.li, rootPc).name }, { midi: lo + n, name: top.name }];
}
/** The interval between two held notes (lowest two distinct), or null. */
export function heldInterval(notes) {
  const s = [...new Set(notes)].sort((a, b) => a - b);
  if (s.length < 2) return null;
  const d = s[s.length - 1] - s[0];
  return d <= 12 ? intervalInfo(d) : { ...intervalInfo(mod12(d) || 12), compound: true, semis: d };
}

// --- scales: every scale is major with something removed or flattened ------------------------------------------
export const T_SCALES = [
  { id: 'dur', name: 'durowa', degs: [[1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0]], how: 'punkt wyjścia: 7 dźwięków, kroki C C P C C C P', fits: ['maj', 'maj7', 'maj6'] },
  { id: 'pentaDur', name: 'pentatonika durowa', degs: [[1, 0], [2, 0], [3, 0], [5, 0], [6, 0]], how: 'durowa bez 4 i 7: nic się nie gryzie z akordem', fits: ['maj', 'maj7', 'maj6', 'dom7'] },
  { id: 'miksolidyjska', name: 'miksolidyjska', degs: [[1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, -1]], how: 'durowa z ♭7: skala akordu septymowego', fits: ['dom7'] },
  { id: 'flat3', name: 'pentatonika z ♭3', degs: [[1, 0], [2, 0], [3, -1], [5, 0], [6, 0]], how: 'pentatonika durowa z małą tercją', fits: ['m7', 'dom7'] },
  { id: 'dorycka', name: 'dorycka', degs: [[1, 0], [2, 0], [3, -1], [4, 0], [5, 0], [6, 0], [7, -1]], how: 'durowa z ♭3 i ♭7: jazzowy moll', fits: ['m7', 'min'] },
  { id: 'pentaMoll', name: 'pentatonika molowa', degs: [[1, 0], [3, -1], [4, 0], [5, 0], [7, -1]], how: 'dorycka bez 2 i 6', fits: ['m7', 'min', 'dom7'] },
  { id: 'blues', name: 'bluesowa', degs: [[1, 0], [3, -1], [4, 0], [5, -1], [5, 0], [7, -1]], how: 'pentatonika molowa i ♭5 jako przejście', fits: ['dom7', 'm7', 'min'] },
  { id: 'moll', name: 'molowa naturalna', degs: [[1, 0], [2, 0], [3, -1], [4, 0], [5, 0], [6, -1], [7, -1]], how: 'durowa z ♭3, ♭6 i ♭7: te same dźwięki co tonacja równoległa', fits: ['min', 'm7'] },
  { id: 'harm', name: 'molowa harmoniczna', degs: [[1, 0], [2, 0], [3, -1], [4, 0], [5, 0], [6, -1], [7, 0]], how: 'naturalna z durową 7: daje akord 5⁷', fits: ['min'] },
  { id: 'melodyczna', name: 'molowa melodyczna', degs: [[1, 0], [2, 0], [3, -1], [4, 0], [5, 0], [6, 0], [7, 0]], how: 'durowa z ♭3 (w jazzie tak samo w górę i w dół)', fits: ['min', 'mmaj7'] },
];
export const SCALE_BY_ID = Object.fromEntries(T_SCALES.map((s) => [s.id, s]));
const offsetOf = ([d, a]) => MAJ[d - 1] + a;

/** Scale notes from the root at `base`, one octave (+ the top root when `top`). */
export function scaleNotes(rootPc, id, { base = 60, top = true } = {}) {
  const k = rootKey(rootPc);
  const lo = rootMidi(rootPc, base);
  const out = SCALE_BY_ID[id].degs.map(([d, a]) => {
    const sp = degreeOf(k, d, a);
    return { midi: lo + offsetOf([d, a]), pc: sp.pc, name: sp.name, deg: degLabel(d, a), d, a };
  });
  if (top) out.push({ ...out[0], midi: lo + 12, deg: '8' });
  return out;
}
/** Semitone steps between neighbours, back up to the octave. */
export function scaleSteps(id) {
  const o = SCALE_BY_ID[id].degs.map(offsetOf);
  return o.map((x, i) => (i + 1 < o.length ? o[i + 1] : 12) - x);
}
export const STEP_WORD = { 1: 'P', 2: 'C', 3: '1½' };
/** What is different from major: removed degrees and flattened ones. */
export function diffFromMajor(id) {
  const degs = SCALE_BY_ID[id].degs;
  const removed = [1, 2, 3, 4, 5, 6, 7].filter((d) => !degs.some(([x]) => x === d));
  const altered = degs.filter(([, a]) => a !== 0).map(([d, a]) => degLabel(d, a));
  return { removed, altered };
}
/** Which known scale is exactly this set of semitone offsets? (scale builder) */
export function matchScale(offsets) {
  const want = [...new Set(offsets.map(mod12))].sort((a, b) => a - b).join(',');
  const hit = T_SCALES.find((s) => [...new Set(s.degs.map(offsetOf))].sort((a, b) => a - b).join(',') === want);
  return hit ? hit.id : null;
}

// --- 2. Akord: a stack of numbers with switches ---------------------------------------------------------------
// Each slot of the chord and what it can be; semitones above the root, letter steps (for spelling), role (colour).
export const SLOTS = [
  ['third', 'Tercja', [['3', '3'], ['b3', '♭3'], ['4', 'sus4'], ['2', 'sus2']]],
  ['fifth', 'Kwinta', [['5', '5'], ['b5', '♭5'], ['#5', '♯5'], ['-', 'bez']]],
  ['seventh', 'Septyma', [['-', 'bez'], ['6', '6'], ['b7', '♭7'], ['7', '7'], ['bb7', '𝄫7']]],
  ['top', 'Na górze', [['-', 'nic'], ['9', '9'], ['b9', '♭9'], ['#9', '♯9'], ['13', '13']]],
];
const SEMI = { 3: 4, b3: 3, 4: 5, 2: 2, 5: 7, b5: 6, '#5': 8, 6: 9, b7: 10, 7: 11, bb7: 9, 9: 14, b9: 13, '#9': 15, 13: 21 };
const LT = { 3: 2, b3: 2, 4: 3, 2: 1, 5: 4, b5: 4, '#5': 4, 6: 5, b7: 6, 7: 6, bb7: 6, 9: 8, b9: 8, '#9': 8, 13: 12 };
const ROLE = { 3: '3', b3: '3', 4: '4', 2: '2', 5: '5', b5: '5', '#5': '5', 6: '6', b7: '7', 7: '7', bb7: '7', 9: '9', b9: '9', '#9': '9', 13: '13' };
export const pretty = (v) => String(v).replace('bb', '𝄫').replace('b', '♭').replace('#', '♯');
export const DEFAULT_SPEC = { third: '3', fifth: '5', seventh: '-', top: '-' };

/** Quality id whose intervals are exactly `iv` (sorted), or null. */
export function qualityOf(iv) {
  const want = [...iv].sort((a, b) => a - b).join(',');
  for (const [id, q] of Object.entries(QUALITY)) if ([...q.iv].sort((a, b) => a - b).join(',') === want) return id;
  return null;
}

/** The chord from a switch spec on a root pc: parts (root first), name, quality id (or null). */
export function buildChord(rootPc, spec = DEFAULT_SPEC) {
  const s = { ...DEFAULT_SPEC, ...spec };
  const k = rootKey(rootPc);
  const root = spellPc(k.li, rootPc);
  const parts = [{ v: '1', iv: 0, role: '1', label: '1', name: root.name, pc: root.pc }];
  for (const slot of ['third', 'fifth', 'seventh', 'top']) {
    const v = s[slot];
    if (!v || v === '-') continue;
    const sp = spellPc(k.li + LT[v], rootPc + SEMI[v]);
    parts.push({ v, iv: SEMI[v], role: ROLE[v], label: pretty(v), name: sp.name, pc: sp.pc });
  }
  const iv = parts.map((p) => p.iv);
  const q = qualityOf(iv);
  const name = q ? root.name + QUALITY[q].sym : `${root.name} (${parts.map((p) => p.label).join(' ')})`;
  return { root, parts, iv, quality: q, name };
}

/** A spec from a quality id (for the examples): the switches that make that chord, or null. */
export function specOf(q) {
  const iv = QUALITY[q] && QUALITY[q].iv;
  if (!iv) return null;
  const opts = SLOTS.map(([slot, , vals]) => [slot, vals.map(([v]) => v)]);
  const pick = (slot, vals) => vals.find((v) => v !== '-' && iv.includes(SEMI[v]) && !(slot === 'seventh' && v === '6' && q === 'dim7')) || '-';
  const spec = Object.fromEntries(opts.map(([slot, vals]) => [slot, pick(slot, vals)]));
  if (q === 'dim7') spec.seventh = 'bb7';
  const got = buildChord(0, spec);
  return got.quality === q ? spec : null;
}

// The chain of the five seventh chords: each one flattens one more note.
export const SEVENTH_CHAIN = [
  { q: 'maj7', spec: { third: '3', fifth: '5', seventh: '7' }, step: '' },
  { q: 'dom7', spec: { third: '3', fifth: '5', seventh: 'b7' }, step: '♭7' },
  { q: 'm7', spec: { third: 'b3', fifth: '5', seventh: 'b7' }, step: '♭3' },
  { q: 'm7b5', spec: { third: 'b3', fifth: 'b5', seventh: 'b7' }, step: '♭5' },
  { q: 'dim7', spec: { third: 'b3', fifth: 'b5', seventh: 'bb7' }, step: '𝄫7' },
];

/** MIDI notes of a chord (intervals iv on root pc) in an inversion, close, from about `base`. */
export function voiceInversion(rootPc, iv, inv = 0, base = 60) {
  const order = iv.slice(inv).concat(iv.slice(0, inv));
  let m = rootMidi(rootPc + order[0], base);
  const out = [m];
  for (const x of order.slice(1)) {
    let n = m + 1;
    while (mod12(n) !== mod12(rootPc + x)) n++;
    out.push(n); m = n;
  }
  return out;
}
export const INV_NAMES = ['postać zasadnicza', '1. przewrót', '2. przewrót', '3. przewrót'];
/** What is at the bottom of an inversion, as a word. */
export function bottomWord(inv) { return ['pryma na dole', 'tercja na dole', 'kwinta na dole', 'septyma na dole'][inv] || ''; }
/** Slash name: chord over a bass note, e.g. F/C. */
export function slashName(name, bassName) { return bassName ? `${name}/${bassName}` : name; }

// --- 3. Tonacja: the family on the degrees ------------------------------------------------------------------------
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];
/** Seven chords of the key on a root (major or minor), triads or sevenths, with function and Roman numeral. */
export function familyOf(rootPc, mode = 'major', sevenths = false) {
  const k = rootKey(rootPc, mode);
  return family(k, sevenths).map((c, i) => {
    const minorish = ['min', 'm7', 'm7b5', 'dim', 'dim7', 'm6', 'm9'].includes(c.quality);
    const rn = ROMAN[i];
    const mark = c.quality === 'dim' ? '°' : c.quality === 'm7b5' ? 'ø' : '';
    return { chord: c, name: c.name, number: c.number, roman: (minorish ? rn.toLowerCase() : rn) + mark, fn: fnOf(k, c), quality: c.quality };
  });
}
/** The circle: 12 major keys clockwise from C, with their relative minor and key signature. */
export function wheel() {
  return WHEEL_MAJOR.map((_, i) => {
    const k = keyAt(i, 'major');
    const m = keyAt(i, 'minor');
    const sig = keySignature(k);
    return { i, pc: k.tonicPc, major: keyName(k), minor: keyName(m), minorPc: m.tonicPc, count: sig.count, sign: sig.sign, notes: sig.notes };
  });
}
export const relativeMinorPc = (pc) => mod12(pc - 3);
void WHEEL_MINOR;

// --- 4. Ruch: progressions as numbers ----------------------------------------------------------------------------
// steps: [degree, alteration, quality, beats, bass (semitones above root, optional)]
export const PROGS = [
  { id: 'v1', group: 'Kadencje', name: '5⁷ → 1', mode: 'major', steps: [[5, 0, 'dom7', 4], [1, 0, 'maj', 4]], say: 'Najmocniejszy ruch w muzyce: napięcie wraca do domu.' },
  { id: 'v1sus', group: 'Kadencje', name: '5⁷sus4 → 1', mode: 'major', steps: [[5, 0, 'dom7sus4', 4], [1, 0, 'maj7', 4]], say: 'Ta sama kadencja, nowocześniej: kwarta zamiast tercji, a dom jako maj7.' },
  { id: 'sec', group: 'Kadencje', name: '1 → 1⁷ → 4', mode: 'major', steps: [[1, 0, 'maj', 4], [1, 0, 'dom7', 4, 4], [4, 0, 'maj', 8]], say: 'Dom zamienia się na chwilę w dominantę i pcha do 4. Bas idzie krokiem w górę.' },
  { id: 'ii-v-i', group: 'Jazz', name: '2m7 → 5⁷ → 1maj7', mode: 'major', steps: [[2, 0, 'm7', 4], [5, 0, 'dom7', 4], [1, 0, 'maj7', 8]], say: 'Najczęstszy ciąg w jazzie: kadencja z akordem 2m przed piątką. Prymy idą kwartami w górę.' },
  { id: 'ii-v-i-short', group: 'Jazz', name: '2–5–1 krótkie', mode: 'major', steps: [[2, 0, 'm7', 2], [5, 0, 'dom7', 2], [1, 0, 'maj7', 4]], say: 'To samo po dwa uderzenia: tak 2–5–1 brzmi w środku standardów.' },
  { id: 'ii-v-i-moll', group: 'Jazz', name: '2ø → 5⁷♭9 → 1m', mode: 'minor', steps: [[2, 0, 'm7b5', 4], [5, 0, 'dom7b9', 4], [1, 0, 'm7', 8]], say: 'Molowe 2–5–1: na 2 akord półzmniejszony, na 5 dominanta z ostrą noną.' },
  { id: 'turn', group: 'Jazz', name: '1 → 6m → 2m → 5⁷', mode: 'major', steps: [[1, 0, 'maj7', 4], [6, 0, 'm7', 4], [2, 0, 'm7', 4], [5, 0, 'dom7', 4]], say: 'Turnaround: kółko po kwintach z powrotem do domu. Grane w kółko daje cały standard.' },
  { id: 'turnDim', group: 'Jazz', name: '1 → ♯1°7 → 2m → 5⁷', mode: 'major', steps: [[1, 0, 'maj6', 4], [1, 1, 'dim7', 4], [2, 0, 'm7', 4], [5, 0, 'dom7', 4]], say: 'Akord zmniejszony zamiast 6m: bas idzie półtonami w górę.' },
  { id: 'bridge', group: 'Jazz', name: '3⁷ → 6⁷ → 2⁷ → 5⁷', mode: 'major', steps: [[3, 0, 'dom7', 4], [6, 0, 'dom7', 4], [2, 0, 'dom7', 4], [5, 0, 'dom7', 4]], say: 'Most z rhythm changes: same dominanty, każda prowadzi do następnej, aż do 5.' },
  { id: 'vamp14', group: 'Wampy', name: '1 ↔ 4', mode: 'major', steps: [[1, 0, 'maj', 4], [4, 0, 'maj', 4]], say: 'Dwa akordy z jednej tonacji: jedna skala pasuje do obu.' },
  { id: 'vamp15', group: 'Wampy', name: '1 ↔ 5⁷', mode: 'major', steps: [[1, 0, 'maj', 4], [5, 0, 'dom7', 4]], say: 'Dom i napięcie na zmianę.' },
  { id: 'vamp12', group: 'Wampy', name: '1 ↔ 2m', mode: 'major', steps: [[1, 0, 'maj', 4], [2, 0, 'min', 4]], say: 'Dur i moll o cały ton wyżej, oba z tej samej skali.' },
  { id: 'vampMoll', group: 'Wampy', name: '1m7 ↔ 4⁷', mode: 'minor', steps: [[1, 0, 'm7', 4], [4, 0, 'dom7', 4]], say: 'Molowy wamp dorycki: skala dorycka pasuje do obu akordów.' },
  { id: 'line', group: 'Bas', name: 'Opadający głos w mollu', mode: 'minor', steps: [[1, 0, 'min', 4], [1, 0, 'mmaj7', 4, 11], [1, 0, 'm7', 4, 10], [1, 0, 'm6', 4, 9]], say: 'Akord stoi, a jeden głos (w basie) schodzi półtonami: 1 → 7 → ♭7 → 6.' },
  { id: 'blues', group: 'Formy', form: true, name: 'Blues 12 taktów', mode: 'major', steps: [[1, 0, 'dom7', 16], [4, 0, 'dom7', 8], [1, 0, 'dom7', 8], [5, 0, 'dom7', 4], [4, 0, 'dom7', 4], [1, 0, 'dom7', 4], [5, 0, 'dom7', 4]], say: 'Trzy frazy po 4 takty, wszystkie akordy z ♭7. Ostatni takt (5⁷) odsyła na początek.' },
  { id: 'bluesQuick', group: 'Formy', form: true, name: 'Blues z szybką czwórką', mode: 'major', steps: [[1, 0, 'dom7', 4], [4, 0, 'dom7', 4], [1, 0, 'dom7', 8], [4, 0, 'dom7', 8], [1, 0, 'dom7', 8], [5, 0, 'dom7', 4], [4, 0, 'dom7', 4], [1, 0, 'dom7', 4], [5, 0, 'dom7', 4]], say: 'Czwórka już w 2. takcie, potem jak zwykle.' },
  { id: 'bluesJazz', group: 'Formy', form: true, name: 'Blues jazzowy', mode: 'major', steps: [[1, 0, 'dom7', 4], [4, 0, 'dom7', 4], [1, 0, 'dom7', 4], [5, 0, 'm7', 2], [1, 0, 'dom7', 2], [4, 0, 'dom7', 4], [4, 1, 'dim7', 4], [1, 0, 'dom7', 4], [6, 0, 'dom7', 4], [2, 0, 'm7', 4], [5, 0, 'dom7', 4], [1, 0, 'dom7', 2], [6, 0, 'dom7', 2], [2, 0, 'm7', 2], [5, 0, 'dom7', 2]], say: 'Ten sam szkielet z dodatkami: 2–5 do czwórki, zmniejszony, 6⁷ przed 2m i turnaround na końcu.' },
];
export const PROG_BY_ID = Object.fromEntries(PROGS.map((p) => [p.id, p]));
export const PROG_GROUPS = [...new Set(PROGS.map((p) => p.group))];

/** Chords of a progression on a root (the tonic): [{chord, beats, bassPc, name, number, fn, start}]. */
export function progChords(rootPc, id) {
  const p = PROG_BY_ID[id];
  const k = rootKey(rootPc, p.mode);
  let t = 0;
  return p.steps.map(([d, a, q, beats, bass]) => {
    const r = degreeOf(k, d, a);
    const c = makeChord(r.li, r.pc, q);
    const bassPc = bass != null ? mod12(r.pc + bass) : null;
    const bassName = bassPc != null ? (c.tones.find((x) => x.pc === bassPc) || spellPc(r.li + 6, bassPc)).name : null;
    const out = { chord: c, beats, start: t, bassPc, name: slashName(c.name, bassName), number: degLabel(d, a) + (QUALITY[q].num || ''), fn: fnOf(k, c), d, a, q };
    t += beats;
    return out;
  });
}
export function progBeats(chords) { return chords.reduce((s, c) => s + c.beats, 0); }

/** How the root moves from one chord to the next, in words. */
export function rootMotion(a, b) {
  const up = mod12(b.chord.root.pc - a.chord.root.pc);
  return {
    0: 'stoi', 5: 'kwarta w górę: mocny krok', 7: 'kwinta w górę', 1: 'półton w górę', 11: 'półton w dół', 2: 'cały ton w górę', 10: 'cały ton w dół',
    3: 'tercja mała w górę', 4: 'tercja wielka w górę', 8: 'tercja wielka w dół', 9: 'tercja mała w dół', 6: 'tryton',
  }[up];
}

/** pc of a chord's role ('1','3','5','7','9','13'), computed when the chord does not have it. */
export function rolePc(c, role) {
  const i = c.roles.indexOf(role);
  if (i >= 0) return c.tones[i].pc;
  const r = c.root.pc;
  if (role === '7' && c.roles.includes('6')) return c.tones[c.roles.indexOf('6')].pc;
  if (role === '3' && c.roles.includes('4')) return c.tones[c.roles.indexOf('4')].pc;
  if (role === '3' && c.roles.includes('2')) return c.tones[c.roles.indexOf('2')].pc;
  return mod12(r + ({ 1: 0, 3: 4, 5: 7, 7: /maj/.test(c.quality) ? 11 : 10, 9: 2, 13: 9 }[role] ?? 0));
}

/** Semitone moves of the guide tones (3 and 7) from chord a to chord b: [{from, to, step}] with |step| ≤ 2. */
export function guideMoves(a, b) {
  // only tones the chords really have: a triad has no 7 (1.23: Cm → Cm(maj7)/B moved "B♭ → B", but Cm has no B♭);
  // when the first chord has no 7, its root may be the voice that walks onto the next chord's 7 (the line cliché)
  const has7 = (c) => hasSeventh(c) || c.roles.includes('6');
  const out = [];
  for (const ra of has7(a.chord) ? ['3', '7'] : ['3', '1']) {
    const pa = rolePc(a.chord, ra);
    let best = null;
    for (const rb of has7(b.chord) ? ['3', '7'] : ['3']) {
      if (ra === '1' && rb !== '7') continue;
      const pb = rolePc(b.chord, rb);
      const step = ((mod12(pb - pa) + 6) % 12) - 6;
      if (Math.abs(step) <= 2 && (!best || Math.abs(step) < Math.abs(best.step))) best = { from: ra, to: rb, step, a: nameOfPc(a.chord, pa), b: nameOfPc(b.chord, pb) };
    }
    if (best) out.push(best);
  }
  return out;
}
function nameOfPc(c, pc) {
  const t = c.tones.find((x) => x.pc === pc);
  return t ? t.name : spellPc(c.root.li + 6, pc).name;
}

// --- 5. Układ: ways to voice a progression -----------------------------------------------------------------------
export const VOICINGS = [
  ['pelne', 'Pełne akordy', 'Każdy akord w postaci zasadniczej. Ręka skacze.'],
  ['blisko', 'Przewroty najbliżej', 'Każdy akord w przewrocie najbliżej poprzedniego. Ruszają się 1–2 palce.'],
  ['shell', 'Shell: pryma + 3 albo 7', 'Dwa dźwięki: pryma na dole i tercja albo septyma. Na zmianę R3 i R7.'],
  ['tryton', 'Tylko 3 i 7', 'Dwa najważniejsze dźwięki (guide tones). Przy 2–5–1 rusza się po jednym.'],
  ['rootless', 'Bez prymy', 'Trzy dźwięki bez prymy: 7–3–5 albo 3–7–9. Prymę gra bas.'],
  ['dwie', 'Dwie ręce', 'Lewa: pryma + 7. Prawa: 3 i 5 (albo 9). Pełne, otwarte brzmienie.'],
];
const cost = (a, b) => {
  if (!b) return 0;
  if (a.length === b.length) { const x = [...a].sort((p, q) => p - q), y = [...b].sort((p, q) => p - q); return x.reduce((s, n, i) => s + Math.abs(n - y[i]), 0); }
  const avg = (v) => v.reduce((s, n) => s + n, 0) / v.length;
  return Math.abs(avg(a) - avg(b)) * Math.max(a.length, b.length);
};
/** Place pcs bottom-up (each above the previous), starting at or above lo. */
function stack(pcs, lo) {
  const out = [rootMidi(pcs[0], lo)];
  for (const pc of pcs.slice(1)) { let m = out[out.length - 1] + 1; while (mod12(m) !== mod12(pc)) m++; out.push(m); }
  return out;
}
function bestOf(orders, prev, lo, hi, center) {
  let best = null;
  for (const o of orders) for (let base = lo; base < lo + 12; base++) {
    if (mod12(base) !== mod12(o[0])) continue;
    const v = stack(o, base);
    if (v[v.length - 1] > hi) continue;
    const c = prev ? cost(v, prev) : Math.abs(v.reduce((s, n) => s + n, 0) / v.length - center);
    if (!best || c < best.c) best = { v, c };
  }
  return best ? best.v : stack(orders[0], lo);
}
const rotations = (a) => a.map((_, i) => a.slice(i).concat(a.slice(0, i)));
const hasSeventh = (c) => c.roles.includes('7') || c.roles.includes('6');
function rootlessOrders(c) {
  const p = (r) => rolePc(c, r);
  if (!hasSeventh(c)) return rotations(c.tones.map((t) => t.pc)).map((o) => o);
  if (/^dom|^7|alt/.test(c.quality) || c.quality === 'dom7') return [[p('7'), p('3'), p('13')], [p('3'), p('7'), p('9')]];
  if (c.quality === 'm7b5' || c.quality === 'dim7') return [[p('7'), p('3'), p('5')], [p('3'), p('5'), p('7')]];
  return [[p('7'), p('3'), p('5')], [p('3'), p('7'), p('9')]];
}
const LOW_ROOT = (pc, prev) => {
  const cands = [rootMidi(pc, 36), rootMidi(pc, 36) + 12].filter((m) => m <= 47);
  return prev == null ? cands.find((m) => m >= 40) || cands[0] : cands.reduce((b, m) => (Math.abs(m - prev) < Math.abs(b - prev) ? m : b), cands[0]);
};

/** Voice every chord of a progression: [{notes, lh, rh, roles, moved}] (notes = all, sorted). */
export function voiceProg(chords, mode = 'blisko') {
  const out = [];
  let prev = null, prevRoot = null, prevUp = null, prevRh = null;
  for (const x of chords) {
    const c = x.chord;
    const bassPc = x.bassPc != null ? x.bassPc : c.root.pc;
    let lh = [], rh = [];
    if (mode === 'pelne') {
      lh = stack(c.tones.map((t) => t.pc).slice(0, 4), 48);
      if (x.bassPc != null && x.bassPc !== c.root.pc) lh = [rootMidi(bassPc, 36), ...lh];
    } else if (mode === 'blisko') {
      const pcs = c.tones.map((t) => t.pc).slice(0, 4);
      lh = bestOf(rotations(pcs), prev && prev.filter((n) => n >= 46), 46, 67, 57);
      if (x.bassPc != null) { const b = LOW_ROOT(bassPc, prevRoot); lh = [b, ...lh]; prevRoot = b; }
    } else if (mode === 'shell' || mode === 'dwie') {
      const r = LOW_ROOT(bassPc, prevRoot); prevRoot = r;
      const ups = (mode === 'dwie' && hasSeventh(c) ? ['7'] : hasSeventh(c) ? ['3', '7'] : ['3', '5']).map((role) => { let m = r + 1; while (mod12(m) !== rolePc(c, role)) m++; return m; });
      const up = prevUp == null ? ups[ups.length - 1] : ups.reduce((b, m) => (Math.abs(m - prevUp) < Math.abs(b - prevUp) ? m : b), ups[0]);
      prevUp = up; lh = [r, up];
      if (mode === 'dwie') {
        const top = hasSeventh(c) ? [rolePc(c, '3'), rolePc(c, '5')] : [rolePc(c, '3'), rolePc(c, '1')];
        rh = bestOf([top, [top[1], top[0]]], prevRh, 58, 76, 65); prevRh = rh;
      }
    } else if (mode === 'tryton') {
      const p3 = rolePc(c, '3'), p7 = rolePc(c, hasSeventh(c) ? '7' : '5');
      lh = bestOf([[p3, p7], [p7, p3]], prev, 50, 64, 57);
    } else if (mode === 'rootless') {
      lh = bestOf(rootlessOrders(c), prev, 50, 66, 58);
    }
    const notes = [...lh, ...rh].sort((a, b) => a - b);
    const moved = prev ? movedCount(prev, notes) : null;
    const roles = notes.map((n) => roleOfNote(c, n, bassPc));
    out.push({ notes, lh, rh, roles, moved });
    prev = notes;
  }
  return out;
}
export function movedCount(a, b) {
  if (a.length !== b.length) return Math.max(a.length, b.length);
  const x = [...a].sort((p, q) => p - q), y = [...b].sort((p, q) => p - q);
  return x.filter((n, i) => n !== y[i]).length;
}
export function roleOfNote(c, midi, bassPc = null) {
  const pc = mod12(midi);
  const i = c.tones.findIndex((t) => t.pc === pc);
  if (i >= 0) return c.roles[i];
  if (pc === mod12(c.root.pc + 2) || pc === mod12(c.root.pc + 1) || pc === mod12(c.root.pc + 3)) return '9';
  if (pc === mod12(c.root.pc + 9)) return '13';
  if (bassPc != null && pc === bassPc) return 'bas';
  return '';
}

// --- 6. Nad akordem: which notes sound how over a chord ------------------------------------------------------------
export const OVER = [['maj7', 'maj7 (dom)'], ['dom7', '7 (napięcie)'], ['m7', 'm7 (moll)']];
export const TENSION = {
  akord: { name: 'dźwięk akordu', say: 'zawsze bezpieczny, dobry na „raz” i na koniec frazy', css: 'var(--good)' },
  barwa: { name: 'barwa', say: 'ładne napięcie (9, 13…), można na nim stanąć', css: 'var(--role-5)' },
  blues: { name: 'bluesowy / ostry', say: 'mocny kolor (♭3, ♭5, ♭9, ♯9): krótko, w przejściu', css: 'var(--role-7)' },
  unikany: { name: 'unikany', say: 'gryzie się z akordem: tylko w przejściu, nie na „raz”', css: 'var(--warn)' },
  obcy: { name: 'spoza skali', say: 'obcy dźwięk: tylko jako szybkie przejście', css: 'var(--bad)' },
};
/** Category of a note `semis` above the root of a chord type (maj7 / dom7 / m7, also triads). */
export function tensionOf(q, semis) {
  const s = mod12(semis);
  const iv = new Set((QUALITY[q] ? QUALITY[q].iv : [0, 4, 7]).map(mod12));
  if (iv.has(s)) return 'akord';
  const minor = iv.has(3) && !iv.has(4);
  const dom = iv.has(10) && iv.has(4);
  if (dom) return { 2: 'barwa', 9: 'barwa', 5: 'unikany', 3: 'blues', 6: 'blues', 1: 'blues', 8: 'blues' }[s] || 'obcy';
  if (minor) return { 2: 'barwa', 5: 'barwa', 9: 'barwa', 6: 'blues', 8: 'unikany' }[s] || 'obcy';
  return { 2: 'barwa', 9: 'barwa', 11: 'barwa', 5: 'unikany', 3: 'blues', 6: 'blues' }[s] || 'obcy';
}
/** Scale notes over a chord type, two octaves from `base`, each with its category. */
export function scaleOver(rootPc, scaleId, q, base = 60) {
  const one = scaleNotes(rootPc, scaleId, { base, top: false });
  const two = [...one, ...one.map((n) => ({ ...n, midi: n.midi + 12 }))];
  two.push({ ...one[0], midi: one[0].midi + 24 });
  return two.map((n) => ({ ...n, kind: tensionOf(q, n.midi - one[0].midi) }));
}
/** Scales that fit a chord type, the closest first. */
export function scalesFor(q) {
  const order = { maj7: ['dur', 'pentaDur'], dom7: ['miksolidyjska', 'pentaDur', 'blues', 'flat3'], m7: ['dorycka', 'pentaMoll', 'flat3', 'blues'] }[q] || ['dur'];
  return order;
}

// --- 7. Rytm -----------------------------------------------------------------------------------------------------
// Hits in beats over two bars of 4/4 (0..8). A .5 is the off-beat ("i"), played later when it swings.
export const RHYTHMS = [
  { id: 'raz', name: 'Na „raz”', hits: [0, 4], say: 'Akord na pierwszą miarę taktu. Spokojnie, ale sztywno.' },
  { id: 'raz3', name: 'Na 1 i 3', hits: [0, 2, 4, 6], say: 'Dwa razy w takcie, razem ze stopą. Dalej wszystko na uderzeniu.' },
  { id: 'onoff', name: 'On-off', hits: [0, 1.5, 4, 5.5], say: 'Pierwszy akord na „raz”, drugi pomiędzy 2 a 3 („dwa i”). Tu zaczyna się groove.' },
  { id: 'offon', name: 'Off-on', hits: [0.5, 2, 4.5, 6], say: 'Pierwszy akord tuż po „raz” („raz i”), drugi na 3.' },
  { id: 'mix', name: 'Off-on + on-off', hits: [0.5, 2, 4, 5.5], say: 'Dwa takty: najpierw off-on, potem on-off. Brzmi jak prawdziwy pianista.' },
  { id: 'push', name: 'Pchnięty akord', hits: [0, 3.5, 6], say: 'Akord następnego taktu przychodzi pół uderzenia wcześniej, na „cztery i”. Lewa ręka zostaje na miejscu.' },
];
export const RHYTHM_BY_ID = Object.fromEntries(RHYTHMS.map((r) => [r.id, r]));
/** Where an off-beat falls: straight = 0.5 of the beat, full swing = 2/3. swing: 0..1. */
export function swingFrac(swing) { return 0.5 + Math.max(0, Math.min(1, swing)) * (2 / 3 - 0.5); }
export function hitTime(beat, swing) {
  const b = Math.floor(beat), f = beat - b;
  return b + (Math.abs(f - 0.5) < 1e-6 ? swingFrac(swing) : f);
}
// Metres: beats in a bar, each divided into `sub` (6/8 and 12/8 = beats of three eighths).
export const METERS = [
  { id: '4/4', beats: 4, sub: 2, say: 'Cztery uderzenia, każde na dwie ósemki.' },
  { id: '3/4', beats: 3, sub: 2, say: 'Trzy uderzenia: walc. Akcent na „raz”.' },
  { id: '6/8', beats: 2, sub: 3, say: 'Te same sześć ósemek co w 3/4, ale w dwóch grupach po trzy: dwa duże uderzenia.' },
  { id: '12/8', beats: 4, sub: 3, say: 'Cztery uderzenia, każde na trzy: wolny swing, gospel, soul.' },
];
export const METER_BY_ID = Object.fromEntries(METERS.map((m) => [m.id, m]));
/** Clicks of a metre for one bar: [{at (beats), accent: 2 bar start / 1 beat / 0 subdivision}]. */
export function meterClicks(id) {
  const m = METER_BY_ID[id];
  const out = [];
  for (let b = 0; b < m.beats; b++) for (let s = 0; s < m.sub; s++) out.push({ at: b + s / m.sub, accent: b === 0 && s === 0 ? 2 : s === 0 ? 1 : 0 });
  return out;
}

// --- 8. Bas i akompaniament ------------------------------------------------------------------------------------------
export const BASS = [
  ['pryma', 'Pryma', 'Sama pryma na początku taktu. Od tego zaczyna się każdy akompaniament.'],
  ['twofeel', 'Two-feel', 'Dwa dźwięki w takcie: pryma na 1, kwinta na 3. Luźno, pasuje do swingu i latin.'],
  ['walk', 'Walking', 'Cztery ćwierćnuty: 1, 3, 5, a na koniec dojście półtonem do następnej prymy.'],
  ['walkScale', 'Walking skalą', 'Cztery ćwierćnuty po skali: 1, 2, 3, dojście półtonem.'],
  ['latin', 'Latin', 'Bossa: pryma, kwinta, kwinta, a ostatnia ósemka zapowiada następny akord.'],
];
export const COMP = [['brak', 'Bez prawej'], ['guide', 'Prawa: 3 i 7'], ['akordy', 'Prawa: akordy bez prymy']];

/** Segments of at most one bar: [{ci, start, len}] (a chord over two bars gives two segments). */
export function segments(chords, beatsPerBar = 4) {
  const out = [];
  chords.forEach((c, ci) => {
    let t = c.start;
    const end = c.start + c.beats;
    while (t < end) { const barEnd = (Math.floor(t / beatsPerBar) + 1) * beatsPerBar; const e = Math.min(end, barEnd); out.push({ ci, start: t, len: e - t }); t = e; }
  });
  return out;
}

/** The bass line: [{beat, len, midi, role}] (role: '1','3','5','2','→' for an approach note). */
export function bassLine(chords, pattern = 'twofeel') {
  const seg = segments(chords);
  const roots = [];
  let prev = null;
  for (const s of seg) {
    const x = chords[s.ci];
    const pc = x.bassPc != null ? x.bassPc : x.chord.root.pc;
    const r = LOW_ROOT(pc, prev); roots.push(r); prev = r;
  }
  const out = [];
  seg.forEach((s, i) => {
    const c = chords[s.ci].chord;
    const r = roots[i];
    const next = roots[(i + 1) % roots.length];
    const third = r + mod12(rolePc(c, '3') - c.root.pc);
    const fifth5 = r + mod12(rolePc(c, '5') - c.root.pc);
    const fifth = fifth5 > 52 || (r >= 43 && fifth5 - 12 >= 31) ? fifth5 - 12 : fifth5;
    const n = (beat, len, midi, role) => out.push({ beat: s.start + beat, len, midi, role });
    // a semitone below or above the next root, the nearer one, never the note just played
    const approach = (from) => [next - 1, next + 1].filter((m) => m !== from).reduce((b, m) => (Math.abs(m - from) < Math.abs(b - from) ? m : b));
    if (pattern === 'pryma') n(0, s.len, r, '1');
    else if (pattern === 'twofeel') { if (s.len >= 4) { n(0, 2, r, '1'); n(2, 2, fifth, '5'); } else n(0, s.len, r, '1'); }
    else if (pattern === 'walk' || pattern === 'walkScale') {
      if (s.len >= 4) {
        // up from a low root, down from a higher one: the line stays in the bass register
        const down = r > 41;
        const sev = r - (12 - mod12(rolePc(c, '7') - c.root.pc));
        const mid = pattern === 'walk'
          ? (down ? [[fifth5 - 12, '5'], [third - 12, '3']] : [[third, '3'], [fifth5, '5']])
          : (down ? [[sev, '7'], [r - 3, '6']] : [[r + 2, '2'], [third, '3']]);
        n(0, 1, r, '1'); n(1, 1, mid[0][0], mid[0][1]); n(2, 1, mid[1][0], mid[1][1]); n(3, 1, approach(mid[1][0]), '→');
      } else if (s.len >= 2) { n(0, 1, r, '1'); n(1, s.len - 1, approach(r), '→'); }
      else n(0, s.len, r, '1');
    } else if (pattern === 'latin') {
      if (s.len >= 4) { n(0, 1.5, r, '1'); n(1.5, 0.5, fifth, '5'); n(2, 1.5, fifth, '5'); n(3.5, 0.5, next, '→'); }
      else { n(0, 1.5, r, '1'); n(1.5, s.len - 1.5, fifth, '5'); }
    }
  });
  return out;
}

/** Right hand hits over the chords: [{beat, len, notes}] with a rhythm pattern (over two-bar cycles). */
export function compHits(chords, comp = 'guide', rhythm = 'onoff') {
  if (comp === 'brak') return [];
  const total = progBeats(chords);
  const vs = voiceProg(chords, comp === 'guide' ? 'tryton' : 'rootless').map((v) => v.notes.map((n) => (n < 55 ? n + 12 : n)));
  const hits = RHYTHM_BY_ID[rhythm].hits;
  const out = [];
  for (let cyc = 0; cyc < total; cyc += 8) {
    hits.forEach((h, i) => {
      const beat = cyc + h;
      if (beat >= total) return;
      const nextH = i + 1 < hits.length ? cyc + hits[i + 1] : cyc + 8;
      const ci = chords.findIndex((c) => beat >= c.start - 0.5 && beat < c.start + c.beats - 0.5);
      const at = ci < 0 ? chords.length - 1 : ci;
      out.push({ beat, len: Math.min(nextH, total) - beat, notes: vs[at], ci: at });
    });
  }
  return out;
}

// --- checking what you play ---------------------------------------------------------------------------------------------
/** Does the held set match a chord task? {pcs, bass?} → {ok, missing, extra, bassOk}. */
export function checkChord(task, held) {
  const s = [...new Set(held)].sort((a, b) => a - b);
  const pcs = new Set(s.map(mod12));
  const want = new Set(task.pcs.map(mod12));
  const missing = [...want].filter((p) => !pcs.has(p));
  const extra = [...pcs].filter((p) => !want.has(p));
  const bassOk = task.bass == null || (s.length > 0 && mod12(s[0]) === mod12(task.bass));
  return { ok: s.length > 0 && !missing.length && !extra.length && bassOk, missing, extra, bassOk };
}
/** An interval task: any two held notes `semis` apart (exactly). */
export function checkInterval(semis, held) {
  const s = [...new Set(held)];
  for (const a of s) for (const b of s) if (b - a === semis) return true;
  return false;
}
/** Progress marks: rec.seen / rec.played = {id: day}. */
export function mark(rec, kind, id, day) {
  rec[kind] = rec[kind] || {};
  const was = !!rec[kind][id];
  rec[kind][id] = day;
  return !was;
}

// --- sound: MIDI events (piano; bus.play moves channel 1 to the trainer's channel 3) ---------------------------------
export function chordEvents(notes, { at = 0, len = 1.6, vel = 70, arp = 0 } = {}) {
  const ev = [];
  notes.forEach((n, i) => { const t = at + i * arp; ev.push({ t, m: [0x90, n, vel] }, { t: at + len, m: [0x80, n, 0] }); });
  return ev;
}
export function seqEvents(notes, { step = 0.42, vel = 72, len = 0.38, at = 0 } = {}) {
  const ev = [];
  notes.forEach((n, i) => { const t = at + i * step; ev.push({ t, m: [0x90, n, vel] }, { t: t + len, m: [0x80, n, 0] }); });
  return ev;
}
/** A progression with a voicing and a bass line at a tempo: events + bar times (s). */
export function progEvents(chords, { mode = 'blisko', bass = 'pryma', comp = 'brak', rhythm = 'onoff', tempo = 92, swing = 0 } = {}) {
  const sp = 60 / tempo;
  const ev = [];
  const T = (beat) => hitTime(beat, swing) * sp;
  if (comp === 'brak') {
    const vs = voiceProg(chords, mode);
    chords.forEach((c, i) => {
      ev.push(...chordEvents(vs[i].notes, { at: c.start * sp, len: c.beats * sp - 0.05, vel: 66 }));
    });
  } else {
    for (const h of compHits(chords, comp, rhythm)) ev.push(...chordEvents(h.notes, { at: T(h.beat), len: Math.max(0.12, h.len * sp - 0.06), vel: 64 }));
  }
  if (bass !== 'brak') for (const b of bassLine(chords, bass)) ev.push({ t: T(b.beat), m: [0x90, b.midi, 80] }, { t: T(b.beat) + b.len * sp - 0.04, m: [0x80, b.midi, 0] });
  return { events: ev.sort((a, b) => a.t - b.t), seconds: progBeats(chords) * sp, beat: sp };
}
