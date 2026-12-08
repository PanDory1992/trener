// "W twojej grze" (2.6, E1): each idea of Teoria, shown in what YOU played lately. Pure: mygame.test.js.
// In: analyses of your recent fragments ({ id, start, an } where an = review.analyzeFragment). Out: per topic of
// Teoria (numery, akord, tonacja, ruch, uklad, nad, rytm, akomp) up to three facts, each with the fragment that
// shows it best, so a click opens its Przegląd. Honest: a topic with nothing in your playing says so.

const plural = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);
const top = (m, k = 3) => [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, k);
function tally(m, key, ex) { const x = m.get(key) || { n: 0, ex }; x.n++; if (!x.ex) x.ex = ex; m.set(key, x); }

const SEVENTH = new Set(['maj7', 'dom7', 'm7', 'm7b5', 'dim7', 'mMaj7', 'maj9', 'dom9', 'm9', 'dom13', 'dom7sus4']);
const ROLE_PL = { passing: 'przejściowe', neighbour: 'ozdobniki', approach: 'dojścia półtonem', appoggiatura: 'opóźnienia', barwa: 'barwy (9, 11, 13)', blues: 'niebieskie nuty', unikany: 'tarcia', obcy: 'obce dźwięki' };

export function gameFacts(items) {
  const keys = new Map(), nums = new Map(), names = new Map(), kinds = new Map(), loops = new Map(), inv = new Map(),
    roles = new Map(), feels = new Map(), hands = new Map(), shapes = new Map();
  const bpms = [];
  let chordsN = 0, sevenths = 0, sevEx = null;
  for (const { id, start, an } of items) {
    if (!an || an.empty) continue;
    const ex = { id, start };
    if (an.key) tally(keys, an.key, ex);
    if (an.bpm) bpms.push(an.bpm);
    if (an.feel && an.feel.word) tally(feels, an.feel.word, ex);
    if (an.loop && an.loop.length >= 2) tally(loops, an.loop.join(' – '), ex);
    for (const c of an.chords || []) {
      if (c.kind !== 'chord' || c.unsure) continue;   // only chords the engine is sure of become facts about you
      chordsN++;
      if (c.number) tally(nums, String(c.number).replace(/[^0-9♭♯#b/IViv]+.*$/, '') || c.number, ex);
      tally(names, c.name, ex);
      if (SEVENTH.has(c.q)) { sevenths++; sevEx = sevEx || ex; }
      tally(kinds, c.q && /^(min|m7|m9|m6|m7b5)$/.test(c.q) ? 'molowe' : c.q === 'dim' || c.q === 'dim7' ? 'zmniejszone' : 'durowe', ex);
      if (c.inversion) tally(inv, c.inversion, ex);
      for (const o of c.outside || []) if (ROLE_PL[o.role]) tally(roles, o.role, ex);
      for (const l of c.lines || []) {
        const m = /^lewa:\s*([^·]+)/.exec(l);
        if (m) { const k = m[1].trim().split(/\s+/).length; tally(hands, k === 1 ? 'sam bas' : k === 2 ? 'bas i jeden dźwięk' : 'cały akord', ex); }
        const u = /^układ:\s*(.+)$/.exec(l);
        if (u) tally(shapes, u[1].trim(), ex);
      }
    }
  }
  const F = {};
  const fact = (topic, text, ex) => { (F[topic] = F[topic] || []).push({ text, ...(ex ? { frag: ex.id, start: ex.start } : {}) }); };
  const n = items.filter((x) => x.an && !x.an.empty).length;
  if (!n) return { n: 0, facts: {} };

  for (const [k, x] of top(keys)) fact('tonacja', `${k}: ${x.n} ${plural(x.n, 'fraza', 'frazy', 'fraz')}`, x.ex);
  const numTop = top(nums, 4);
  if (numTop.length) fact('numery', `Najczęściej grasz akordy numer ${numTop.map(([k]) => k).join(', ')}.`, numTop[0][1].ex);
  for (const [k, x] of top(names, 2)) fact('akord', `${k}: ${x.n} razy`, x.ex);
  if (chordsN) fact('akord', sevenths ? `Septymowe to ${Math.round((100 * sevenths) / chordsN)}% twoich akordów.` : 'Grasz same trójdźwięki: septyma to następny kolor.', sevEx);
  for (const [k, x] of top(loops, 2)) fact('ruch', `Wracasz do pętli ${k} (${x.n} ${plural(x.n, 'raz', 'razy', 'razy')}).`, x.ex);
  if (!loops.size && names.size >= 3) fact('ruch', 'Nie powtarzasz jeszcze żadnej pętli akordów: każda fraza idzie inaczej.', null);
  const invTotal = [...inv.values()].reduce((a, x) => a + x.n, 0);
  const shTotal = [...shapes.values()].reduce((a, x) => a + x.n, 0);
  for (const [k, x] of top(shapes, 2)) fact('uklad', `Układ ${k}: ${Math.round((100 * x.n) / shTotal)}% akordów.`, x.ex);
  for (const [k, x] of top(inv, 2)) fact('uklad', `${k === 'zasadnicze' ? 'W położeniu zasadniczym' : k === 'przewrót' ? 'W przewrocie' : 'Bez prymy'}: ${Math.round((100 * x.n) / invTotal)}% akordów.`, x.ex);
  for (const [k, x] of top(roles, 3)) fact('nad', `${ROLE_PL[k][0].toUpperCase()}${ROLE_PL[k].slice(1)}: ${x.n}`, x.ex);
  if (!roles.size && chordsN) fact('nad', 'Prawie wszystkie twoje dźwięki należą do akordu.', null);
  if (bpms.length) { const s = bpms.slice().sort((a, b) => a - b); fact('rytm', `Tempo zwykle ${s[Math.floor(s.length / 2)]} BPM${s[0] !== s[s.length - 1] ? ` (od ${s[0]} do ${s[s.length - 1]})` : ''}.`, null); }
  for (const [k, x] of top(feels, 2)) fact('rytm', `Ósemki ${k}: ${x.n} ${plural(x.n, 'fraza', 'frazy', 'fraz')}`, x.ex);
  const hTotal = [...hands.values()].reduce((a, x) => a + x.n, 0);
  for (const [k, x] of top(hands, 2)) fact('akomp', `Lewa gra ${k} w ${Math.round((100 * x.n) / hTotal)}% akordów.`, x.ex);
  return { n, facts: F };
}
