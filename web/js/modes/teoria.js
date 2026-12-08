// Teoria (1.22): eight ideas that hold the whole theory together, each with one lab you can play with.
// Numery, Akord, Tonacja, Ruch, Układ, Nad akordem, Rytm, Bas i akompaniament. Everything sounds through
// Trener's piano (channel 3) and lights on the keyboard, in any key. No points: only "seen" and "played" dots.
// The logic lives in ../teoria.js, the words in ../teoria-data.js.
import * as bus from '../bus.js';
import { getKey, setKey, onKeyChange } from '../key.js';
import * as store from '../store.js';
import { topicTags } from '../learner.js';
import { keyByTonic, spellPc, spellName as letterName, nameInKey, QUALITY } from '../theory.js';
import { el, fill, add, svg, toast } from '../ui.js';
import { nameAttrs } from '../chordui.js';
import { fnColor, fnClass } from '../colors.js';
import { playEvents } from './common.js';
import { loopButton } from '../loopui.js';
import { loopOn } from '../loop.js';
import { clickEvents } from '../click.js';
import * as T from '../teoria.js';
import { TOPICS, TOPIC_BY_ID, PROG_DOOR } from '../teoria-data.js';
import { analyzeFragment, REVIEW_V } from '../review.js';
import { gameFacts } from '../mygame.js';

// 2.6 (E1) "W twojej grze": the last two weeks of your playing, analysed once per few minutes for all eight ideas
let gameCache = null;
async function myGame() {
  if (gameCache && Date.now() - gameCache.at < 5 * 60 * 1000) return gameCache.g;
  let r;
  try { r = await bus.getJSON('/api/fragments?days=14&notes=1'); } catch { return { n: 0, facts: {} }; }
  const items = (r.fragments || []).map((f) => ({ id: f.id, start: f.start, an: f.analysis && f.analysis_v === REVIEW_V ? f.analysis : analyzeFragment(f.notes, f.pedal) }));
  gameCache = { at: Date.now(), g: gameFacts(items) };
  return gameCache.g;
}

export const id = 'teoria';
const ROLE_TONE = { 1: 'var(--role-1)', 3: 'var(--role-3)', 4: 'var(--role-3)', 2: 'var(--role-3)', 5: 'var(--role-5)', 7: 'var(--role-7)', 6: 'var(--role-7)', 9: 'var(--role-t)', 13: 'var(--role-t)', bas: 'var(--ink-3)' };
const mod12 = T.mod12;
const TEMPO_LABS = new Set(['ruch', 'uklad', 'rytm', 'akomp']);
const FORM_FREE = T.PROGS.filter((p) => !p.form).map((p) => p.id);
const AKOMP_PROGS = ['ii-v-i', 'ii-v-i-moll', 'turn', 'vamp14', 'vampMoll', 'blues', 'bluesJazz'];

export function mount(stage, ctx) {
  const st = store.mode(id);
  st.topic = TOPIC_BY_ID[st.topic] ? st.topic : 'numery';
  st.seen = st.seen || {};
  st.played = st.played || {};
  st.labs = st.labs || {};
  st.tempo = st.tempo || 84;
  if (!Number.isInteger(st.root)) st.root = getKey().tonicPc;
  if (ctx.preset && ctx.preset.topic && TOPIC_BY_ID[ctx.preset.topic]) st.topic = ctx.preset.topic;
  const L = (tid) => {
    const d = {
      numery: { view: 'interwal', semis: 4, scale: 'dur' },
      akord: { spec: { ...T.DEFAULT_SPEC }, inv: 0 },
      tonacja: { mode: 'major', sev: false, sel: null },
      ruch: { prog: 'ii-v-i' },
      uklad: { prog: 'ii-v-i', mode: 'tryton' },
      nad: { q: 'dom7', scale: 'miksolidyjska' },
      rytm: { rhythm: 'onoff', swing: 0, meter: '4/4' },
      akomp: { prog: 'ii-v-i', bass: 'twofeel', comp: 'guide', rhythm: 'onoff', swing: 0 },
    }[tid];
    // one object per lab, filled in place: buttons keep a reference to it
    const cur = st.labs[tid] || (st.labs[tid] = {});
    for (const [k, v] of Object.entries(d)) if (!(k in cur)) cur[k] = v && typeof v === 'object' ? { ...v } : v;
    return cur;
  };
  store.save();

  let alive = true;
  let held = new Set();
  let heldTimer = null;
  let task = null;             // {def, steps, i, done, note}
  let run = null;              // the sound now: {token, t0, cancels: []}
  let nowChord = -1;           // chord index the sound is on (Ruch, Układ, Akompaniament)
  let taps = [];               // Rytm: your note-ons in the running cycle, beats
  let tally = { akord: 0, barwa: 0, blues: 0, unikany: 0, obcy: 0 };
  let lastOver = null;

  const head = el('div', { class: 'th-head' });
  const body = el('div', { class: 'th-body' });
  add(stage, el('div', { class: 'teoria' }, head, body));

  const offKey = onKeyChange((k) => { if (k.tonicPc !== st.root && alive) { st.root = k.tonicPc; store.save(); stopAll(); render(); } });
  const topic = () => TOPIC_BY_ID[st.topic];
  const lab = () => L(st.topic);
  const rk = (mode = 'major') => T.rootKey(st.root, mode);
  const rName = (pc = st.root) => T.rootName(pc);
  const save = () => store.save();
  /** A note name in the key of the root (C♯ in A, D♭ in A♭). */
  const nn = (midi) => nameInKey(rk(), mod12(midi)).name;

  // --- the head: eight ideas and the root ---------------------------------------------------------------------
  function renderHead() {
    const tabs = el('div', { class: 'tabs th-tabs', role: 'tablist', 'aria-label': 'Myśli teorii' }, TOPICS.map((t) => el('button', {
      class: `tab ${st.topic === t.id ? 'on' : ''}`, role: 'tab', 'aria-selected': String(st.topic === t.id), 'data-topic': t.id,
      onclick: () => { if (st.topic === t.id) return; stopAll(); st.topic = t.id; task = null; save(); render(); },
    }, el('span', { class: 'th-n' }, String(t.n)), ` ${t.title}`, el('span', { class: `th-dot ${st.played[t.id] ? 'played' : st.seen[t.id] ? 'seen' : ''}`, title: st.played[t.id] ? 'zagrane' : st.seen[t.id] ? 'obejrzane' : 'nowe' }))));
    const sel = el('select', { class: 'th-root', 'aria-label': 'Od dźwięku', onchange: (e) => setRoot(Number(e.target.value)) },
      T.ROOTS.map((pc) => el('option', { value: String(pc), selected: pc === st.root }, rName(pc))));
    fill(head, tabs, el('div', { class: 'th-rootbar' },
      el('span', { class: 'muted' }, 'Od dźwięku'),
      el('button', { class: 'btn tiny', title: 'Pół tonu w dół', onclick: () => setRoot(st.root - 1) }, '−½'),
      sel,
      el('button', { class: 'btn tiny', title: 'Pół tonu w górę', onclick: () => setRoot(st.root + 1) }, '+½')));
  }
  function setRoot(pc) {
    st.root = mod12(pc); save();
    const k = keyByTonic(st.root, getKey().mode) || keyByTonic(st.root, 'major');
    if (k) setKey(k);
    stopAll(); task = null; render();
  }

  // --- render a topic -------------------------------------------------------------------------------------------
  const gameBox = el('div', { class: 'th-game' }, el('p', { class: 'muted' }, 'Sprawdzam twoją grę z ostatnich dwóch tygodni…'));
  async function renderGame(t) {
    const g = await myGame();
    if (!alive || topic().id !== t.id) return;
    const facts = g.facts[t.id] || [];
    const day = (s) => { const d = new Date(s * 1000); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`; };
    fill(gameBox, !g.n ? el('p', { class: 'muted' }, 'Zagraj coś swobodnie (Granie): tu pojawi się, co z tej myśli już robisz sam.')
      : facts.length ? el('ul', { class: 'th-game-list' }, facts.map((f) => el('li', {}, f.text, f.frag ? el('button', { class: 'linkish th-game-go', title: 'Przegląd tej frazy', onclick: () => ctx.go && ctx.go('muzyka', { preset: { fragment: f.frag } }) }, ` · fraza z ${day(f.start)}`) : null)))
        : el('p', { class: 'muted' }, 'W ostatnich dwóch tygodniach Trener nie widzi tego w twojej grze. Może to dobry kierunek?'));
  }
  function render() {
    if (!alive) return;
    const t = topic();
    if (T.mark(st, 'seen', t.id, store.today())) save();
    renderHead();
    let labNode;
    try { labNode = LABS[t.lab](); } catch (err) { console.error(err); labNode = el('div', { class: 'panel' }, el('p', {}, `Laboratorium się nie wyświetliło: ${err.message}`)); }
    fill(body,
      el('p', { class: 'th-idea' }, t.idea),
      el('div', { class: 'th-examples chips-row', 'aria-label': 'Przykłady' }, el('span', { class: 'doors-label' }, 'Przykłady:'),
        t.examples.map((x) => el('button', { class: `btn tiny ${isExample(x) ? 'on' : ''}`, onclick: () => { stopAll(); Object.assign(lab(), x.set); task = null; save(); render(); playLab(); } }, x.label))),
      el('section', { class: 'panel th-lab', 'data-lab': t.lab }, labNode),
      el('div', { class: 'th-cols' },
        el('section', { class: 'panel th-rules' }, el('h2', {}, 'Zasady'),
          el('ol', {}, t.rules.map((r) => el('li', {}, r))),
          t.more ? el('details', { class: 'th-more' }, el('summary', {}, 'Więcej'), t.more.map((m) => el('p', {}, m))) : null),
        el('section', { class: 'panel th-play' }, el('h2', {}, 'Zagraj'),
          el('div', { class: 'th-tasks' }, t.tasks.map((d) => el('button', { class: `btn small ${task && task.def.id === d.id ? 'primary' : ''}`, 'data-task': d.id, onclick: () => startTask(d) }, d.label))),
          el('p', { class: 'th-status', 'aria-live': 'polite' }, taskStatus()),
          el('h2', { class: 'th-doors-h' }, 'W twojej grze'),
          gameBox,
          el('h2', { class: 'th-doors-h' }, 'Dalej w Trenerze'),
          el('div', { class: 'chips-row' }, t.doors.map((d) => doorButton(d))))));
    renderGame(t);
    renderDock();
    markKeys();
  }
  function isExample(x) {
    const l = lab();
    const norm = (v) => JSON.stringify({ ...T.DEFAULT_SPEC, ...v });
    return Object.entries(x.set).every(([k, v]) => (v && typeof v === 'object' ? norm(v) === norm(l[k]) : l[k] === v));
  }
  function once(events, seconds) { stopAll(); playPass({ events, seconds }); }
  function doorButton(d) {
    if (d.prog) {
      const pid = PROG_DOOR[lab().prog];
      if (!pid) return el('span', { class: 'muted' }, 'Tej progresji nie ma jeszcze w Progresjach.');
      return el('button', { class: 'btn small', onclick: () => ctx.go('progresje', { preset: { prog: pid, key: keyOf(T.PROG_BY_ID[lab().prog].mode) } }) }, d.label);
    }
    return el('button', { class: 'btn small', onclick: () => ctx.go(d.view, { preset: d.preset ? { ...d.preset, key: keyOf('major') } : null }) }, d.label);
  }
  function keyOf(mode) { const k = rk(mode); return { li: k.li, acc: k.acc, mode: k.mode }; }

  // --- the play bar ----------------------------------------------------------------------------------------------
  function renderDock() {
    const t = topic();
    const playing = !!run;
    const kids = [
      el('button', { class: `btn primary ${playing ? 'stop' : ''}`, onclick: () => (run ? stopAll() : playLab()) }, playing ? '■ Stop' : '▶ Posłuchaj'),
      loopButton(),
    ];
    if (TEMPO_LABS.has(t.lab)) {
      const f = el('label', { class: 'field inline tempo-field' }, el('span', {}, 'Tempo'),
        el('input', { type: 'range', min: '50', max: '160', step: '2', value: String(st.tempo), oninput: (e) => { st.tempo = Number(e.target.value); f.querySelector('b').textContent = String(st.tempo); save(); } }),
        el('b', {}, String(st.tempo)));
      kids.push(f);
    }
    ctx.dock(el('div', { class: 'play-row' }, kids));
  }

  // --- sound ----------------------------------------------------------------------------------------------------
  function stopAll() {
    if (run) { run.cancels.forEach((c) => c()); run = null; bus.stop(); }
    nowChord = -1;
    if (alive) { renderDock(); highlightNow(); }
  }
  /** Play a pass: {events, seconds, chords?: [{start(s), i}]}; with Pętla it plays again and again. */
  async function playPass(pass, at = null) {
    if (!alive) return;
    const token = run ? run.token : Symbol('run');
    if (!run) { run = { token, cancels: [] }; renderDock(); }
    let t0;
    try { t0 = await playEvents(pass.events, at ? { at } : { lead: 0.3 }); } catch { toast('Nie słyszę serwera Trenera.', 'warn'); run = null; renderDock(); return; }
    if (!run || run.token !== token) return;
    run.t0 = t0; run.seconds = pass.seconds;
    taps = [];
    for (const c of pass.chords || []) run.cancels.push(bus.at(t0 + c.at, () => { nowChord = c.i; highlightNow(); }));
    run.cancels.push(bus.at(t0 + pass.seconds - 0.25, () => {
      if (!run || run.token !== token) return;
      if (loopOn()) playPass(pass.again ? pass.again() : pass, t0 + pass.seconds);
      else run.cancels.push(bus.at(t0 + pass.seconds, () => { if (run && run.token === token) { run = null; nowChord = -1; renderDock(); highlightNow(); } }));
    }));
  }
  function playLab() { const p = LAB_SOUND[topic().lab](); if (p) { stopAll(); playPass(p); } }

  // --- keyboard marks ----------------------------------------------------------------------------------------------
  function marksOf(notes, roles, names) {
    return notes.map((n, i) => ({ note: n, text: names ? names[i] : nn(n), sub: roles ? roles[i] : '', tone: ROLE_TONE[roles && roles[i]] || 'var(--mode)' }));
  }
  function markKeys(list = null) { ctx.keyboard.mark(list || (LAB_MARKS[topic().lab] || (() => []))()); }

  // --- 1. Numery --------------------------------------------------------------------------------------------------
  function labNumery() {
    const l = lab();
    const view = el('div', { class: 'seg-ctl', role: 'radiogroup' }, [['interwal', 'Interwał'], ['gama', 'Gama jako wzór']].map(([v, n]) => el('button', { class: l.view === v ? 'on' : '', onclick: () => { l.view = v; save(); render(); } }, n)));
    if (l.view === 'gama') {
      const sc = T.SCALE_BY_ID[l.scale] || T.SCALE_BY_ID.dur;
      const notes = T.scaleNotes(st.root, sc.id);
      const steps = T.scaleSteps(sc.id);
      return el('div', {}, el('div', { class: 'th-row' }, view,
        el('div', { class: 'seg-ctl small' }, [['dur', 'durowa'], ['moll', 'molowa']].map(([v, n]) => el('button', { class: sc.id === v ? 'on' : '', onclick: () => { l.scale = v; save(); render(); playLab(); } }, n)))),
        el('div', { class: 'th-ladder', 'aria-label': 'Kroki gamy' }, notes.map((n, i) => [
          el('button', { class: `th-deg ${n.a ? 'alt' : ''}`, title: `Zagraj ${n.name}`, onclick: () => once(T.seqEvents([n.midi]), 0.6) }, el('b', {}, n.name), el('span', {}, n.deg)),
          i < steps.length ? el('span', { class: `th-step s${steps[i]}`, title: steps[i] === 1 ? 'półton' : steps[i] === 2 ? 'cały ton' : 'półtora tonu' }, T.STEP_WORD[steps[i]]) : null,
        ]).flat()),
        el('p', { class: 'th-say' }, sc.id === 'dur' ? 'C = cały ton (2 półtony), P = półton. Zapamiętaj wzór: C C P C C C P.' : 'Molowa: ♭3, ♭6 i ♭7. Te same dźwięki co tonacja durowa półtora tonu wyżej.'));
    }
    const info = T.intervalInfo(l.semis);
    const pair = T.intervalNotes(st.root, l.semis);
    const W = 560, cw = W / 13;
    const ruler = svg('svg', { class: 'th-ruler', viewBox: `0 0 ${W} 70`, role: 'img', 'aria-label': `${info.semis} półtonów` },
      [...Array(13).keys()].map((i) => svg('g', {},
        svg('rect', { x: i * cw + 2, y: 18, width: cw - 4, height: 28, rx: 6, class: i === 0 ? 'th-cell root' : i <= l.semis ? 'th-cell on' : 'th-cell' }),
        svg('text', { x: i * cw + cw / 2, y: 37, 'text-anchor': 'middle', class: 'th-cell-t' }, String(i)),
        svg('text', { x: i * cw + cw / 2, y: 62, 'text-anchor': 'middle', class: 'th-cell-s' }, T.INTERVALS[i][2]))),
      svg('text', { x: 4, y: 12, class: 'th-cell-s' }, 'półtony od prymy'));
    return el('div', {}, el('div', { class: 'th-row' }, view),
      el('div', { class: 'seg-ctl small th-semis', role: 'radiogroup', 'aria-label': 'Ile półtonów' }, [...Array(13).keys()].map((i) => el('button', { class: l.semis === i ? 'on' : '', title: T.INTERVALS[i][1], onclick: () => { l.semis = i; save(); render(); playLab(); } }, String(i)))),
      ruler,
      el('p', { class: 'th-big' }, `${pair[0].name} → ${pair[1].name}: `, el('b', {}, info.name), info.toneWord ? ` (${info.semis} ${plural(info.semis, 'półton', 'półtony', 'półtonów')} = ${info.toneWord})` : ''));
  }
  function soundNumery() {
    const l = lab();
    if (l.view === 'gama') {
      const n = T.scaleNotes(st.root, l.scale).map((x) => x.midi);
      const seq = [...n, ...n.slice(0, -1).reverse()];
      return { events: T.seqEvents(seq, { step: 0.34 }), seconds: seq.length * 0.34 + 0.4 };
    }
    const p = T.intervalNotes(st.root, l.semis).map((x) => x.midi);
    return { events: [...T.seqEvents(p, { step: 0.55 }), ...T.chordEvents(p, { at: 1.2, len: 1.2 })], seconds: 2.6 };
  }
  function marksNumery() {
    const l = lab();
    if (l.view === 'gama') return T.scaleNotes(st.root, l.scale).map((n) => ({ note: n.midi, text: n.name, sub: n.deg, tone: n.deg === '1' || n.deg === '8' ? 'var(--role-1)' : n.a ? 'var(--warn)' : 'var(--mode)' }));
    return T.intervalNotes(st.root, l.semis).map((n, i) => ({ note: n.midi, text: n.name, sub: i ? T.INTERVALS[l.semis][2] : '1', tone: i ? 'var(--role-3)' : 'var(--role-1)' }));
  }

  // --- 2. Akord -----------------------------------------------------------------------------------------------------
  function curChord() { const l = lab(); return T.buildChord(st.root, l.spec); }
  function chordVoice(c = curChord()) {
    const l = lab();
    const inv = Math.min(l.inv, c.parts.length - 1);
    const notes = T.voiceInversion(st.root, c.iv, inv, 55);
    const order = c.parts.slice(inv).concat(c.parts.slice(0, inv));
    return { notes, order, inv };
  }
  function labAkord() {
    const l = lab();
    const c = curChord();
    const v = chordVoice(c);
    const rows = T.SLOTS.map(([slot, name, vals]) => el('div', { class: 'th-slot' }, el('span', { class: 'th-slot-n' }, name),
      el('div', { class: 'seg-ctl small', role: 'radiogroup', 'aria-label': name }, vals.map(([val, lb]) => el('button', { class: (l.spec[slot] || '-') === val ? 'on' : '', 'data-slot': slot, 'data-val': val, onclick: () => { l.spec = { ...l.spec, [slot]: val }; l.inv = Math.min(l.inv, T.buildChord(st.root, l.spec).parts.length - 1); save(); render(); playLab(); } }, lb)))));
    const H = 44, gap = 22;
    const n = v.order.length;
    const stackSvg = svg('svg', { class: 'th-stack', viewBox: `0 0 300 ${n * H + (n - 1) * gap + 8}`, role: 'img', 'aria-label': `Akord ${c.name}` },
      v.order.map((p, i) => {
        const y = (n - 1 - i) * (H + gap) + 4;
        const g = [svg('rect', { x: 70, y, width: 160, height: H, rx: 12, style: `fill: ${ROLE_TONE[p.role] || 'var(--mode)'}` }),
          svg('text', { x: 150, y: y + 28, 'text-anchor': 'middle', class: 'th-stack-t' }, `${p.name}   ${p.label}`)];
        if (i > 0) g.push(svg('text', { x: 245, y: y + H + gap / 2 + 6, class: 'th-stack-gap' }, `+${v.notes[i] - v.notes[i - 1]}`));
        return svg('g', {}, g);
      }));
    const chain = el('div', { class: 'th-chain', 'aria-label': 'Pięć septym' }, T.SEVENTH_CHAIN.map((x, i) => [
      i ? el('span', { class: 'th-arrow' }, x.step) : null,
      el('button', { class: `btn tiny ${c.quality === x.q ? 'on' : ''}`, ...nameAttrs(T.buildChord(st.root, x.spec).name, { own: true }), onclick: () => { l.spec = { ...x.spec, top: '-' }; l.inv = 0; save(); render(); playLab(); } }, T.buildChord(st.root, x.spec).name),
    ]).flat());
    const invs = el('div', { class: 'seg-ctl small', role: 'radiogroup', 'aria-label': 'Przewrót' }, T.INV_NAMES.slice(0, c.parts.length).map((nm, i) => el('button', { class: v.inv === i ? 'on' : '', onclick: () => { l.inv = i; save(); render(); playLab(); } }, nm)));
    const bottom = v.order[0];
    const nameLine = v.inv ? `${c.name} · ${T.bottomWord(v.inv)} · zapis ${T.slashName(c.name, bottom.name)}` : c.name;
    return el('div', { class: 'th-akord' },
      el('div', { class: 'th-akord-l' }, rows, el('div', { class: 'th-slot' }, el('span', { class: 'th-slot-n' }, 'Na dole'), invs),
        el('p', { class: 'th-say' }, 'Pięć septym, po jednym obniżonym dźwięku:'), chain),
      el('div', { class: 'th-akord-r' }, el('p', { class: 'th-name' }, nameLine), el('p', { class: 'muted' }, c.parts.map((p) => p.label).join(' – ')), stackSvg));
  }
  function soundAkord() {
    const v = chordVoice();
    return { events: [...T.seqEvents(v.notes, { step: 0.28 }), ...T.chordEvents(v.notes, { at: v.notes.length * 0.28 + 0.2, len: 1.6 })], seconds: v.notes.length * 0.28 + 2 };
  }
  function marksAkord() { const v = chordVoice(); return v.notes.map((n, i) => ({ note: n, text: v.order[i].name, sub: v.order[i].label, tone: ROLE_TONE[v.order[i].role] })); }

  // --- 3. Tonacja -----------------------------------------------------------------------------------------------------
  const famRoot = () => st.root;
  function labTonacja() {
    const l = lab();
    const fam = T.familyOf(famRoot(), l.mode, l.sev);
    const k = rk(l.mode);
    const wh = T.wheel();
    const cur = l.mode === 'minor' ? wh.find((w) => w.minorPc === st.root) : wh.find((w) => w.pc === st.root);
    const R1 = 120, R2 = 84, R0 = 52, C = 130;
    const ang = (i) => ((i * 30) - 90) * Math.PI / 180;
    const wheelSvg = svg('svg', { class: 'th-wheel', viewBox: '0 0 260 260', role: 'img', 'aria-label': 'Koło kwintowe' },
      wh.map((w) => {
        const a0 = ang(w.i - 0.5), a1 = ang(w.i + 0.5);
        const p = (r, a) => `${C + r * Math.cos(a)},${C + r * Math.sin(a)}`;
        const on = cur && cur.i === w.i;
        const seg = svg('g', { class: `th-wseg ${on ? 'on' : ''}`, 'data-key': w.major, role: 'button', 'aria-label': `${w.major} / ${w.minor}` },
          svg('path', { d: `M${p(R0, a0)} L${p(R1, a0)} A${R1},${R1} 0 0 1 ${p(R1, a1)} L${p(R0, a1)} A${R0},${R0} 0 0 0 ${p(R0, a0)} Z` }),
          svg('text', { x: C + 96 * Math.cos(ang(w.i)), y: C + 96 * Math.sin(ang(w.i)) + 5, 'text-anchor': 'middle', class: 'th-w-maj' }, w.major),
          svg('text', { x: C + 67 * Math.cos(ang(w.i)), y: C + 67 * Math.sin(ang(w.i)) + 4, 'text-anchor': 'middle', class: 'th-w-min' }, w.minor),
          svg('text', { x: C + 113 * Math.cos(ang(w.i)), y: C + 113 * Math.sin(ang(w.i)) + 4, 'text-anchor': 'middle', class: 'th-w-sig' }, w.count ? `${w.count}${w.sign}` : ''));
        seg.addEventListener('click', () => setRoot(l.mode === 'minor' ? w.minorPc : w.pc));
        return seg;
      }),
      svg('text', { x: C, y: C + 5, 'text-anchor': 'middle', class: 'th-w-c' }, l.mode === 'minor' ? 'moll' : 'dur'));
    const sig = cur ? (cur.count ? `${cur.count}${cur.sign}: ${cur.notes.join(', ')}` : 'bez znaków') : '';
    return el('div', { class: 'th-tonacja' },
      el('div', { class: 'th-ton-l' },
        el('div', { class: 'th-row' },
          el('div', { class: 'seg-ctl small' }, [['major', 'dur'], ['minor', 'moll']].map(([v, n]) => el('button', { class: l.mode === v ? 'on' : '', onclick: () => { l.mode = v; l.sel = null; save(); render(); } }, n))),
          el('div', { class: 'seg-ctl small' }, [[false, 'trójdźwięki'], [true, 'septymy']].map(([v, n]) => el('button', { class: l.sev === v ? 'on' : '', onclick: () => { l.sev = v; save(); render(); } }, n)))),
        el('p', { class: 'th-big' }, el('b', {}, l.mode === 'minor' ? `${spellName(k).toLowerCase()}-moll` : `${spellName(k)}-dur`), ` · ${sig}`, l.mode === 'major' ? ` · równoległa: ${T.rootName(T.relativeMinorPc(st.root)).toLowerCase()}-moll` : ` · równoległa: ${T.rootName(st.root + 3)}-dur`),
        el('div', { class: 'pr-strip big th-fam' }, fam.map((f, i) => el('button', {
          class: `pr-chip ${fnClass(f.fn)} ${l.sel === i ? 'sel' : ''}`, style: { '--fn': fnColor(f.fn) }, 'data-deg': String(i + 1), ...nameAttrs(f.name, { num: f.number, fn: f.fn, plays: famNotes(f.chord) }),
          onclick: () => { l.sel = i; save(); render(); once(T.chordEvents(famNotes(f.chord), { len: 1.4, vel: 68 }), 1.6); },
        }, el('b', {}, f.number), el('span', {}, f.name), el('span', { class: 'pr-len' }, f.roman)))),
        el('div', { class: 'fn-legend' }, [['T', 'dom'], ['S', 'wyjście'], ['D', 'napięcie']].map(([f, w]) => el('span', { class: fnClass(f) }, el('i'), w)))),
      el('div', { class: 'th-ton-r' }, wheelSvg, el('p', { class: 'muted th-say' }, 'Krzyżyki w prawo (kwinty w górę), bemole w lewo. Klik zmienia tonację.')));
  }
  function spellName(k) { return letterName(k.li, k.acc); }
  function famNotes(c) { return T.voiceInversion(c.root.pc, (QUALITY[c.quality] || QUALITY.maj).iv, 0, 55); }
  function soundTonacja() {
    const l = lab();
    const fam = T.familyOf(famRoot(), l.mode, l.sev);
    const ev = [];
    fam.forEach((f, i) => ev.push(...T.chordEvents(famNotes(f.chord), { at: i * 0.7, len: 0.65, vel: 64 })));
    return { events: ev, seconds: fam.length * 0.7 + 0.4 };
  }
  function marksTonacja() {
    const l = lab();
    const fam = T.familyOf(famRoot(), l.mode, l.sev);
    if (l.sel != null && fam[l.sel]) { const c = fam[l.sel].chord; const n = famNotes(c); return n.map((x, i) => ({ note: x, text: c.tones[i].name, sub: c.roles[i], tone: ROLE_TONE[c.roles[i]], fn: i === 0 ? fnColor(fam[l.sel].fn) : undefined })); }
    return T.scaleNotes(st.root, l.mode === 'minor' ? 'moll' : 'dur').map((n) => ({ note: n.midi, text: n.name, sub: n.deg, tone: n.deg === '1' || n.deg === '8' ? 'var(--role-1)' : 'var(--mode)', dim: true }));
  }

  // --- 4. Ruch and 5. Układ: a progression ---------------------------------------------------------------------------------
  function chordsNow() { return T.progChords(st.root, lab().prog); }
  function progSelect(ids) {
    const l = lab();
    return el('select', { class: 'th-prog', 'aria-label': 'Ciąg akordów', onchange: (e) => { stopAll(); l.prog = e.target.value; task = null; save(); render(); playLab(); } },
      T.PROG_GROUPS.map((g) => {
        const list = T.PROGS.filter((p) => p.group === g && ids.includes(p.id));
        return list.length ? el('optgroup', { label: g }, list.map((p) => el('option', { value: p.id, selected: l.prog === p.id }, p.name))) : null;
      }));
  }
  function strip(chords, { motions = true } = {}) {
    const kids = [];
    chords.forEach((x, i) => {
      if (i && motions) {
        const gm = T.guideMoves(chords[i - 1], x).filter((m) => m.step !== 0);
        kids.push(el('span', { class: 'th-move', title: T.rootMotion(chords[i - 1], x) }, el('i', {}, '→'), el('small', {}, gm.map((m) => `${m.a}→${m.b}`).join(' '))));
      }
      kids.push(el('button', { class: `pr-chip ${fnClass(x.fn)} ${nowChord === i ? 'now' : ''}`, style: { '--fn': fnColor(x.fn), '--w': String(Math.min(2, x.beats / 4)) }, 'data-ci': String(i), ...nameAttrs(x.name, { num: x.number, fn: x.fn, plays: (topic().lab === 'uklad' ? voiced() : T.voiceProg(chordsNow(), 'blisko'))[i].notes }),
        onclick: () => once(T.chordEvents((topic().lab === 'uklad' ? voiced() : T.voiceProg(chordsNow(), 'blisko'))[i].notes, { len: 1.3 }), 1.4) },
      el('b', {}, x.number), el('span', {}, x.name), el('span', { class: 'pr-len' }, x.beats >= 4 ? `${x.beats / 4} ${plural(x.beats / 4, 'takt', 'takty', 'taktów')}` : `${x.beats} ud.`)));
    });
    return el('div', { class: 'pr-strip th-strip' }, kids);
  }
  function formGrid(chords) {
    const bars = T.progBeats(chords) / 4;
    const cells = [];
    for (let b = 0; b < bars; b++) {
      const inBar = chords.map((c, i) => ({ c, i })).filter(({ c }) => c.start < (b + 1) * 4 && c.start + c.beats > b * 4);
      cells.push(el('div', { class: 'th-bar', 'data-bar': String(b + 1) }, el('span', { class: 'th-bar-n' }, String(b + 1)),
        inBar.map(({ c, i }) => el('span', { class: `th-bar-c ${fnClass(c.fn)} ${nowChord === i ? 'now' : ''}`, style: { '--fn': fnColor(c.fn) }, 'data-ci': String(i), ...nameAttrs(c.name, { num: c.number, fn: c.fn }) }, el('b', {}, c.number), ` ${c.name}`))));
    }
    return el('div', { class: 'th-form' }, cells);
  }
  /** The piano roll of a voiced progression: dots for notes, lines for voices, moving notes lit. */
  function roll(chords, vs, { guide = false } = {}) {
    const all = vs.flatMap((v) => v.notes);
    let lo = Math.min(...all) - 2, hi = Math.max(...all) + 2;
    if (hi - lo < 16) { const mid = (hi + lo) / 2; lo = Math.floor(mid - 8); hi = Math.ceil(mid + 8); }   // a few notes do not fill the whole height
    const W = 640, Hh = 190, colW = W / chords.length;
    const y = (m) => 10 + (hi - m) * ((Hh - 20) / Math.max(1, hi - lo));
    const g = [];
    vs.forEach((v, i) => {
      const x = colW * i + colW / 2;
      g.push(svg('rect', { x: colW * i + 3, y: 2, width: colW - 6, height: Hh - 4, rx: 10, class: `th-col ${nowChord === i ? 'now' : ''}` }));
      if (i) {
        const p = vs[i - 1].notes, q = v.notes;
        if (p.length === q.length) q.forEach((n, j) => g.push(svg('line', { x1: x - colW, y1: y(p[j]), x2: x, y2: y(n), class: n === p[j] ? 'th-voice still' : Math.abs(n - p[j]) <= 2 ? 'th-voice step' : 'th-voice jump' })));
      }
      v.notes.forEach((n, j) => {
        const role = v.roles[j];
        const guideTone = role === '3' || role === '7';
        g.push(svg('circle', { cx: x, cy: y(n), r: guide && !guideTone ? 6 : 9, style: `fill: ${ROLE_TONE[role] || 'var(--ink-3)'}`, class: guide && !guideTone ? 'th-dim' : '' }));
        g.push(svg('text', { x: x + 12, y: y(n) - 9, class: 'th-roll-t' }, `${noteNameIn(chords[i].chord, n)} ${role}`));
      });
      g.push(svg('text', { x, y: Hh + 16, 'text-anchor': 'middle', class: 'th-roll-c' }, chords[i].name));
      if (v.moved != null) g.push(svg('text', { x: x - colW / 2, y: Hh + 32, 'text-anchor': 'middle', class: 'th-roll-m' }, `rusza się ${v.moved}`));
    });
    return svg('svg', { class: 'th-roll', viewBox: `0 0 ${W} ${Hh + 38}`, role: 'img', 'aria-label': 'Głosy akordów' }, g);
  }
  function noteNameIn(c, midi) {
    const t = c.tones.find((x) => x.pc === mod12(midi));
    return t ? t.name : spellPc(c.root.li + 1, mod12(midi)).name;
  }
  function voiced() { const t = topic(); const l = lab(); return T.voiceProg(chordsNow(), t.lab === 'uklad' ? l.mode : t.lab === 'ruch' ? 'tryton' : 'blisko'); }
  function labRuch() {
    const l = lab();
    if (!T.PROG_BY_ID[l.prog]) l.prog = 'ii-v-i';
    const p = T.PROG_BY_ID[l.prog];
    const ch = chordsNow();
    const picture = p.form ? formGrid(ch) : el('div', {}, strip(ch), el('p', { class: 'th-say' }, 'Kropki pokazują tercję (3) i septymę (7) każdego akordu. Linia płaska = dźwięk stoi, krótka skośna = idzie półtonem albo tonem.'), roll(ch, voiced(), { guide: true }));
    return el('div', {}, el('div', { class: 'th-row' }, progSelect(T.PROGS.map((x) => x.id)), el('span', { class: 'th-big' }, el('b', {}, `${rName()}${p.mode === 'minor' ? 'm' : ''}: `), p.say)), picture);
  }
  function labUklad() {
    const l = lab();
    if (!FORM_FREE.includes(l.prog)) l.prog = 'ii-v-i';
    const ch = chordsNow();
    const vs = voiced();
    const desc = T.VOICINGS.find((v) => v[0] === l.mode);
    return el('div', {},
      el('div', { class: 'th-row' }, progSelect(FORM_FREE),
        el('div', { class: 'seg-ctl small', role: 'radiogroup', 'aria-label': 'Układ' }, T.VOICINGS.map(([v, n]) => el('button', { class: l.mode === v ? 'on' : '', 'data-mode': v, onclick: () => { l.mode = v; task = null; save(); render(); playLab(); } }, n)))),
      el('p', { class: 'th-big' }, desc[2], ' ', el('span', { class: 'muted' }, `Razem ruszają się ${vs.reduce((s, v) => s + (v.moved || 0), 0)} dźwięki na ${ch.length - 1} ${plural(ch.length - 1, 'zmianę', 'zmiany', 'zmian')}.`)),
      strip(ch, { motions: false }), roll(ch, vs));
  }
  function progPass(opts) {
    const ch = chordsNow();
    const p = T.progEvents(ch, { tempo: st.tempo, ...opts });
    return { events: p.events, seconds: p.seconds, chords: ch.map((c, i) => ({ i, at: c.start * p.beat })) };
  }
  function soundRuch() { return progPass({ mode: 'blisko', bass: 'pryma' }); }
  function soundUklad() { const m = lab().mode; return progPass({ mode: m, bass: ['shell', 'dwie', 'pelne'].includes(m) ? 'brak' : 'pryma' }); }
  function marksProg() {
    const ch = chordsNow();
    const vs = voiced();
    const i = nowChord >= 0 ? nowChord : 0;
    if (!vs[i]) return [];
    return vs[i].notes.map((n, j) => ({ note: n, text: noteNameIn(ch[i].chord, n), sub: vs[i].roles[j], tone: ROLE_TONE[vs[i].roles[j]] || 'var(--mode)' }));
  }

  // --- 6. Nad akordem ------------------------------------------------------------------------------------------------------
  function labNad() {
    const l = lab();
    const sc = T.SCALE_BY_ID[l.scale] || T.SCALE_BY_ID.dur;
    const over = T.scaleOver(st.root, sc.id, l.q).slice(0, sc.degs.length);
    const fit = T.scalesFor(l.q);
    const chordName = rName() + QUALITY[l.q].sym;
    return el('div', {},
      el('div', { class: 'th-row' },
        el('div', { class: 'seg-ctl small', role: 'radiogroup', 'aria-label': 'Akord' }, T.OVER.map(([q]) => el('button', { class: l.q === q ? 'on' : '', onclick: () => { l.q = q; if (!T.scalesFor(q).includes(l.scale)) l.scale = T.scalesFor(q)[0]; tally = { akord: 0, barwa: 0, blues: 0, unikany: 0, obcy: 0 }; save(); render(); playLab(); } }, rName() + QUALITY[q].sym)))),
      el('div', { class: 'th-scales chips-row' }, T.T_SCALES.map((s) => el('button', { class: `btn tiny ${l.scale === s.id ? 'on' : ''} ${fit.includes(s.id) ? 'fits' : ''}`, 'data-scale': s.id, title: s.how, onclick: () => { l.scale = s.id; save(); render(); playLab(); } }, s.name))),
      el('p', { class: 'th-big' }, el('b', {}, `${sc.name} od ${rName()} nad `, el('span', nameAttrs(chordName), chordName), ': '), sc.how, fit.includes(sc.id) ? '' : el('span', { class: 'muted' }, ' (nad tym akordem pasuje słabiej)')),
      el('div', { class: 'th-over' }, over.map((n) => el('span', { class: `th-ov k-${n.kind}`, style: { '--k': T.TENSION[n.kind].css }, title: T.TENSION[n.kind].say }, el('b', {}, n.name), el('span', {}, n.deg)))),
      el('div', { class: 'th-legend' }, Object.entries(T.TENSION).map(([k, v]) => el('span', { class: 'th-lg', style: { '--k': v.css } }, el('i'), el('b', {}, v.name), `: ${v.say}`, tally[k] ? el('em', {}, ` · ${tally[k]}`) : null))),
      el('p', { class: 'th-say', 'data-last': '1' }, lastOver ? `Ostatni dźwięk: ${lastOver.name} = ${T.TENSION[lastOver.kind].name}.` : 'Graj prawą ręką nad akordem, który gra Trener (Posłuchaj + Pętla). Każdy dźwięk zaświeci swoim kolorem.'));
  }
  function nadChordNotes() { return T.voiceInversion(st.root, QUALITY[lab().q].iv, 0, 48); }
  function soundNad() {
    const l = lab();
    const ch = nadChordNotes();
    const sc = T.scaleNotes(st.root, l.scale, { base: 60 }).map((n) => n.midi);
    const seq = [...sc, ...sc.slice(0, -1).reverse()];
    const step = 0.3;
    const dur = Math.max(4, seq.length * step + 0.6);
    return { events: [...T.chordEvents(ch, { len: dur - 0.1, vel: 56 }), ...T.seqEvents(seq, { step, at: 0.5, vel: 70 })], seconds: dur, again: () => ({ events: T.chordEvents(ch, { len: 3.9, vel: 56 }), seconds: 4 }) };
  }
  function marksNad() {
    const l = lab();
    const over = T.scaleOver(st.root, l.scale, l.q);
    const ch = nadChordNotes();
    const c = T.buildChord(st.root, T.specOf(l.q) || T.DEFAULT_SPEC);
    return [...ch.map((n, i) => ({ note: n, text: c.parts[i] ? c.parts[i].name : '', sub: c.parts[i] ? c.parts[i].label : '', tone: 'var(--ink-3)' })),
      ...over.map((n) => ({ note: n.midi, text: n.name, sub: n.deg, tone: T.TENSION[n.kind].css }))];
  }

  // --- 7. Rytm ------------------------------------------------------------------------------------------------------------
  function labRytm() {
    const l = lab();
    const m = T.METER_BY_ID[l.meter] || T.METER_BY_ID['4/4'];
    const four = m.id === '4/4';
    const r = T.RHYTHM_BY_ID[l.rhythm] || T.RHYTHMS[0];
    const bars = four ? 2 : 2;
    const beats = m.beats * bars;
    const W = 640, H = 120, bw = (W - 20) / beats;
    const X = (b) => 10 + b * bw;
    const g = [];
    for (let b = 0; b <= beats; b++) g.push(svg('line', { x1: X(b), y1: 18, x2: X(b), y2: 96, class: b % m.beats === 0 ? 'th-bl bar' : 'th-bl' }));
    for (let b = 0; b < beats; b++) {
      for (let s = 1; s < m.sub; s++) g.push(svg('line', { x1: X(b + s / m.sub), y1: 70, x2: X(b + s / m.sub), y2: 96, class: 'th-bl sub' }));
      g.push(svg('text', { x: X(b) + 4, y: 112, class: 'th-cell-s' }, String((b % m.beats) + 1)));
      g.push(svg('circle', { cx: X(b), cy: 90, r: 4, class: 'th-foot' }));
    }
    if (four) {
      for (const h of r.hits) g.push(svg('rect', { x: X(T.hitTime(h, l.swing)) - 9, y: 30, width: 18, height: 30, rx: 6, class: `th-hit ${Math.abs(h % 1 - 0.5) < 1e-6 ? 'off' : ''}` }));
      if (l.swing > 0) for (let b = 0; b < beats; b++) g.push(svg('line', { x1: X(b + 0.5), y1: 64, x2: X(b + 0.5), y2: 70, class: 'th-straight' }));
    } else {
      for (const c of T.meterClicks(m.id)) for (let k = 0; k < bars; k++) g.push(svg('circle', { cx: X(c.at + k * m.beats), cy: 46, r: c.accent === 2 ? 13 : c.accent ? 9 : 5, class: c.accent ? 'th-hit' : 'th-hit off' }));
    }
    for (const tp of taps) g.push(svg('circle', { cx: X(tp % beats), cy: 20, r: 5, class: 'th-tap' }));
    const pic = svg('svg', { class: 'th-time', viewBox: `0 0 ${W} ${H + 4}`, role: 'img', 'aria-label': 'Siatka taktu' }, g);
    const sw = el('label', { class: 'field inline' }, el('span', {}, 'Prosto'),
      el('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(l.swing * 100)), 'aria-label': 'Swing', oninput: (e) => { l.swing = Number(e.target.value) / 100; save(); fill(body.querySelector('.th-lab'), labRytm()); } }),
      el('span', {}, 'Swing'));
    return el('div', {},
      el('div', { class: 'th-row' },
        el('div', { class: 'seg-ctl small', role: 'radiogroup', 'aria-label': 'Metrum' }, T.METERS.map((x) => el('button', { class: l.meter === x.id ? 'on' : '', onclick: () => { stopAll(); l.meter = x.id; save(); render(); } }, x.id))),
        four ? el('div', { class: 'seg-ctl small', role: 'radiogroup', 'aria-label': 'Rytm' }, T.RHYTHMS.map((x) => el('button', { class: l.rhythm === x.id ? 'on' : '', onclick: () => { l.rhythm = x.id; save(); render(); playLab(); } }, x.name))) : null,
        four ? sw : null),
      el('p', { class: 'th-big' }, four ? r.say : m.say, four && l.swing > 0 ? el('span', { class: 'muted' }, ` Ósemki po uderzeniu: ${Math.round(T.swingFrac(l.swing) * 100)}% uderzenia (prosto 50%, pełny swing 67%).`) : null),
      pic,
      el('p', { class: 'muted th-say' }, 'Kropki na dole: stopa. Prostokąty: akord. Ciemniejsze: poza uderzeniem. Twoje uderzenia pojawią się u góry.', tapLine()));
  }
  function tapLine() {
    const l = lab();
    if (!taps.length || l.meter !== '4/4') return '';
    const r = T.RHYTHM_BY_ID[l.rhythm];
    const targets = r.hits.map((h) => T.hitTime(h, l.swing));
    const diffs = taps.map((tp) => { const x = tp % 8; return targets.reduce((b, t) => (Math.abs(x - t) < Math.abs(b) ? x - t : b), 99); });
    const ms = Math.round((diffs.reduce((s, d) => s + d, 0) / diffs.length) * (60000 / st.tempo));
    return ` Twoje uderzenia: średnio ${Math.abs(ms) <= 30 ? 'na czas' : `${Math.abs(ms)} ms ${ms < 0 ? 'za wcześnie' : 'za późno'}`}.`;
  }
  function soundRytm() {
    const l = lab();
    const sp = 60 / st.tempo;
    const m = T.METER_BY_ID[l.meter];
    const ev = [];
    const chord = T.voiceInversion(st.root, QUALITY.maj6.iv, 0, 60);
    const bass = T.rootMidi(st.root, 36);
    if (m.id === '4/4') {
      for (let b = 0; b < 8; b++) ev.push(...clickEvents(b * sp, b % 4 === 0 ? 46 : 30, b % 4 === 0));
      for (const b of [0, 2, 4, 6]) ev.push({ t: b * sp, m: [0x90, b % 4 ? bass + 7 : bass, 72] }, { t: b * sp + sp * 1.9, m: [0x80, b % 4 ? bass + 7 : bass, 0] });
      for (const h of T.RHYTHM_BY_ID[l.rhythm].hits) ev.push(...T.chordEvents(chord, { at: T.hitTime(h, l.swing) * sp, len: sp * 0.45, vel: 70 }));
      return { events: ev, seconds: 8 * sp };
    }
    const unit = sp * (m.sub === 3 ? 0.5 : 1);   // 6/8 and 12/8: an eighth is half a beat at this tempo
    const clicks = T.meterClicks(m.id);
    for (let k = 0; k < 2; k++) for (const c of clicks) {
      const t = (k * m.beats + c.at) * (m.sub === 3 ? unit * 3 : sp);
      ev.push(...clickEvents(t, c.accent === 2 ? 50 : c.accent ? 36 : 20, c.accent === 2));
      if (c.accent >= 1) ev.push(...T.chordEvents(c.accent === 2 ? [bass] : chord, { at: t, len: unit * 0.9, vel: c.accent === 2 ? 74 : 56 }));
    }
    return { events: ev, seconds: 2 * m.beats * (m.sub === 3 ? unit * 3 : sp) };
  }

  // --- 8. Bas i akompaniament ---------------------------------------------------------------------------------------------
  function labAkomp() {
    const l = lab();
    if (!AKOMP_PROGS.includes(l.prog)) l.prog = 'ii-v-i';
    const ch = chordsNow();
    const line = T.bassLine(ch, l.bass);
    const hits = T.compHits(ch, l.comp, l.rhythm);
    const bars = T.progBeats(ch) / 4;
    const cells = [];
    for (let b = 0; b < bars; b++) {
      const inBar = ch.map((c, i) => ({ c, i })).filter(({ c }) => c.start < (b + 1) * 4 && c.start + c.beats > b * 4);
      const notes = line.filter((n) => n.beat >= b * 4 && n.beat < (b + 1) * 4);
      const rh = hits.filter((h) => h.beat >= b * 4 && h.beat < (b + 1) * 4);
      cells.push(el('div', { class: 'th-abar' },
        el('div', { class: 'th-abar-c' }, inBar.map(({ c, i }) => el('span', { class: `${fnClass(c.fn)} ${nowChord === i ? 'now' : ''}`, style: { '--fn': fnColor(c.fn) }, 'data-ci': String(i), ...nameAttrs(c.name, { fn: c.fn }) }, c.name))),
        el('div', { class: 'th-abar-rh' }, rh.map((h) => el('i', { style: { left: `${((h.beat - b * 4) / 4) * 100}%` }, title: `prawa: ${h.notes.map((n) => noteNameIn(ch[h.ci].chord, n)).join(' ')}` }))),
        el('div', { class: 'th-abar-b' }, notes.map((n) => el('span', { class: `r-${n.role === '→' ? 'ap' : n.role}`, style: { left: `${((n.beat - b * 4) / 4) * 100}%`, width: `${(n.len / 4) * 100}%` }, title: n.role === '→' ? 'dojście półtonem' : `${n.role} akordu` }, `${nn(n.midi)}${n.role === '→' ? '→' : ''}`)))));
    }
    const segc = (list, key, label, cb) => el('div', { class: 'seg-ctl small', role: 'radiogroup', 'aria-label': label }, list.map(([v, n]) => el('button', { class: l[key] === v ? 'on' : '', 'data-k': key, 'data-v': v, onclick: () => { l[key] = v; save(); if (cb) cb(); render(); playLab(); } }, n)));
    const bdesc = T.BASS.find((b) => b[0] === l.bass);
    return el('div', {},
      el('div', { class: 'th-row' }, progSelect(AKOMP_PROGS), segc([[0, 'prosto'], [1, 'swing']], 'swing', 'Ósemki')),
      el('div', { class: 'th-row' }, el('span', { class: 'th-slot-n' }, 'Lewa'), segc(T.BASS.map(([v, n]) => [v, n]), 'bass', 'Bas')),
      el('div', { class: 'th-row' }, el('span', { class: 'th-slot-n' }, 'Prawa'), segc(T.COMP, 'comp', 'Prawa ręka'), l.comp !== 'brak' ? segc(T.RHYTHMS.filter((r) => r.id !== 'raz').map((r) => [r.id, r.name]), 'rhythm', 'Rytm prawej') : null),
      el('p', { class: 'th-big' }, bdesc[2]),
      el('div', { class: 'th-aform' }, cells),
      el('p', { class: 'muted th-say' }, 'Na dole: bas w każdym takcie (kolory ról, „→” to dojście półtonem). Kreski u góry: kiedy gra prawa ręka.'));
  }
  function soundAkomp() { const l = lab(); return progPass({ bass: l.bass, comp: l.comp, rhythm: l.rhythm, swing: l.swing, mode: 'rootless' }); }
  function marksAkomp() {
    const ch = chordsNow();
    const i = nowChord >= 0 ? nowChord : 0;
    const line = T.bassLine(ch, lab().bass).filter((n) => n.beat >= ch[i].start && n.beat < ch[i].start + ch[i].beats);
    const vs = T.voiceProg(ch, lab().comp === 'guide' ? 'tryton' : 'rootless')[i];
    const rhN = lab().comp === 'brak' ? [] : vs.notes.map((n) => (n < 55 ? n + 12 : n));
    return [...line.map((n) => ({ note: n.midi, text: nn(n.midi), sub: n.role, tone: ROLE_TONE[n.role] || 'var(--warn)' })),
      ...rhN.map((n, j) => ({ note: n, text: noteNameIn(ch[i].chord, n), sub: vs.roles[j], tone: ROLE_TONE[vs.roles[j]] || 'var(--mode)' }))];
  }

  const LABS = { numery: labNumery, akord: labAkord, tonacja: labTonacja, ruch: labRuch, uklad: labUklad, nad: labNad, rytm: labRytm, akomp: labAkomp };
  const LAB_SOUND = { numery: soundNumery, akord: soundAkord, tonacja: soundTonacja, ruch: soundRuch, uklad: soundUklad, nad: soundNad, rytm: soundRytm, akomp: soundAkomp };
  const LAB_MARKS = { numery: marksNumery, akord: marksAkord, tonacja: marksTonacja, ruch: marksProg, uklad: marksProg, nad: marksNad, rytm: () => [], akomp: marksAkomp };

  /** During playback: light the chord that sounds, on the strip and on the keys. */
  function highlightNow() {
    if (!alive) return;
    for (const b of body.querySelectorAll('[data-ci]')) b.classList.toggle('now', Number(b.dataset.ci) === nowChord);
    for (const c of body.querySelectorAll('.th-col')) c.classList.remove('now');
    const cols = body.querySelectorAll('.th-col');
    if (nowChord >= 0 && cols[nowChord]) cols[nowChord].classList.add('now');
    if (['ruch', 'uklad', 'akomp'].includes(topic().lab)) markKeys();
  }

  // --- tasks: play it on the keyboard ----------------------------------------------------------------------------------------
  function startTask(def) {
    stopAll();
    const steps = stepsFor(def);
    task = { def, steps, i: 0, done: false, note: '' };
    render();
    if (steps && steps[0] && steps[0].show) markKeys(steps[0].show);
  }
  function stepsFor(def) {
    const l = lab();
    if (def.k === 'interval' || def.k === 'free' || def.k === 'tap') return null;
    if (def.k === 'current' || def.k === 'currentInv') {
      const c = curChord(); const v = chordVoice(c);
      return [{ pcs: c.parts.map((p) => p.pc), bass: def.k === 'currentInv' ? v.order[0].pc : null, say: c.name }];
    }
    if (def.k === 'degree') {
      const f = T.familyOf(famRoot(), l.mode, l.sev)[def.deg - 1];
      return [{ pcs: f.chord.tones.map((t) => t.pc), say: `${f.number}: ${f.name}` }];
    }
    const ch = chordsNow();
    if (def.k === 'guideSeq') return ch.map((x) => ({ pcs: [T.rolePc(x.chord, '3'), T.rolePc(x.chord, x.chord.roles.includes('7') || x.chord.roles.includes('6') ? '7' : '5')], say: `${x.name}: 3 i ${x.chord.roles.includes('7') || x.chord.roles.includes('6') ? '7' : '5'}` }));
    if (def.k === 'voicedSeq') return voiced().map((v, i) => ({ pcs: [...new Set(v.notes.map(mod12))], bass: ['shell', 'dwie', 'pelne'].includes(l.mode) ? mod12(v.notes[0]) : null, say: ch[i].name, show: v.notes.map((n, j) => ({ note: n, text: noteNameIn(ch[i].chord, n), sub: v.roles[j], tone: ROLE_TONE[v.roles[j]] || 'var(--mode)', ring: true })) }));
    if (def.k === 'rootSeq') return ch.map((x) => ({ pcs: [x.bassPc != null ? x.bassPc : x.chord.root.pc], low: true, say: `${x.name}: pryma ${x.bassPc != null ? nn(x.bassPc) : x.chord.root.name}` }));
    return null;
  }
  function taskStatus() {
    if (!task) return 'Wybierz zadanie. Trener słucha klawiatury i powie, kiedy jest dobrze.';
    const d = task.def;
    if (task.done) return `Jest! ${task.note}`;
    if (d.k === 'interval') return `${d.label}. Trzymaj oba dźwięki razem.`;
    if (d.k === 'free') return 'Graj. Kolory i liczniki są w laboratorium powyżej.';
    if (d.k === 'tap') return 'Włącz Posłuchaj i graj akord razem z prostokątami.';
    const s = task.steps[task.i];
    return `${task.steps.length > 1 ? `Krok ${task.i + 1} z ${task.steps.length}: ` : ''}${s.say}${task.note ? ` · ${task.note}` : ''}`;
  }
  function setStatus() { const p = body.querySelector('.th-status'); if (p) p.textContent = taskStatus(); }
  function taskDone(note) {
    task.done = true; task.note = note;
    if (T.mark(st, 'played', topic().id, store.today())) { toast(`Zagrane: ${topic().title}`, 'good'); renderHead(); }
    store.learn({ comps: topicTags(topic().id), ok: true, ctx: 'lab', axis: 'W' });
    save();
    setStatus();
    for (const n of held) ctx.keyboard.flash(n, 'good');
  }
  function heldChanged() {
    if (!alive || !task || task.done) return;
    const notes = [...held];
    const d = task.def;
    if (d.k === 'interval') {
      if (T.checkInterval(d.semis, notes)) taskDone(`${T.intervalInfo(d.semis).name}: ${notes.sort((a, b) => a - b).map((n) => nn(n)).join(' – ')}`);
      return;
    }
    if (!task.steps) return;
    const s = task.steps[task.i];
    const use = s.low ? notes.filter((n) => n < 60) : notes;
    if (!use.length) return;
    const r = T.checkChord(s, use);
    if (r.ok) {
      task.i++; task.note = '';
      if (task.i >= task.steps.length) { taskDone(task.steps.length > 1 ? 'Cały ciąg zagrany.' : s.say); return; }
      const nx = task.steps[task.i];
      if (nx.show) markKeys(nx.show);
      setStatus();
    } else if (use.length >= s.pcs.length) {
      task.note = r.missing.length ? `brakuje ${r.missing.length}` : r.extra.length ? 'jest dźwięk spoza akordu' : !r.bassOk ? 'inny dźwięk na dole' : '';
      setStatus();
    }
  }

  render();

  return {
    onNote(e) {
      if (e.on) held.add(e.note); else held.delete(e.note);
      if (e.on && topic().lab === 'nad') {
        const semis = e.note - T.rootMidi(st.root, 0);
        const kind = T.tensionOf(lab().q, semis);
        tally[kind] = (tally[kind] || 0) + 1;
        lastOver = { name: spellPc(T.rootKey(st.root).li + 1, mod12(e.note)).name, kind };
        ctx.keyboard.flash(e.note, kind === 'unikany' || kind === 'obcy' ? 'bad' : 'good');
        const last = body.querySelector('[data-last]');
        if (last) last.textContent = `Ostatni dźwięk: ${lastOver.name} = ${T.TENSION[kind].name}.`;
        for (const sp of body.querySelectorAll('.th-lg')) { const k = Object.keys(T.TENSION)[[...sp.parentNode.children].indexOf(sp)]; const em = sp.querySelector('em'); if (tally[k]) { if (em) em.textContent = ` · ${tally[k]}`; else sp.append(el('em', {}, ` · ${tally[k]}`)); } }
        if (task && task.def.k === 'free' && !task.done && Object.values(tally).reduce((s, x) => s + x, 0) >= 16) taskDone('16 dźwięków nad akordem. Zobacz, ile było bezpiecznych.');
      }
      if (e.on && topic().lab === 'rytm' && run && run.t0) {
        const beat = (bus.now() - run.t0) / (60 / st.tempo);
        if (beat >= -0.25) {
          taps.push(beat < 0 ? beat + 8 : beat);
          if (taps.length > 24) taps.shift();
          const labBox = body.querySelector('.th-lab');
          if (labBox) fill(labBox, labRytm());
          if (task && task.def.k === 'tap' && !task.done && taps.length >= 8) taskDone(tapLine().trim());
        }
      }
      clearTimeout(heldTimer);
      heldTimer = setTimeout(heldChanged, e.on ? 110 : 60);
    },
    pilotLabels: ['Posłuchaj', 'Jeszcze raz', 'Pokaż zadanie', 'Stop', 'Stop'],
    onPilot(a) {
      if (a === 'start' || a === 'repeat') playLab();
      if (a === 'hint') { const s = task && task.steps && task.steps[task.i]; if (s) markKeys(s.show || s.pcs.map((pc) => ({ note: T.rootMidi(pc, s.low ? 36 : 60), text: nn(pc), tone: 'var(--mode)', ring: true }))); }
      if (a === 'pause' || a === 'end') stopAll();
    },
    destroy() { alive = false; offKey && offKey(); if (run) { run.cancels.forEach((c) => c()); run = null; bus.stop(); } clearTimeout(heldTimer); ctx.keyboard.mark([]); },
  };
}

function plural(n, a, b, c) { return n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c; }
