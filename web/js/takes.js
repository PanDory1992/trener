// Wtedy i dziś (2.6, E3): two takes of the same piece side by side, in numbers you can hear. Pure: takes.test.js.
// A take: { start (s, absolute), notes [[p, t, d, v]] (t from start), meta { bpm, beat0 (absolute, the band's beat 1) } }.

const median = (xs) => { const s = xs.slice().sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : 0; };

/** What a take shows: how many notes, how even against the band's eighths, where you stopped, how wide the dynamics. */
export function takeStats(take) {
  const ns = (take.notes || []).slice().sort((a, b) => a[1] - b[1]);
  const on = [];
  for (const n of ns) if (!on.length || n[1] - on[on.length - 1] > 0.03) on.push(n[1]);
  const out = { n: ns.length, dur: ns.length ? Math.max(...ns.map((n) => n[1] + n[2])) : 0, spreadMs: null, stops: 0, velLo: 0, velHi: 0, bpm: null };
  const vs = ns.map((n) => n[3]).sort((a, b) => a - b);
  if (vs.length) { out.velLo = vs[Math.floor(vs.length * 0.1)]; out.velHi = vs[Math.floor(vs.length * 0.9)]; }
  const m = take.meta || {};
  if (m.bpm > 0) {
    out.bpm = m.bpm;
    const beat = 60 / m.bpm, g0 = (m.beat0 ?? take.start) - take.start;
    // your onsets against the band's eighths: the fixed delay of the setup (median) is not your fault, the spread is.
    // 2.9.3: the offbeat eighth sits where the band swung it (meta.swing, part of a beat; old takes have none = straight)
    const grid = [0, 0.5 + Math.max(0, Math.min(0.3, m.swing || 0)), 1].map((x) => x * beat);
    const off = on.map((t) => {
      const x = (((t - g0) % beat) + beat) % beat;
      return grid.map((g) => x - g).reduce((a, b) => (Math.abs(b) < Math.abs(a) ? b : a));
    });
    const mid = median(off);
    if (off.length >= 8) out.spreadMs = Math.round(median(off.map((x) => Math.abs(x - mid))) * 1000);
    for (let k = 1; k < on.length; k++) if (on[k] - on[k - 1] > 2 * beat) out.stops++;
  }
  return out;
}

/** Then and now in a few sentences (each says which way is better), plus how many got better. */
export function compareTakes(a, b) {
  const A = takeStats(a), B = takeStats(b);
  const lines = [];
  let better = 0;
  const say = (text, good) => { lines.push({ text, good }); if (good) better++; };
  if (A.spreadMs != null && B.spreadMs != null && A.spreadMs !== B.spreadMs) {
    const good = B.spreadMs < A.spreadMs;
    say(`Równo z zespołem: rozrzut ±${A.spreadMs} ms → ±${B.spreadMs} ms (${good ? 'równiej' : 'mniej równo'})`, good);
  }
  if (A.bpm && B.bpm && A.bpm !== B.bpm) say(`Tempo: ${A.bpm} → ${B.bpm} BPM`, B.bpm > A.bpm);
  if (A.bpm && B.bpm && A.stops !== B.stops) say(`Zatrzymania dłuższe niż 2 uderzenia: ${A.stops} → ${B.stops}`, B.stops < A.stops);
  if (A.n !== B.n) say(`Dźwięków: ${A.n} → ${B.n}`, null);
  const wA = A.velHi - A.velLo, wB = B.velHi - B.velLo;
  if (Math.abs(wA - wB) >= 6) say(`Dynamika: ${A.velLo}–${A.velHi} → ${B.velLo}–${B.velHi} (${wB > wA ? 'szerzej' : 'węziej'})`, wB > wA);
  if (!lines.length) say('Liczby prawie takie same: posłuchaj różnicy.', null);
  return { a: A, b: B, lines, better };
}

/** Both takes one after the other for the bus: the first, 2 s of silence, the second. Events [{t, m}] and when the second starts. */
export function thenAndNow(a, b, gap = 2) {
  const ev = [];
  const add = (notes, at) => { for (const [p, t, d, v] of notes) ev.push({ t: at + t, m: [0x90, p, Math.max(1, Math.min(127, v || 70))] }, { t: at + t + Math.max(0.05, d), m: [0x80, p, 0] }); };
  const lenA = Math.max(0, ...(a.notes || []).map((n) => n[1] + n[2]));
  add(a.notes || [], 0);
  add(b.notes || [], lenA + gap);
  return { events: ev.sort((x, y) => x.t - y.t), second: lenA + gap, total: lenA + gap + Math.max(0, ...(b.notes || []).map((n) => n[1] + n[2])) };
}
