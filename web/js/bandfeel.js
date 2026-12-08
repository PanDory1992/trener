// Brzmienie zespołu (2.8, E4): what Miki chose blind in Odsłuch zespołu (2.7, 08.12: the change won in 7 of 8 pairs),
// applied to every lap the band plays, each rule only where it makes musical sense for the style's family.
// Pure (tests in bandfeel.test.js). jamCycle calls polish() at the end when the band plays (opts.polish !== false).
//   akcenty  ride / hi-hat accent 2 and 4, quiet between; snare off the backbeat becomes a ghost
//   swing    the second eighth later (swing family, up to 200 BPM)
//   luz      snare 18 ms behind, bass on "one" 8 ms early (funk and soul pockets)
//   bas      shorter bass, stronger "one" (walking and ballad bass stay longer)
//   układ    keys: at most 3 different notes, the bass's own note dropped first, lifted when low
//   mniej    dense keys comping loses its quiet off-beat hits (Miki's note: "lepiej w1")
//   balans   bass up, keys down
//   łuk      the band breathes over 16 bars: starts a bit quieter, grows, comes back
import { familyOf } from './drummer.js';

const DRUM = 9, BASS = 1;
const HATS = new Set([42, 44, 46, 51, 53]), SNARE = new Set([37, 38, 40]);
const clampV = (v) => Math.max(1, Math.min(127, Math.round(v)));
const LAID = new Set(['funk', 'neosoul', 'hiphop', 'motown', 'purdie', 'halftime']);
const LONG_BASS = new Set(['ballada', 'jazzBallada', 'powerballad', 'gospel', 'slowblues']);
export const ARC_BARS = 16;

/**
 * How much the band really swings (offbeat eighth later by this part of a beat): the style's own swing, or with
 * the band polished (2.8) in the swing family up to 200 BPM, 0.06 more. One source for the playing and for
 * „Po jamie” (2.9.2: it compared your eighths with the style's old value and said you swing more than the band).
 */
export function bandSwing(g, tempo, polished = true) {
  const s = g.swing || 0;
  if (!polished || s <= 0 || familyOf(g) !== 'swing' || tempo > 200) return s;
  return Math.min(0.25, s + 0.06);
}

/** Events → notes {ch, p, t, end, v} (each on paired with its off) and back. */
export function toNotes(events) {
  const open = new Map(), notes = [];
  for (const e of events.slice().sort((a, b) => a.t - b.t)) {
    const st = e.m[0] & 0xf0, ch = e.m[0] & 15, k = ch * 128 + e.m[1];
    if (st === 0x90 && e.m[2] > 0) { if (!open.has(k)) open.set(k, []); open.get(k).push(notes.length); notes.push({ ch, p: e.m[1], t: e.t, end: e.t + 0.1, v: e.m[2] }); }
    else if (st === 0x80 || st === 0x90) { const q = open.get(k); if (q && q.length) notes[q.shift()].end = e.t; }
  }
  return notes;
}
export function toEvents(notes) {
  const ev = [];
  for (const n of notes) {
    ev.push({ t: Math.max(0, n.t), m: [0x90 | n.ch, n.p, clampV(n.v)] });
    ev.push({ t: Math.max(n.t + 0.02, n.end), m: [0x80 | n.ch, n.p, 0] });
  }
  // offs before ons at the same moment (a repeated note must not cut itself)
  return ev.sort((a, b) => a.t - b.t || ((a.m[0] & 0xf0) === 0x80 ? -1 : 1));
}

const frac = (t, beat) => { const x = t / beat + 1e-6; return x - Math.floor(x); };
const beatIn = (t, beat, beats) => Math.floor(t / beat + 1e-6) % Math.max(1, Math.round(beats));
const onBeat = (t, beat) => { const f = frac(t, beat); return f < 0.08 || f > 0.96; };

/**
 * One lap of the band, polished. g = groove, beat / bar in seconds, keysCh = the band's keys channel,
 * barOffset = bars since the jam started (for the 16-bar arc), tempo in BPM.
 */
export function polish(events, { g, beat, bar, tempo, keysCh = 2, barOffset = 0 }) {
  const fam = familyOf(g), four = g.beats === 4;
  let ns = toNotes(events);
  const isKeys = (n) => n.ch === keysCh;

  // akcenty
  ns = ns.map((n) => {
    if (n.ch !== DRUM) return n;
    const off = !onBeat(n.t, beat), b = beatIn(n.t, beat, g.beats);
    if (fam === 'swing' && four) {
      if (HATS.has(n.p)) return { ...n, v: off ? n.v * 0.55 : b % 2 ? Math.max(n.v, 96) : n.v * 0.8 };
      if (SNARE.has(n.p)) return { ...n, v: off || b % 2 === 0 ? n.v * 0.35 : n.v };
    } else if (fam === 'straight' && four) {
      if (HATS.has(n.p) && off) return { ...n, v: n.v * 0.7 };
      if (SNARE.has(n.p) && (off || b % 2 === 0)) return { ...n, v: n.v * 0.5 };
    } else if (HATS.has(n.p) && off) return { ...n, v: n.v * 0.8 };
    return n;
  });

  // swing: the off-beat eighth of drums and bass later (at 200+ BPM eighths are almost even anyway)
  const sw = bandSwing(g, tempo);
  if (sw !== (g.swing || 0)) {
    const target = 0.5 + sw;
    ns = ns.map((n) => {
      if (n.ch !== DRUM && n.ch !== BASS) return n;
      const f = frac(n.t, beat);
      if (f < 0.5 || f > target - 0.005 || f > 0.75) return n;
      const d = (target - f) * beat;
      return { ...n, t: n.t + d, end: n.end + d };
    });
  }

  // luz
  if (LAID.has(g.id)) {
    ns = ns.map((n) => {
      if (n.ch === DRUM && SNARE.has(n.p)) return { ...n, t: n.t + 0.018, end: n.end + 0.018 };
      if (n.ch === BASS && beatIn(n.t, beat, g.beats) === 0 && frac(n.t, beat) < 0.05 && n.t > 0.01) return { ...n, t: n.t - 0.008 };
      return n;
    });
  }

  // bas (+ balans)
  const keep = fam === 'swing' || LONG_BASS.has(g.id) ? 0.85 : 0.6;
  ns = ns.map((n) => {
    if (n.ch !== BASS) return n;
    const one = beatIn(n.t, beat, g.beats) === 0 && frac(n.t, beat) < 0.05;
    return { ...n, end: n.t + Math.max(0.06, (n.end - n.t) * keep), v: n.v + 12 + (one ? 12 : -8) };
  });

  // układ + mniej + balans (keys)
  const bassNotes = ns.filter((n) => n.ch === BASS).sort((a, b) => a.t - b.t);
  const bassAt = (t) => { let p = null; for (const n of bassNotes) { if (n.t > t + 0.05) break; p = n.p; } return p; };
  const groups = new Map();
  for (const n of ns.filter(isKeys)) { const k = Math.round(n.t * 50); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
  const hits = [...groups.entries()].sort((a, b) => a[0] - b[0]).map(([, g2]) => g2);
  const span = Math.max(beat, (ns.reduce((m, n) => Math.max(m, n.end), 0)));
  // only chord hits count (an arpeggio is single notes and keeps every one)
  const chordHits = hits.filter((h) => h.length > 1);
  const dense = chordHits.length / (span / beat) > 1.2;
  const loud = chordHits.length ? chordHits.reduce((s, h) => s + Math.max(...h.map((n) => n.v)), 0) / chordHits.length : 0;
  const keys = [];
  for (const h of hits) {
    const t = Math.min(...h.map((n) => n.t));
    if (dense && h.length > 1 && !onBeat(t, beat) && Math.max(...h.map((n) => n.v)) < loud) continue;
    if (h.length === 1) { keys.push({ ...h[0], v: h[0].v - 18 }); continue; }
    const bp = bassAt(t);
    const pcs = [...new Set(h.map((n) => n.p % 12))];
    const drop = [];
    if (pcs.length > 3 && bp != null && pcs.includes(bp % 12)) drop.push(bp % 12);
    if (pcs.length - drop.length > 3 && bp != null && pcs.includes((bp + 7) % 12)) drop.push((bp + 7) % 12);
    const seen = new Set();
    const chosen = h.slice().sort((a, b) => b.p - a.p)
      .filter((n) => !drop.includes(n.p % 12) && !seen.has(n.p % 12) && seen.add(n.p % 12)).slice(0, 3);
    const lift = Math.max(...chosen.map((n) => n.p)) < 72 && Math.max(...chosen.map((n) => n.p)) + 12 <= 96 ? 12 : 0;
    chosen.forEach((n) => keys.push({ ...n, p: n.p + lift, v: n.v - 18 }));
  }
  ns = ns.filter((n) => !isKeys(n)).concat(keys);

  // łuk: 16 bars, from 0.85 up to 1.1 and back
  const bars = ARC_BARS;
  ns = ns.map((n) => {
    if (n.ch !== DRUM && n.ch !== BASS && n.ch !== keysCh) return n;
    const phase = ((barOffset + n.t / bar) % bars) / bars;
    return { ...n, v: n.v * (0.85 + 0.25 * Math.sin(Math.PI * phase)) };
  });

  return toEvents(ns);
}
