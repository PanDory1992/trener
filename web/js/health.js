// Stan Trenera (F1, F4): what the server's /api/health says, turned into words. Pure: no DOM, tests in health.test.js.
// The point: when something that listens to your playing stops, you see it the same day (the dot turns yellow),
// not three weeks later.

const DAY = 86400;

/** "5 min temu", "wczoraj o 21:40", "3 dni temu". sec = seconds ago; at = unix time of the event (optional). */
export function ago(sec, at = null) {
  if (sec == null) return 'nigdy';
  if (sec < 90) return 'przed chwilą';
  if (sec < 3600) return `${Math.round(sec / 60)} min temu`;
  if (sec < 6 * 3600) return `${Math.round(sec / 3600)} godz. temu`;
  if (at) {
    const d = new Date(at * 1000);
    const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    const days = Math.floor(sec / DAY);
    if (days < 1) return `dziś o ${hm}`;
    if (days < 2) return `wczoraj o ${hm}`;
    return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} o ${hm}`;
  }
  return sec < 2 * DAY ? `${Math.round(sec / 3600)} godz. temu` : `${Math.round(sec / DAY)} dni temu`;
}

/** The problems worth a yellow or red dot, most serious first: [{cls: 'bad'|'warn', short, text}]. */
export function healthIssues(h) {
  if (!h) return [];
  const out = [];
  const c = h.log && h.log.check;
  if (c && c.lines >= 20 && c.bad / c.lines > 0.05) {
    out.push({ cls: 'bad', short: 'Zapis gry: inny format', text: `Router zapisuje grę w formacie, którego Trener nie zna (${c.bad} z ${c.lines} ostatnich wierszy). Raporty i Zeszyt mogą kłamać.` });
  }
  if (!h.capturing) out.push({ cls: 'warn', short: 'Zapis gry wyłączony', text: 'Zapis twojej gry jest wyłączony (brak pliku capture-notes). Trener nie widzi swobodnej gry.' });
  else if (h.router && (h.log_age == null || h.log_age > DAY)) {
    out.push({ cls: 'warn', short: 'Zapis gry milczy', text: `Router działa, ale dziennik gry milczy: ostatni dźwięk ${ago(h.log_age, h.log && h.log.last)}. Jeśli grałeś, zapis nie działa.` });
  }
  return out;
}

/** One row per source of the dot's verdict: [{label, value, cls}]. */
export function healthSources(h) {
  if (!h) return [{ label: 'Serwer Trenera', value: 'nie odpowiada', cls: 'bad' }];
  const now = h.now || Date.now() / 1000;
  const c = h.log && h.log.check;
  const since = (t) => (t ? ago(now - t, t) : 'nigdy');
  return [
    { label: 'Router (szyna)', value: h.router ? `działa, ostatni sygnał ${since(h.bus_last)}` : `nie odpowiada${h.bus_last ? `, ostatni sygnał ${since(h.bus_last)}` : ''}`, cls: h.router ? 'ok' : 'bad' },
    { label: 'Zapis twojej gry', value: !h.capturing ? 'wyłączony' : `ostatni dźwięk ${ago(h.log_age, h.log && h.log.last)}`, cls: h.capturing && h.log_age != null && h.log_age < DAY ? 'ok' : 'warn' },
    { label: 'Format zapisu', value: !c || !c.lines ? 'brak wierszy do sprawdzenia' : c.bad ? `${c.bad} z ${c.lines} wierszy niezgodnych` : `zgodny (${c.format === 'mega' ? 'Mega' : 'stary'}, ${c.lines} wierszy)`, cls: c && c.lines && !c.bad ? 'ok' : c && c.bad ? 'bad' : 'warn' },
    { label: 'Zapis postępów', value: since(h.data_last), cls: 'ok' },
  ];
}
