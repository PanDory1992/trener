// Trener: navigation, home screen, daily plan runner, pilot buttons, live keyboard.
import * as bus from './bus.js';
import { dailyPlan, MODE_IDS, plural, prefs } from './music.js';
import * as store from './store.js';
import { MODES } from './store.js';
import { el, fmtMin, Keyboard, toast, fill, add } from './ui.js';
import * as echo from './modes/echo.js';
import * as dynamika from './modes/dynamika.js';
import * as akordy from './modes/akordy.js';
import * as docelowe from './modes/docelowe.js';
import * as ucho from './modes/ucho.js';
import * as aksak from './modes/aksak.js';
import * as improv from './modes/improv.js';
import * as wolne from './modes/wolne.js';
import * as kolo from './modes/kolo.js';
import * as jam from './modes/jam.js';
import * as piosenki from './modes/piosenki.js';
import * as palce from './modes/palce.js';
import * as nuty from './modes/nuty.js';
import * as progresje from './modes/progresje.js';
import * as teoria from './modes/teoria.js';
import { dueCells } from './cells.js';
import { HELP, HELP_GROUPS } from './help.js';
import { getKey, onKeyChange } from './key.js';
import { keyName, nameInKey } from './theory.js';
import { identify } from './chords.js';
import { install as keepAwake } from './nosleep.js';
import { setClick, clickEvents, CLICK_CH, PADS } from './click.js';
import { clickPatternSelect } from './modes/common.js';
import { loopButton } from './loopui.js';
import { toggleLoop, loopOn } from './loop.js';
import { firstNewToday } from './suggest.js';
import { allSongs } from './reviewbar.js';
import { createPedalCoach, VERDICT_TEXT } from './pedalcoach.js';
import { measureLatency } from './modes/common.js';
import { coldTrend } from './drill.js';
import { mount as startMount, mountUmiem, RESUMABLE } from './modes/start.js';
import { dropFreePlay } from './learner.js';
import * as cwicz from './modes/cwicz.js';
import * as muzyka from './modes/muzyka.js';
import * as granie from './modes/granie.js';
import * as mapa from './modes/mapa.js';
import * as pracownia from './modes/pracownia.js';
import * as aranzer from './modes/aranzer.js';
import * as odsluch from './modes/odsluch.js';
import * as songcheck from './modes/songcheck.js';
import * as nauka from './modes/nauka.js';
import { installChordUI, nameAttrs } from './chordui.js';
import { DRILLS } from './modes/cwicz.js';
import { healthIssues, healthSources } from './health.js';
import { placesUsage } from './usage.js';

const ENGINES = { start: { mount: startMount }, umiem: { mount: mountUmiem }, muzyka, granie, mapa, pracownia, aranzer, odsluch, songcheck, nauka, cwicz, echo, dynamika, akordy, docelowe, ucho, aksak, improv, wolne, kolo, jam, piosenki, palce, nuty, progresje, teoria };
const NAV = ['palce', 'echo', 'dynamika', 'akordy', 'docelowe', 'ucho', 'aksak', 'improv'];
// 1.26 (W-26): the menu by what you want to do: play, understand, practise, listen
const NAV_GROUPS = [
  // 2.3 (C5): three places on top (Granie, Moja muzyka, Mapa); the tools below, smaller: they are not places
  ['Narzędzia', ['piosenki', 'progresje', 'jam', 'teoria', 'kolo', 'umiem', 'cwicz', 'ucho']],
];
const ZOOM = { granie: [36, 84], pracownia: [33, 96], aranzer: [28, 100], kolo: [36, 84], jam: [36, 84], piosenki: [36, 84], palce: [36, 84], progresje: [36, 84], teoria: [33, 86] };
// iPhone and other small screens: fewer octaves so the keys stay readable
const ZOOM_COMPACT = { granie: [36, 84], kolo: [41, 84], jam: [36, 84], piosenki: [41, 84], palce: [36, 84], progresje: [36, 84], teoria: [36, 84] };
const COMPACT_Q = window.matchMedia('(max-width: 900px), (max-height: 560px)');
const isCompact = () => COMPACT_Q.matches;
function rangeFor(id) { return isCompact() ? (ZOOM_COMPACT[id] || [36, 96]) : (ZOOM[id] || []); }
function applyCompact() {
  document.body.classList.toggle('compact', isCompact());
  if (keyboard) keyboard.setRange(...rangeFor(view));
}
const PILOT = { 12: 'start', 13: 'repeat', 14: 'hint', 15: 'pause', 16: 'end' };
const PILOT_KEYS = [['C56', 'Start / dalej'], ['C57', 'Powtórz'], ['C58', 'Podpowiedź'], ['C59', 'Pauza'], ['C60', 'Koniec']];

let keyboard;
let view = 'home';
let instance = null;
let plan = null;          // today's planned blocks
let run = null;           // running plan session
let lastNoteAt = 0;
let playSec = 0;
const READING = new Set(['start', 'umiem', 'muzyka', 'odsluch', 'songcheck', 'mapa', 'cwicz', 'help', 'settings', 'home']);
const FREE_VIEWS = new Set(['start', 'granie', 'mapa', 'umiem', 'muzyka', 'cwicz', 'nowe', 'wolne', 'home', 'help', 'settings']);   // here playing is free playing            // 1.26 (W-24): playing time since the last body check
let lastRepeatAt = 0;         // 2.1: C57 twice within 0.6 s = Złap to
let lastEndAt = 0;           // the last Esc / C60 (a second one within 2 s leaves the mode)
let insight = null;
let weekRep = null;              // /api/week: dynamics this week vs the last one
const coach = createPedalCoach();
let pedalMsg = null;             // {kind, text, until}: the last pedal verdict, shown in "Co ja gram?"
const secs = () => performance.now() / 1000;
const routerState = { router: false, touch: null };
const held = new Set();         // keys you hold right now (for "Co ja gram?")
const sustained = new Set();    // released while the sustain pedal is down: they still sound
let pedalDown = false;
let whatTimer = null;

// --- 1.26 (W-24): after 40 minutes of playing, in the first pause, one reminder about the body ---------------------
function bodyTick() {
  if (store.data.settings.bodyCheck === false || playSec < 40 * 60) return;
  if (Date.now() - lastNoteAt < 4000) return;   // never while you play
  playSec = 0;
  toast('40 minut grania. Ramiona w dół, nadgarstki luźno, oddech. Wstań na dwie minuty.', 'info');
}

// --- layout --------------------------------------------------------------------------------------
function layout() {
  const app = document.getElementById('app');
  fill(app, 
    el('div', { class: 'scrim', onclick: () => menu(false) }),
    el('aside', { class: 'rail', id: 'rail' },
      el('div', { class: 'brand' }, el('span', { class: 'brand-mark', 'aria-hidden': 'true' }), el('span', {}, 'Trener')),
      el('nav', { 'aria-label': 'Tryby' },
        navItem('granie', MODES.granie.title, MODES.granie.color, 'nav-main nav-place nav-start'),
        navItem('muzyka', MODES.muzyka.title, MODES.muzyka.color, 'nav-main nav-place'),
        navItem('mapa', MODES.mapa.title, MODES.mapa.color, 'nav-main nav-place'),
        ...NAV_GROUPS.flatMap(([g, ids]) => [el('div', { class: 'nav-group' }, g), ...ids.map((id) => navItem(id, MODES[id].title, MODES[id].color, 'nav-tool'))]),
        // Nuty (Spartito) is a world of its own: the rest of Trener works without notation
        el('div', { class: 'nav-group nav-group-nuty' }, 'Z nutami'),
        navItem('nuty', MODES.nuty.title, MODES.nuty.color, 'nav-nuty'),
        el('div', { class: 'nav-sep' }),
        navItem('home', 'Dziennik', 'var(--c-plan)')),
      el('div', { class: 'rail-foot' },
        navItem('help', 'Jak to działa', 'var(--ink-3)'),
        navItem('settings', 'Ustawienia', 'var(--ink-3)'))),
    el('main', { class: 'main' },
      el('div', { class: 'topbar' },
        el('button', { class: 'menu-btn', 'aria-label': 'Menu', 'aria-controls': 'rail', onclick: () => menu() }, el('span'), el('span'), el('span')),
        el('div', { id: 'runbar', class: 'runbar' }),
        el('div', { id: 'viewtitle', class: 'viewtitle' }),
        el('div', { id: 'whatmini', class: 'whatmini', 'aria-hidden': 'true' }),
        loopButton('mini'),
        loopButton('dock'),
        // 2.0: one status button instead of the pilot chips, "Na telefonie" and "dziś N min": a dot when all is well,
        // words when something is wrong; a click opens Stan (connection, the router's note log, the pilot keys, phone)
        el('div', { class: 'top-right' },
          // 2.9.5: one Stop for the whole Trener, shown while something plays (Esc and C60 do the same)
          // 2.9.6: what plays and how long (e.g. "Gra: Wtedy i dziś, 0:42 z 1:30"; a band or loop: only the time)
          el('span', { id: 'nowplaying', class: 'now-playing', hidden: true, 'aria-live': 'off' }),
          el('button', { id: 'stopall', class: 'stop-all', type: 'button', hidden: true, 'aria-label': 'Zatrzymaj wszystko', title: 'Zatrzymaj wszystko, co gra (Esc, C60)', onclick: () => { stopAll(); toast('Stop.'); } }, 'Stop'),
          el('button', { id: 'link', class: 'pill link', type: 'button', title: 'Stan Trenera', onclick: () => showStatus() }, 'Łączę…'))),
      el('section', { id: 'stage', class: 'stage', tabindex: '-1' }),
      el('footer', { class: 'dock' },
        el('div', { class: 'dock-top' },
          el('div', { id: 'dockbar', class: 'dockbar', role: 'toolbar', 'aria-label': 'Granie', hidden: true }),
          el('div', { id: 'whatplay', class: 'whatplay', 'aria-live': 'polite', title: 'Co ja gram? Rozpoznaję akord, który trzymasz, w wybranej tonacji.' })),
        el('div', { id: 'kb', class: 'keyboard', 'aria-hidden': 'true' }))),
    el('div', { id: 'toasts', class: 'toasts', 'aria-live': 'polite' }),
    el('div', { id: 'overlay', class: 'overlay', hidden: true }));
  keyboard = new Keyboard(document.getElementById('kb'));
  installChordUI(() => keyboard);   // 1.30: every chord on screen: click = hear and see, hover = its card
}

/** The play bar above the keyboard: the mode puts its play controls here (always in the same place, always visible). */
// "Co grasz": your last notes as numbers in the shared key, under the play bar (Jam keeps its own, coloured by chord)
const dockTrail = [];
const dockTrailBox = el('div', { class: 'trail', 'aria-label': 'Twoje ostatnie dźwięki jako numery w tonacji' });
const dockTrailWrap = el('div', { class: 'trail-wrap dock-trail' }, el('span', { class: 'doors-label' }, 'Co grasz:'), dockTrailBox);
function renderDockTrail() {
  fill(dockTrailBox, dockTrail.length
    ? dockTrail.map((t, i) => el('span', { class: `tr ${t.kind} ${i === dockTrail.length - 1 ? 'last' : ''}`, title: t.name }, t.deg))
    : el('span', { class: 'muted' }, 'Zagraj coś, a zobaczysz tu numery swoich dźwięków.'));
}
function pushDockTrail(note) {
  if (!dockTrailWrap.isConnected) return;
  const n = nameInKey(getKey(), note % 12);
  dockTrail.push({ deg: n.deg, name: n.name, kind: n.diatonic ? 'sc' : 'out' });
  if (dockTrail.length > 28) dockTrail.shift();
  renderDockTrail();
}
onKeyChange(() => { dockTrail.length = 0; renderDockTrail(); });

/** The pilot keys' tooltips say what C56–C60 do in this mode (a mode may give its own: [C56, C57, C58, C59, C60]). */
let pilotNow = PILOT_KEYS.map(([, t]) => t);
function setPilotLabels(labels) {
  const what = typeof labels === 'function' ? labels() : labels;
  pilotNow = PILOT_KEYS.map(([, t], i) => (what && what[i]) || t);
}

// --- Stan (F1): every source with its last sign of life; the dot warns by itself (health.js) ----------------------
let health = null;
async function pollHealth() {
  try { health = await bus.getJSON('/api/health'); } catch { health = null; }
  updateLink();
}
async function showStatus() {
  await pollHealth();
  const h = health;
  const row = (label, value, cls = '') => el('div', { class: `st-row ${cls}` }, el('span', { class: 'st-l' }, label), el('b', {}, value));
  const issues = healthIssues(h);
  showOverlay(el('div', { class: 'ov-box status-box' },
    el('h2', {}, 'Stan Trenera'),
    row('Połączenie', document.getElementById('link')?.title || '–', bus.link.server && bus.link.router ? 'ok' : 'warn'),
    healthSources(h).map((x) => row(x.label, x.value, x.cls)),
    issues.length ? el('div', { class: 'st-issues' }, issues.map((x) => el('p', { class: `st-issue ${x.cls}` }, x.text))) : null,
    h && h.log && h.log.file ? el('p', { class: 'muted st-small' }, `Plik: ${h.log.file}`) : null,
    h ? el('p', { class: 'muted st-small' }, `Wersja serwera: ${h.version}.`) : null,
    el('h3', {}, 'Klawisze pilota'),
    el('div', { class: 'pilot' }, PILOT_KEYS.map(([k], i) => el('button', { class: 'pk', type: 'button', onclick: () => { hideOverlay(); pilot(PILOT[12 + i]); } }, el('kbd', {}, k), el('span', {}, pilotNow[i])))),
    el('p', { class: 'muted st-small' }, 'C57 dwa razy szybko (albo R dwa razy) = Złap to: ostatnie 2 minuty twojej gry zostają zapisane. Na klawiaturze komputera: spacja = start, R = powtórz, H = podpowiedź, P = pauza, Esc = koniec, L = pętla.'),
    el('div', { class: 'row' },
      bus.remote ? null : el('button', { class: 'btn ghost', type: 'button', onclick: () => { hideOverlay(); showPhone(); } }, 'Na telefonie'),
      el('button', { class: 'btn', type: 'button', onclick: () => hideOverlay() }, 'Zamknij'))));
}

function setDock(node) {
  const bar = document.getElementById('dockbar');
  if (!bar) return;
  if (node && !node.querySelector('.trail')) { renderDockTrail(); node = el('div', { class: 'dock-stack' }, node, dockTrailWrap); }
  fill(bar, node || null);
  bar.hidden = !node;
  document.body.classList.toggle('has-dockbar', !!node);
  if (instance) setPilotLabels(instance.pilotLabels);   // e.g. Piosenki: "Kto gra" changes what C56 does
}

function menu(open) {
  const on = open === undefined ? !document.body.classList.contains('menu-open') : open;
  document.body.classList.toggle('menu-open', on);
}

// --- iPhone: address + QR code ------------------------------------------------------------------------------
async function showPhone() {
  let info;
  try { info = await bus.getJSON('/api/phone'); } catch { info = null; }
  const url = info && info.urls && info.urls[0];
  const qrBox = el('div', { class: 'qr' });
  if (url && window.qrcode) {
    const q = window.qrcode(0, 'M');
    q.addData(url);
    q.make();
    qrBox.innerHTML = q.createSvgTag({ cellSize: 6, margin: 3, scalable: true });
  }
  showOverlay(el('div', { class: 'ov-box phone-box', style: { '--c': 'var(--c-kolo)' } },
    el('h2', {}, 'Trener na iPhonie'),
    url ? el('div', { class: 'phone-grid' }, qrBox,
      el('ol', { class: 'phone-steps' },
        el('li', {}, 'iPhone w tej samej sieci Wi-Fi co komputer.'),
        el('li', {}, 'Otwórz Aparat i skieruj go na kod. Stuknij żółty link, otworzy się Safari.'),
        el('li', {}, 'W Safari: przycisk Udostępnij (kwadrat ze strzałką) → „Do ekranu początkowego”. Masz ikonę Trener z fortepianem, która otwiera się na pełnym ekranie.'),
        el('li', {}, 'Postaw telefon poziomo na pulpicie nut. Dźwięk i tak gra z komputera.'))) : el('p', {}, 'Nie znalazłem adresu komputera w sieci domowej. Czy komputer jest podłączony do Wi-Fi albo kablem do routera?'),
    url ? el('p', { class: 'muted phone-url' }, 'Adres: ', el('code', {}, url)) : null,
    info && info.urls && info.urls.length > 1 ? el('p', { class: 'muted' }, 'Gdyby nie działał, inne adresy tego komputera: ', info.urls.slice(1).map((u) => el('code', {}, u))) : null,
    el('p', { class: 'muted' }, 'Komputer musi mieć włączonego Trenera (Trener.bat). Okno na komputerze możesz zamknąć. Jeśli iPhone „nie może połączyć się z serwerem”: Windows przy pierwszym starcie pyta o zgodę dla Pythona. Zezwól na sieci prywatne, a sieć Wi-Fi w Windows ustaw jako prywatną.'),
    el('div', { class: 'actions' }, el('button', { class: 'btn primary', onclick: () => hideOverlay() }, 'Gotowe'))));
}

function navItem(id, label, color, extra = '') {
  const lvl = '';   // 1.28: no old exercise levels in the menu (they read like grades); levels stay on the exercise pages
  const fresh = false;   // 2.0: no "nowe" marks (Co gdzie jest is gone)
  return el('button', { class: `nav-item ${extra} ${navOn(id) ? 'active' : ''} ${fresh ? 'is-new' : ''}`, 'data-view': id, style: { '--c': color }, onclick: () => go(id) },
    el('span', { class: 'swatch' }), el('span', { class: 'nav-label' }, label), lvl ? el('span', { class: 'nav-lvl' }, lvl) : null, fresh ? el('span', { class: 'nav-new' }, 'nowe') : null);
}

const navOn = (id) => id === view || (id === 'cwicz' && DRILLS.includes(view));
function refreshNav() {
  for (const b of document.querySelectorAll('.nav-item')) {
    b.classList.toggle('active', navOn(b.dataset.view));
    const id = b.dataset.view;
    const lv = b.querySelector('.nav-lvl');
    if (lv && MODE_IDS.includes(id)) lv.textContent = store.mode(id).level.toFixed(1);
  }
}

// --- navigation ------------------------------------------------------------------------------------
function go(id, ctxExtra = {}) {
  if (id === 'start') id = 'granie';      // 2.3: Granie replaced "Wróć do muzyki" (its content lives on in Mapa)
  if (!ENGINES[id] && !['home', 'settings', 'help'].includes(id)) id = 'granie';   // a removed place (Fiszki…) opens Granie
  if (run && !ctxExtra.fromRun && id !== view) {
    if (!window.confirm('Przerwać dzisiejszą sesję?')) return;
    endRun(false);
  }
  instance && instance.destroy();
  instance = null;
  setDock(null);
  view = id;
  bus.setPlaceLabel(MODES[id] ? MODES[id].title : '');   // 2.9.6: what the line next to Stop says when a play has no name
  document.body.dataset.view = id;
  document.body.classList.toggle('reading', READING.has(id));   // 1.28: pages to read get the room; the keys shrink
  if (RESUMABLE.includes(id)) { const m = store.data.modes.start || (store.data.modes.start = {}); if (!m.last || m.last.view !== id) { m.last = { view: id, at: Date.now() }; store.save(); } }
  menu(false);
  const vt = document.getElementById('viewtitle');
  if (vt) vt.textContent = MODES[id] ? MODES[id].title : id === 'settings' ? 'Ustawienia' : id === 'help' ? 'Jak to działa' : '';
  keyboard.mark([]);
  keyboard.setRange(...rangeFor(id));
  const stage = document.getElementById('stage');
  fill(stage, );
  stage.className = `stage view-${id}`;
  const color = MODES[id] ? MODES[id].color : 'var(--c-plan)';
  document.documentElement.style.setProperty('--mode', color);
  keyboard.setColor(color);
  refreshNav();
  if (id === 'home') return renderHome(stage);
  if (id === 'settings') { instance = renderSettings(stage); return; }
  if (id === 'help') return renderHelp(stage);
  const engine = ENGINES[id];
  instance = engine.mount(stage, { keyboard, block: ctxExtra.block || null, onBlockDone: ctxExtra.onBlockDone || null, preset: ctxExtra.preset || null, dock: setDock, go: (to, extra) => go(to, extra || {}) });
  setPilotLabels(instance && instance.pilotLabels);
  stage.focus({ preventScroll: true });
}

// --- home -------------------------------------------------------------------------------------------
function greeting() {
  const h = new Date().getHours();
  return h < 5 ? 'Dobranoc' : h < 12 ? 'Dzień dobry' : h < 18 ? 'Cześć' : 'Dobry wieczór';
}

function buildPlan(reshuffle = false) {
  const stats = {};
  for (const id of MODE_IDS) stats[id] = { success: store.successRate(id), daysSince: store.daysSince(id) };
  const seed = reshuffle ? Date.now() : Number(store.today().replace(/-/g, ''));
  plan = dailyPlan(store.data.settings.planMinutes, stats, insight, seed);   // 2.0: no Fiszki block (the cards stay in the data)
  if (insight && insight.ok && insight.black_ones > 0.05) {
    for (const b of plan) if (b.mode === 'echo') { b.preferBlack = true; b.why += ' Motywy na czarnych klawiszach.'; }
  }
}

function renderHome(stage) {
  if (!plan) buildPlan();
  setTimeout(() => maybeEndTip('home'), 400);
  const total = plan.reduce((s, b) => s + b.minutes, 0);
  const week = [];
  for (let k = 6; k >= 0; k--) {
    const d = new Date(); d.setDate(d.getDate() - k);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    week.push({ iso, label: d.toLocaleDateString('pl-PL', { weekday: 'short' }), sec: (store.data.days[iso] || {}).sec || 0 });
  }
  const maxSec = Math.max(1800, ...week.map((w) => w.sec));
  add(stage, 
    el('div', { class: 'home' },
      el('section', { class: 'hero' },
        el('p', { class: 'hello' }, `${greeting()}, Miki.`),
        el('h1', { class: 'hero-title' }, 'Dziennik'),
        el('p', { class: 'muted' }, 'Co grałeś i jak idzie. Co jeszcze można, pokazuje Mapa.'),
        // 1.28: the old prescribed session is still here, folded: a plan when you want one, never a curriculum
        el('details', { class: 'plan-opt', open: !!store.data.settings.planOpen, ontoggle: (e) => { if (store.data.settings.planOpen !== e.target.open) { store.data.settings.planOpen = e.target.open; store.save(); } } },
        el('summary', {}, `Sesja ćwiczeń, gdy chcesz plan (${total} minut)`),
        el('div', { class: 'plan-strip', role: 'list' }, plan.map((b, i) => el('div', {
          class: 'seg', role: 'listitem', style: { flex: String(b.minutes), '--c': MODES[b.mode].color }, title: b.why,
        }, el('b', {}, MODES[b.mode].title), el('span', {}, `${b.minutes} min`)))),
        el('ol', { class: 'plan-why' }, plan.map((b) => el('li', { style: { '--c': MODES[b.mode].color } },
          el('b', {}, `${MODES[b.mode].title}. `), b.why))),
        el('div', { class: 'actions' },
          el('button', { class: 'btn primary big', onclick: () => startRun() }, 'Zacznij'),
          el('button', { class: 'btn', onclick: () => { buildPlan(true); go('home'); } }, 'Ułóż inaczej'),
          el('label', { class: 'field inline' }, el('span', {}, 'Czas'),
            el('select', { onchange: (e) => { store.data.settings.planMinutes = Number(e.target.value); store.save(); buildPlan(); go('home'); } },
              [20, 30, 45].map((m) => el('option', { value: m, selected: m === store.data.settings.planMinutes }, `${m} min`))))))),
      el('section', { class: 'side' },
        el('div', { class: 'panel' },
          el('h2', {}, 'Ostatni tydzień'),
          el('div', { class: 'week' }, week.map((w) => el('div', { class: `wd ${w.iso === store.today() ? 'today' : ''}`, title: fmtMin(w.sec) },
            el('div', { class: 'wd-bar' }, el('i', { style: { height: `${Math.max(2, (w.sec / maxSec) * 100)}%` } })),
            el('span', {}, w.label)))),
          el('p', { class: 'muted' }, `Dziś: ${fmtMin((store.data.days[store.today()] || {}).sec || 0)} grania.`)),
        seriesPanel(),
        coldPanel(),
        weekPanel(),
        progPanel(),
        pedalPanel(),
        usagePanel())),
    el('section', { class: 'modes-grid' }, NAV.map((id) => {
      const m = store.mode(id);
      const rate = store.successRate(id);
      const ds = store.daysSince(id);
      return el('button', { class: 'mode-tile', style: { '--c': MODES[id].color }, onclick: () => go(id) },
        el('span', { class: 'tile-name' }, MODES[id].long),
        el('span', { class: 'tile-blurb' }, MODES[id].blurb),
        el('span', { class: 'tile-meta' }, `poziom ${m.level.toFixed(1)}${rate != null ? `, ${Math.round(rate * 100)}% udanych` : ''}${ds === null ? ', jeszcze nie grane' : ds === 0 ? ', dziś' : `, ${ds} dni temu`}`));
    })));
}

// --- weekly dynamics (router's note files) and the pedal today -------------------------------------------------------
const r0 = (v) => (v == null ? '–' : Math.round(v));
const DYN = ['ppp', 'pp', 'p', 'mp', 'mf', 'f', 'ff', 'fff'];
function weekPanel() {
  const w = weekRep;
  if (!w || !w.ok) return null;
  const c = w.cur.notes ? w.cur : w.prev;
  const p = w.cur.notes ? w.prev : null;
  const was = (a, b, unit = '') => (p && p.notes && b != null ? ` (tydzień temu ${b}${unit})` : '');
  const t = w.task;
  return el('div', { class: 'panel week-dyn' },
    el('h2', {}, w.cur.notes ? 'Twoja dynamika w tym tygodniu' : 'Twoja dynamika w zeszłym tygodniu'),
    el('div', { class: 'dynbar', title: DYN.map((k) => `${k}: ${Math.round((c.levels[k] || 0) * 100)}%`).join(', ') },
      DYN.map((k) => el('i', { class: `dl-${k}`, style: { flex: String(c.levels[k] || 0) } }, (c.levels[k] || 0) >= 0.08 ? k : ''))),
    el('p', {}, 'Zakres ', el('b', {}, `${c.lo_level}–${c.hi_level}`), was(0, p && `${p.lo_level}–${p.hi_level}`), `, ${c.notes} nut.`),
    el('p', {}, `Równość: sąsiednie nuty różnią się średnio o ${c.even ?? '–'}${was(0, p && p.even)}. Lewa ręka ${r0(c.left)}, prawa ${r0(c.right)}.`),
    el('p', { class: 'muted' }, `Czarne klawisze uderzasz z siłą ${r0(c.black)}, białe ${r0(c.white)}. „1” (za wolne dotknięcie) na czarnych: ${Math.round((c.black_ones || 0) * 1000) / 10}%.`),
    handTrend(w.hand),
    t ? el('p', { class: 'week-task' }, el('b', {}, `Zadanie: ${t.title}. `), t.text) : null,
    t && MODES[t.mode] ? el('button', { class: 'btn small', onclick: () => go(t.mode) }, `Otwórz: ${MODES[t.mode].title}`) : null);
}

/**
 * The hand itself, week by week (1.15): raw velocity of white keys, before any touch curve. If the soft end (the
 * quietest 10%) goes down over the weeks, the fingers learn to play softly; a curve cannot fake that.
 */
function handTrend(list) {
  if (!list || list.length < 2) return null;
  const a = list[0], z = list[list.length - 1];
  const d = z.p10 - a.p10;
  return el('div', { class: 'hand-trend' },
    el('p', {}, el('b', {}, 'Twoja ręka, tydzień po tygodniu. '), 'Surowa siła białych klawiszy, zanim zadziała krzywa: najcichsze 10% / zwykle.'),
    el('div', { class: 'ht-row' }, list.map((x) => el('span', { class: 'ht', title: `${x.notes} nut` }, el('i', {}, x.week.replace(/^\d{4}-/, '')), `${x.p10} / ${x.median}`))),
    el('p', { class: 'muted' }, Math.abs(d) < 3 ? 'Dół stoi w miejscu. Ciche granie przyjdzie z ćwiczeń dynamiki, krzywa go nie zrobi.'
      : d < 0 ? `Najcichsze uderzenia zeszły o ${-d}. Palce uczą się grać ciszej, to prawdziwy postęp.` : `Najcichsze uderzenia podniosły się o ${d}. Zwróć uwagę na ciche frazy.`));
}

/** Series finished today in the exercises (1.10). */
function seriesPanel() {
  const list = (store.data.days[store.today()] || {}).series || [];
  if (!list.length) return null;
  return el('div', { class: 'panel' },
    el('h2', {}, 'Serie dziś'),
    el('ul', { class: 'series-list' }, list.slice(-6).reverse().map((x) => el('li', { style: { '--c': (MODES[x.id] || {}).color } },
      el('b', {}, `${(MODES[x.id] || {}).title || x.id}: `), `${x.ok} z ${x.n} udanych, średnio ${x.avg} pkt`))));
}

/** Cold start (1.11): the first attempt of the day per exercise against the days before. */
function coldPanel() {
  const today = store.today();
  const rows = ['echo', 'dynamika', 'akordy', 'docelowe', 'ucho', 'aksak', 'improv'].map((id) => {
    const c = coldTrend(store.mode(id).cold, today);
    return c.days.length ? { id, c } : null;
  }).filter(Boolean);
  if (!rows.length) return null;
  return el('div', { class: 'panel' },
    el('h2', {}, 'Zimny start'),
    el('p', { class: 'muted' }, 'Pierwsza próba dnia, bez rozgrzewki: tyle zostało z poprzednich dni.'),
    el('ul', { class: 'cold-list' }, rows.map(({ id, c }) => el('li', { style: { '--c': MODES[id].color } },
      el('b', {}, `${MODES[id].title}: `),
      c.today != null ? `dziś ${c.today}` : `ostatnio ${c.days[c.days.length - 1][1]}`,
      c.prev != null ? `, wcześniej średnio ${c.prev}` : ''))));
}

/** Progresje (1.21): cells of the album due today. */
function progPanel() {
  const album = (store.data.modes.progresje || {}).album || {};
  const due = dueCells(album, store.today()).length;
  const have = Object.keys(album).length;
  if (!have) return null;
  return el('div', { class: 'panel', style: { '--c': MODES.progresje.color } },
    el('h2', {}, 'Album komórek'),
    el('p', {}, due ? el('b', {}, `${due} do powtórki dziś. `) : 'Na dziś wszystko powtórzone. ', `W albumie: ${have}.`),
    el('button', { class: 'btn small', onclick: () => go('progresje', { preset: { tab: 'album' } }) }, 'Otwórz album'));
}

// F3: where the time went in the last 14 days (minutes per place); data starts with 2.0 (08.12)
function usagePanel() {
  const u = placesUsage(store.data.days, store.today(), 14);
  if (!u.rows.length) return null;
  const name = (v) => (MODES[v] ? MODES[v].title : { home: 'Dziennik', settings: 'Ustawienia', help: 'Jak to działa', umiem: 'Co już umiem' }[v] || v);
  const max = u.rows[0].sec;
  return el('div', { class: 'panel usage' },
    el('h2', {}, 'Gdzie spędzasz czas'),
    el('p', { class: 'muted' }, u.daysWithData < 14 ? `Od ${u.since.slice(8, 10)}.${u.since.slice(5, 7)}: ${u.daysWithData} ${plural(u.daysWithData, 'dzień', 'dni', 'dni')} z 14. Pełny obraz po dwóch tygodniach.` : 'Ostatnie 14 dni.'),
    el('table', { class: 'usage-t' }, u.rows.slice(0, 12).map((r) => el('tr', {},
      el('td', {}, name(r.view)),
      el('td', { class: 'usage-bar' }, el('i', { style: { width: `${Math.max(3, (r.sec / max) * 100)}%` } })),
      el('td', { class: 'num' }, `${Math.round(r.sec / 60)} min`),
      el('td', { class: 'num muted' }, `${r.days} ${plural(r.days, 'dzień', 'dni', 'dni')}`)))));
}

function pedalPanel() {
  const d = store.data.days[store.today()] || {};
  const g = d.pedal_good || 0, b = d.pedal_blur || 0, e = d.pedal_early || 0;
  if (!g && !b && !e) return null;
  return el('div', { class: 'panel' },
    el('h2', {}, 'Pedał dziś'),
    el('p', {}, el('b', {}, `${Math.round((100 * g) / (g + b + e))}%`), ` czystych zmian przy nowym akordzie (${g} z ${g + b + e}).`),
    el('p', { class: 'muted' }, `Rozmazane: ${b}. Za wcześnie: ${e}. Dobrze: puść pedał w chwili uderzenia akordu i wciśnij go zaraz potem.`));
}

// --- Prio 2: Kostka, powtórki z Koła, podpowiedzi, "na koniec" ---------------------------------------------------
// 1.29: Kostka removed, reviews moved to Wróć do muzyki (one place for "what now")
/** Once a day, near the end of a session: go back to the first new thing of today for a moment. */
function maybeEndTip(trigger) {
  const today = store.today();
  if (store.data.settings.p2EndTip === today || document.getElementById('p2-endtip')) return;
  const sec = (store.data.days[today] || {}).sec || 0;
  if (trigger !== 'home' && sec < 25 * 60) return;
  const first = firstNewToday(store.data.mastery || {}, { today, songs: allSongs() });
  if (!first) return;
  store.data.settings.p2EndTip = today;
  store.save();
  const bar = el('div', { id: 'p2-endtip', class: 'p2-endtip', role: 'status' },
    el('span', {}, `Na koniec: wróć na chwilę do pierwszej nowej rzeczy z dziś: ${first.title}.`),
    el('button', { class: 'btn small primary', onclick: () => { bar.remove(); go(first.open.view, { preset: first.open.preset }); } }, 'Otwórz'),
    el('button', { class: 'btn small ghost', onclick: () => bar.remove() }, 'Nie teraz'));
  document.body.append(bar);
}

// --- plan runner ---------------------------------------------------------------------------------------
function startRun() {
  if (!plan) buildPlan();
  run = { blocks: plan.map((b) => ({ ...b })), i: -1, timer: null, startedAt: Date.now(), done: [] };
  nextBlock();
}

function nextBlock() {
  if (!run) return;
  clearInterval(run.timer);
  clearInterval(run.countdown);
  hideOverlay();
  run.i++;
  if (run.i >= run.blocks.length) return endRun(true);
  const b = run.blocks[run.i];
  run.endAt = Date.now() + b.minutes * 60000;
  run.paused = false;
  go(b.mode, { fromRun: true, block: b, onBlockDone: () => {} });
  renderRunbar();
  run.timer = setInterval(() => {
    if (!run || run.paused) return;
    renderRunbar();
    if (Date.now() >= run.endAt) blockOver();
  }, 500);
}

function blockOver() {
  if (!run || !document.getElementById('overlay').hidden) return;
  clearInterval(run.timer);
  clearInterval(run.countdown);
  bus.stop();
  run.done.push(run.blocks[run.i].mode);
  const nxt = run.blocks[run.i + 1];
  // soft chime through the piano
  bus.play([{ t: 0, m: [0x90, 84, 40] }, { t: 0.15, m: [0x90, 88, 40] }, { t: 0.3, m: [0x90, 91, 40] }, { t: 1.2, m: [0x80, 84, 0] }, { t: 1.2, m: [0x80, 88, 0] }, { t: 1.2, m: [0x80, 91, 0] }], { lead: 0.05 }).catch(() => {});
  let left = 12;
  const counter = el('span', {}, String(left));
  showOverlay(el('div', { class: 'ov-box', style: { '--c': nxt ? MODES[nxt.mode].color : 'var(--c-plan)' } },
    el('p', { class: 'ov-small' }, `Koniec bloku: ${MODES[run.blocks[run.i].mode].title}`),
    el('h2', {}, nxt ? `Teraz: ${MODES[nxt.mode].long}` : 'To był ostatni blok'),
    nxt ? el('p', {}, nxt.why) : null,
    el('p', { class: 'ov-small' }, 'Za ', counter, ' s ruszam dalej. C56: od razu.'),
    el('div', { class: 'actions' },
      el('button', { class: 'btn primary', onclick: () => nextBlock() }, nxt ? 'Dalej' : 'Zakończ'),
      el('button', { class: 'btn', onclick: () => { clearInterval(run.countdown); run.done.pop(); hideOverlay(); run.endAt = Date.now() + 2 * 60000; run.timer = setInterval(() => { renderRunbar(); if (Date.now() >= run.endAt) blockOver(); }, 500); } }, 'Jeszcze 2 minuty'))));
  run.countdown = setInterval(() => {
    left--; counter.textContent = String(left);
    if (left <= 0) { clearInterval(run.countdown); nextBlock(); }
  }, 1000);
}

function endRun(finished) {
  if (!run) return;
  clearInterval(run.timer); clearInterval(run.countdown);
  const minutes = Math.round((Date.now() - run.startedAt) / 60000);
  store.data.sessions = [...store.data.sessions, { d: store.today(), minutes, blocks: run.done, finished }].slice(-200);
  store.save();
  const wasRun = run;
  run = null;
  renderRunbar();
  hideOverlay();
  if (finished) {
    showOverlay(el('div', { class: 'ov-box', style: { '--c': 'var(--c-plan)' } },
      el('h2', {}, 'Sesja zrobiona'),
      el('p', {}, `${minutes} min, ${wasRun.done.length} ${plural(wasRun.done.length, 'blok', 'bloki', 'bloków')}. Dobra robota.`),
      el('div', { class: 'actions' }, el('button', { class: 'btn primary', onclick: () => { hideOverlay(); go('kolo'); } }, 'Wróć do koła'))));
  }
}

function renderRunbar() {
  const bar = document.getElementById('runbar');
  if (!run) { fill(bar, el('span', { class: 'today' }, new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }))); return; }
  const b = run.blocks[run.i];
  const left = Math.max(0, Math.round((run.endAt - Date.now()) / 1000));
  fill(bar, 
    el('div', { class: 'run-steps' }, run.blocks.map((x, k) => el('i', { class: k < run.i ? 'done' : k === run.i ? 'now' : '', style: { '--c': MODES[x.mode].color, flex: String(x.minutes) } }))),
    el('span', { class: 'run-label' }, `Blok ${run.i + 1} z ${run.blocks.length}: ${MODES[b.mode].title}`),
    el('span', { class: 'run-time' }, run.paused ? 'pauza' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`),
    el('button', { class: 'btn tiny', onclick: () => blockOver() }, 'Następny blok'),
    el('button', { class: 'btn tiny ghost', onclick: () => { if (window.confirm('Zakończyć sesję?')) { endRun(false); go('home'); } } }, 'Zakończ'));
}

function showOverlay(node) { const o = document.getElementById('overlay'); fill(o, node); o.hidden = false; o.querySelector('button')?.focus(); }
function hideOverlay() { const o = document.getElementById('overlay'); o.hidden = true; fill(o, ); }

// --- settings & help --------------------------------------------------------------------------------------
function renderSettings(stage) {
  const s = store.data.settings;
  let probe = null;
  const latInput = el('input', { type: 'number', min: '0', max: '150', value: String(s.latencyMs), onchange: (e) => { s.latencyMs = Math.max(0, Math.min(150, Number(e.target.value) || 0)); store.save(); } });
  const latMsg = el('span', { class: 'muted lat-msg', 'aria-live': 'polite' });
  async function measure() {
    if (probe) return;
    probe = measureLatency((t) => { latMsg.textContent = t; });
    let ms = null;
    try { ms = await probe.done; } catch { latMsg.textContent = 'Serwer Trenera nie odpowiada.'; }
    probe = null;
    if (ms === null) return;
    s.latencyMs = ms; latInput.value = String(ms); store.save();
    latMsg.textContent = `${ms} ms. Zapisane.`;
  }
  const row = (label, help, control) => el('div', { class: 'set-row' }, el('div', {}, el('b', {}, label), el('p', {}, help)), control);
  add(stage, 
    el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Ustawienia'), el('p', { class: 'mode-sub' }, 'Dźwięk, światła, klik i telefon. Zmiany zapisują się od razu.'))),
    el('div', { class: 'settings' },
      row('Nazwy dźwięków', 'Polskie: H i B (B = B♭). Angielskie: B i B♭, jak w akordach jazzowych i na YouTube.',
        el('select', { onchange: (e) => { s.hNames = e.target.value === 'h'; prefs.hNames = s.hNames; store.save(); } },
          el('option', { value: 'b', selected: !s.hNames }, 'Angielskie (B, B♭)'), el('option', { value: 'h', selected: s.hNames }, 'Polskie (H, B)'))),
      row('Głośność trenera', 'Jak głośno gram wzory i akompaniament (mnożnik siły uderzenia). Twoja gra się nie zmienia.',
        el('input', { type: 'range', min: '0.6', max: '1.3', step: '0.05', value: String(s.gain), oninput: (e) => { s.gain = Number(e.target.value); store.save(); } })),
      clickRow(row, s),
      row('Opóźnienie odsłuchu', 'Ile milisekund mija, zanim usłyszysz dźwięk. Odejmuję je od twoich uderzeń we wszystkich ćwiczeniach z rytmem (Aksak, Nuty docelowe, Graj ze mną). „Zmierz”: zagram 10 kliknięć, stukaj razem z nimi od trzeciego.',
        el('div', { class: 'lat-set' }, latInput, el('button', { class: 'btn small', onclick: () => measure() }, 'Zmierz'), latMsg)),
      // 1.26 (W-30): free playing, on by default, with a look at what was taken from it and a way to forget it
      (() => {
        const model = store.learner();
        const list = el('div', { class: 'free-prev' });
        const draw = () => fill(list, (model.free || []).slice(-8).reverse().map((x) => el('p', { class: 'muted' }, `${x.day}: ${x.text}`)), (model.free || []).length ? null : el('p', { class: 'muted' }, 'Jeszcze nic.'));
        draw();
        return row('Ucz się z mojej swobodnej gry', 'Trener czyta, co grasz poza ćwiczeniami (dziennik routera), i po cichu dopisuje do tego, co już umiesz. Niżej: co z tego wziął.',
          el('div', { class: 'free-set' },
            el('label', {}, el('input', { type: 'checkbox', checked: s.freePlay !== false, onchange: (e) => { s.freePlay = e.target.checked; store.save(); } }), ' włączone'),
            list,
            el('button', { class: 'btn small', onclick: () => { if (window.confirm('Usunąć wszystko, czego Trener nauczył się z twojej swobodnej gry?')) { dropFreePlay(model); store.save(); draw(); toast('Usunięte.'); } } }, 'Usuń to, co wziął z mojej gry')));
      })(),
      row('Przypomnienie o ciele', 'Po 40 minutach grania, w pierwszej przerwie: ramiona, nadgarstki, oddech, przerwa. Nigdy w trakcie grania.',
        el('input', { type: 'checkbox', checked: s.bodyCheck !== false, onchange: (e) => { s.bodyCheck = e.target.checked; store.save(); } })),
      row('Wygląd', 'Motyw: kolory, czcionki i drobne ozdoby. Oryginał to Trener jak dotąd; Warszawa nocą to sadza, świeca i mosiądz, a w Graniu koło kwintowe jak pieczęć.',
        el('select', { class: 'theme-select', onchange: (e) => { s.theme = e.target.value; applyTheme(s.theme); store.save(); } },
          THEMES.map(([k, name]) => el('option', { value: k, selected: (s.theme || 'oryginal') === k }, name)))),
      row('Scena', 'Duże napisy przy graniu i klawisze w kolorach rąk (lewa niebieska, prawa pomarańczowa), żeby czytać z daleka.',
        el('input', { type: 'checkbox', checked: !!s.scena, onchange: (e) => { s.scena = e.target.checked; document.body.classList.toggle('scena', s.scena); store.save(); } })),
      row('Poziomy', 'Wyzeruj poziom jednego trybu, jeśli chcesz zacząć od nowa.',
        el('select', { onchange: (e) => { const id = e.target.value; if (id && window.confirm(`Wyzerować poziom: ${MODES[id].long}?`)) { store.data.modes[id] = { level: 1, hist: [], lastDay: null, best: 1 }; store.save(); toast('Wyzerowane.'); } e.target.value = ''; } },
          el('option', { value: '' }, 'Wybierz tryb…'), MODE_IDS.map((id) => el('option', { value: id }, MODES[id].long)))),
      el('p', { class: 'muted' }, 'Postępy zapisują się same w pliku trener-dane.json w folderze routera, z codzienną kopią.')));
  return { onNote(e) { if (probe) probe.feed(e); }, destroy() { probe = null; } };
}

// 2.10: motywy wyglądu. Oryginał = bez znacznika; inne nadpisują zmienne kolorów i czcionek (theme-*.css).
const THEMES = [['oryginal', 'Oryginał'], ['warszawa', 'Warszawa nocą']];
const THEME_FONTS = { warszawa: 'https://fonts.googleapis.com/css2?family=Cinzel:wght@400;600&family=Cormorant+Garamond:ital,wght@0,500;0,600;0,700;1,500;1,600&family=EB+Garamond:ital@0;1&family=Caveat:wght@500&display=swap' };
function applyTheme(id) {
  const t = THEMES.some(([k]) => k === id) ? id : 'oryginal';
  if (t === 'oryginal') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = t;
  if (THEME_FONTS[t] && !document.getElementById(`font-${t}`)) document.head.append(el('link', { id: `font-${t}`, rel: 'stylesheet', href: THEME_FONTS[t] }));
}

// The metronome click: piano (high C) or its own track "Klik" in Studio One on MIDI channel 16, pads C1..G1.
function clickRow(row, s) {
  const pads = (sel, first) => [first, ...Array.from({ length: PADS }, (_, i) => el('option', { value: String(i + 1), selected: Number(sel) === i + 1 }, `${i + 1} (${['C1', 'C♯1', 'D1', 'D♯1', 'E1', 'F1', 'F♯1', 'G1'][i]})`))].filter(Boolean);
  const apply = () => { setClick(s); store.save(); };
  const extra = el('div', { class: 'click-pads' },
    el('label', {}, 'Dźwięk ', el('select', { onchange: (e) => { s.clickSound = Number(e.target.value); apply(); } }, pads(s.clickSound || 1))),
    el('label', {}, 'Raz ', el('select', { onchange: (e) => { s.clickAccent = Number(e.target.value); apply(); } },
      pads(s.clickAccent || 0, el('option', { value: '0', selected: !s.clickAccent }, 'ten sam, mocniej')))),
    clickPatternSelect(s, apply),
    el('button', { class: 'btn tiny', onclick: () => {
      const beat = 60 / 100;
      const ev = [];
      for (let q = 0; q < 8; q++) ev.push(...clickEvents(q * beat, q % 4 === 0 ? 60 : 42, q % 4 === 0));
      bus.play(ev).catch(() => toast('Nie słychać? Sprawdź, czy działa serwer i router.'));
    } }, 'Posłuchaj'));
  const sync = () => { extra.hidden = s.clickOut !== 'ch16'; };
  sync();
  return row('Klik metronomu', 'Pianino: wysokie C, jak dotąd. Ścieżka „Klik”: osobny dźwięk ze Studio One (kanał MIDI 16, pady C1–G1), z własnym suwakiem głośności. „Raz” to pierwsza miara: ten sam dźwięk mocniej albo inny pad.',
    el('div', { class: 'click-set' },
      el('select', { onchange: (e) => { s.clickOut = e.target.value; apply(); sync(); } },
        el('option', { value: 'piano', selected: s.clickOut !== 'ch16' }, 'Pianino (wysokie C)'),
        el('option', { value: 'ch16', selected: s.clickOut === 'ch16' }, 'Ścieżka „Klik” (kanał 16)')),
      extra));
}

function renderHelp(stage) {
  add(stage, el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Jak to działa'), el('p', { class: 'mode-sub' }, 'Krótko o każdym trybie i o tym, co robią przyciski. Kliknij temat, żeby go rozwinąć.'))),
    el('div', { class: 'help' }, HELP_GROUPS.flatMap(([g, from, to]) => [el('h2', { class: 'help-group' }, g), ...HELP.slice(from, to).map(([title, body, color]) => el('details', { class: 'help-item', style: { '--c': color } }, el('summary', {}, title), el('div', { html: body })))])));
}

// --- events -------------------------------------------------------------------------------------------------
// --- 2.1: Złap to (C57 twice, or R twice): the last 2 minutes of your playing, kept ---------------------------------
async function catchIt() {
  bus.stop();                          // the first C57 may have started a replay: it is not what you meant
  let r = null;
  try { r = await bus.postJSON('/api/capture', { seconds: 120 }); } catch { r = null; }
  if (!r) { toast('Nie udało się złapać: serwer nie odpowiada.', 'bad'); return; }
  if (!r.ok) { toast(r.say || 'Nic do złapania.'); return; }
  const sec = Math.round(r.dur);
  toast(`Złapane: ${sec < 60 ? `${sec} s` : `${Math.floor(sec / 60)} min ${sec % 60} s`}, ${r.n} ${plural(r.n, 'dźwięk', 'dźwięki', 'dźwięków')}${r.pedal ? ' z pedałem' : ''}. Jest w Mojej muzyce jako „${r.name}”.`, 'good');
}

function pilot(action) {
  if (action === 'repeat') {
    const now = Date.now();
    if (now - lastRepeatAt < 600) { lastRepeatAt = 0; catchIt(); return; }
    lastRepeatAt = now;
  }
  if (!document.getElementById('overlay').hidden) {
    if (action === 'start' && run) nextBlock();
    return;
  }
  if (action === 'end') {
    if (run) { blockOver(); return; }
    // 1.23: Esc / C60 = Stop in the current mode; a second press within 2 s goes back to the start screen
    const now = Date.now();
    if (view !== 'granie' && now - lastEndAt < 2000) { lastEndAt = 0; go('granie'); return; }
    lastEndAt = now;
    stopAll();
    if (view !== 'granie') toast('Stop. Jeszcze raz Esc (C60): Granie.');
    return;
  }
  if (action === 'pause' && run) { run.paused = !run.paused; if (!run.paused) run.endAt = Date.now() + (run.leftMs || 0); else run.leftMs = run.endAt - Date.now(); renderRunbar(); }
  if (view === 'home' && action === 'start') { startRun(); return; }
  instance && instance.onPilot && instance.onPilot(action);
}

/** 2.9.5: Stop in the current mode, then silence for real: the server's queue and every pending lap timer. */
function stopAll() {
  try { if (instance && instance.onPilot) instance.onPilot('end'); } catch (err) { console.error(err); }
  bus.stop({ hard: true });
  stopTick();
}

const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

function stopTick() {
  const b = document.getElementById('stopall');
  if (b) b.hidden = !bus.playing();
  const line = document.getElementById('nowplaying');
  if (!line) return;
  const np = bus.nowPlaying();
  line.hidden = !np;
  if (!np) return;
  const total = np.total != null ? Math.round(np.total) : null;
  const time = total != null ? `${clock(Math.min(np.elapsed, total))} z ${clock(total)}` : clock(np.elapsed);
  const text = np.label ? `Gra: ${np.label}, ${time}` : `Gra: ${time}`;
  if (line.textContent !== text) line.textContent = text;
  line.title = text;
}

function onBus(e) {
  if (e.t === 'playing' || e.t === 'stopped') { stopTick(); return; }
  if (e.t === 'note') {
    if (e.src === 'keys') {
      if (e.on) { held.add(e.note); sustained.delete(e.note); coach.note(secs(), true, e.note); } else { held.delete(e.note); if (pedalDown) sustained.add(e.note); }
      updateWhat();
      if (e.on) {
        pushDockTrail(e.note);
        keyboard.press(e.note, e.vel, 'you');
        const now = Date.now();
        const day = store.dayRec();
        if (lastNoteAt && now - lastNoteAt < 30000) { day.sec += (now - lastNoteAt) / 1000; playSec += (now - lastNoteAt) / 1000; }
        day.notes = (day.notes || 0) + 1;
        lastNoteAt = now;
        if (day.notes % 25 === 0) store.save();
        if (!FREE_VIEWS.has(view)) store.busyNote(now / 1000);   // 1.27: notes in a mode are not free playing
        updateTodayPill();
      } else keyboard.release(e.note, 'you');
      instance && instance.onNote && instance.onNote(e);
    } else if (e.ch !== 9 && e.ch !== CLICK_CH) {   // drums (channel 10) and the click (16) are not piano keys
      if (e.on) keyboard.press(e.note, e.vel, 'trainer'); else keyboard.release(e.note, 'trainer');
    }
  } else if (e.t === 'pedal') {
    if (e.pedal === 'sustain' || e.cc === 64) {
      pedalDown = e.value >= 64;
      coach.pedal(secs(), pedalDown);
      instance && instance.onPedal && instance.onPedal(pedalDown);
      if (!pedalDown) sustained.clear();
      updateWhat();
    }
  } else if (e.t === 'button') {
    if (PILOT[e.program]) pilot(PILOT[e.program]);
  } else if (e.t === 'state') {
    routerState.router = true;
    routerState.touch = e.touch;
    routerState.connected = e.connected;
    updateLink();
  } else if (e.t === 'link' || e.t === 'server') {
    if (e.t === 'server' && e.up) { keyboard.clearAll(); held.clear(); sustained.clear(); updateWhat(); }   // reconnected: note-offs may be lost
    updateLink();
  }
}

// --- a newer Trener on disk than this page: ask to refresh (an old open tab never counts new things) ----
let build0 = undefined;
async function checkVersion() {
  let j;
  try { j = await bus.getJSON('/api/now'); } catch { return; }
  const b = j && j.build ? j.build : null;
  if (build0 === undefined) { build0 = b; return; }
  if (b && b !== build0) showUpdate();
}
function showUpdate() {
  if (document.getElementById('update-bar')) return;
  document.body.append(el('div', { id: 'update-bar', class: 'update-bar', role: 'alert' },
    el('span', {}, 'Jest nowa wersja Trenera. Odśwież, żeby z niej korzystać (postęp się nie zgubi).'),
    el('button', { class: 'btn primary small', onclick: () => { store.flush(); setTimeout(() => location.reload(), 150); } }, 'Odśwież')));
}
function watchVersion() {
  checkVersion();
  setInterval(checkVersion, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });
  bus.on((e) => { if (e.t === 'server' && e.up) setTimeout(checkVersion, 500); });
}

function updateLink() {
  const p = document.getElementById('link');
  if (!p) return;
  let text, cls;
  if (!bus.link.server) { text = 'Brak serwera Trenera: uruchom Trener.bat'; cls = 'bad'; }
  else if (!bus.link.router) { text = 'Router nie odpowiada'; cls = 'bad'; }
  else if (routerState.connected === false) { text = 'Router działa, klawiatura odłączona'; cls = 'warn'; }
  else { text = `Połączono${routerState.touch ? `, czucie ${routerState.touch === 'light' ? 'Light' : routerState.touch === 'heavy' ? 'Heavy' : 'Acoustic'}` : ''}`; cls = 'ok'; }
  // F1: a quiet log, capture off or a changed log format turn the dot yellow (red for the format) without a click
  const issue = cls === 'ok' && healthIssues(health)[0];
  if (issue) { text = issue.text; cls = issue.cls; }
  // 2.0: all well = just the dot (the words are in the tooltip and in Stan); a problem = the words
  p.textContent = cls === 'ok' ? '' : issue ? issue.short : text;
  p.title = text;
  p.className = `pill link ${cls}`;
}

// --- "Co ja gram?" -----------------------------------------------------------------------------------------
function updateWhat() {
  clearTimeout(whatTimer);
  // a chord is rarely pressed at one instant: wait a moment before naming it
  whatTimer = setTimeout(renderWhat, held.size ? 45 : 900);
}

function renderWhat() {
  const box = document.getElementById('whatplay');
  if (!box) return;
  const key = getKey();
  const sounding = [...new Set([...held, ...sustained])];
  // what the hands hold; with the pedal also what still sounds (it may be a different chord)
  const rh = held.size ? identify([...held], key) : null;
  const rs = sustained.size && sounding.length >= 2 ? identify(sounding, key) : null;
  // one or two keys held over a pedalled chord: what sounds is the chord
  const r = rs && rs.kind === 'chord' && (!rh || rh.kind !== 'chord') ? rs : (rh || rs);
  const mini = document.getElementById('whatmini');
  if (mini) {
    mini.classList.toggle('idle', !r);
    if (r) fill(mini, el('b', {}, r.name), r.number ? el('span', {}, r.number) : null);
    else if (!mini.firstChild) fill(mini, el('b', {}, keyName(key, true)));
  }
  if (!r) {
    box.classList.toggle('idle', !(pedalMsg && Date.now() <= pedalMsg.until));   // a fresh pedal verdict stays bright
    fill(box, el('span', { class: 'wp-label' }, 'Co ja gram?'), el('b', { class: 'wp-name' }, '–'), el('span', { class: 'wp-detail' }, `Przytrzymaj akord. Tonacja: ${keyName(key, true)}.`), pedalChip());
    return;
  }
  box.classList.remove('idle');
  const lines = [...(r.lines || [])];
  if (r === rs && rh) lines.unshift(`na pedale (trzymasz: ${rh.name})`);
  else if (r === rh && rs && rs.name !== rh.name) lines.unshift(`z pedałem brzmi: ${rs.name}${rs.number ? ` (${rs.number})` : ''}`);
  if (!rh && rs) lines.unshift('brzmi na pedale (klawisze puszczone)');
  box.title = lines.join('\n');
  fill(box, el('span', { class: 'wp-label' }, 'Co ja gram?'),
    el('b', { class: 'wp-name', ...nameAttrs(r.name) }, r.name),
    r.number ? el('span', { class: 'wp-num' }, r.number) : null,
    el('span', { class: 'wp-detail' }, r.detail),
    r.alts && r.alts.length ? el('span', { class: 'wp-alt' }, 'albo: ', r.alts.map((a, i) => [i ? ', ' : '', el('span', nameAttrs(a), a)]).flat()) : null,
    lines.length ? el('ul', { class: 'wp-lines' }, lines.slice(0, 5).map((t) => el('li', {}, t))) : null, pedalChip());
}

function pedalTick() {
  const verdicts = coach.tick(secs());
  if (!verdicts.length) return;
  const day = store.dayRec();
  for (const v of verdicts) day[`pedal_${v.kind}`] = (day[`pedal_${v.kind}`] || 0) + 1;
  // 1.28: the pedal is a competency too (it had no evidence before)
  for (const v of verdicts) store.learn({ comps: ['T5'], ok: v.kind === 'good', ctx: FREE_VIEWS.has(view) ? 'free' : 'guide' });
  const last = verdicts[verdicts.length - 1];
  pedalMsg = { kind: last.kind, text: VERDICT_TEXT[last.kind], until: Date.now() + 4000 };
  renderWhat();
  setTimeout(renderWhat, 4100);
}

function pedalChip() {
  if (!pedalMsg || Date.now() > pedalMsg.until) return null;
  return el('span', { class: `wp-pedal ${pedalMsg.kind}` }, pedalMsg.text);
}

// 2.0: where the time goes. Every 10 s the page is visible, the current place gets 10 s in days[d].places
// (no view shows it yet: it is there so we stop guessing which parts of Trener are used)
let placeSaved = 0;
function placeTick() {
  if (document.visibilityState !== 'visible' || !view) return;
  const day = store.dayRec();
  day.places = day.places || {};
  day.places[view] = (day.places[view] || 0) + 10;
  if (Date.now() - placeSaved > 60000) { placeSaved = Date.now(); store.save(); }
}

function updateTodayPill() {
  const p = document.getElementById('today-min');
  if (p) p.textContent = `dziś ${fmtMin((store.data.days[store.today()] || {}).sec || 0)}`;
}

function onKey(e) {
  if (e.target.matches('input, select, textarea')) return;
  if (e.key === 'l' || e.key === 'L') { e.preventDefault(); toggleLoop(); toast(loopOn() ? 'Pętla włączona.' : 'Pętla wyłączona.'); return; }
  const map = { ' ': 'start', Enter: 'start', r: 'repeat', h: 'hint', p: 'pause', Escape: 'end' };
  const a = map[e.key];
  if (a) { e.preventDefault(); pilot(a); }
}

async function main() {
  await store.load();
  setClick(store.data.settings);
  layout();
  applyCompact();
  COMPACT_Q.addEventListener('change', applyCompact);
  keepAwake();
  renderRunbar();
  updateTodayPill();
  bus.on(onBus);
  bus.connect();
  try { insight = await bus.getJSON('/api/insights'); } catch { insight = null; }
  try { weekRep = await bus.getJSON('/api/week'); } catch { weekRep = null; }
  setInterval(pedalTick, 250);
  setInterval(bodyTick, 3000);
  setInterval(placeTick, 10000);
  setInterval(stopTick, 250);
  document.body.classList.toggle('scena', !!store.data.settings.scena);
  applyTheme(store.data.settings.theme);
  const q = new URLSearchParams(location.search);
  go(q.get('start') === '1' || !navigator.webdriver ? 'granie' : 'kolo');
  renderWhat();
  onKeyChange(() => { const b = document.getElementById('whatplay'); const m = document.getElementById('whatmini'); if (!held.size) { if (b) fill(b); if (m) fill(m); } renderWhat(); });
  updateLink();
  setInterval(updateLink, 2000);
  pollHealth();
  setInterval(pollHealth, 60000);
  setInterval(() => maybeEndTip('time'), 30000);
  watchVersion();
  document.addEventListener('keydown', onKey);
  window.addEventListener('pagehide', () => store.flush());
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.flush(); });
  store.onChange(() => { refreshNav(); applyTheme(store.data.settings.theme); });
}

main();
