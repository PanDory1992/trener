// 1.26 (W-11): the competency graph as data. Backstage only: the screen never shows these ids. Each entry says, in
// the language of music, what you can do once it is yours (`can`), what you are on the way to (`way`), and where in
// Trener it is played (`go`: a view and a preset, used by suggestions and detours). `pre`: what helps to have first
// (soft: the graph never locks anything). Source: the architecture document (4.12.2026), 10 domains, 51 entries.
// Pure data; checked in learner.test.js.

export const DOMAINS = {
  O: 'Orientacja', T: 'Technika', R: 'Rytm', H: 'Harmonia', K: 'Akordy w rękach',
  A: 'Akompaniament', I: 'Improwizacja', S: 'Słuch', C: 'Zapis', M: 'Muzyka',
};

const c = (id, name, can, way, go, pre = [], star = false) => ({ id, dom: id[0], name, can, way, go, pre, star });

export const COMPS = [
  c('O1', 'Klawiatura i nazwy', 'Znajdujesz każdy dźwięk po nazwie, bez szukania.', 'Nazwy dźwięków pod palcami', ['kolo']),
  c('O2', 'Interwały', 'Słyszysz i grasz odległości: tercję, kwintę, septymę.', 'Odległości między dźwiękami', ['teoria', { topic: 'numery' }], ['O1']),
  c('O3', 'Skale i numery', 'Myślisz numerami: 1, 4, 5 w każdej tonacji.', 'Numery dźwięków w tonacji', ['teoria', { topic: 'tonacja' }], ['O1'], true),
  c('T1', 'Swoboda', 'Grasz długo bez napięcia w ramionach.', 'Luźne ręce przy graniu', ['palce'], [], true),
  c('T2', 'Palce', 'Palcowanie nie przeszkadza ci w muzyce.', 'Wygodne palcowanie', ['palce']),
  c('T3', 'Skoki', 'Lewa skacze z basu do akordu i trafia.', 'Skoki ręki: bas, akord', ['progresje', { tab: 'warsztat', lens: 'graj' }], ['K1']),
  c('T4', 'Dotyk', 'Grasz cicho, głośno i krótko, kiedy chcesz.', 'Siła i długość dźwięku', ['dynamika']),
  c('T5', 'Pedał', 'Pedał zmieniasz czysto na każdym akordzie.', 'Czysty pedał na zmianach', ['progresje', { tab: 'warsztat' }], ['K2']),
  c('R1', 'Puls', 'Tempo trzymasz sam, bez kliku.', 'Własne tempo', ['jam'], [], true),
  c('R2', 'Podział', 'Liczysz ósemki, triole i szesnastki.', 'Liczenie podziałów', ['teoria', { topic: 'rytm' }], ['R1']),
  c('R3', 'Feel', 'Grasz prosto, ze swingiem albo w shuffle, jak trzeba.', 'Swing i shuffle', ['jam', { pack: 'jazz' }], ['R2'], true),
  c('R4', 'Synkopa', 'Akordy przed bitem i akcenty siedzą jak w funku.', 'Synkopy i akcenty', ['jam', { pack: 'funk' }], ['R2']),
  c('R5', 'Niezależność rąk', 'Lewa trzyma swoje, prawa robi co innego.', 'Dwie ręce, dwa rytmy', ['improv'], ['R1'], true),
  c('R6', 'Metra świata', 'Grasz w 7/8 i 9/8 bez liczenia na głos.', 'Metra nieparzyste', ['aksak'], ['R2']),
  c('H1', 'Budowa akordów', 'Wiesz, z czego jest każdy akord.', 'Budowa akordu', ['teoria', { topic: 'akord' }], ['O2']),
  c('H2', 'Rozszerzenia', 'Dodajesz nonę, sekstę, alteracje i wiesz po co.', 'Kolory nad akordem', ['teoria', { topic: 'nad' }], ['H1']),
  c('H3', 'Funkcja', 'Słyszysz dom, wyjście i napięcie w progresji.', 'Dom i napięcie', ['progresje', { tab: 'trening' }], ['O3']),
  c('H4', 'Progresje i formy', 'Grasz progresje z różnych stylów i rozumiesz ich drogę.', 'Progresje', ['progresje'], ['H3'], true),
  c('H5', 'Zamiany', 'Podmieniasz akord innym i wiesz, co się zmieni.', 'Zamiany akordów', ['progresje', { tab: 'warsztat' }], ['H3']),
  c('H6', 'Modalność i wampy', 'Grasz na jednym akordzie długo i ciekawie.', 'Wampy i mody', ['jam', { pack: 'afryka' }], ['H4']),
  c('K1', 'Akord na żądanie', 'Każdy akord łapiesz od razu, w każdej tonacji.', 'Szybkie łapanie akordów', ['akordy'], ['H1'], true),
  c('K2', 'Przewroty', 'Akordy prowadzisz blisko siebie, bez skakania.', 'Przewroty najbliżej', ['akordy'], ['K1'], true),
  c('K3', 'Układy jazzowe', 'Grasz shell i układy bez prymy.', 'Układy jazzowe', ['progresje', { tab: 'warsztat', lens: 'graj' }], ['K2']),
  c('K4', 'Układy barwne', 'Akordy brzmią szeroko i kolorowo.', 'Szerokie układy', ['progresje', { tab: 'warsztat', lens: 'graj' }], ['K2', 'H2']),
  c('K5', 'Linie basu', 'Lewa gra bas, który idzie, a nie stoi.', 'Linia basu', ['teoria', { topic: 'akomp' }], ['K1']),
  c('A1', 'Wzory rytmiczne', 'Ten sam akord grasz w rytmie każdego stylu.', 'Rytm akompaniamentu', ['progresje', { tab: 'warsztat', lens: 'graj' }], ['K1', 'R1']),
  c('A2', 'Bas i akord', 'Lewa bas, prawa akord: la pompe, stride, boogie.', 'Bas i akord na zmianę', ['jam', { pack: 'manouche' }], ['K1', 'R5']),
  c('A3', 'Comping', 'Akompaniujesz solistę krótkimi akordami w dobrych miejscach.', 'Comping', ['jam', { role: 'akordy' }], ['A1', 'K3']),
  c('A4', 'Intro i zakończenia', 'Zaczynasz i kończysz utwór jak muzyk.', 'Wstęp i zakończenie', ['progresje', { tab: 'przepisy' }], ['H4']),
  c('I1', 'Mało dźwięków', 'Trzema dźwiękami grasz frazę, która ma rytm.', 'Proste frazy', ['improv'], ['R1'], true),
  c('I2', 'Skale nad akordami', 'Wiesz, które dźwięki pasują nad akordem.', 'Dźwięki nad akordem', ['teoria', { topic: 'nad' }], ['O3']),
  c('I3', 'Nuty docelowe', 'Trafiasz w dźwięk akordu na zmianie.', 'Dźwięk akordu na zmianie', ['docelowe'], ['I2', 'H1']),
  c('I4', 'Motyw', 'Powtarzasz i zmieniasz własny motyw.', 'Rozwijanie motywu', ['improv'], ['I1']),
  c('I5', 'Fraza', 'Twoje frazy oddychają i kończą się w dobrym miejscu.', 'Oddech frazy', ['improv'], ['I1']),
  c('I6', 'Napięcie', 'Budujesz napięcie i je rozwiązujesz.', 'Napięcie i rozwiązanie', ['docelowe'], ['I3']),
  c('I7', 'Słownictwo stylu', 'Masz w palcach frazy bluesa, manouche, soulu.', 'Frazy stylowe', ['echo', { phrases: 'blues' }], ['I4']),
  c('S1', 'Melodia ze słuchu', 'Melodię usłyszaną grasz od razu.', 'Melodia ze słuchu', ['ucho'], ['O1']),
  c('S2', 'Jakość akordu', 'Słyszysz, czy akord jest durowy, molowy, z septymą.', 'Rodzaj akordu ze słuchu', ['progresje', { tab: 'trening' }], ['H1']),
  c('S3', 'Bas i progresja', 'Słyszysz, gdzie idzie bas i jaka to progresja.', 'Progresja ze słuchu', ['progresje', { tab: 'trening' }], ['H3'], true),
  c('S4', 'Centrum tonalne', 'Słyszysz, gdzie jest dom utworu.', 'Gdzie jest dom', ['progresje', { tab: 'trening' }], ['O3']),
  c('S5', 'Feel ze słuchu', 'Słyszysz, czy zespół gra prosto, swing czy shuffle.', 'Feel ze słuchu', ['progresje', { tab: 'trening' }], ['R3']),
  c('S6', 'Utwór ze słuchu', 'Zbierasz utwór ze słuchu: melodia, bas, akordy.', 'Utwór ze słuchu', ['piosenki'], ['S1', 'S3', 'S4']),
  c('C1', 'Symbole i forma', 'Czytasz symbole akordów i mapę utworu.', 'Symbole akordów', ['piosenki'], ['O1']),
  c('C2', 'Melodia z zapisu', 'Grasz temat z nut.', 'Temat z nut', ['nuty'], ['C1']),
  c('C3', 'Czytanie a vista', 'Czytasz nuty na bieżąco, także w kluczu basowym.', 'Czytanie nut', ['nuty'], ['C2']),
  c('M1', 'Z zespołem', 'Grasz z zespołem i nie gubisz się.', 'Granie z zespołem', ['jam'], ['R1', 'K1']),
  c('M2', 'Od zapisu do wykonania', 'Z samych akordów robisz własne wykonanie.', 'Własne wykonanie', ['piosenki'], ['A1', 'H4']),
  c('M3', 'Solo piano', 'Grasz sam: bas, akordy i melodia naraz.', 'Granie solo', ['improv'], ['A2', 'I1']),
  c('M4', 'Repertuar', 'Masz utwory, które zagrasz w każdej chwili.', 'Własny repertuar', ['piosenki'], ['M1']),
  c('M5', 'Ekspresja', 'Grasz z dynamiką i kształtem, nie tylko dźwięki.', 'Kształt i dynamika', ['dynamika'], ['T4']),
  c('M6', 'Ćwiczenie', 'Wiesz, jak przećwiczyć trudne miejsce.', 'Mądre ćwiczenie', ['progresje'], []),
];

export const COMP = Object.fromEntries(COMPS.map((x) => [x.id, x]));

/** Everything a competency rests on, transitively (for the hidden map). */
export function ancestors(id, seen = new Set()) {
  for (const p of (COMP[id] || { pre: [] }).pre) if (!seen.has(p)) { seen.add(p); ancestors(p, seen); }
  return seen;
}
