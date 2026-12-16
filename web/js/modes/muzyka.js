// Moja muzyka (2.2, C4 v1) with Przegląd (C2) on request: what you caught and kept, the last 7 days of your
// playing in sessions and phrases, your songs; and for any fragment or session, "this is what you played and why
// it sounds like that". English terms in small print (decision 08.12). Nothing pops up by itself.
import { sessionTimeline } from '../timeline.js';
import * as store from '../store.js';
import * as bus from '../bus.js';
import { el, fill, toast } from '../ui.js';
import { nameAttrs } from '../chordui.js';
import { fnColor } from '../colors.js';
import { analyzeFragment, sounding, REVIEW_V } from '../review.js';
import { compareTakes, thenAndNow } from '../takes.js';
import { chunkEvents } from '../bandplay.js';

const DAYS = 7;
const en = (t) => el('span', { class: 'en' }, t);
const pad = (n) => String(n).padStart(2, '0');
const hm = (t) => { const d = new Date(t * 1000); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
const dayIso = (d) => d.toLocaleDateString('sv');
const dayWord = (iso) => {
  const d = new Date(`${iso}T12:00:00`);
  const today = dayIso(new Date()), y = new Date(); y.setDate(y.getDate() - 1);
  const w = iso === today ? 'dziś' : iso === dayIso(y) ? 'wczoraj' : d.toLocaleDateString('pl-PL', { weekday: 'long' });
  return `${w}, ${d.getDate()}.${pad(d.getMonth() + 1)}`;
};
const len = (s) => (s < 60 ? `${Math.round(s)} s` : `${Math.floor(s / 60)} min${Math.round(s % 60) ? ` ${Math.round(s % 60)} s` : ''}`);
const plural = (n, a, b, c) => (n === 1 ? a : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 10 || n % 100 >= 20) ? b : c);

const ROLE_EN = { passing: 'passing tone', neighbour: 'neighbor tone', approach: 'approach note', appoggiatura: 'appoggiatura', barwa: 'tension', blues: 'blue note', unikany: 'avoid note', obcy: 'outside note' };
const FN_EN = { T: 'tonic', S: 'subdominant', D: 'dominant' };
const keyEn = (k) => k.replace(/^(.)(.*)-dur$/, (m, a, b) => `${a.toUpperCase()}${b} major`).replace(/^(.)(.*)-moll$/, (m, a, b) => `${a.toUpperCase()}${b} minor`);

/** Play a fragment on channel 3, the pedal's sustain written into the note lengths (the bus plays notes only). */
export function fragmentEvents(notes, pedal = []) {
  const ev = [];
  for (const n of sounding(notes, pedal)) {
    ev.push({ t: n.t, m: [0x90, n.p, Math.max(1, Math.min(127, n.v || 70))] });
    ev.push({ t: Math.min(n.end, n.t + 8), m: [0x80, n.p, 0] });
  }
  return ev.filter((e) => e.t < 600).sort((a, b) => a.t - b.t).slice(0, 3800);
}

export function mount(stage, ctx) {
  let alive = true;
  const reviewBox = el('div', { class: 'mm-review' });
  const keptBox = el('div', { class: 'mm-kept' });
  const daysBox = el('div', { class: 'mm-days' });
  const takesBox = el('div', { class: 'mm-takes' });
  const songs = store.data.songs || [];
  fill(stage,
    el('header', { class: 'mode-head' }, el('div', { class: 'mode-title' }, el('h1', {}, 'Moja muzyka'),
      el('p', { class: 'mode-sub' }, 'Co zagrałeś, co złapałeś (C57 dwa razy) i co zachowałeś. Przegląd pokazuje, dlaczego to tak brzmi.'))),
    el('div', { class: 'muzyka' },
      reviewBox,
      el('section', { class: 'mm-sec' }, el('div', { class: 'mm-head' }, el('h2', {}, 'Złapane i zachowane'),
        el('button', { class: 'btn small mm-arr', onclick: () => ctx.go && ctx.go('aranzer') }, 'Aranżer: utwór z pliku MIDI')), keptBox),
      el('section', { class: 'mm-sec mm-wd' }, el('h2', {}, 'Wtedy i dziś'), takesBox),
      el('section', { class: 'mm-sec' }, el('h2', {}, `Ostatnie ${DAYS} dni`), daysBox),
      songs.length ? el('section', { class: 'mm-sec' }, el('h2', {}, 'Twoje piosenki'),
        el('div', { class: 'mm-songs' }, songs.slice(0, 30).map((s) => el('button', { class: 'btn small', onclick: () => ctx.go && ctx.go('piosenki', { preset: { song: s.id } }) }, s.title || 'Bez tytułu')))) : null));

  async function listen(id) {
    let f;
    try { f = await bus.getJSON(`/api/fragments/${id}`); } catch { f = null; }
    if (!f || !f.notes) { toast('Nie udało się wczytać nut.', 'bad'); return; }
    bus.stop();
    bus.play(fragmentEvents(f.notes, f.pedal), { lead: 0.3, label: f.name || 'Twój fragment' });
    toast(`Gram: ${len(f.dur)}. Esc zatrzymuje.`);
  }

  async function setKept(id, kept) {
    await bus.postJSON(`/api/fragments/${id}`, { kept });
    toast(kept ? 'Zachowane w Mojej muzyce.' : 'Odłożone. Zostaje w dniu, w którym było grane.', kept ? 'good' : 'info');
    loadKept();
  }

  async function rename(f) {
    const name = window.prompt('Nazwa tego fragmentu:', f.name || '');
    if (name === null) return;
    await bus.postJSON(`/api/fragments/${f.id}`, { name });
    loadKept();
  }

  const fragButtons = (f) => el('span', { class: 'mm-acts' },
    el('button', { class: 'btn small primary mm-rev', onclick: () => openFragment(f.id) }, 'Przegląd'),
    el('button', { class: 'btn small', onclick: () => listen(f.id) }, 'Posłuchaj'),
    el('button', { class: 'btn small mm-ws', onclick: () => ctx.go && ctx.go('pracownia', { preset: { fragment: f.id } }) }, 'Pracownia'),
    f.kept ? el('button', { class: 'btn small ghost', onclick: () => setKept(f.id, false) }, 'Odłóż')
      : el('button', { class: 'btn small ghost mm-keep', onclick: () => setKept(f.id, true) }, 'Zachowaj'));

  async function loadKept() {
    let r;
    try { r = await bus.getJSON('/api/fragments?kept=1'); } catch { r = { fragments: [] }; }
    if (!alive) return;
    const list = r.fragments || [];
    fill(keptBox, list.length ? el('ul', { class: 'mm-list' }, list.map((f) => el('li', { class: 'mm-frag' },
      el('b', { class: 'mm-name', title: 'Kliknij, żeby zmienić nazwę', onclick: () => rename(f) }, f.name || `Fraza ${hm(f.start)}`),
      el('span', { class: 'muted' }, ` ${dayWord(dayIso(new Date(f.start * 1000)))}, ${hm(f.start)} · ${len(f.dur)} · ${f.n} ${plural(f.n, 'dźwięk', 'dźwięki', 'dźwięków')}${f.source === 'capture' ? ' · złapane' : f.source === 'version' ? ' · z Pracowni' : f.source === 'arr' ? ' · aranżacja' : ''}`),
      fragButtons(f))))
      : el('p', { class: 'muted' }, 'Jeszcze nic. C57 dwa razy zapisuje tu ostatnie 2 minuty gry.'));
  }

  async function loadDays() {
    const out = [];
    for (let k = 0; k < DAYS; k++) {
      const d = new Date(); d.setDate(d.getDate() - k);
      const iso = dayIso(d);
      let r;
      try { r = await bus.getJSON(`/api/sessions?day=${iso}`); } catch { r = { sessions: [] }; }
      if (!alive) return;
      const ss = (r.sessions || []).filter((s) => s.n >= 6);
      if (!ss.length) continue;
      const minutes = Math.round(ss.reduce((a, s) => a + (s.end - s.start), 0) / 60);
      out.push(el('details', { class: 'mm-day', open: k === 0 ? '' : null },
        el('summary', {}, el('b', {}, dayWord(iso)), el('span', { class: 'muted' }, ` · ${ss.length} ${plural(ss.length, 'sesja', 'sesje', 'sesji')} · ${minutes} min grania`)),
        ss.slice().reverse().map((s) => el('div', { class: 'mm-sess' },
          el('div', { class: 'mm-sess-h' },
            el('b', {}, `${hm(s.start)}–${hm(s.end)}`),
            el('span', { class: 'muted' }, ` · ${s.n} ${plural(s.n, 'dźwięk', 'dźwięki', 'dźwięków')} · ${s.fragments.length} ${plural(s.fragments.length, 'fraza', 'frazy', 'fraz')}`),
            s.id && s.fragments.length ? el('button', { class: 'btn small primary mm-sess-rev', onclick: () => openSession(s) }, 'Przegląd sesji') : null),
          s.fragments.length ? el('div', { class: 'mm-time', title: 'Każdy pasek to fraza: gdzie była w sesji i jak gęsto grałeś' },
            sessionTimeline(s).map((b) => el('i', { style: { left: `${b.left}%`, width: `${b.width}%`, height: `${b.h}%` } }))) : null,
          s.fragments.length ? el('details', { class: 'mm-frags' }, el('summary', {}, 'Frazy'),
            el('ul', { class: 'mm-list' }, s.fragments.map((f) => el('li', { class: 'mm-frag' },
              el('span', {}, `${hm(f.start)} · ${len(f.dur)} · ${f.n} ${plural(f.n, 'dźwięk', 'dźwięki', 'dźwięków')}${f.kept ? ' · zachowane' : ''}`), fragButtons(f))))) : null))));
    }
    fill(daysBox, out.length ? out : el('p', { class: 'muted' }, 'W ostatnich 7 dniach Trener nie widzi twojej gry. Sprawdź kropkę stanu u góry: czy zapis gry jest włączony.'));
  }

  // --- Przegląd ------------------------------------------------------------------------------------------------
  function chordStrip(an) {
    return el('div', { class: 'rv-strip' }, an.chords.filter((c) => c.kind === 'chord').slice(0, 40).map((c) => el('span', {
      class: 'rv-chord' + (c.unsure ? ' rv-unsure' : ''), style: { '--fc': c.fn ? fnColor(c.fn) : 'var(--ink-3)' },
      title: [c.unsure ? 'Niepewne: te dźwięki pasują do kilku akordów albo to raczej linia.' : '', c.detail, ...c.lines].filter(Boolean).join('\n'),
      ...nameAttrs(c.name, { num: c.number, fn: c.fn }),
    }, el('b', {}, c.name + (c.unsure ? '?' : '')), el('small', {}, c.number), c.fn && FN_EN[c.fn] ? en(FN_EN[c.fn]) : null)));
  }

  function outsideList(an) {
    const seen = new Set(), rows = [];
    for (const c of an.chords) for (const o of c.outside) {
      const k = `${o.name}|${o.role}|${c.name}`;
      if (seen.has(k) || rows.length >= 8) continue;
      seen.add(k);
      rows.push(el('li', {}, el('b', {}, o.name), ` nad ${c.name} (${o.iv}): ${o.say} `, en(ROLE_EN[o.role] || '')));
    }
    return rows.length ? el('div', { class: 'rv-out' }, el('h3', {}, 'Dźwięki spoza akordu ', en('non-chord tones')), el('ul', {}, rows)) : null;
  }

  function tryBox(an) {
    return el('div', { class: 'rv-try' }, el('h3', {}, 'Spróbuj'), el('p', { class: 'rv-try-t' }, an.tryIt.text), el('p', { class: 'muted' }, an.tryIt.why));
  }

  function reviewCard(an, head, acts) {
    return el('article', { class: 'rv' },
      el('header', { class: 'rv-h' }, head, el('button', { class: 'btn small ghost', onclick: () => fill(reviewBox) }, 'Zamknij')),
      an.empty ? el('p', {}, an.summary[0]) : [
        el('div', { class: 'rv-sum' }, an.summary.map((x) => el('p', {}, x))),
        el('p', { class: 'rv-terms' }, en(`key: ${keyEn(an.key)} · tempo ${an.bpm} BPM${an.feel.word ? ` · feel: ${{ prosto: 'straight', 'lekko bujając': 'light swing', 'na swing': 'swing', 'na shuffle': 'shuffle' }[an.feel.word]}` : ''}`)),
        chordStrip(an),
        an.chords.some((c) => c.kind === 'chord') ? el('p', { class: 'muted rv-hint' }, 'Kliknij akord: usłyszysz go i zobaczysz na klawiaturze. Kolor to funkcja: dom, wyjście, napięcie.') : null,
        outsideList(an),
        tryBox(an),
      ],
      acts);
  }

  async function openFragment(id) {
    let f;
    try { f = await bus.getJSON(`/api/fragments/${id}`); } catch { f = null; }
    if (!alive || !f) return;
    let an = f.analysis && f.analysis_v === REVIEW_V ? f.analysis : null;
    if (!an) {
      an = analyzeFragment(f.notes, f.pedal);
      bus.postJSON(`/api/fragments/${id}/analysis`, { analysis: an, v: REVIEW_V }).catch(() => {});
    }
    fill(reviewBox, reviewCard(an,
      el('div', {}, el('h2', {}, `Przegląd: ${f.name || `fraza z ${hm(f.start)}`}`), el('p', { class: 'muted' }, `${dayWord(dayIso(new Date(f.start * 1000)))}, ${hm(f.start)} · ${len(f.dur)} · ${f.n} ${plural(f.n, 'dźwięk', 'dźwięki', 'dźwięków')}`)),
      el('div', { class: 'rv-acts' }, el('button', { class: 'btn', onclick: () => listen(id) }, 'Posłuchaj'),
        el('button', { class: 'btn', onclick: () => ctx.go && ctx.go('pracownia', { preset: { fragment: id } }) }, 'Pracownia'),
        f.kept ? null : el('button', { class: 'btn', onclick: () => setKept(id, true) }, 'Zachowaj'))));
    reviewBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  async function openSession(s) {
    fill(reviewBox, el('p', { class: 'muted' }, 'Liczę harmonię tej sesji…'));
    let r;
    try { r = await bus.getJSON(`/api/fragments?session=${s.id}`); } catch { r = { fragments: [] }; }
    if (!alive) return;
    const frs = (r.fragments || []).map((f) => ({ f, an: analyzeFragment(f.notes, f.pedal) })).filter((x) => !x.an.empty);
    if (!frs.length) { fill(reviewBox, el('p', { class: 'muted' }, 'W tej sesji nie ma fraz do przeglądu.')); return; }
    // the session as a whole: keys, the chords you lean on, loops; then its most harmonic phrase in full
    const keys = {}, chords = {};
    for (const { f, an } of frs) {
      keys[an.key] = (keys[an.key] || 0) + f.dur;
      for (const c of an.chords) if (c.kind === 'chord') chords[c.name] = (chords[c.name] || 0) + (c.t1 - c.t0);
    }
    const topKeys = Object.entries(keys).sort((a, b) => b[1] - a[1]).slice(0, 3);
    const topChords = Object.entries(chords).sort((a, b) => b[1] - a[1]).slice(0, 10);
    const loops = frs.filter((x) => x.an.loop).map((x) => x.an.loop.join(' – '));
    const harm = (an) => new Set(an.chords.filter((c) => c.kind === 'chord').map((c) => c.name)).size;
    const richest = frs.slice().sort((a, b) => harm(b.an) - harm(a.an) || b.f.n - a.f.n)[0];
    fill(reviewBox, el('article', { class: 'rv rv-session' },
      el('header', { class: 'rv-h' }, el('div', {}, el('h2', {}, `Przegląd sesji ${hm(s.start)}–${hm(s.end)}`),
        el('p', { class: 'muted' }, `${frs.length} ${plural(frs.length, 'fraza', 'frazy', 'fraz')}, ${s.n} ${plural(s.n, 'dźwięk', 'dźwięki', 'dźwięków')}`)),
        el('button', { class: 'btn small ghost', onclick: () => fill(reviewBox) }, 'Zamknij')),
      el('div', { class: 'rv-sum' },
        el('p', {}, `Najczęściej: ${topKeys.map(([k, d]) => `${k} (${len(d)})`).join(', ')}.`),
        loops.length ? el('p', {}, `Pętle, do których wracałeś: ${[...new Set(loops)].slice(0, 3).join('; ')}.`) : null),
      el('h3', {}, 'Akordy, na których stoisz ', en('most used chords')),
      el('div', { class: 'rv-strip' }, topChords.map(([n, d]) => el('span', { class: 'rv-chord', ...nameAttrs(n) }, el('b', {}, n), el('small', {}, len(d))))),
      el('h3', {}, 'Frazy'),
      el('ul', { class: 'mm-list rv-frs' }, frs.map(({ f, an }) => el('li', { class: 'mm-frag' },
        el('span', {}, `${hm(f.start)} · ${an.summary.slice(0, 2).join(' ')}`),
        el('span', { class: 'mm-acts' }, el('button', { class: 'btn small', onclick: () => openFragment(f.id) }, 'Szczegóły'), el('button', { class: 'btn small', onclick: () => listen(f.id) }, 'Posłuchaj'))))),
      el('h3', {}, 'Najbogatsza harmonicznie fraza'),
      reviewCard(richest.an, el('p', { class: 'muted' }, `${hm(richest.f.start)} · ${len(richest.f.dur)}`), el('div', { class: 'rv-acts' },
        el('button', { class: 'btn', onclick: () => listen(richest.f.id) }, 'Posłuchaj'),
        richest.f.kept ? null : el('button', { class: 'btn', onclick: () => setKept(richest.f.id, true) }, 'Zachowaj')))));
    reviewBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  // 2.6 Wtedy i dziś: every whole pass of a song with the band (or of an arrangement in Pracownia) is a take
  const dmy = (t) => { const d = new Date(t * 1000); return `${d.getDate()}.${pad(d.getMonth() + 1)}`; };
  async function loadTakes() {
    let r;
    try { r = await bus.getJSON('/api/takes'); } catch { r = { pieces: [] }; }
    if (!alive) return;
    const ps = r.pieces || [];
    fill(takesBox, ps.length ? el('ul', { class: 'mm-list' }, ps.map((p) => {
      const first = p.takes[0], last = p.takes[p.takes.length - 1];
      return el('li', { class: 'mm-piece' },
        el('b', {}, p.name), el('span', { class: 'muted' }, ` · ${p.takes.length} ${plural(p.takes.length, 'nagranie', 'nagrania', 'nagrań')}: ${p.takes.map((t) => dmy(t.start)).join(', ')}`),
        el('span', { class: 'mm-acts' },
          p.takes.length > 1 ? el('button', { class: 'btn small primary mm-thennow', onclick: () => thenNow(p, first.id, last.id) }, `Porównaj ${dmy(first.start)} z ${dmy(last.start)}`) : null,
          el('button', { class: 'btn small', onclick: () => listen(last.id) }, 'Posłuchaj ostatniego')));
    })) : el('p', { class: 'muted' }, 'Zagraj całą piosenkę z zespołem: nagranie z datą trafi tutaj do porównania.'));
  }
  async function thenNow(p, aId, bId) {
    let a, b;
    try { [a, b] = await Promise.all([bus.getJSON(`/api/fragments/${aId}`), bus.getJSON(`/api/fragments/${bId}`)]); } catch { toast('Nie udało się wczytać nagrań.', 'bad'); return; }
    if (!alive) return;
    const c = compareTakes(a, b);
    fill(reviewBox, el('div', { class: 'rv-card wd-card' },
      el('h2', {}, `${p.name}: wtedy i dziś`),
      el('p', { class: 'muted' }, `Najpierw ${dayWord(dayIso(new Date(a.start * 1000)))}, po 2 sekundach ciszy ${dayWord(dayIso(new Date(b.start * 1000)))}.`),
      el('ul', { class: 'wd-lines' }, c.lines.map((l) => el('li', { class: l.good === true ? 'good' : l.good === false ? 'bad' : '' }, l.text))),
      el('p', { class: 'muted' }, 'Liczby to tylko podpowiedź: słuchaj przede wszystkim, czy dziś brzmi bardziej jak muzyka.')));
    reviewBox.scrollIntoView({ behavior: 'smooth', block: 'start' });
    const both = thenAndNow({ notes: sounding(a.notes, a.pedal).map((n) => [n.p, n.t, Math.min(n.end, n.t + 8) - n.t, n.v]) }, { notes: sounding(b.notes, b.pedal).map((n) => [n.p, n.t, Math.min(n.end, n.t + 8) - n.t, n.v]) });
    const parts = chunkEvents(both.events);
    const t0 = await bus.play(parts[0].events, { lead: 0.3, label: `Wtedy i dziś: ${p.name}` });
    for (const q of parts.slice(1)) bus.play(q.events, { at: t0 + q.offset }).catch(() => {});
    toast(`Gram: najpierw wtedy, potem dziś (${len(both.total)}). Esc zatrzymuje.`);
  }

  loadKept();
  loadTakes().then(async () => {
    // 2.16 Nauka → "Posłuchaj siebie": straight to then and now of that piece
    const want = (ctx.preset || {}).thenNow;
    if (!want || !alive) return;
    let r;
    try { r = await bus.getJSON('/api/takes'); } catch { return; }
    const p = (r.pieces || []).find((x) => x.piece === want);
    if (p && p.takes.length > 1) thenNow(p, p.takes[0].id, p.takes[p.takes.length - 1].id);
  });
  loadDays().then(async () => {
    const p = ctx.preset || {};
    if (p.fragment) openFragment(p.fragment);
    else if (p.review === 'today') {
      let r;
      try { r = await bus.getJSON(`/api/sessions?day=${dayIso(new Date())}`); } catch { r = { sessions: [] }; }
      const last = (r.sessions || []).filter((s) => s.id && s.fragments.length).pop();
      if (last) openSession(last);
      else fill(reviewBox, el('p', { class: 'muted rv-none' }, 'Dziś Trener nie widzi jeszcze twojej gry. Zagraj coś swobodnie i wróć tutaj.'));
    }
  });
  return { destroy() { alive = false; }, onPilot(a) { if (a === 'end') bus.stop(); } };
}
