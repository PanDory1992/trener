// 1.26 (W-18, W-13, W-16, W-17, W-31, W-14): two quiet screens on top of everything.
// "Wróć do muzyki" (start): what you played last, 14 equal doors into music plus your own, at most three suggestions
// from the edge of what you can, one list of what is due today, and a line about what Trener heard in your free
// playing. "Co już umiem zagrać" (umiem): sentences about music, never ids; the map only on request.
import * as bus from '../bus.js';
import * as store from '../store.js';
import { el, fill } from '../ui.js';
import { STYLE_PACKS } from '../style-packs.js';
// 2.11: każde wejście w styl ma mały znak rytmu (8 ósemek: x = uderzenie) w kolorze rodziny stylów
const DOOR_MARK = {
  jazz: ['x..x.x..', 'var(--role-5)'], manouche: ['..x...x.', 'var(--role-7)'], soul: ['x..x..x.', 'var(--role-3)'],
  blues: ['x.xx.xx.', 'var(--role-5)'], funk: ['x.xxx.x.', 'var(--role-1)'], balkany: ['x.x.x..', 'var(--role-3)'],
  europa: ['x.x.x.x.', 'var(--role-7)'], afrokuba: ['x..x..x.', 'var(--role-1)'], brazylia: ['x..x..x.', 'var(--good)'],
  tango: ['x.x.x.x.', 'var(--role-7)'], reggae: ['..x...x.', 'var(--good)'], afryka: ['x.xx.x.x', 'var(--role-3)'],
  klasyka: ['xxxxxxxx', 'var(--role-5)'], eksperyment: ['x....x..', 'var(--good)'],
};
function doorMark(id) {
  const [pat, col] = DOOR_MARK[id] || ['x...x...', 'var(--ink-3)'];
  return el('span', { class: 'st-mark', 'aria-hidden': 'true', style: { '--m': col } }, [...pat].map((c) => el('i', { class: c === 'x' ? 'on' : '' })));
}
import { suggestions, canPlay, addFreePlay, dueList, claimLevel, CLAIM_WORDS } from '../learner.js';
import { COMPS, DOMAINS } from '../competencies.js';
import { reviewBar, dailyReviews, allReviews } from '../reviewbar.js';
import { dueCells } from '../cells.js';
import { MODES } from '../store.js';

const DEBT_NAME = { echo: 'Echo', dynamika: 'Echo dynamiki', akordy: 'Siłownia', docelowe: 'Nuty docelowe', ucho: 'Ze słuchu', aksak: 'Aksak', improv: 'Improwizacja' };

/** The views whose last use "Graj dalej" offers. */
export const RESUMABLE = ['kolo', 'teoria', 'progresje', 'piosenki', 'nauka', 'jam', 'improv', 'echo'];

function goBtn(ctx, text, go, cls = 'btn') {
  const [view, preset] = go;
  return el('button', { class: cls, onclick: () => ctx.go && ctx.go(view, preset ? { preset } : {}) }, text);
}

export function mount(stage, ctx) {
  const model = store.learner();
  const today = store.today();
  const last = (store.data.modes.start || {}).last;
  const freeBox = el('div', { class: 'st-free' });

  // W-17: everything due today, from every corner of Trener
  // 1.29: the one place for reviews; at most 5 a day, the oldest first, the rest waits
  const walker = reviewBar({ itemId: () => null, go: (v, x) => ctx.go && ctx.go(v, x || {}), rerender: () => ctx.go && ctx.go(ctx.mapa ? 'mapa' : 'start'), way: () => 'tempo' });
  const revToday = dailyReviews();
  const revWaiting = allReviews().length - revToday.length;
  const album = ((store.data.modes.progresje || {}).album) || {};
  const debts = Object.entries(store.data.modes || {}).filter(([id, r]) => DEBT_NAME[id] && r && Array.isArray(r.debts) && r.debts.length).map(([id]) => ({ mode: id, title: DEBT_NAME[id] }));
  const due = dueList({ reviews: [], cells: dueCells(album, today).length, debts });

  const sug = suggestions(model, { today });
  const mine = ((store.data.modes.jam || {}).saved || []).slice(0, 6);

  fill(stage,
    el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, ctx.mapa ? 'Mapa' : 'Wróć do muzyki'),
      el('p', { class: 'mode-sub' }, ctx.mapa ? 'Co można: obok tego, co robisz, do powtórki, wejścia w style i wszystkie narzędzia. Nic tu nie jest obowiązkowe.' : 'Zacznij od czegokolwiek: stylu, utworu, akordu albo ciekawości.'))),
    el('div', { class: 'start' },
      ctx.mapa ? null : last && last.view && MODES[last.view] ? el('section', { class: 'st-sec st-last' },
        goBtn(ctx, `Graj dalej: ${MODES[last.view].title}`, [last.view, null], 'btn primary big'),
        goBtn(ctx, 'Przegląd dzisiejszej gry', ['muzyka', { review: 'today' }], 'btn big st-review')) : el('section', { class: 'st-sec st-last' },
        goBtn(ctx, 'Przegląd dzisiejszej gry', ['muzyka', { review: 'today' }], 'btn big st-review')),
      sug.length ? el('section', { class: 'st-sec' }, el('h2', {}, ctx.mapa ? 'Obok tego, co robisz' : 'Może teraz'),
        el('div', { class: 'st-sug' }, sug.map((x) => goBtn(ctx, x.text, x.go, `btn st-sug-${x.kind}`)))) : null,
      el('section', { class: 'st-sec' }, el('h2', {}, ctx.mapa ? 'Wejścia w style' : 'Wejścia'),
        el('div', { class: 'st-doors' },
          STYLE_PACKS.map((p) => el('button', { class: 'st-door', title: p.line, style: { '--m': (DOOR_MARK[p.id] || [])[1] || 'var(--ink-3)' }, onclick: () => ctx.go && ctx.go(ctx.mapa ? 'granie' : 'jam', { preset: { pack: p.id } }) }, doorMark(p.id), el('b', {}, p.name), el('span', {}, p.line))),
          mine.map((s, i) => el('button', { class: 'st-door mine', onclick: () => ctx.go && ctx.go(ctx.mapa ? 'granie' : 'jam', { preset: { saved: i } }) }, el('b', {}, s.name), el('span', {}, 'Twoje'))))),
      revToday.length || due.length ? el('section', { class: 'st-sec st-due-sec' }, el('h2', {}, 'Do powtórki dziś'),
        revToday.length ? el('p', {}, el('button', { class: 'btn primary p2-due', title: revToday.map((x) => x.prompt).join('\n'), onclick: () => walker.start(revToday) }, `Zagraj powtórki (${revToday.length})`),
          el('span', { class: 'muted' }, ' po jednym przejściu bez świateł:')) : null,
        revToday.length ? el('ol', { class: 'st-due-list' }, revToday.map((x) => el('li', {}, x.title))) : null,
        revWaiting > 0 ? el('p', { class: 'muted' }, `Najwyżej 5 powtórek dziennie. ${revWaiting} czeka na kolejne dni, najdawniejsze pójdą pierwsze.`) : null,
        due.length ? el('div', { class: 'st-due' }, due.map((d) => goBtn(ctx, d.text, d.go, 'btn small'))) : null) : null,
      el('section', { class: 'st-sec' }, freeBox),
      el('p', {}, el('button', { class: 'btn ghost', onclick: () => ctx.go && ctx.go('umiem') }, 'Co już umiem zagrać →')),
      ctx.mapa || null));

  function renderFree() {
    const on = store.data.settings.freePlay !== false;
    const items = (model.free || []).filter((x) => x.day === today).slice(-3).reverse();
    fill(freeBox, el('p', { class: 'muted' }, on
      ? (items.length ? ['Z twojego swobodnego grania dziś: ', items.map((x) => x.text).join(' · '), '.'] : 'Trener słucha też twojego swobodnego grania. Wyłączysz to w Ustawieniach.')
      : 'Analiza swobodnej gry jest wyłączona (Ustawienia).'));
  }
  renderFree();
  // W-13: today's free playing, quietly, at most once a minute
  let alive = true;
  if (store.data.settings.freePlay !== false && bus.getJSON) {
    bus.getJSON(`/api/phrases?day=${today}`).then((r) => {
      if (!alive || !r || !Array.isArray(r.phrases)) return;
      if (addFreePlay(model, today, r.phrases)) { store.save(); renderFree(); }
    }).catch(() => {});
  }
  return { destroy() { alive = false; } };
}

/** "Co już umiem zagrać" (W-31) with the map on request (W-14). */
export function mountUmiem(stage, ctx) {
  const model = store.learner();
  const { stable, repeat, seen } = canPlay(model);
  const map = el('details', { class: 'um-map' }, el('summary', {}, 'Mapa (dla ciekawych)'),
    el('div', { class: 'um-grid' }, Object.entries(DOMAINS).map(([d, name]) => el('div', { class: 'um-dom' }, el('h3', {}, name),
      COMPS.filter((c) => c.dom === d).map((c) => { const k = claimLevel(model, c.id); const l = { widziane: 2, powtarza: 3, stabilne: 5 }[k] || 0; return el('div', { class: `um-c l${l}`, title: k ? CLAIM_WORDS[k] : 'nie wiem' }, el('i'), c.name); })))));
  // 2.0: three honest levels, each sentence with what it stands on; nothing claimed beyond the evidence
  const sec = (title, sub, list) => list.length ? el('section', { class: 'um-sec' }, el('h2', {}, title), el('p', { class: 'muted um-sub' }, sub),
    el('ul', {}, list.map((x) => el('li', {}, x.text, el('span', { class: 'um-w' }, ` · ${x.evidence}`),
      x.link ? el('button', { class: 'um-proof', type: 'button', onclick: () => ctx.go && ctx.go(x.link[0], x.link[1] ? { preset: x.link[1] } : {}) }, x.link[2]) : null)))) : null;
  fill(stage,
    el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Co już umiem zagrać'),
      el('p', { class: 'mode-sub' }, 'Tylko to, co widać w twoim graniu. Przy każdym zdaniu: na czym stoi.'))),
    el('div', { class: 'umiem' },
      stable.length || repeat.length || seen.length ? null
        : el('p', { class: 'muted' }, 'Jeszcze nic nie wiem. Zagraj cokolwiek: Jam, progresję, piosenkę. Zdania pojawią się same.'),
      sec('Stabilne', 'W co najmniej 3 dni, w 2 tonacjach, w muzyce (swobodna gra, Jam albo piosenka, nie tylko ćwiczenie) i po tygodniu przerwy.', stable),
      sec('Powtarza się', 'Wychodzi ci sam w co najmniej 3 różne dni.', repeat),
      sec('Widziane', 'Wyszło co najmniej raz. To jeszcze nie znaczy, że umiesz.', seen),
      map,
      el('p', {}, el('button', { class: 'btn ghost', onclick: () => ctx.go && ctx.go('mapa') }, '← Mapa'))));
  return { destroy() {} };
}
