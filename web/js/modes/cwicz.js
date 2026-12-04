// 1.29: one menu entry for the exercises with points (the menu went from 22 to 14 entries)
import * as store from '../store.js';
import { MODES } from '../store.js';
import { el, fill } from '../ui.js';

export const DRILLS = ['palce', 'echo', 'dynamika', 'akordy', 'docelowe', 'aksak', 'improv', 'fiszki'];

export function mount(stage, ctx) {
  fill(stage,
    el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Ćwiczenia'),
      el('p', { class: 'mode-sub' }, 'Krótkie ćwiczenia z wynikiem, gdy chcesz popracować nad jedną rzeczą. Poziom widać na stronie ćwiczenia.'))),
    el('div', { class: 'cw-tiles' }, DRILLS.map((id) => el('button', { class: 'cw-tile', 'data-view': id, style: { '--c': MODES[id].color }, onclick: () => ctx.go && ctx.go(id) },
      el('b', {}, MODES[id].title), el('span', {}, MODES[id].blurb)))));
  return { destroy() {} };
}
