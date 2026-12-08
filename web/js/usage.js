// F3: where the time goes. days[d].places = {view: seconds} (app.js placeTick, every 10 s the page is visible).
// Pure, tests in usage.test.js. The table in Dziennik is there to stop guessing which parts of Trener are used.

/** The last n days up to today: {rows: [{view, sec, days}], total, daysWithData, since}. Most used first. */
export function placesUsage(days, today, n = 14) {
  const end = new Date(`${today}T12:00:00`);
  const by = {};
  let total = 0, daysWithData = 0, since = null;
  for (let k = n - 1; k >= 0; k--) {
    const d = new Date(end); d.setDate(d.getDate() - k);
    const iso = d.toLocaleDateString('sv');
    const p = days[iso] && days[iso].places;
    if (!p) continue;
    daysWithData++;
    if (!since) since = iso;
    for (const [view, sec] of Object.entries(p)) {
      if (!(sec > 0)) continue;
      const r = by[view] || (by[view] = { view, sec: 0, days: 0 });
      r.sec += sec; r.days++; total += sec;
    }
  }
  return { rows: Object.values(by).sort((a, b) => b.sec - a.sec), total, daysWithData, since };
}
