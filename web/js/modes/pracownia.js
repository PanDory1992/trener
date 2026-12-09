// Pracownia (2.4, C6; do 08.12 „Warsztat”, nazwa zmieniona, bo Progresje mają swój Warsztat): one fragment of your playing, to learn it or to take it further. A loop, slower, one hand
// by Trener and the other by you, every second bar left silent for you, another key, straight or swung; any
// change can be kept as a version of the fragment (the original stays as it was). Opened from Moja muzyka and
// from Przegląd; not a place in the menu (a tool on your material, plan 08.12).
import * as bus from '../bus.js';
import * as store from '../store.js';
import { el, fill, toast } from '../ui.js';
import { shape, toEvents, handSplit } from '../workshop.js';
import { estimateTempo } from '../spartito/notes.js';

const TEMPOS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25];
const HANDS = [['both', 'Trener gra obie'], ['left', 'Trener lewą, ty prawą'], ['right', 'Trener prawą, ty lewą']];
const FEELS = [[null, 'Jak zagrałeś'], ['prosto', 'Prosto'], ['swing', 'Swing']];

export function mount(stage, ctx) {
  const st = store.mode('pracownia');
  const id = (ctx.preset && ctx.preset.fragment) || st.last;
  let f = null, alive = true, playing = false, timer = null, peekUntil = 0;
  const o = { from: 0, to: 0, tempo: 1, shift: 0, hands: 'both', feel: null, silence: false, loop: true };
  const body = el('div', { class: 'warsztat' }, el('p', { class: 'muted' }, 'Wczytuję…'));
  const playBtn = el('button', { class: 'btn primary big', onclick: () => (playing ? stop() : play()) }, '▶ Graj');
  fill(stage, el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Pracownia'),
    el('p', { class: 'mode-sub' }, 'Twój fragment w pętli: wolniej, jedną ręką, z ciszą dla ciebie, w innej tonacji albo rytmie.'))), body);
  ctx.dock(el('div', { class: 'actions' }, playBtn,
    el('button', { class: 'btn', onclick: () => saveVersion() }, 'Zapisz jako wersję'),
    el('button', { class: 'btn ghost', onclick: () => ctx.go && ctx.go('muzyka', { preset: { fragment: f && f.id } }) }, 'Przegląd')));

  const cur = () => shape(f.notes, { ...o, bpm: st.bpm, split: st.split });
  function marks() {
    if (!f) return;
    const show = st.lights || Date.now() < peekUntil;
    const yours = show ? [...new Set(cur().yours.map((n) => n[0]))] : [];
    ctx.keyboard.mark(yours.map((p) => ({ note: p, tone: 'var(--c-jam)' })));
  }

  function pass() {
    if (!alive || !playing) return;
    const s = cur();
    if (!s.play.length && !s.yours.length) { stop(); toast('W tym kawałku nie ma dźwięków.'); return; }
    const started = bus.play(toEvents(s.play), { lead: 0.35, label: `Pracownia: ${f.name || 'Fraza'}` });
    const len = Math.max(1, s.dur + 0.6);
    // 2.6 Wtedy i dziś: an arrangement played to the end with Trener on the other hand is a take of it
    const whole = f.source === 'arr' && o.hands !== 'both' && !o.silence && o.from <= 0.01 && o.to >= f.dur - 0.05;
    timer = setTimeout(() => {
      if (whole) started.then((t0) => saveTake(t0, t0 + s.dur)).catch(() => {});
      o.loop ? pass() : stop();
    }, len * 1000);
  }
  function play() { playing = true; playBtn.textContent = '■ Stop'; pass(); }
  function stop() { playing = false; clearTimeout(timer); bus.stop(); playBtn.textContent = '▶ Graj'; }
  const restart = () => { if (playing) { stop(); play(); } marks(); };

  async function saveTake(t0, t1) {
    const r = await bus.postJSON('/api/takes', { piece: `arr:${f.id}`, name: f.name || 'Aranżacja', t0, t1, meta: { bpm: Math.round(st.bpm * o.tempo), beat0: t0, swing: o.feel === 'swing' ? 1 / 6 : 0 } }).catch(() => null);
    if (r && r.ok && alive) toast('Przejście całości zapisane. Moja muzyka → Wtedy i dziś.', 'good');
  }

  async function saveVersion() {
    if (!f) return;
    const s = shape(f.notes, { ...o, hands: 'both', silence: false, bpm: st.bpm });
    const words = [o.tempo !== 1 ? `${Math.round(o.tempo * 100)}%` : '', o.shift ? `${o.shift > 0 ? '+' : ''}${o.shift} pt.` : '', o.feel || ''].filter(Boolean).join(', ');
    const r = await bus.postJSON('/api/fragments/new', { parent_id: f.id, notes: s.play, name: `${f.name || 'Fraza'} · ${words || 'wycinek'}` }).catch(() => null);
    if (!r || r.error) { toast('Nie udało się zapisać wersji.', 'bad'); return; }
    toast(`Zapisane: „${r.name}”. Jest w Mojej muzyce.`, 'good');
    f.versions = [...(f.versions || []), r];
    render();
  }

  const seg = (opts, val, set) => el('div', { class: 'ws-seg' }, opts.map(([v, t]) => el('button', { class: `btn small${v === val ? ' primary' : ''}`, 'aria-pressed': String(v === val), onclick: () => { set(v); render(); restart(); } }, t)));
  function render() {
    const dur = f.dur;
    fill(body,
      el('p', { class: 'ws-what' }, el('b', {}, f.name || 'Fraza'), el('span', { class: 'muted' }, ` · ${dur.toFixed(1)} s · ${f.n} dźwięków · około ${st.bpm} BPM`)),
      el('div', { class: 'ws-row' }, el('span', { class: 'ws-l' }, 'Pętla od–do (s)'),
        el('input', { type: 'number', class: 'ws-from', min: 0, max: dur, step: 0.5, value: o.from, onchange: (e) => { o.from = Math.max(0, Math.min(+e.target.value || 0, dur)); restart(); } }),
        el('input', { type: 'number', class: 'ws-to', min: 0, max: dur, step: 0.5, value: o.to.toFixed(1), onchange: (e) => { o.to = Math.max(o.from + 0.5, Math.min(+e.target.value || dur, dur)); restart(); } }),
        el('button', { class: 'btn small ghost', onclick: () => { o.from = 0; o.to = dur; render(); restart(); } }, 'Cały'),
        el('label', { class: 'field inline' }, el('input', { type: 'checkbox', checked: o.loop, onchange: (e) => { o.loop = e.target.checked; } }), el('span', {}, 'W kółko'))),
      el('div', { class: 'ws-row' }, el('span', { class: 'ws-l' }, 'Tempo'), seg(TEMPOS.map((t) => [t, `${Math.round(t * 100)}%`]), o.tempo, (v) => { o.tempo = v; })),
      el('div', { class: 'ws-row' }, el('span', { class: 'ws-l' }, 'Ręce'), seg(HANDS, o.hands, (v) => { o.hands = v; })),
      el('div', { class: 'ws-row' }, el('span', { class: 'ws-l' }, 'Tonacja'),
        el('button', { class: 'btn small', onclick: () => { o.shift = Math.max(-6, o.shift - 1); render(); restart(); } }, '−½'),
        el('b', { class: 'ws-shift' }, o.shift ? `${o.shift > 0 ? '+' : ''}${o.shift} półton${Math.abs(o.shift) === 1 ? '' : 'y'}` : 'jak zagrałeś'),
        el('button', { class: 'btn small', onclick: () => { o.shift = Math.min(6, o.shift + 1); render(); restart(); } }, '+½')),
      el('div', { class: 'ws-row' }, el('span', { class: 'ws-l' }, 'Rytm'), seg(FEELS, o.feel, (v) => { o.feel = v; })),
      el('div', { class: 'ws-row' },
        el('label', { class: 'field inline' }, el('input', { type: 'checkbox', checked: o.silence, onchange: (e) => { o.silence = e.target.checked; restart(); } }), el('span', {}, 'Co drugi takt cisza: ty grasz z pamięci')),
        el('label', { class: 'field inline' }, el('input', { type: 'checkbox', checked: !!st.lights, onchange: (e) => { st.lights = e.target.checked; store.save(); marks(); } }), el('span', {}, 'Twoja część na klawiszach (C58: na 4 s)'))),
      (f.versions || []).length ? el('div', { class: 'ws-vers' }, el('h3', {}, 'Wersje'),
        el('ul', {}, f.versions.map((v) => el('li', {}, el('button', { class: 'linkish', onclick: () => ctx.go && ctx.go('pracownia', { preset: { fragment: v.id } }) }, v.name))))) : null,
      f.parent_id ? el('p', { class: 'muted' }, el('button', { class: 'linkish', onclick: () => ctx.go && ctx.go('pracownia', { preset: { fragment: f.parent_id } }) }, '← Oryginał')) : null);
    marks();
  }

  (async () => {
    if (!id) { fill(body, el('p', { class: 'muted' }, 'Wybierz fragment w Mojej muzyce i kliknij „Pracownia”.'), el('button', { class: 'btn', onclick: () => ctx.go && ctx.go('muzyka') }, 'Moja muzyka')); return; }
    try { f = await bus.getJSON(`/api/fragments/${id}`); } catch { f = null; }
    if (!alive) return;
    if (!f || !f.notes) { fill(body, el('p', { class: 'muted' }, 'Nie ma takiego fragmentu.')); return; }
    st.last = f.id; st.bpm = estimateTempo(f.notes); st.split = handSplit(f.notes); store.save();
    o.to = f.dur;
    render();
  })();

  return {
    pilotLabels: ['Graj / Stop', 'Od początku', 'Twoja część na 4 s', 'Stop', 'Koniec'],
    onPilot(a) {
      if (a === 'start') playing ? stop() : play();
      if (a === 'repeat') { stop(); play(); }
      if (a === 'hint') { peekUntil = Date.now() + 4000; marks(); setTimeout(marks, 4100); }
      if (a === 'pause' || a === 'end') stop();
    },
    destroy() { alive = false; stop(); ctx.keyboard.mark([]); },
  };
}
