// 1.27: "Co gdzie jest": orientation. What is new since 4.12 (with a button to each place), and the whole Trener
// section by section with live counts. The new things are also marked in the menu until you open them once
// (settings.seenNew). Counts come from the data itself, so this page never goes out of date.
import * as store from '../store.js';
import { el, fill } from '../ui.js';
import { STYLE_PACKS } from '../style-packs.js';
import { GROOVES } from '../grooves.js';
import { CATALOG } from '../progs.js';
import { RHYTHMS } from '../patterns.js';
import { GAMES } from '../prgames.js';
import { RECIPES } from '../recipes.js';
import { MOVES } from '../moves.js';
import { CELLS } from '../cells.js';
import { TOPICS } from '../teoria-data.js';
import { WAYS_TO_PLAY } from '../lenses.js';
import { PHRASES } from '../phrases.js';
import { COMPS } from '../competencies.js';
import { LH, RH } from '../improv.js';
import { BANK } from '../progbank.js';

/** Where the news is: menu ids that get a "nowe" mark until opened. */
export const NEW_IN = ['cwicz', 'start', 'umiem', 'mapa', 'progresje', 'jam', 'echo', 'settings', 'home', 'help'];
/** 1.30: a place with news again gets its "nowe" back once (the seen mark is per release). */
export const NEW_TAG = { progresje: '1.30', jam: '1.31', mapa: '1.31' };
export const newKey = (id) => (NEW_TAG[id] ? `${id}@${NEW_TAG[id]}` : id);

/** What changed on 4.12 (versions 1.23–1.27), by place. [where (menu id), what, preset?] */
export const NEWS = [
  ['start', 'Wróć do muzyki: pierwszy ekran. Graj dalej, 14 wejść w style, twoje jamy, najwyżej 3 propozycje, lista powtórek na dziś.'],
  ['umiem', 'Co już umiem zagrać: zdania o tym, co już grasz, i mapa umiejętności (zwinięta).'],
  ['progresje', 'Jak zagrać → W jakim rytmie: 10 rytmów akompaniamentu (la pompe, stride, boogie, montuno, funk, bossa…).', { tab: 'warsztat', lens: 'graj' }],
  ['progresje', 'Trening: 3 nowe gry słuchu (jaki to akord, gdzie jest dom, prosto czy swing).', { tab: 'trening' }],
  ['progresje', 'Przepisy: wstęp i zakończenie, jazzowy wstęp i tag, soulowe wyjście.', { tab: 'przepisy' }],
  ['progresje', 'Graj ze mną: ręce i wysokość się liczą, zdanie po złym dźwięku, objazd trudnego miejsca po przejściu.', { tab: 'warsztat', lens: 'graj' }],
  ['jam', 'Pole „Wejście”: styl, akordy i tempo jednym wyborem. Po Stop: „Po jamie”, kilka zdań o twoim graniu.'],
  ['jam', 'Trzy nowe style zespołu: Bebop (szybki swing, jak „Tangerine” Brubecka), Walc manouche (la pompe na trzy) i Rumba manouche (bolero, 3-3-2).'],
  ['jam', 'Nowy styl zespołu: Manouche (la pompe). Klik na 2 i 4 albo z taktami ciszy (obok „Klik”).'],
  ['echo', 'Frazy: krótkie frazy bluesa, manouche, soulu i funku zamiast losowego motywu.'],
  ['akordy', 'Akordy pisane poprawnie (Fm7 = F A♭ C E♭), numery dźwięków w mollu bez znaków zapytania.'],
  ['settings', 'Ustawienia: swobodna gra (co Trener z niej wziął, „Usuń”), przypomnienie o ciele, Scena (duże napisy, kolory rąk).'],
  ['kolo', 'Esc albo C60 najpierw zatrzymuje granie; drugi raz w ciągu 2 sekund: Wróć do muzyki.'],
  ['home', 'Plan dnia to teraz Dziennik: co grałeś i jak idzie. Gotowa sesja ćwiczeń jest zwinięta, otwierasz ją, gdy chcesz plan.'],
  ['help', 'Jak to działa: tematy w tych samych grupach co menu (Na start, Graj, Zrozum, Ćwicz i słuchaj, Inne).'],
  ['piosenki', 'Piosenki bez ustawiania głosu; −½ / +½ dalej przenosi tonację. Strefy rąk w Graj ze mną.'],
  ['progresje', 'Każdy akord w całym Trenerze: kliknięcie = słyszysz i widzisz go na klawiaturze, pół sekundy myszką = jego karta jak na Kole.'],
  ['progresje', 'Biblioteka nigdy nie jest pusta: przy każdej rodzinie liczba progresji, a Pop i Ballada mają też progresje molowe (6 nowych). Twoja progresja z edytora Jamu jest tu w „Twoje”.'],
  ['jam', 'Jam i Progresje to jeden zespół: te same rodziny na liście akordów, te same role, perkusista, klawisze i humanizacja (zmiana w jednym miejscu działa w obu). Twoje progresje z Progresji są na liście w Jamie.'],
  ['cwicz', 'Ćwiczenia: jedna pozycja w menu z kafelkami (Palce, Echo, Echo dynamiki, Siłownia, Nuty docelowe, Aksak, Improwizacja, Fiszki). Menu ma 14 pozycji zamiast 22.'],
  ['start', 'Wszystkie powtórki w jednym miejscu: Wróć do muzyki → Zagraj powtórki. Najwyżej 5 dziennie, najdawniejsze pierwsze. Kostki już nie ma.'],
  ['start', 'Strony do czytania (start, Co gdzie jest, pomoc, ustawienia, Dziennik) mają więcej miejsca: klawiatura na dole jest niższa.'],
];

function counts() {
  const s = store.data;
  const games = Object.keys(GAMES).length + 2;   // + Pętla 5 minut and the album
  return {
    packs: STYLE_PACKS.length, grooves: GROOVES.length, progs: CATALOG.length, bank: BANK.length, rhythms: RHYTHMS.length,
    ways: WAYS_TO_PLAY.length, games, recipes: RECIPES.length, moves: MOVES.length, cells: CELLS.length, topics: TOPICS.length,
    phrases: Object.keys(PHRASES).length, comps: COMPS.length, lh: LH.length, rh: RH.length,
    songs: (s.songs || []).length, jams: ((s.modes.jam || {}).saved || []).length,
    mine: ((s.modes.progresje || {}).mine || []).length,
  };
}

/** The whole Trener: [menu group, [[menu id, name, what is there]]]. */
function sections(c) {
  return [
    ['Na start', [
      ['start', 'Wróć do muzyki', `${c.packs} wejść w style${c.jams ? ` + ${c.jams} twoich jamów` : ''}, propozycje, powtórki na dziś.`],
      ['umiem', 'Co już umiem zagrać', `Zdania o tym, co grasz; mapa ${c.comps} umiejętności na żądanie.`],
    ]],
    ['Graj', [
      ['piosenki', 'Piosenki', `${c.songs} twoich piosenek; zespół gra z tobą, Graj ze mną po akordach.`],
      ['progresje', 'Progresje', `${c.progs} progresji${c.mine ? ` + ${c.mine} twoich` : ''} · Warsztat: 4 soczewki, ${c.ways} sposobów i ${c.rhythms} rytmów · ${c.moves} ruchów · ${c.recipes} przepisów · ${c.games} gier · album ${c.cells} komórek.`],
      ['jam', 'Jam', `Zespół: ${c.grooves} stylów, 4 poziomy perkusisty, edytor akordów, „Wejście” (${c.packs} stylów), „Po jamie”.`],
    ]],
    ['Zrozum', [
      ['teoria', 'Teoria', `${c.topics} myśli, każda z laboratorium i zadaniem „Zagraj”.`],
      ['kolo', 'Koło tonacji', 'Gama, akordy i akompaniament w każdej tonacji, z Graj ze mną.'],
    ]],
    ['Ćwicz (w menu: Ćwiczenia)', [
      ['palce', 'Palce', 'Rozgrzewka i palcowanie.'],
      ['echo', 'Echo', `Powtórz motyw; frazy ${c.phrases} stylów.`],
      ['dynamika', 'Echo dynamiki', 'Siła i długość dźwięku.'],
      ['akordy', 'Siłownia', `${c.bank} prawdziwych progresji, przewroty.`],
      ['docelowe', 'Nuty docelowe', 'Dźwięk akordu na zmianie.'],
      ['aksak', 'Aksak', 'Metra nieparzyste.'],
      ['improv', 'Improwizacja', `${c.lh} wzorów lewej, ${c.rh} zasad prawej.`],
      ['fiszki', 'Fiszki', 'Twoje błędy do powtórki.'],
    ]],
    ['Słuch', [['ucho', 'Ze słuchu', 'Melodia ze słuchu. Gry słuchu są też w Progresjach → Trening.']]],
    ['Inne', [
      ['nuty', 'Nuty', 'Na żywo, czytanie, Zeszyt (twoje granie nutami), Śpiewnik.'],
      ['home', 'Dziennik', 'Co grałeś: tydzień, serie, zimny start, pedał, dynamika; zwinięty plan sesji, gdy chcesz.'],
      ['settings', 'Ustawienia', 'Klik, czułość, swobodna gra, Scena, przypomnienie o ciele.'],
    ]],
  ];
}

export function mount(stage, ctx) {
  const seen = store.data.settings.seenNew || (store.data.settings.seenNew = {});
  const go = (id, preset) => ctx.go && ctx.go(id, preset ? { preset } : {});
  const c = counts();
  fill(stage,
    el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Co gdzie jest'),
      el('p', { class: 'mode-sub' }, 'Co nowego od 4 grudnia i co jest w całym Trenerze. W menu nowe miejsca mają znaczek, dopóki ich nie otworzysz.'))),
    el('div', { class: 'mapa' },
      el('section', { class: 'mp-sec' }, el('h2', {}, 'Nowe od 4 grudnia'),
        el('ul', { class: 'mp-news' }, [...new Set(NEWS.map(([id]) => id))].map((id) => {
          const items = NEWS.filter(([x]) => x === id);
          return el('li', {},
            el('button', { class: 'btn small', onclick: () => go(id, items[0][2]) }, store.MODES[id] ? store.MODES[id].title : id === 'settings' ? 'Ustawienia' : id),
            el('ul', {}, items.map(([, what, preset]) => el('li', {}, preset && items.length > 1 ? el('a', { href: '#', onclick: (e) => { e.preventDefault(); go(id, preset); } }, what) : what))));
        }))),
      el('section', { class: 'mp-sec' }, el('h2', {}, 'Cały Trener'),
        sections(c).map(([g, items]) => el('div', { class: 'mp-group' }, el('h3', {}, g),
          items.map(([id, name, what]) => el('div', { class: 'mp-row' },
            el('button', { class: `mp-go ${NEW_IN.includes(id) && !seen[newKey(id)] ? 'is-new' : ''}`, onclick: () => go(id) }, name),
            el('span', {}, what))))))));
  return { destroy() {} };
}
