// Mapa (2.3, C5): "what is possible". The tools are not places any more: here they are, by what they are for,
// next to what the learner model says lies right beside what you do now, and what is due (offered, never pushed).
// The top half is the old start screen's content (start.js in "mapa" mode), so nothing of it is lost.
import { el } from '../ui.js';
import { mount as startMount } from './start.js';

/** [group, line, [[view, preset|null, label], ...]] */
export const TOOLS = [
  ['Zrozum', 'Dlaczego coś brzmi tak, jak brzmi.', [
    ['teoria', null, 'Teoria: osiem myśli, każda z laboratorium'],
    ['progresje', null, 'Progresje: 113 ciągów akordów, szkielet, bas, Zamień / Pożycz'],
    ['kolo', null, 'Koło tonacji: gamy, akordy, akompaniament'],
    ['umiem', null, 'Co już umiem: tylko to, co widać, z dowodem'],
  ]],
  ['Graj z materiałem', 'Utwór, progresja albo pętla, z zespołem.', [
    ['piosenki', null, 'Piosenki: twoje akordy z tekstem, zespół gra z tobą'],
    ['jam', null, 'Jam w pełnym widoku: edytor, perkusista, eksport MIDI'],
    ['aranzer', null, 'Aranżer: ulubiony utwór z pliku MIDI na twoje dwie ręce, łatwo albo pełniej'],
    ['improv', null, 'Improwizacja: lewa trzyma bas, prawa gra według jednej zasady'],
  ]],
  ['Lewa ręka', 'Wzory akompaniamentu na twoich akordach.', [
    ['progresje', { tab: 'warsztat', lens: 'graj', rhythm: 'pompe' }, 'La pompe, stride, boogie, montuno i 6 innych (Progresje → Jak zagrać)'],
    ['improv', null, 'Lewa jako bas: 6 wzorów od burdonu do przedtaktu'],
  ]],
  ['Ręce i palce', 'Krótkie ćwiczenia z wynikiem, gdy chcesz popracować nad jedną rzeczą.', [
    ['palce', null, 'Palce: palcowanie w stałej pozycji'],
    ['akordy', null, 'Siłownia akordów: prawdziwe progresje, przewroty'],
    ['dynamika', null, 'Echo dynamiki: cicho i głośno pod kontrolą'],
    ['docelowe', null, 'Nuty docelowe: trafiaj w dźwięk akordu na zmianie'],
    ['aksak', null, 'Aksak: nieparzyste metrum z Bałkanów'],
  ]],
  ['Słuch', 'Usłysz, zanim zagrasz.', [
    ['ucho', null, 'Ze słuchu: melodia, którą odnajdujesz na klawiszach'],
    ['echo', null, 'Echo: posłuchaj i zagraj z pamięci'],
    ['progresje', { tab: 'trening' }, 'Gry słuchu: bas, dom, jakość akordu, swing'],
    ['odsluch', null, 'Odsłuch zespołu: osiem par na ślepo, co sprawia, że zespół brzmi lepiej'],
  ]],
  ['Nuty', 'Osobny świat z pięciolinią.', [
    ['nuty', null, 'Nuty: na żywo, czytanie, Zeszyt z twojej gry, Śpiewnik'],
  ]],
];

export function mount(stage, ctx) {
  const tools = el('section', { class: 'st-sec mp-tools' }, el('h2', {}, 'Narzędzia'),
    el('div', { class: 'mp-groups' }, TOOLS.map(([g, line, items]) => el('div', { class: 'mp-group' },
      el('h3', {}, g), el('p', { class: 'muted' }, line),
      el('ul', {}, items.map(([view, preset, label]) => el('li', {},
        el('button', { class: 'linkish mp-tool', 'data-view': view, onclick: () => ctx.go && ctx.go(view, preset ? { preset } : {}) }, label))))))));
  return startMount(stage, { ...ctx, mapa: tools });
}
