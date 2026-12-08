// Warsztat (2.4, C6): your fragment, changed so you can learn or develop it. Pure: tests in workshop.test.js.
// notes [[pitch, t, dur, vel]] (seconds from the fragment's start), as everywhere in Trener.

/** Where the hands part: the widest gap between neighbouring pitches near the middle, else middle C. */
export function handSplit(notes) {
  const ps = [...new Set(notes.map((n) => n[0]))].sort((a, b) => a - b);
  let best = 60, gap = 0;
  for (let i = 1; i < ps.length; i++) {
    const g = ps[i] - ps[i - 1];
    const mid = (ps[i] + ps[i - 1]) / 2;
    if (mid >= 50 && mid <= 70 && g > gap) { gap = g; best = ps[i]; }
  }
  return gap >= 5 ? best : 60;
}

/** Long-short eighths: notes on the second half of each beat move to `ratio` of it (2/3 = swing, 0.5 = straight). */
export function setFeel(notes, bpm, ratio) {
  const beat = 60 / bpm;
  return notes.map(([p, t, d, v, ...h]) => {
    const b = Math.floor(t / beat + 1e-6), f = t / beat - b;
    if (f > 0.3 && f < 0.8) return [p, Math.round((b + ratio) * beat * 1000) / 1000, d, v, ...h];
    return [p, t, d, v, ...h];
  });
}

/**
 * The fragment as you want to hear it. o: {from, to (s), tempo (1 = as played), shift (semitones), hands ('both' |
 * 'left' | 'right': what Trener plays), split, feel (null | 'prosto' | 'swing'), bpm, silence (true: every second bar
 * is yours, Trener is silent)}. Returns {play: notes Trener plays, yours: the notes left for you}, times from 0.
 */
export function shape(notes, o = {}) {
  const from = o.from || 0, to = o.to ?? Infinity, tempo = o.tempo || 1, shift = o.shift || 0;
  const split = o.split ?? handSplit(notes);
  let ns = notes.filter((n) => n[1] >= from - 1e-6 && n[1] < to).map(([p, t, d, v, ...h]) => [p + shift, t - from, Math.min(d, to - t), v, ...h]);
  if (o.feel && o.bpm) ns = setFeel(ns, o.bpm, o.feel === 'swing' ? 2 / 3 : 0.5);
  ns = ns.map(([p, t, d, v, ...h]) => [p, Math.round((t / tempo) * 1000) / 1000, Math.round((d / tempo) * 1000) / 1000, v, ...h]);
  // an arrangement knows its hands (5th number: 0 left, 1 right); your own playing is split by register
  const lh = (n) => (n.length > 4 ? n[4] === 0 : n[0] - shift < split);
  let play = o.hands === 'left' ? ns.filter(lh) : o.hands === 'right' ? ns.filter((n) => !lh(n)) : ns;
  let yours = o.hands === 'left' ? ns.filter((n) => !lh(n)) : o.hands === 'right' ? ns.filter(lh) : [];
  if (o.silence && o.bpm) {
    const bar = (4 * 60) / o.bpm / tempo;
    const mine = (n) => Math.floor(n[1] / bar + 1e-6) % 2 === 1;
    yours = [...yours, ...play.filter(mine)].sort((a, b) => a[1] - b[1]);
    play = play.filter((n) => !mine(n));
  }
  return { play, yours, dur: Math.max(0, ...ns.map((n) => n[1] + n[2])) };
}

/** MIDI events for the bus (channel 3 via bus.play), one pass starting at `at` seconds. */
export function toEvents(notes, at = 0) {
  const ev = [];
  for (const [p, t, d, v] of notes) {
    if (p < 21 || p > 108) continue;
    ev.push({ t: at + t, m: [0x90, p, Math.max(1, Math.min(127, v || 70))] });
    ev.push({ t: at + t + Math.max(0.05, d), m: [0x80, p, 0] });
  }
  return ev.sort((a, b) => a.t - b.t);
}
