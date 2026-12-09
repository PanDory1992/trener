// Aranżer (2.5, E2): a piece you like, from a MIDI file, on your two hands. Easy (melody alone, bass on 1 and 3)
// or full (melody with chord tones under it, the left hand in a style), with the hand limits of 6.12. The file comes
// from CodexPedalModes/midi on the PC (the server lists it) or from this computer. Saved, it is a kept fragment
// with its hands, so it opens in Pracownia (loop, slower, one hand by Trener) and Moja muzyka. Not a place in the
// menu: a tool on material you bring (plan 08.12).
import * as bus from '../bus.js';
import * as store from '../store.js';
import { el, fill, toast } from '../ui.js';
import { parseMidi, trackInfo, guessParts, songFrom, arrange, checkHands, STYLES } from '../arranger.js';
import { toEvents } from '../workshop.js';
import { chunkEvents } from '../bandplay.js';
import { buildMidi } from '../midi.js';
import { nameAttrs } from '../chordui.js';
import { keyName } from '../theory.js';

const LEVELS = [['latwa', 'Łatwa'], ['pelna', 'Pełna']];
const NAMES = { 0: 'Prawa ręka (RH)', 1: 'Lewa ręka (LH)' };

export function mount(stage, ctx) {
  const st = store.mode('aranzer');
  st.level = st.level || 'latwa';
  st.style = st.style || 'ballada';
  let alive = true, midi = null, title = '', parts = null, song = null, arr = null, files = [], playing = false, stopT = null;
  const body = el('div', { class: 'aranzer' });
  const playBtn = el('button', { class: 'btn primary big', onclick: () => (playing ? stop() : play()) }, '▶ Posłuchaj');
  fill(stage, el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Aranżer'),
    el('p', { class: 'mode-sub' }, 'Ulubiony utwór z pliku MIDI na twoje dwie ręce: łatwo albo pełniej, w stylu, który wybierzesz.'))), body);
  ctx.dock(el('div', { class: 'actions' }, playBtn,
    el('button', { class: 'btn ar-save', onclick: () => save() }, 'Zapisz w Mojej muzyce'),
    el('button', { class: 'btn ghost', onclick: () => download() }, 'Pobierz .mid')));

  // --- choosing a file ----------------------------------------------------------------------------------------
  const input = el('input', { type: 'file', accept: '.mid,.midi,audio/midi', class: 'ar-file', onchange: async (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) load(new Uint8Array(await f.arrayBuffer()), f.name);
  } });
  const filter = el('input', { type: 'search', class: 'ar-filter', placeholder: 'Szukaj w folderze midi', oninput: () => renderFiles() });
  const fileBox = el('div', { class: 'ar-files' });
  const work = el('div', { class: 'ar-work' });
  function renderFiles() {
    const q = filter.value.trim().toLowerCase();
    const shown = files.filter((f) => !q || f.toLowerCase().includes(q)).slice(0, 40);
    fill(fileBox, files.length ? el('ul', { class: 'ar-list' }, shown.map((f) => el('li', {},
      el('button', { class: 'linkish ar-pick', onclick: () => fromServer(f) }, f.replace(/\.midi?$/i, '')))))
      : el('p', { class: 'muted' }, 'W folderze CodexPedalModes\\midi nie ma plików. „Pobierz MIDI McKenzie.bat” ściąga tam kilkaset standardów jazzowych; możesz też wskazać plik z tego komputera.'));
  }
  async function fromServer(rel) {
    try {
      const r = await fetch(bus.api(`/api/midi-file?path=${encodeURIComponent(rel)}`));
      if (!r.ok) throw new Error(r.status);
      load(new Uint8Array(await r.arrayBuffer()), rel.split('/').pop());
    } catch { toast('Nie udało się wczytać tego pliku.', 'bad'); }
  }

  function load(bytes, name) {
    try { midi = parseMidi(bytes); } catch (e) { toast(e.message || 'To nie wygląda na plik MIDI.', 'bad'); return; }
    title = name.replace(/\.midi?$/i, '').replace(/[_]+/g, ' ').trim();
    parts = guessParts(midi);
    if (parts.melody < 0) { toast('W tym pliku nie ma melodii do zagrania (same bębny?).', 'bad'); return; }
    st.lastFile = name; store.save();
    rebuild();
  }

  function rebuild() {
    stop();
    song = songFrom(midi, parts);
    arr = arrange(song, { level: st.level, style: st.style });
    render();
  }

  const seg = (opts, val, set) => el('div', { class: 'ws-seg' }, opts.map(([v, t]) => el('button', { class: `btn small${v === val ? ' primary' : ''}`, 'aria-pressed': String(v === val), onclick: () => { set(v); store.save(); rebuild(); } }, t)));

  function render() {
    if (!midi) { fill(work); return; }
    const info = trackInfo(midi);
    const bad = checkHands(arr.notes);
    const min = Math.floor(song.end * 60 / song.bpm / 60), sec = Math.round((song.end * 60 / song.bpm) % 60);
    fill(work,
      el('p', { class: 'ar-what' }, el('b', {}, title), el('span', { class: 'muted' },
        ` · ${keyName(song.key, true)} · ${song.bpm} BPM · ${song.barBeats === 4 ? '4/4' : `${song.barBeats}/4`} · ${min}:${String(sec).padStart(2, '0')}`)),
      el('details', { class: 'ar-tracks' }, el('summary', {}, `Ścieżki w pliku (${info.length}): melodia z „${midi.tracks[parts.melody].name}”`),
        el('table', { class: 'ar-tab' }, el('tr', {}, el('th', {}, 'Ścieżka'), el('th', {}, 'Melodia'), el('th', {}, 'Akordy'), el('th', {}, 'Zakres')),
          info.filter((x) => x.n).map((x) => el('tr', { class: x.drums ? 'muted' : '' },
            el('td', {}, x.drums ? `${x.name} (perkusja)` : x.name),
            el('td', {}, x.drums ? '' : el('input', { type: 'radio', name: 'ar-mel', checked: parts.melody === x.k, onchange: () => { parts.melody = x.k; parts.harmony = parts.harmony.filter((k) => k !== x.k); rebuild(); } })),
            el('td', {}, x.drums ? '' : el('input', { type: 'checkbox', checked: parts.harmony.includes(x.k), onchange: (e) => { parts.harmony = e.target.checked ? [...parts.harmony, x.k] : parts.harmony.filter((k) => k !== x.k); rebuild(); } })),
            el('td', { class: 'muted' }, `${x.n} dźw.`))))),
      el('div', { class: 'ws-row' }, el('span', { class: 'ws-l' }, 'Wersja'), seg(LEVELS, st.level, (v) => { st.level = v; })),
      st.level === 'pelna' ? el('div', { class: 'ws-row' }, el('span', { class: 'ws-l' }, 'Lewa ręka'), seg(STYLES.map((s) => [s.id, s.name]), st.style, (v) => { st.style = v; }),
        el('span', { class: 'muted ar-how' }, STYLES.find((s) => s.id === st.style).how)) : el('p', { class: 'muted' }, 'Łatwa: prawa gra samą melodię, lewa jeden dźwięk basu na „raz” i „trzy”.'),
      el('p', { class: bad.length ? 'ar-check bad' : 'ar-check' }, bad.length
        ? `Uwaga: ${bad.length} miejsc wychodzi poza granice rąk (np. ${bad[0]}).`
        : 'Każda ręka mieści się w oktawie, ręce się nie krzyżują, lewa nie wyżej niż D4.'),
      el('div', { class: 'ar-chords' }, el('h3', {}, 'Akordy (kliknij, żeby usłyszeć)'),
        el('div', { class: 'ar-chordrow' }, song.chords.slice(0, 48).map((c) => el('span', { class: 'chip ar-chord', ...nameAttrs(c.name) }, c.name)))),
    );
  }

  // --- listening, saving, exporting ---------------------------------------------------------------------------
  async function play() {
    if (!arr) return;
    playing = true; playBtn.textContent = '■ Stop';
    const parts2 = chunkEvents(toEvents(arr.notes));
    const t0 = await bus.play(parts2[0].events, { lead: 0.35, label: label() });
    for (const p of parts2.slice(1)) await bus.play(p.events, { at: t0 + p.offset });
    const len = Math.max(0, ...arr.notes.map((n) => n[1] + n[2]));
    clearTimeout(stopT);
    stopT = setTimeout(() => { if (playing) stop(); }, (len + 1) * 1000);
  }
  function stop() { if (!playing) return; playing = false; clearTimeout(stopT); bus.stop(); playBtn.textContent = '▶ Posłuchaj'; }

  const label = () => `${title} · ${st.level === 'latwa' ? 'łatwa' : `pełna (${STYLES.find((s) => s.id === st.style).name.toLowerCase()})`}`;
  async function save() {
    if (!arr) { toast('Najpierw wybierz plik.', 'info'); return; }
    const r = await bus.postJSON('/api/fragments/import', { name: label(), notes: arr.notes }).catch(() => null);
    if (!r || r.error) { toast('Nie udało się zapisać.', 'bad'); return; }
    toast(`Zapisane: „${r.name}”. Jest w Mojej muzyce.`, 'good');
    fill(saved, el('p', {}, 'Zapisane. ', el('button', { class: 'btn small primary ar-open', onclick: () => ctx.go && ctx.go('pracownia', { preset: { fragment: r.id } }) }, 'Otwórz w Pracowni'),
      el('span', { class: 'muted' }, ' pętla, wolniej, jedna ręka Trenera')));
  }
  const saved = el('div', { class: 'ar-saved' });

  function download() {
    if (!arr) { toast('Najpierw wybierz plik.', 'info'); return; }
    const sec = 60 / song.bpm;
    const events = [];
    for (const [p, t, d, v, h] of arr.notes) events.push({ t, m: [0x90 | (h === 0 ? 1 : 0), p, v] }, { t: t + d, m: [0x80 | (h === 0 ? 1 : 0), p, 0] });
    const markers = song.chords.map((c) => ({ t: c.b0 * sec, text: c.name }));
    const bytes = buildMidi({ tempo: song.bpm, beats: song.barBeats, events, markers, name: label(), names: NAMES });
    const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/midi' }));
    const a = el('a', { href: url, download: `${label().replace(/[^\w\-ąćęłńóśźżĄĆĘŁŃÓŚŹŻ ()]+/g, ' ').replace(/\s+/g, ' ').trim()}.mid` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast('Plik pobrany: dwie ścieżki (prawa i lewa ręka) i akordy na osi Studio One.', 'good');
  }

  fill(body,
    el('section', { class: 'ar-pick-sec' }, el('h2', {}, 'Wybierz utwór'),
      el('div', { class: 'ws-row' }, filter, el('label', { class: 'btn small ghost' }, 'Plik z tego komputera…', input)), fileBox),
    work, saved);
  (async () => {
    try { files = (await bus.getJSON('/api/midi-files')).files || []; } catch { files = []; }
    if (alive) renderFiles();
  })();

  return {
    pilotLabels: ['Posłuchaj / Stop', '', '', 'Stop', 'Koniec'],
    onPilot(a) {
      if (a === 'start') playing ? stop() : play();
      if (a === 'pause' || a === 'end') stop();
    },
    destroy() { alive = false; stop(); },
  };
}
