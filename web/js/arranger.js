// Aranżer (2.5, E2): a MIDI file of a piece you like → a piano version for your two hands, easy or full, in a style
// for the left hand. Pure (no DOM): tests in arranger.test.js.
//
// The hand limits are the ones of the arrangements made on 6.12 (CodexPedalModes/midi/aranzacje, Minor Swing, Les
// Yeux Noirs, Swing 39, Caravan, Baby It's Cold Outside): easy = the melody alone in the right hand, one bass note on
// 1 and 3 in the left (C2–D3); full = the melody with at most two chord tones under it within an octave, and the left
// hand with the bass and a chord of up to three notes, never above D4 and never crossing the right hand.
//
// Notes are [pitch, beat, beats, vel] inside, and [pitch, t (s), dur (s), vel, hand] out (hand 0 left, 1 right), the
// shape of every fragment in Trener, so an arrangement opens in Pracownia like your own playing.

import { identify, detectKey } from './chords.js';
import { nameInKey } from './theory.js';
import { bestChord, TEMPLATES } from './review.js';

const mod12 = (n) => ((n % 12) + 12) % 12;

// --- reading a Standard MIDI File ---------------------------------------------------------------------------------
/** bytes (Uint8Array) → { tpb, tracks: [{ name, ch, notes: [[pitch, tick, ticks, vel]] }], tempos: [[tick, us]], meter: [num, den] }.
 * Type 0 and 1; a track with several channels becomes one track per channel; drums (channel 10) are marked. */
export function parseMidi(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let i = 0;
  const u32 = () => (b[i++] << 24 | b[i++] << 16 | b[i++] << 8 | b[i++]) >>> 0;
  const u16 = () => (b[i++] << 8) | b[i++];
  const tag = () => String.fromCharCode(b[i++], b[i++], b[i++], b[i++]);
  const vlq = () => { let n = 0, c; do { c = b[i++]; n = (n << 7) | (c & 0x7f); } while (c & 0x80 && i < b.length); return n; };
  if (tag() !== 'MThd') throw new Error('To nie jest plik MIDI.');
  const hl = u32(); const hStart = i;
  u16(); const nt = u16(); const div = u16();
  i = hStart + hl;
  if (div & 0x8000) throw new Error('Ten plik liczy czas w klatkach SMPTE; Aranżer zna tylko takty.');
  const tracks = [], tempos = [];
  let meter = null;
  for (let k = 0; k < nt && i + 8 <= b.length; k++) {
    if (tag() !== 'MTrk') break;
    const len = u32(), end = Math.min(b.length, i + len);
    let t = 0, run = 0, name = '';
    const open = new Map(), byCh = new Map();
    while (i < end) {
      t += vlq();
      let st = b[i];
      if (st & 0x80) i++; else st = run;
      if (st === 0xff) {
        const type = b[i++], l = vlq(), d = b.subarray(i, i + l); i += l;
        if (type === 0x03 && !name) name = new TextDecoder().decode(d).trim();
        else if (type === 0x51 && l === 3) tempos.push([t, (d[0] << 16) | (d[1] << 8) | d[2]]);
        else if (type === 0x58 && !meter) meter = [d[0], 2 ** d[1]];
        continue;
      }
      if (st === 0xf0 || st === 0xf7) { i += vlq(); continue; }
      run = st;
      const kind = st & 0xf0, ch = st & 15;
      const d1 = b[i++], d2 = kind === 0xc0 || kind === 0xd0 ? 0 : b[i++];
      if (kind === 0x90 && d2 > 0) open.set(ch * 128 + d1, [t, d2]);
      else if (kind === 0x80 || (kind === 0x90 && d2 === 0)) {
        const o = open.get(ch * 128 + d1);
        if (o) { open.delete(ch * 128 + d1); if (!byCh.has(ch)) byCh.set(ch, []); byCh.get(ch).push([d1, o[0], Math.max(1, t - o[0]), o[1]]); }
      }
    }
    for (const [key, o] of open) { const ch = Math.floor(key / 128); if (!byCh.has(ch)) byCh.set(ch, []); byCh.get(ch).push([key % 128, o[0], Math.max(1, t - o[0]), o[1]]); }
    i = end;
    const chs = [...byCh.keys()].sort((a, c) => a - c);
    for (const ch of chs) {
      const notes = byCh.get(ch).sort((a, c) => a[1] - c[1] || a[0] - c[0]);
      tracks.push({ name: (name || `Ścieżka ${k + 1}`) + (chs.length > 1 ? ` (kanał ${ch + 1})` : ''), ch, drums: ch === 9, notes });
    }
  }
  tempos.sort((a, c) => a[0] - c[0]);
  return { tpb: div, tracks, tempos: tempos.length ? tempos : [[0, 500000]], meter: meter || [4, 4] };
}

/** The tempo that lasts longest (a file may set a slow intro or a ritardando): BPM, rounded. */
export function mainBpm(midi) {
  const end = Math.max(1, ...midi.tracks.flatMap((tr) => tr.notes.map((n) => n[1] + n[2])));
  const len = new Map();
  midi.tempos.forEach(([t, us], k) => { const next = k + 1 < midi.tempos.length ? midi.tempos[k + 1][0] : end; len.set(us, (len.get(us) || 0) + Math.max(0, next - t)); });
  const us = [...len.entries()].sort((a, c) => c[1] - a[1])[0][0];
  return Math.round(60000000 / us);
}

/** One line per track for the chooser: range, how many notes, how often it plays more than one note at once. */
export function trackInfo(midi) {
  return midi.tracks.map((tr, k) => {
    const ps = tr.notes.map((n) => n[0]).sort((a, c) => a - c);
    const on = new Map();
    tr.notes.forEach((n) => on.set(n[1], (on.get(n[1]) || 0) + 1));
    const poly = on.size ? [...on.values()].filter((x) => x > 1).length / on.size : 0;
    return { k, name: tr.name, n: ps.length, low: ps[0] ?? 0, high: ps[ps.length - 1] ?? 0, med: ps.length ? ps[Math.floor(ps.length / 2)] : 0, poly, drums: tr.drums };
  });
}

/** A guess you can change: the melody is the highest mostly single-line track with enough notes; harmony = the rest. */
export function guessParts(midi) {
  const info = trackInfo(midi).filter((x) => !x.drums && x.n >= 8);
  if (!info.length) return { melody: -1, harmony: [] };
  const score = (x) => x.med + (x.poly < 0.25 ? 12 : 0) + Math.min(8, x.n / 40);
  const melody = info.slice().sort((a, c) => score(c) - score(a))[0].k;
  return { melody, harmony: info.filter((x) => x.k !== melody).map((x) => x.k) };
}

// --- harmony in time ----------------------------------------------------------------------------------------------
/** The melody as one line: at each onset the highest note, cut where the next one starts; in beats. */
export function skyline(notes, tpb) {
  const by = [];
  for (const [p, t, d, v] of notes.slice().sort((a, c) => a[1] - c[1] || c[0] - a[0])) {
    const b = t / tpb, last = by[by.length - 1];
    if (last && b - last[1] < 0.05) { if (p > last[0]) { last[0] = p; last[3] = v; } last[2] = Math.max(last[2], d / tpb); continue; }
    by.push([p, b, d / tpb, v]);
  }
  for (let k = 0; k + 1 < by.length; k++) by[k][2] = Math.max(0.1, Math.min(by[k][2], by[k + 1][1] - by[k][1]));
  return by;
}

/** Chords every half bar (a whole bar in 3/4 and 6/8) from the harmony and, more lightly, the melody; same chords merge. */
export function chordsInTime(harm, mel, { tpb, barBeats = 4, end }) {
  const win = barBeats === 4 ? 2 : barBeats;
  const H = harm.map(([p, t, d]) => [p, t / tpb, d / tpb]);
  const hist = new Array(12).fill(0);
  H.forEach(([p, , d]) => { hist[mod12(p)] += Math.min(4, d) * (p < 55 ? 1.5 : 1); });
  mel.forEach(([p, , d]) => { hist[mod12(p)] += Math.min(4, d) * 0.5; });
  const key = detectKey(hist)[0].key;
  const out = [];
  for (let b0 = 0; b0 < end; b0 += win) {
    const b1 = b0 + win, w = new Array(12).fill(0);
    let bass = null;
    for (const [p, t, d] of H) {
      const o = Math.min(b1, t + d) - Math.max(b0, t);
      if (o <= 0) continue;
      w[mod12(p)] += o;
      if (t < b0 + win / 2 && (bass === null || p < bass)) bass = p;
    }
    // the melody's passing notes must not turn F into F6: it only helps where the accompaniment is thin
    if (w.reduce((a, x) => a + x, 0) < win * 0.5) for (const [p, t, d] of mel) { const o = Math.min(b1, t + d) - Math.max(b0, t); if (o > 0) w[mod12(p)] += o * 0.5; }
    const prev = out[out.length - 1];
    if (w.reduce((a, x) => a + x, 0) < win * 0.25) { if (prev) prev.b1 = b1; continue; }
    if (bass === null) bass = 36 + w.indexOf(Math.max(...w));
    const c = bestChord(w, mod12(bass));
    if (!c || c.score < 0.2) { if (prev) prev.b1 = b1; continue; }
    const bassPc = c.tones.includes(mod12(bass)) ? mod12(bass) : c.root;
    if (prev && prev.root === c.root && prev.q === c.q && prev.bassPc === bassPc) { prev.b1 = b1; continue; }
    out.push({ b0, b1, root: c.root, q: c.q, tones: c.tones, bassPc, name: chordName(c, bassPc, key) });
  }
  return { key, chords: out };
}

function chordName(c, bassPc, key) {
  const iv = TEMPLATES.find(([q]) => q === c.q)[1];
  const id = identify(iv.map((x) => 48 + c.root + x), key);
  const base = id && id.name ? id.name : nameInKey(key, c.root).name;
  return bassPc !== c.root ? `${base}/${nameInKey(key, bassPc).name}` : base;
}

// --- the arrangement ----------------------------------------------------------------------------------------------
export const LIMITS = { rhLow: 50, rhHigh: 96, lhLow: 33, lhHigh: 62, bassLow: 36, bassHigh: 50, span: 12 };

/** Left-hand styles. Hits per bar: [beat, what, length in beats]; 'B' bass, 'B5' the fifth below/above, 'C' chord, 'A' arpeggio step. */
export const STYLES = [
  { id: 'ballada', name: 'Ballada', how: 'bas i akord razem na „raz” i „trzy”, trzymane', hits4: [[0, 'BC', 2], [2, 'BC', 2]], hits3: [[0, 'BC', 3]] },
  { id: 'pompe', name: 'La pompe', how: 'bas na 1 i 3, krótki akord na 2 i 4, jak gitara w manouche', hits4: [[0, 'B', 0.9], [1, 'C', 0.4], [2, 'B5', 0.9], [3, 'C', 0.4]], hits3: [[0, 'B', 0.9], [1, 'C', 0.4], [2, 'C', 0.4]] },
  { id: 'walc', name: 'Walc', how: 'bas na „raz”, akord na „dwa” i „trzy”', hits4: [[0, 'B', 1], [1, 'C', 0.8], [2, 'B5', 1], [3, 'C', 0.8]], hits3: [[0, 'B', 1], [1, 'C', 0.8], [2, 'C', 0.8]] },
  { id: 'rozlozony', name: 'Rozłożony', how: 'akord po jednym dźwięku ósemkami: 1–5–8–5', hits4: [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [k / 2, `A${k % 4}`, 0.5]), hits3: [0, 1, 2, 3, 4, 5].map((k) => [k / 2, `A${k % 4}`, 0.5]) },
];
export const STYLE = Object.fromEntries(STYLES.map((s) => [s.id, s]));

/** A bass note of this pitch class in the bass range, the one nearest the previous bass. */
function bassNote(pc, prev) {
  const c = [];
  for (let p = LIMITS.bassLow; p <= LIMITS.bassHigh; p++) if (mod12(p) === pc) c.push(p);
  return c.sort((a, b) => Math.abs(a - prev) - Math.abs(b - prev))[0];
}

/** Three notes of the chord for the left hand (without the root when it has a seventh), closed, nearest the last. */
function lhChord(ch, prev, bass = null) {
  const full = ch.tones.length >= 4 ? ch.tones.filter((pc) => pc !== ch.root).slice(0, 3) : ch.tones.slice(0, 3);
  // with the bass in the same hand at the same time, the whole hand stays within an octave: then the chord shrinks
  // to its colour (third and seventh, or third and fifth) when three notes do not fit
  const third = ch.tones.find((pc) => [3, 4].includes(mod12(pc - ch.root)));
  const top = ch.tones.find((pc) => [10, 11].includes(mod12(pc - ch.root))) ?? ch.tones.find((pc) => mod12(pc - ch.root) === 7);
  const sets = bass == null ? [full] : [full, [third, top].filter((x) => x != null)];
  const lo = bass == null ? 46 : bass + 1, hi = bass == null ? 58 : bass + 11, cap = bass == null ? LIMITS.lhHigh : Math.min(LIMITS.lhHigh, bass + LIMITS.span);
  const opts = [];
  for (const pcs of sets) {
    for (let low = lo; low <= hi; low++) {
      if (!pcs.includes(mod12(low))) continue;
      const v = [low];
      for (const pc of pcs.filter((x) => x !== mod12(low))) { let p = low + 1; while (mod12(p) !== pc) p++; v.push(p); }
      v.sort((a, b) => a - b);
      if (v[v.length - 1] <= cap && v[v.length - 1] - v[0] <= 10) opts.push(v);
    }
    if (opts.length) break;
  }
  if (!opts.length) return [];
  const dist = (v) => (prev && prev.length ? v.reduce((a, x, k) => a + Math.abs(x - (prev[k] ?? prev[prev.length - 1])), 0) : Math.abs(v[0] - 52));
  return opts.sort((a, b) => dist(a) - dist(b))[0];
}

/**
 * song: { melody: [[p, beat, beats, vel]], chords: [{b0, b1, root, tones, bassPc}], bpm, barBeats, end }
 * o: { level: 'latwa' | 'pelna', style: STYLE id } → { rh, lh, notes: [[p, t, dur, vel, hand]] }
 */
export function arrange(song, o = {}) {
  const level = o.level || 'latwa', style = STYLE[o.style] || STYLE.ballada;
  const { melody, chords, barBeats = 4, bpm = 100 } = song;
  // right hand: the melody, folded into the right hand's range (its middle around G4–G5)
  const med = melody.length ? melody.map((n) => n[0]).sort((a, b) => a - b)[Math.floor(melody.length / 2)] : 72;
  let shift = 0;
  while (med + shift < 67) shift += 12;
  while (med + shift > 79) shift -= 12;
  const rh = melody.map(([p, b, d, v]) => {
    let q = p + shift;
    while (q < LIMITS.rhLow + 2) q += 12;
    while (q > LIMITS.rhHigh) q -= 12;
    return [q, b, d, Math.max(60, Math.min(100, v))];
  });
  const chordAt = (b) => chords.find((c) => b >= c.b0 - 1e-6 && b < c.b1 - 1e-6) || null;
  if (level === 'pelna') {                         // chord tones under the melody on strong beats and new chords
    const extra = [];
    for (const [p, b, d, v] of rh) {
      const c = chordAt(b);
      if (!c || d < 0.5) continue;
      const strong = Math.abs(b - Math.round(b)) < 0.05 && Math.round(b) % 2 === 0;
      if (!strong && Math.abs(b - c.b0) > 0.05) continue;
      const under = [];
      for (let q = p - 2; q >= p - LIMITS.span && under.length < 2; q--) if (c.tones.includes(mod12(q)) && mod12(q) !== mod12(p) && q >= LIMITS.rhLow) under.push(q);
      under.forEach((q) => extra.push([q, b, d, Math.max(50, v - 15)]));
    }
    rh.push(...extra);
    rh.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  }
  // left hand: the bass (and in the full version the chord) in the chosen style
  const lh = [];
  const hits = level === 'latwa' ? (barBeats === 4 ? [[0, 'B', 2], [2, 'B', 2]] : [[0, 'B', barBeats]]) : barBeats === 4 ? style.hits4 : style.hits3;
  let prevBass = 43, prevChord = null;
  const end = song.end || Math.max(0, ...rh.map((n) => n[1] + n[2]));
  for (let bar = 0; bar * barBeats < end; bar++) {
    for (const [at, what, len] of hits) {
      const b = bar * barBeats + at;
      if (b >= end) break;
      const c = chordAt(b + 1e-3);
      if (!c) continue;
      const dur = Math.min(len, c.b1 - b) * 0.95;
      if (dur < 0.2) continue;
      const bass = bassNote(c.bassPc, prevBass);
      if (what.startsWith('A')) {                     // arpeggio: 1, 5, 8, 5 of the chord
        const fifth = c.tones.find((pc) => mod12(pc - c.root) === 7);
        const step = [bass, bass + (fifth != null ? 7 : 12), bass + 12, bass + (fifth != null ? 7 : 12)][+what[1]];
        lh.push([step, b, dur, 66]);
        if (what === 'A0') prevBass = bass;
        continue;
      }
      if (what.includes('B')) {
        let q = bass;
        if (what === 'B5' && c.bassPc === c.root && c.tones.some((pc) => mod12(pc - c.root) === 7)) q = bassNote(mod12(c.root + 7), bass);
        lh.push([q, b, dur, 72]);
        prevBass = what === 'B5' ? prevBass : bass;
      }
      if (what.includes('C')) {
        const v = lhChord(c, prevChord, what.includes('B') ? lh[lh.length - 1][0] : null);
        prevChord = v;
        v.forEach((q) => lh.push([q, b, dur, 62]));
      }
    }
  }
  // the hands never cross: a left-hand note at or above the right hand's lowest sounding note goes away
  const rhLowAt = (b) => Math.min(Infinity, ...rh.filter((n) => n[1] <= b + 0.01 && n[1] + n[2] > b + 0.01).map((n) => n[0]));
  const lhOk = lh.filter(([p, b]) => p < rhLowAt(b) - 1 || p <= LIMITS.bassHigh);
  const sec = 60 / bpm;
  const notes = [
    ...lhOk.map(([p, b, d, v]) => [p, round(b * sec), round(d * sec), v, 0]),
    ...rh.map(([p, b, d, v]) => [p, round(b * sec), round(d * sec), v, 1]),
  ].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  return { rh, lh: lhOk, notes };
}
const round = (x) => Math.round(x * 1000) / 1000;

/** What breaks the 6.12 limits (an empty list = playable): a hand stretched over an octave, a crossing, out of range. */
export function checkHands(notes) {
  const bad = [];
  const at = new Map();
  for (const n of notes) { const k = `${n[4]}|${n[1]}`; if (!at.has(k)) at.set(k, []); at.get(k).push(n[0]); }
  for (const [k, ps] of at) {
    const [hand] = k.split('|');
    if (Math.max(...ps) - Math.min(...ps) > LIMITS.span) bad.push(`${hand === '0' ? 'lewa' : 'prawa'}: rozpiętość ${Math.max(...ps) - Math.min(...ps)} w ${k}`);
  }
  for (const n of notes) {
    if (n[4] === 0 && n[0] > LIMITS.lhHigh) bad.push(`lewa za wysoko: ${n[0]}`);
    if (n[4] === 1 && n[0] < LIMITS.rhLow) bad.push(`prawa za nisko: ${n[0]}`);
  }
  const rhs = notes.filter((n) => n[4] === 1);
  for (const n of notes.filter((x) => x[4] === 0 && x[0] > LIMITS.bassHigh)) {
    const low = Math.min(Infinity, ...rhs.filter((r) => r[1] <= n[1] + 0.005 && r[1] + r[2] > n[1] + 0.005).map((r) => r[0]));
    if (n[0] >= low) bad.push(`ręce się krzyżują w ${n[1]}`);
  }
  return bad;
}

/** Everything from the bytes: parts (guessed or chosen) → song (melody in beats, chords, bpm, meter, key). */
export function songFrom(midi, parts = guessParts(midi)) {
  const mel = parts.melody >= 0 ? skyline(midi.tracks[parts.melody].notes, midi.tpb) : [];
  const harm = parts.harmony.flatMap((k) => midi.tracks[k] ? midi.tracks[k].notes : []);
  const barBeats = Math.round((midi.meter[0] * 4) / midi.meter[1]) || 4;
  const end = Math.max(0, ...mel.map((n) => n[1] + n[2]), ...harm.map((n) => (n[1] + n[2]) / midi.tpb));
  const { key, chords } = chordsInTime(harm.length ? harm : mel.map(([p, b, d, v]) => [p, b * midi.tpb, d * midi.tpb, v]), mel, { tpb: midi.tpb, barBeats, end });
  return { melody: mel, chords, key, bpm: mainBpm(midi), barBeats, end };
}
