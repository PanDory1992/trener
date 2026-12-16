// 2.12 Sprawdź piosenkę (krok 7 drogi piosenki): the band plays a song pack section by section, you listen to the
// original next to it and say per section: brzmi, akord nie ten (click the bar), tempo, styl, plus one sentence.
// Answers stay in modes.songcheck[slug]; Claude moves them into the pack (historia.md) and fixes it. Not in the
// menu: Piosenki → a pack → "Sprawdź piosenkę" (preset {slug}).
import * as bus from '../bus.js';
import * as store from '../store.js';
import { el, fill } from '../ui.js';
import { playEvents } from './common.js';
import { GROOVE } from '../grooves.js';
import { keyName } from '../theory.js';
import { songBand, chunkEvents, chordAt } from '../bandplay.js';
import { validate, formSections, bandSteps, lengthCheck, parseKeyName, passName, meterBeats, STATE_NAMES } from '../songpack.js';

export const id = 'songcheck';
const VERDICTS = [['brzmi', 'Brzmi'], ['akord', 'Akord nie ten'], ['tempo', 'Tempo'], ['styl', 'Styl']];
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

export function mount(stage, ctx) {
  const all = store.mode('songcheck');
  const slug = (ctx.preset && ctx.preset.slug) || all.last || '';
  let alive = true, pack = null, err = '', playing = null, raf = 0, gen = 0, picking = null;
  const body = el('div', { class: 'songcheck' });
  fill(stage, el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Sprawdź piosenkę'),
    el('p', { class: 'mode-sub' }, 'Zespół gra przygotowaną piosenkę część po części. Obok puść oryginał i powiedz przy każdej części, czy brzmi. Ja poprawię resztę.'))), body);

  const rec = () => (all[slug] = all[slug] || { sections: {}, at: null });
  const answer = (sid) => (rec().sections[sid] = rec().sections[sid] || {});
  const save = () => { rec().at = new Date().toISOString(); all.last = slug; store.save(); };

  function stop() {
    gen++;
    cancelAnimationFrame(raf);
    playing = null;
    bus.stop();
    render();
  }
  async function play(which) {
    stop();
    const passes = formSections(pack);
    const chosen = which === 'all' ? passes : passes.filter((f) => f.sec.id === which && f.n === 1);
    const { key, steps, where } = bandSteps(pack, chosen);
    if (!steps.length) return;
    const my = ++gen;
    const pass = songBand({ key, steps, groove: pack.style, tempo: pack.tempo, mode: 'calosc', drummer: 3, lead: true, polish: store.mode('jam').polish !== false });
    const parts = chunkEvents(pass.events);
    let t0;
    try { t0 = await playEvents(parts[0].events, { lead: 0.3, label: `Sprawdź: ${pack.title}` }); } catch { return; }
    if (my !== gen || !alive) return;
    for (const p of parts.slice(1)) playEvents(p.events, { at: t0 + p.offset }).catch(() => {});
    playing = { which, t0, chords: pass.chords, where, chosen, end: t0 + pass.seconds, now: -1 };
    render();
    const tick = () => {
      if (my !== gen || !alive || !playing) return;
      const now = bus.now();
      if (now > playing.end + 0.2) { playing = null; render(); return; }
      const k = chordAt(playing.chords, now - playing.t0);
      if (k !== playing.now) {
        playing.now = k;
        for (const n of body.querySelectorAll('.chk-chord.now')) n.classList.remove('now');
        const w = k >= 0 ? playing.where[k] : null;
        if (w) {
          const sid = playing.chosen[w.pass].sec.id;
          const node = body.querySelector(`.chk-sec[data-sid="${CSS.escape(sid)}"] .chk-chord[data-ci="${w.ci}"]`);
          if (node) node.classList.add('now');
          const lbl = body.querySelector('.chk-now');
          if (lbl) lbl.textContent = `Gra: ${passName(playing.chosen[w.pass])}`;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function setVerdict(sid, v) {
    const a = answer(sid);
    a.verdict = a.verdict === v ? null : v;
    if (a.verdict !== 'akord') { picking = null; a.bars = a.verdict ? a.bars : []; } else picking = sid;
    save();
    render();
  }
  function toggleBar(sid, bar) {
    const a = answer(sid);
    const bars = new Set(a.bars || []);
    if (bars.has(bar)) bars.delete(bar); else bars.add(bar);
    a.bars = [...bars].sort((x, y) => x - y);
    save();
    render();
  }

  /** The chart of one section: bars as boxes, chords inside; while "Akord nie ten" is on, a bar is clickable. */
  function chartOf(sec, chart) {
    const a = answer(sec.id);
    const bad = new Set(a.bars || []);
    const out = [];
    const mb = meterBeats(pack);
    let ci = 0;
    chart.bars.forEach((beats, b) => {
      const chords = [];
      let sum = 0;
      while (ci < chart.chords.length && sum < beats - 1e-6) {
        const n = chart.beats[ci] * mb / 4;     // quarters of a bar → beats of the meter
        chords.push(el('span', { class: 'chk-chord', 'data-ci': String(ci) }, chart.chords[ci].text));
        sum += n;
        ci++;
      }
      const clickable = picking === sec.id;
      out.push(el(clickable ? 'button' : 'span', { class: `chk-bar${bad.has(b + 1) ? ' bad' : ''}${clickable ? ' pickable' : ''}`, title: clickable ? 'Kliknij takt, w którym akord jest nie ten' : `Takt ${b + 1}`, onclick: clickable ? () => toggleBar(sec.id, b + 1) : null }, chords));
    });
    return el('div', { class: 'chk-chart' }, out);
  }

  function render() {
    if (!alive) return;
    if (err) { fill(body, el('p', { class: 'bad' }, err), el('button', { class: 'btn', onclick: () => ctx.go && ctx.go('piosenki') }, 'Wróć do Piosenek')); return; }
    if (!pack) { fill(body, el('p', { class: 'muted' }, 'Wczytuję paczkę…')); return; }
    const key = parseKeyName(pack.key);
    const g = GROOVE[pack.style];
    const lc = lengthCheck(pack);
    const v = validate(pack);
    const uniq = formSections(pack).filter((f) => f.n === 1);
    const done = uniq.filter((f) => answer(f.sec.id).verdict).length;
    const allGood = done === uniq.length && uniq.every((f) => answer(f.sec.id).verdict === 'brzmi');
    const search = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${pack.artist} ${pack.title}`)}`;
    fill(body,
      el('div', { class: 'chk-head' },
        el('h2', {}, pack.title, el('span', { class: 'muted' }, ` · ${pack.artist}`)),
        el('span', { class: `pack-state s-${pack.state}` }, STATE_NAMES[pack.state] || pack.state),
        el('p', { class: 'muted' }, `${key ? keyName(key, true) : pack.key} · ${pack.meter} · ${g ? g.name : pack.style} · ${pack.tempo} BPM · forma: ${formSections(pack).map(passName).join(', ')}`),
        lc.ok != null ? el('p', { class: lc.ok ? 'muted' : 'bad' }, `Długość formy ${mmss(lc.expected)}, nagranie ${mmss(lc.actual)}${lc.ok ? '' : ': coś się nie zgadza (powtórzenie albo tempo)'}`) : null,
        v.warnings.length ? el('ul', { class: 'chk-warn muted' }, v.warnings.map((w) => el('li', {}, w))) : null),
      el('div', { class: 'chk-top' },
        el('a', { class: 'btn', href: search, target: '_blank', rel: 'noopener' }, 'Oryginał (otwórz obok)'),
        el('button', { class: `btn ${playing && playing.which === 'all' ? 'primary' : ''}`, onclick: () => (playing ? stop() : play('all')) }, playing && playing.which === 'all' ? '■ Stop' : '▶ Cała forma'),
        el('span', { class: 'chk-now muted' }, playing ? 'Gra…' : ''),
        el('span', { class: 'muted' }, `Ocenione ${done} z ${uniq.length}`)),
      uniq.map((f) => {
        const a = answer(f.sec.id);
        const on = playing && playing.which === f.sec.id;
        return el('section', { class: `chk-sec${a.verdict ? ` v-${a.verdict}` : ''}`, 'data-sid': f.sec.id },
          el('div', { class: 'chk-row' },
            el('b', {}, f.sec.name || f.sec.id),
            typeof f.sec.sure === 'number' && f.sec.sure < 0.75 ? el('span', { class: 'chk-unsure', title: f.sec.why || '' }, `pewność ${Math.round(f.sec.sure * 100)}%`) : null,
            el('button', { class: `btn small ${on ? 'primary' : ''}`, onclick: () => (on ? stop() : play(f.sec.id)) }, on ? '■ Stop' : '▶ Zagraj')),
          chartOf(f.sec, f.chart),
          el('div', { class: 'chk-row' },
            VERDICTS.map(([val, t]) => el('button', { class: `pick small ${a.verdict === val ? 'on' : ''}`, onclick: () => setVerdict(f.sec.id, val) }, t)),
            a.verdict === 'akord' ? el('span', { class: 'muted' }, a.bars && a.bars.length ? `takty: ${a.bars.join(', ')}` : 'kliknij takt wyżej') : null,
            el('input', { class: 'chk-note', type: 'text', maxlength: '200', placeholder: 'jedno zdanie (opcjonalnie)', value: a.note || '', onchange: (e) => { answer(f.sec.id).note = e.target.value.trim(); save(); } })));
      }),
      done === uniq.length ? el('p', { class: allGood ? 'good' : '' }, allGood
        ? 'Wszystko brzmi. Paczka czeka na potwierdzenie: powiedz Claude „sprawdzone”, a trafi do nauki.'
        : 'Zapisane. Claude przeniesie twoje uwagi do paczki, poprawi i da znać, którą część posłuchać jeszcze raz.') : null);
  }

  async function load() {
    if (!slug) { err = 'Nie wiem, którą piosenkę sprawdzić. Otwórz ją w Piosenkach.'; render(); return; }
    try {
      const r = await fetch(`/api/song-pack?slug=${encodeURIComponent(slug)}`);
      const p = r.ok ? await r.json() : null;
      if (!alive) return;
      if (!p || p.error) { err = p && p.error ? `Paczka ma błąd: ${p.error}` : 'Nie ma takiej paczki.'; render(); return; }
      const v = validate(p);
      if (!v.ok) { err = `Paczka ma błędy: ${v.errors.slice(0, 3).join(' ')}`; render(); return; }
      pack = p;
      all.last = slug;
      store.save();
      render();
    } catch { err = 'Serwer Trenera nie odpowiada.'; render(); }
  }
  render();
  load();

  return {
    pilotLabels: () => ['Cała forma / Stop', '—', '—', 'Stop', 'Stop'],
    onPilot(act) {
      if (act === 'start' && pack) { if (playing) stop(); else play('all'); }
      if (act === 'pause' || act === 'end') stop();
    },
    destroy() { alive = false; gen++; cancelAnimationFrame(raf); },
  };
}
