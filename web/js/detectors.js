// 1.25 (W-10): detectors of how you play with the band. They read your notes placed on the band's grid and say, in
// the language of music, what the ear would notice: where you sit against the beat, how your eighths swing against
// the band's, how long your notes are, and whether the left and right hand make la pompe. Said after you stop,
// never while you play. Pure, no DOM; detectors.test.js.
//
// notes: [{ b, dur, note, vel }]: b = your onset in beats from the start of the lap (float), dur = length in beats
// (null when the key is still down). grid: { beats (per bar), swing (the band's: offbeats later by swing of a beat),
// beatSec (seconds per beat), pompe (the style is la pompe) }.

export const SPLIT = 60;   // middle C: below = left hand (as in Improwizacja)

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const frac = (x) => x - Math.floor(x);
const fmt = (x) => String(Math.round(x * 10) / 10).replace('.', ',');

/** Onsets grouped into chords: notes struck within 40 ms count as one hit (time in beats). */
export function hits(notes, beatSec = 0.5) {
  const tol = 0.04 / beatSec;
  const out = [];
  for (const n of [...notes].sort((a, b) => a.b - b.b)) {
    const last = out[out.length - 1];
    if (last && n.b - last.b <= tol) { last.notes.push(n); continue; }
    out.push({ b: n.b, notes: [n] });
  }
  return out;
}

/** Where you sit against the beat: the median offset of hits near a beat, in ms (< 0 ahead, > 0 laid back). */
export function beatOffset(notes, { beatSec = 0.5 } = {}) {
  const near = hits(notes, beatSec).map((h) => { const f = frac(h.b); return f > 0.5 ? f - 1 : f; }).filter((d) => Math.abs(d) <= 0.18);
  if (near.length < 8) return null;
  const ms = Math.round(median(near) * beatSec * 1000);
  return { ms, n: near.length };
}

/**
 * Your swing: hits on the offbeat eighth (phase 0.35–0.8 of a beat) give your long:short ratio; the band's comes
 * from its swing. null with fewer than 6 offbeats.
 */
export function swingFeel(notes, { swing = 0, beatSec = 0.5 } = {}) {
  const off = hits(notes, beatSec).map((h) => frac(h.b)).filter((f) => f >= 0.35 && f <= 0.8);
  if (off.length < 6) return null;
  const p = median(off);
  const band = 0.5 + (swing || 0);
  return { you: p / (1 - p), band: band / (1 - band), n: off.length };
}

/** How long your notes are, in beats (median of finished notes): short ≤ 0.35, long ≥ 0.9. */
export function lengths(notes) {
  const d = notes.map((n) => n.dur).filter((x) => Number.isFinite(x) && x > 0);
  if (d.length < 6) return null;
  const m = median(d);
  return { median: m, kind: m <= 0.35 ? 'krótko' : m >= 0.9 ? 'długo' : 'średnio', n: d.length };
}

/**
 * La pompe: in 4/4, per bar, the left hand on 1 and 3 and the right hand on 2 and 4, short. Counts bars where you
 * played at least three of the four strokes in place (±0.15 beat), and how short the right hand was.
 */
export function pompe(notes, { beats = 4, beatSec = 0.5 } = {}) {
  if (beats !== 4) return null;
  const bars = new Map();
  for (const n of notes) {
    const beat = Math.round(n.b);
    if (Math.abs(n.b - beat) > 0.15) continue;
    const bar = Math.floor(beat / 4), q = ((beat % 4) + 4) % 4;
    if (!bars.has(bar)) bars.set(bar, { L: new Set(), R: new Set(), rd: [] });
    const g = bars.get(bar);
    if (n.note < SPLIT) g.L.add(q); else { g.R.add(q); if (Number.isFinite(n.dur)) g.rd.push(n.dur); }
  }
  const all = [...bars.values()];
  if (all.length < 2) return null;
  const good = all.filter((g) => [g.L.has(0), g.R.has(1), g.L.has(2), g.R.has(3)].filter(Boolean).length >= 3).length;
  const rd = median(all.flatMap((g) => g.rd));
  return { bars: all.length, good, rightLen: rd };
}

/** Everything that has enough notes, as short sentences. */
export function afterJam(notes, grid = {}) {
  const lines = [];
  const beatSec = grid.beatSec || 0.5;
  const off = beatOffset(notes, { beatSec });
  if (off) {
    lines.push(Math.abs(off.ms) <= 15 ? `Grasz równo z bitem (${Math.abs(off.ms)} ms).`
      : off.ms < 0 ? `Grasz przed bitem, średnio ${-off.ms} ms: zespół ciągniesz do przodu.`
        : `Grasz za bitem, średnio ${off.ms} ms${off.ms <= 40 ? ': luźno, jak w soulu' : ': zespół na ciebie czeka'}.`);
  }
  const sw = swingFeel(notes, { swing: grid.swing, beatSec });
  if (sw) {
    const you = fmt(sw.you), band = fmt(sw.band);
    if (!grid.swing) { if (sw.you >= 1.35) lines.push(`Twoje ósemki kołyszą się (${you} : 1), a zespół gra prosto.`); }
    else if (Math.abs(sw.you - sw.band) <= 0.25) lines.push(`Ósemki kołyszesz jak zespół (${you} : 1).`);
    else lines.push(`Twoje ósemki: ${you} : 1, zespół: ${band} : 1. ${sw.you < sw.band ? 'Drugą ósemkę zagraj później i lżej.' : 'Kołyszesz mocniej niż zespół: przy tym tempie trochę prościej.'}`);
  }
  if (grid.pompe) {
    const p = pompe(notes, { beats: grid.beats, beatSec });
    if (p) lines.push(`La pompe: ${p.good} z ${p.bars} taktów (lewa na 1 i 3, prawa na 2 i 4)${p.rightLen != null ? `, prawa trzyma ${fmt(p.rightLen)} ćwierćnuty${p.rightLen > 0.4 ? ': krócej, bardziej jak uderzenie' : ''}` : ''}.`);
  } else {
    const l = lengths(notes);
    if (l) lines.push(`Długość dźwięków: ${l.kind} (mediana ${fmt(l.median)} ćwierćnuty).`);
  }
  return lines;
}
