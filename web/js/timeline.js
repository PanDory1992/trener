// 2.11: oś czasu sesji w Mojej muzyce. Czyste (test w timeline.test.js): każda fraza to pasek na osi sesji,
// w miejscu i długości jak w czasie, wysokość = gęstość gry (dźwięki na sekundę) wobec najgęstszej frazy sesji.

/** Paski frazy dla sesji {start, end, fragments: [{start, dur, n}]} → [{left, width, h}] w procentach. */
export function sessionTimeline(s) {
  const frs = (s && s.fragments) || [];
  const t0 = s && s.start, span = Math.max(1, ((s && s.end) || 0) - t0);
  if (!frs.length || !Number.isFinite(t0)) return [];
  const dens = frs.map((f) => (f.n || 0) / Math.max(1, f.dur || 0));
  const top = Math.max(...dens) || 1;
  return frs.map((f, i) => {
    const left = Math.min(100, Math.max(0, ((f.start - t0) / span) * 100));
    const width = Math.min(100 - left, Math.max(0.6, ((f.dur || 0) / span) * 100));
    return { left: +left.toFixed(2), width: +width.toFixed(2), h: Math.round(30 + 70 * (dens[i] / top)) };
  });
}
