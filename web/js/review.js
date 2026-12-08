// Przegląd sesji (2.2, C2): "to zagrałeś i dlatego tak brzmi". Pure: no DOM, tests in review.test.js.
//
// From one fragment of your free playing ([[pitch, t, dur, vel]], seconds from its start, plus the sustain pedal):
// the key, the chords in time (name, number in the key, function, how you voiced them), the notes outside each
// chord with their job (passing, neighbour, approach, colour, blue note…), the tempo and the eighths' feel, and ONE
// thing to try. The harmony engine is the one the whole Trener uses (chords.identify, detectKey); this file only adds
// what a whole fragment needs: where one chord ends and the next begins, and what the other notes are doing.
//
// Honest by design: when a stretch is too thin to name (one line, no bass), it says so instead of guessing.

import { identify, detectKey } from './chords.js';
import { keyName, nameInKey, QUALITY } from './theory.js';
import { fnOf } from './colors.js';
import { tensionOf } from './teoria.js';
import { estimateTempo } from './spartito/notes.js';

export const REVIEW_V = 2;   // 2 (08.12, W2 on your playing): runs and clusters are lines, sus needs its fifth, unsure chords marked
export const UNSURE = 0.75;  // below this fit a named chord is shown with „?” (W2 08.12: most wrong names on your playing, 3% of clean chords)                 // bump when the analysis changes: stored analyses are redone
const ATTACK = 0.06;                       // onsets closer than this are one attack (a chord is rarely exact)
const MIN_SEG = 0.3;                       // a stretch shorter than this joins its neighbour
const FIT_MIN = 0.35;                      // below this no chord is named (a clean triad scores about 0.95)
const mod12 = (n) => ((n % 12) + 12) % 12;

/** Sounding time of each note: the sustain pedal holds a released key until the pedal comes up. */
export function sounding(notes, pedal = []) {
  const ups = [], downs = [];
  let down = false;
  for (const [t, v] of [...pedal].sort((a, b) => a[0] - b[0])) {
    if (v >= 64 && !down) { downs.push(t); down = true; }
    if (v < 64 && down) { ups.push(t); down = false; }
  }
  if (down) ups.push(Infinity);
  return notes.map(([p, t, d, v]) => {
    let end = t + d;
    for (let i = 0; i < downs.length; i++) if (downs[i] <= end && ups[i] > end) { end = Math.min(ups[i], end + 8); break; }
    return { p, t, end, d, v };
  });
}

/** Attacks: groups of onsets within ATTACK s. [{t, notes: [i...]}] */
function attacks(ns) {
  const order = ns.map((n, i) => i).sort((a, b) => ns[a].t - ns[b].t);
  const out = [];
  for (const i of order) {
    const last = out[out.length - 1];
    if (last && ns[i].t - last.t <= ATTACK) last.notes.push(i);
    else out.push({ t: ns[i].t, notes: [i] });
  }
  return out;
}

/** The lowest note sounding at time t (the bass the ear hears), or null. */
function bassAt(ns, t) {
  let best = null;
  for (const n of ns) if (n.t <= t + ATTACK && n.end > t + 0.02 && (best === null || n.p < best)) best = n.p;
  return best;
}

/**
 * Where the harmony changes. A new chord starts at an attack that brings a new bass (the lowest sounding note moves
 * to another pitch class) or that strikes three or more notes at once with a different set of pitch classes.
 */
export function segments(ns) {
  const at = attacks(ns);
  if (!at.length) return [];
  const cuts = [at[0].t];
  let prevBass = bassAt(ns, at[0].t), prevSet = new Set(at[0].notes.map((i) => mod12(ns[i].p)));
  for (const a of at.slice(1)) {
    const b = bassAt(ns, a.t);
    const set = new Set(a.notes.map((i) => mod12(ns[i].p)));
    const newBass = b !== null && prevBass !== null && mod12(b) !== mod12(prevBass) && a.notes.some((i) => ns[i].p === b);
    const block = set.size >= 3 && [...set].some((pc) => !prevSet.has(pc));
    if (newBass || block) { cuts.push(a.t); prevSet = set; }
    if (b !== null) prevBass = b;
  }
  const end = Math.max(...ns.map((n) => n.end));
  let segs = cuts.map((t, i) => ({ t0: t, t1: i + 1 < cuts.length ? cuts[i + 1] : end }));
  // a stretch too short to be heard as harmony joins the one before it
  const merged = [];
  for (const s of segs) {
    if (merged.length && s.t1 - s.t0 < MIN_SEG) merged[merged.length - 1].t1 = s.t1;
    else merged.push({ ...s });
  }
  segs = merged;
  if (segs.length > 1 && segs[0].t1 - segs[0].t0 < MIN_SEG) { segs[1].t0 = segs[0].t0; segs.shift(); }
  return segs;
}

/** The pitch classes that carry a stretch (weighted by how long they sound in it, attacks count a bit more). */
function weights(ns, t0, t1) {
  const w = new Array(12).fill(0);
  const lowest = {};
  for (const n of ns) {
    const o = Math.min(n.end, t1) - Math.max(n.t, t0);
    if (o <= 0) continue;
    const pc = mod12(n.p);
    w[pc] += o + (n.t >= t0 - ATTACK && n.t < t1 ? 0.15 : 0);
    if (lowest[pc] === undefined || n.p < lowest[pc]) lowest[pc] = n.p;
  }
  return { w, lowest };
}

// The chord kinds a free-playing pianist actually uses; the engine names them (identify) once they are chosen.
export const TEMPLATES = [
  ['maj', [0, 4, 7]], ['min', [0, 3, 7]], ['dom7', [0, 4, 7, 10]], ['maj7', [0, 4, 7, 11]], ['m7', [0, 3, 7, 10]],
  ['m7b5', [0, 3, 6, 10]], ['dim', [0, 3, 6]], ['dim7', [0, 3, 6, 9]], ['aug', [0, 4, 8]], ['sus4', [0, 5, 7]],
  ['sus2', [0, 2, 7]], ['maj6', [0, 4, 7, 9]], ['m6', [0, 3, 7, 9]], ['dom7sus4', [0, 5, 7, 10]], ['mmaj7', [0, 3, 7, 11]],
];

/**
 * The chord of a stretch by weights, not by every note: chord tones that sound count for it, notes outside count
 * against it (a passing tone must not turn E♭ into Gm(add9)/E♭), a missing fifth costs little, the bass on the root
 * is worth something, a fuller chord only wins when its extra tone really sounds.
 */
export function bestChord(w, bassPc) {
  const total = w.reduce((a, x) => a + x, 0) || 1;
  let best = null;
  for (let root = 0; root < 12; root++) {
    for (const [q, iv] of TEMPLATES) {
      const tones = iv.map((x) => mod12(root + x));
      let inW = 0, miss = 0;
      iv.forEach((x, k) => {
        const v = w[tones[k]] / total;
        inW += v;
        // no fifth: normal in a triad, but a sus chord without it is only a cluster (F G A is not Fsus2), and a
        // 4-note chord without it is often a full triad of another root (A C E over C is Am/C, not C6): W2, 08.12
        if (v < 0.03) miss += x === 7 ? (q.startsWith('sus') || q === 'dom7sus4' ? 0.3 : iv.length > 3 ? 0.08 : 0.04) : x === 0 ? 0.18 : 0.22;
      });
      const out = 1 - inW;
      let score = inW - out * 0.9 - miss - (iv.length - 3) * 0.035;
      if (bassPc === root) score += 0.12;
      else if (tones.includes(bassPc)) score += 0.03;
      else score -= 0.08;
      if (!best || score > best.score) best = { root, q, tones, score };
    }
  }
  return best;
}

/**
 * A run (most notes start one at a time, each a step from the one before) or a cluster (three or more strong notes
 * all within a major third): pitch classes in order, or null. Arpeggios leap, so they stay chords.
 */
export function lineOf(ns, seg, strong) {
  const on = ns.filter((n) => n.t >= seg.t0 - 1e-6 && n.t < seg.t1 - 1e-6).sort((a, c) => a.t - c.t || a.p - c.p);
  if (on.length >= 4) {
    const groups = [];
    for (const n of on) { const g = groups[groups.length - 1]; if (g && n.t - g[0].t < 0.04) g.push(n); else groups.push([n]); }
    const single = groups.filter((g) => g.length === 1).length / groups.length;
    let steps = 0;
    for (let i = 1; i < on.length; i++) if (Math.abs(on[i].p - on[i - 1].p) <= 2 && on[i].p !== on[i - 1].p) steps++;
    if (single >= 0.75 && steps / (on.length - 1) >= 0.75) {
      const pcs = [];
      for (const n of on) if (!pcs.includes(mod12(n.p))) pcs.push(mod12(n.p));
      return Object.assign(pcs, { run: true });
    }
  }
  if (strong.length >= 3) {
    const s = [...strong].sort((a, c) => a - c);
    const gaps = s.map((pc, i) => (i + 1 < s.length ? s[i + 1] - pc : s[0] + 12 - pc));
    const big = Math.max(...gaps);
    if (12 - big <= 4) { const k = gaps.indexOf(big); return [...s.slice(k + 1), ...s.slice(0, k + 1)]; }
  }
  return null;
}

function chordOf(ns, seg, key) {
  const { w, lowest } = weights(ns, seg.t0, seg.t1);
  const max = Math.max(...w);
  if (max <= 0) return null;
  const bass = bassAt(ns, seg.t0) ?? Math.min(...Object.values(lowest));
  const strong = w.map((x, pc) => [pc, x]).filter(([, x]) => x > max * 0.15).map(([pc]) => pc);
  const third = strong.length === 2 && strong.includes(mod12(bass)) && [3, 4].includes(mod12(strong.find((pc) => pc !== mod12(bass)) - bass));
  if (strong.length <= 2 && !third) {          // one line or a bare dyad: no chord to name honestly (bass + third = a chord)
    const pcs = w.map((x, pc) => [pc, x]).filter(([, x]) => x > max * 0.15).map(([pc]) => pc);
    const pitches = [bass, ...pcs.filter((pc) => pc !== mod12(bass)).map((pc) => { let p = lowest[pc]; while (p <= bass) p += 12; return p; })];
    return { id: identify(pitches, key), pcs, bass, w };
  }
  // W2 (08.12, your real playing): a scale run or a cluster of neighbouring notes is a line, not a chord
  const line = lineOf(ns, seg, strong);
  if (line) {
    const names = line.map((pc) => nameInKey(key, pc).name);
    return { id: { kind: 'cluster', name: names.join(' '), number: '', detail: line.run ? 'przebieg: dźwięki po kolei, to linia, nie akord' : 'zbitka sąsiednich dźwięków, nie akord', lines: [] }, pcs: [], bass, w };
  }
  const b = bestChord(w, mod12(bass));
  // a chord read from two notes only (bass and third) is a guess: shown with „?” (a B♭–D♭ trill is not B♭m)
  if (third) b.score = Math.min(b.score, 0.5);
  if (b.score < FIT_MIN) {      // nothing fits well (a chromatic run on the pedal, a cluster): say so, do not invent a name
    const names = w.map((x, pc) => [pc, x]).filter(([, x]) => x > max * 0.15).sort((a, c) => a[0] - c[0]).map(([pc]) => nameInKey(key, pc).name);
    return { id: { kind: 'cluster', name: names.join(' '), number: '', detail: 'linia albo zbitka: żaden akord tu dobrze nie pasuje', lines: [] }, pcs: [], bass, w };
  }
  // the name comes from the chord that won (in root position, so the engine cannot re-read your spread into
  // "Dm(add4)/C"); the bass is added after a slash only when it really is another note
  const base = 48 + b.root;
  const core = identify(TEMPLATES.find(([q]) => q === b.q)[1].map((x) => base + x), key);
  if (!core || core.kind !== 'chord') return { id: core, pcs: b.tones, bass, w, fit: b.score };
  const bn = mod12(bass);
  const id = { ...core };
  if (bn !== b.root) {
    const spelled = core.chord.tones.find((t) => t.pc === bn) || nameInKey(key, bn);
    id.name = `${core.name}/${spelled.name}`;
    id.number = `${core.number}/${nameInKey(key, bn).deg}`;
  }
  // how you voiced it: the engine's words for the notes you actually played (only the chord's own tones)
  const played = [bass, ...b.tones.filter((pc) => pc !== bn && lowest[pc] !== undefined).map((pc) => { let p = lowest[pc]; while (p <= bass) p += 12; return p; })];
  const v = identify(played, key);
  id.lines = v && v.kind === 'chord' ? v.lines.filter((l) => /^(lewa|układ|na górze)/.test(l)) : [];
  return { id, pcs: b.tones, bass, w, fit: b.score };
}

const IV_LABEL = { 0: '1', 1: '♭9', 2: '9', 3: '♭3', 4: '3', 5: '11', 6: '♯11', 7: '5', 8: '♭13', 9: '13', 10: '♭7', 11: '7' };
const ROLE_WORDS = {
  passing: 'przejściowy: łączy krokiem dwa dźwięki akordu',
  neighbour: 'ozdobnik: odchodzi krokiem od dźwięku akordu i wraca',
  approach: 'dojście: półtonem wprost do dźwięku następnego akordu',
  appoggiatura: 'opóźnienie: mocno, obok dźwięku akordu, i rozwiązuje się krokiem',
  barwa: 'barwa: dźwięk nad akordem (9, 11, 13), brzmi jazzowo',
  blues: 'niebieska nuta: tarcie wzięte z bluesa',
  unikany: 'tarcie: zwykle się go unika na długo',
  obcy: 'obcy: spoza akordu i skali',
};

/** What a note outside the chord is doing, from the melody around it (top line) or, failing that, from the chord. */
function roleOf(note, prev, next, inChordPrev, inChordNext, nextChordPcs, kind) {
  const up1 = prev ? note.p - prev.p : null, up2 = next ? next.p - note.p : null;
  const step = (x) => x !== null && Math.abs(x) >= 1 && Math.abs(x) <= 2;
  if (next && Math.abs(up2) === 1 && nextChordPcs.has(mod12(next.p)) && next.t - note.t < 0.6) {
    if (step(up1) && Math.sign(up1) === Math.sign(up2) && inChordPrev) return 'passing';
    if (prev && next.p === prev.p && inChordPrev) return 'neighbour';
    return note.d >= 0.35 ? 'appoggiatura' : 'approach';
  }
  if (step(up1) && step(up2) && inChordPrev && inChordNext) return Math.sign(up1) === Math.sign(up2) ? 'passing' : (next.p === prev.p ? 'neighbour' : 'passing');
  if (step(up2) && inChordNext && note.d >= 0.35) return 'appoggiatura';
  return kind;
}

/** Keys ranked by the sound profile plus the chords: [{key, score}] best first. */
export const KEY_W = { scale: 0.6, tonic: 0.3, first: 0.6, last: 0.1, cad: 0.12, out: 0 };   // fitted on 113 progressions, checked on another 113
export function rankKeys(hist, roughChords, W = KEY_W) {
  const prof = detectKey(hist);
  const dur = roughChords.reduce((a, x) => a + (x.s.t1 - x.s.t0), 0) || 1;
  const first = roughChords[0], last = roughChords[roughChords.length - 1];
  return prof.map(({ key, r }) => {
    const scale = new Set((key.mode === 'major' ? [0, 2, 4, 5, 7, 9, 11] : [0, 2, 3, 5, 7, 8, 10, 11]).map((x) => mod12(key.tonicPc + x)));
    const tonicQ = key.mode === 'major' ? (q) => ['maj', 'maj7', 'maj6', 'sus2', 'sus4'].includes(q) : (q) => ['min', 'm7', 'm6'].includes(q);
    const isTonic = (x) => x && x.b.root === key.tonicPc && tonicQ(x.b.q);
    let inScale = 0, onTonic = 0, cad = 0, outside = 0;
    roughChords.forEach((x, i) => {
      const d = (x.s.t1 - x.s.t0) / dur;
      if (x.b.tones.every((pc) => scale.has(pc))) inScale += d; else outside += d;
      if (isTonic(x)) onTonic += d;
      const nx = roughChords[i + 1];
      if (nx && isTonic(nx) && x.b.root === mod12(key.tonicPc + 7) && ['maj', 'dom7', 'dom7sus4'].includes(x.b.q)) cad++;
    });
    const score = r + W.scale * inScale - W.out * outside + W.tonic * onTonic + (isTonic(first) ? W.first : 0) + (isTonic(last) ? W.last : 0) + Math.min(2, cad) * W.cad;
    return { key, score };
  }).sort((a, b) => b.score - a.score);
}

/** The eighths' feel: in each beat with two notes, long:short. 1 = straight, ~2 = swing, 3 = shuffle. */
export function eighthFeel(onsets, bpm) {
  const beat = 60 / bpm;
  const ratios = [];
  for (let i = 0; i + 2 < onsets.length; i++) {
    const a = onsets[i + 1] - onsets[i], b = onsets[i + 2] - onsets[i + 1];
    if (Math.abs(a + b - beat) < beat * 0.18 && a > 0.05 && b > 0.05) { ratios.push(a / b); i++; }
  }
  if (ratios.length < 4) return { ratio: null, word: null, n: ratios.length };
  ratios.sort((x, y) => x - y);
  const r = ratios[Math.floor(ratios.length / 2)];
  const word = r < 1.25 ? 'prosto' : r < 1.6 ? 'lekko bujając' : r < 2.4 ? 'na swing' : 'na shuffle';
  return { ratio: Math.round(r * 100) / 100, word, n: ratios.length };
}

/** The shortest repeating loop of chord names (2–4 chords, heard at least twice), or null. */
export function loopOf(names) {
  for (let k = 2; k <= 4; k++) {
    if (names.length < 2 * k) continue;
    let hits = 0, total = 0;
    for (let i = k; i < names.length; i++) { total++; if (names[i] === names[i - k]) hits++; }
    if (total && hits / total >= 0.75) return names.slice(0, k);
  }
  return null;
}

const SEVENTH = { maj: 'maj7', min: 'm7', dim: 'ø' };
/** One thing to try, from what you played. {text, why, kind} */
export function tryIt(an) {
  const ch = an.chords.filter((c) => c.kind === 'chord');
  if (!ch.length) return { kind: 'bass', text: 'Dołóż lewą ręką bas na „raz” pod tym, co grasz prawą.', why: 'Bez basu ucho nie wie, na jakim akordzie stoi melodia. Jeden dźwięk w lewej zmienia wszystko.' };
  const triads = ch.filter((c) => ['maj', 'min', 'dim'].includes(c.q));
  const loop = an.loop;
  // a dominant going home: the tritone substitute
  const vi = ch.findIndex((c, i) => c.fn === 'D' && ch[i + 1] && ch[i + 1].fn === 'T' && mod12(c.rootPc - ch[i + 1].rootPc) === 7);
  if (vi >= 0) {
    const home = ch[vi + 1];
    const sub = nameInKey(an.keyObj, mod12(home.rootPc + 1)).name;
    return { kind: 'tritone', text: `Zamiast ${ch[vi].name} przed ${home.name} zagraj ${sub}7.`, why: `${sub}7 ma te same dwa ważne dźwięki co ${ch[vi].name} (tercję i septymę), a bas schodzi półtonem do ${home.name}. To podstawienie trytonowe, codzienność jazzu.` };
  }
  if (loop && triads.length >= ch.length * 0.7) {
    const sev = loop.map((n) => { const c = ch.find((x) => x.name === n); return c && SEVENTH[c.q] ? (c.fn === 'D' && c.q === 'maj' ? `${n}7` : n.replace(/m$/, '') + SEVENTH[c.q]) : n; });
    return { kind: 'sevenths', text: `Tę samą pętlę zagraj z septymami: ${sev.join(' – ')}.`, why: 'Te same akordy, jeden dźwięk więcej w każdym. Brzmienie robi się miękkie i jazzowe, a ręka prawie się nie rusza.' };
  }
  const rootPos = ch.filter((c) => c.inversion === 'zasadnicze').length;
  if (ch.length >= 3 && rootPos >= ch.length * 0.8) return { kind: 'inversions', text: 'Te same akordy zagraj w przewrotach, każdy najbliżej poprzedniego.', why: 'Prawa ręka przestaje skakać, akordy łączą się jak głosy w chórze. Bas niech dalej gra prymy.' };
  const out = an.chords.reduce((a, c) => a + c.outside.length, 0);
  if (out < 2) return { kind: 'passing', text: 'W melodii połącz dwa dźwięki akordu dźwiękiem przejściowym (krok po skali).', why: 'Grasz prawie same dźwięki akordu. Jeden krok pomiędzy nimi zamienia rozłożony akord w melodię.' };
  return { kind: 'space', text: 'Zagraj to samo jeszcze raz z połową dźwięków: zostaw ciszę po każdej frazie.', why: 'Cisza to też muzyka. Mniej dźwięków słychać wyraźniej, a ty masz czas usłyszeć, co dalej.' };
}

/**
 * The whole review of one fragment. notes [[pitch, t, dur, vel]], pedal [[t, value]].
 * Returns { v, key, keyConf, keyAlt, bpm, feel, chords: [...], loop, outsideShare, hands, summary: [...], tryIt }.
 */
export function analyzeFragment(notes, pedal = []) {
  if (!notes || notes.length < 3) return { v: REVIEW_V, empty: true, summary: ['Za mało dźwięków, żeby coś powiedzieć.'] };
  const ns = sounding(notes, pedal);
  // the key: every pitch class weighted by how long it sounds, the bass a little more
  const hist = new Array(12).fill(0);
  for (const n of ns) hist[mod12(n.p)] += Math.min(4, n.end - n.t) * (n.p < 55 ? 1.5 : 1);
  const segs = segments(ns);
  // the key: the profile of what sounds, then what the chords say (the home chord first and last, V going home)
  const roughKey = detectKey(hist)[0].key;
  const roughChords = segs.map((s) => ({ s, b: bestChord(weights(ns, s.t0, s.t1).w, mod12(bassAt(ns, s.t0) ?? 0)) })).filter((x) => x.b);
  const ranked = rankKeys(hist, roughChords);
  const keyObj = ranked[0].key || roughKey;
  const keyConf = Math.round((ranked[0].score - ranked[1].score) * 100) / 100;
  const chords = [];
  for (const s of segs) {
    const c = chordOf(ns, s, keyObj);
    if (!c || !c.id) continue;
    const id = c.id;
    const isChord = id.kind === 'chord';
    const prev = chords[chords.length - 1];
    const name = id.name.replace(' (bez prymy)', '');
    if (prev && prev.name === name) { prev.t1 = s.t1; continue; }        // the same chord struck again
    const ch = isChord ? id.chord : null;
    chords.push({
      t0: Math.round(s.t0 * 100) / 100, t1: Math.round(s.t1 * 100) / 100, kind: id.kind, name, number: id.number,
      q: isChord ? id.q : null, rootPc: isChord ? id.rootPc : null, bassPc: mod12(c.bass), fn: isChord ? fnOf(keyObj, ch) : null,
      detail: id.detail, lines: id.lines || [], tones: isChord ? ch.tones.map((t) => t.pc) : c.pcs,
      inversion: isChord ? (id.rootless ? 'bez prymy' : mod12(c.bass) === id.rootPc ? 'zasadnicze' : 'przewrót') : null,
      outside: [],
      fit: isChord && c.fit != null ? Math.round(c.fit * 100) / 100 : null,
      unsure: isChord && c.fit != null && c.fit < UNSURE,
    });
  }
  // notes outside their chord, read from the top line (the melody you hear)
  const attackList = attacks(ns);
  const top = attackList.map((a) => a.notes.reduce((b, i) => (ns[i].p > ns[b].p ? i : b), a.notes[0])).map((i) => ns[i]);
  const chordAtT = (t) => chords.find((c) => t >= c.t0 - ATTACK && t < c.t1) || chords[chords.length - 1];
  let outside = 0, counted = 0;
  top.forEach((n, i) => {
    const c = chordAtT(n.t);
    if (!c || c.kind !== 'chord') return;
    counted++;
    const tones = new Set(c.tones);
    if (tones.has(mod12(n.p))) return;
    outside++;
    const prev = top[i - 1], next = top[i + 1];
    const cn = next && chordAtT(next.t);
    const kind = tensionOf(c.q, n.p - c.rootPc);
    const role = roleOf(n, prev, next, prev && tones.has(mod12(prev.p)), next && cn && new Set(cn.tones).has(mod12(next.p)),
      new Set(cn ? cn.tones : []), kind === 'akord' ? 'obcy' : kind);
    const semis = mod12(n.p - c.rootPc);
    const minor = (QUALITY[c.q] || { iv: [] }).iv.map(mod12).includes(3);
    const iv = minor && semis === 4 ? 'tercja wielka' : !minor && semis === 3 ? '♯9 (♭3)' : IV_LABEL[semis];
    if (c.outside.length < 6) c.outside.push({ t: Math.round(n.t * 100) / 100, p: n.p, name: nameInKey(keyObj, mod12(n.p)).name, iv, role, say: ROLE_WORDS[role] });
  });
  // tempo and feel
  const onsets = attackList.map((a) => a.t);
  const bpm = estimateTempo(notes);
  const feel = eighthFeel(onsets, bpm);
  const loop = loopOf(chords.filter((c) => c.kind === 'chord').map((c) => c.name));
  const lh = notes.filter((n) => n[0] < 60).length;
  const an = {
    v: REVIEW_V, key: keyName(keyObj, true), keyObj, keyConf, keyAlt: keyName(ranked[1].key, true), bpm, feel, chords, loop,
    outsideShare: counted ? Math.round((100 * outside) / counted) : 0,
    hands: { left: lh, right: notes.length - lh },
    dur: Math.round(Math.max(...ns.map((n) => n.end)) * 10) / 10,
  };
  an.tryIt = tryIt(an);
  an.summary = summarize(an);
  delete an.keyObj;                       // not stored (the name is enough)
  return an;
}

function summarize(an) {
  const s = [];
  const sure = an.keyConf >= 0.2 ? '' : ` (albo ${an.keyAlt}: trudno rozstrzygnąć)`;
  s.push(`${an.key}${sure}, około ${an.bpm} BPM${an.feel.word ? `, ${an.feel.word}` : ''}.`);
  const ch = an.chords.filter((c) => c.kind === 'chord');
  if (!ch.length) s.push('Sama melodia albo dwudźwięki: bez basu i pełnych akordów nie da się nazwać harmonii.');
  else if (an.loop) {
    const nums = an.loop.map((n) => (ch.find((c) => c.name === n) || {}).number || '?');
    s.push(`Pętla: ${an.loop.join(' – ')} (${nums.join(' – ')}).`);
  } else {
    const names = [];
    for (const c of ch) if (names[names.length - 1] !== c.name) names.push(c.name);
    s.push(`Akordy: ${names.slice(0, 8).join(' – ')}${names.length > 8 ? ' …' : ''}.`);
  }
  if (an.outsideShare >= 35) s.push(`W melodii dużo dźwięków spoza akordu (${an.outsideShare}%): to one robią napięcie.`);
  else if (ch.length && an.outsideShare <= 8) s.push('Melodia trzyma się dźwięków akordu.');
  if (!an.hands.left) s.push('Grałeś samą prawą ręką.');
  return s;
}

/** For tests and the accuracy check: are two chord readings the same harmony (root and kind of third)? */
export function sameHarmony(a, b) {
  if (!a || !b) return false;
  const fam = (q) => { const iv = (QUALITY[q] || { iv: [] }).iv.map(mod12); return iv.includes(3) && !iv.includes(4) ? (iv.includes(6) ? 'dim' : 'min') : iv.includes(4) ? (iv.includes(8) ? 'aug' : 'maj') : 'sus'; };
  return mod12(a.rootPc) === mod12(b.rootPc) && fam(a.q) === fam(b.q);
}
