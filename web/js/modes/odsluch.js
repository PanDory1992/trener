// Odsłuch zespołu (2.7): eight blind A/B pairs through your own instruments in Studio One. Each pair is the band as it
// is now and the same loop with ONE change (listening.js). Which one is changed is hidden until you answer (the order
// is drawn per pair), so the answer is the ear, not the expectation. Answers stay in modes.odsluch.answers; they decide
// what the band rework (E4) changes. Not in the menu: Mapa → Słuch, and Pomoc.
import * as bus from '../bus.js';
import * as store from '../store.js';
import { el, fill } from '../ui.js';
import { TESTS, pair, NEW_STYLES, styleDemo } from '../listening.js';
import { GROOVE } from '../grooves.js';

const PICKS = [['1', 'Lepiej 1'], ['same', 'Bez różnicy'], ['2', 'Lepiej 2']];

export function mount(stage, ctx) {
  const st = store.mode('odsluch');
  if (!st.answers) st.answers = {};
  if (!st.order) st.order = {};
  if (!st.styles) st.styles = {};
  let i = Math.max(0, TESTS.findIndex((t) => !st.answers[t.id]));
  if (i < 0 || i >= TESTS.length) i = 0;
  let alive = true, timer = null, playing = null;
  const body = el('div', { class: 'odsluch' });
  fill(stage, el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Odsłuch zespołu'),
    el('p', { class: 'mode-sub' }, 'Osiem par. W każdej ten sam zespół i ta sama pętla, a jedna z wersji różni się jedną rzeczą. Która, zobaczysz po odpowiedzi.'))), body);

  // which version is the changed one: drawn once per pair and kept, so going back plays the same order
  const changedIs = (t) => { if (!st.order[t.id]) { st.order[t.id] = Math.random() < 0.5 ? '1' : '2'; store.save(); } return st.order[t.id]; };
  const cache = new Map();
  const get = (t) => { if (!cache.has(t.id)) cache.set(t.id, pair(t.id)); return cache.get(t.id); };
  const version = (t, v) => { const p = get(t); return v === changedIs(t) ? p.b : p.a; };

  function stop() { clearTimeout(timer); timer = null; playing = null; bus.stop(); render(); }
  async function play(which) {
    const t = TESTS[i];
    clearTimeout(timer);
    await bus.stop();
    if (!alive) return;
    const seq = which === 'both' ? ['1', '2'] : [which];
    const p = get(t);
    const step = (k) => {
      if (!alive || k >= seq.length) { playing = null; render(); return; }
      playing = seq[k]; render();
      bus.play(version(t, seq[k]), { lead: 0.3, label: `Odsłuch, wersja ${seq[k]}` });
      timer = setTimeout(() => step(k + 1), (p.seconds + (k < seq.length - 1 ? 1.2 : 0.3)) * 1000);
    };
    step(0);
  }

  function answer(pick) {
    const t = TESTS[i];
    const prev = st.answers[t.id] || {};
    const verdict = pick === 'same' ? 'bez różnicy' : pick === changedIs(t) ? 'zmiana lepsza' : 'obecny lepszy';
    st.answers[t.id] = { ...prev, pick, verdict, changed: changedIs(t), at: new Date().toISOString() };
    store.save();
    render();
  }
  function setField(k, v) { const t = TESTS[i]; st.answers[t.id] = { ...(st.answers[t.id] || {}), [k]: v }; store.save(); }

  function render() {
    if (!alive) return;
    const t = TESTS[i], a = st.answers[t.id];
    const done = TESTS.filter((x) => st.answers[x.id] && st.answers[x.id].pick).length;
    const pb = (v, label) => el('button', { class: 'btn big' + (playing === v ? ' primary' : ''), onclick: () => (playing ? stop() : play(v)) }, playing === v ? '■ ' + label : '▶ ' + label);
    const reveal = a && a.pick ? el('div', { class: 'od-reveal' },
      el('p', {}, el('b', {}, `Zmieniona była wersja ${changedIs(t)}: ${t.title}. `), t.b),
      el('p', { class: 'muted' }, a.verdict === 'zmiana lepsza' ? 'Wybrałeś zmianę.' : a.verdict === 'obecny lepszy' ? 'Wybrałeś zespół jak teraz.' : 'Nie słyszysz różnicy.'),
      el('label', { class: 'od-sound' }, el('input', { type: 'checkbox', checked: !!a.sound, onchange: (e) => setField('sound', e.target.checked) }),
        ' W obu przeszkadza samo brzmienie instrumentu (barwa, pogłos), nie to, co gra'),
      el('textarea', { class: 'od-note', rows: 2, placeholder: 'Słowo od siebie (nie trzeba)', oninput: (e) => setField('note', e.target.value) }, a.note || '')) : null;
    fill(body,
      el('div', { class: 'od-steps' }, ...TESTS.map((x, k) => el('button', {
        class: 'od-dot' + (k === i ? ' on' : '') + (st.answers[x.id] && st.answers[x.id].pick ? ' done' : ''),
        title: `Para ${k + 1}`, onclick: () => { if (playing) stop(); i = k; render(); } }, String(k + 1)))),
      el('p', { class: 'muted' }, `Para ${i + 1} z ${TESTS.length} · odpowiedzi: ${done} · ${t.tempo} BPM, ${Math.round(get(t).seconds)} s każda`),
      el('div', { class: 'od-play' }, pb('1', 'Wersja 1'), pb('2', 'Wersja 2'), pb('both', 'Obie po kolei')),
      el('div', { class: 'od-pick' }, ...PICKS.map(([v, label]) => el('button', { class: 'btn' + (a && a.pick === v ? ' primary' : ''), onclick: () => answer(v) }, label))),
      reveal,
      el('div', { class: 'od-nav' },
        el('button', { class: 'btn ghost', disabled: i === 0, onclick: () => { if (playing) stop(); i--; render(); } }, '← Poprzednia'),
        el('button', { class: 'btn ghost', disabled: i === TESTS.length - 1, onclick: () => { if (playing) stop(); i++; render(); } }, 'Następna →')),
      done === TESTS.length ? el('p', { class: 'od-end' }, 'Wszystkie pary ocenione. Daj znać Claude: odpowiedzi są zapisane w Trenerze i zdecydują, co zmienić w zespole.') : null,
      NEW_STYLES.map(styleCard));
  }

  // 2.14: a new style before a song uses it: listen once, say whether it sounds like the real thing
  function styleCard(s) {
    const a = st.styles[s.id] || {};
    const on = playing === `style:${s.id}`;
    const set = (k, v) => { st.styles[s.id] = { ...(st.styles[s.id] || {}), [k]: v, at: new Date().toISOString() }; store.save(); };
    return el('section', { class: 'od-style', 'data-style': s.id },
      el('h2', {}, `Nowy styl: ${GROOVE[s.groove] ? GROOVE[s.groove].name : s.groove}`, el('span', { class: 'muted' }, ` · do piosenki ${s.song}`)),
      el('p', {}, s.ask),
      el('div', { class: 'od-play' },
        el('button', { class: 'btn big' + (on ? ' primary' : ''), onclick: () => (on ? stop() : playStyle(s)) }, on ? '■ Posłuchaj' : '▶ Posłuchaj'),
        ...[['brzmi', 'Brzmi'], ['nie', 'Nie brzmi']].map(([v, label]) => el('button', { class: 'btn' + (a.verdict === v ? ' primary' : ''), onclick: () => { set('verdict', v); render(); } }, label))),
      a.verdict ? el('textarea', { class: 'od-note', rows: 2, placeholder: a.verdict === 'nie' ? 'Co nie tak? (np. dzwonek za głośno, bas za wolno)' : 'Słowo od siebie (nie trzeba)', oninput: (e) => set('note', e.target.value) }, a.note || '') : null,
      a.verdict ? el('p', { class: 'muted' }, a.verdict === 'brzmi' ? 'Zapisane. Styl zostaje w piosence.' : 'Zapisane. Claude poprawi styl i da znać, kiedy posłuchać jeszcze raz.') : null);
  }
  function playStyle(s) {
    clearTimeout(timer);
    bus.stop();
    const d = styleDemo(s.id);
    playing = `style:${s.id}`;
    render();
    bus.play(d.events, { lead: 0.3, label: `Odsłuch stylu: ${GROOVE[s.groove] ? GROOVE[s.groove].name : s.groove}` });
    timer = setTimeout(() => { if (alive) { playing = null; render(); } }, (d.seconds + 0.3) * 1000);
  }
  render();
  // 2.9.5/2.9.6: Stop and Esc also cancel the second version, which waits on its own timer
  return { destroy() { alive = false; clearTimeout(timer); if (playing) bus.stop(); }, onPilot(a) { if (a === 'end' && playing) stop(); } };
}
