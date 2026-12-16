// 2.13 Nauka piosenki (wydanie B, N1: akompaniament z akordów). One song, learned in odcinki of 2–4 bars, each
// up a ladder (usłysz → prowadzę → wolno → z zespołem → w tempie → na zimno = złoty), with drzazgi (the transitions
// you stumble on) and a day's session planned by itself; it always ends with the whole song with the band. The
// logic is pure in songlearn.js; here: the map, one task at a time, the band, your keys. Not in the menu:
// Piosenki → "Naucz się" (preset {song}).
// 2.16 (wydanie E): "Dwie ręce" when the pack has a melody (melodia.mid): the Aranżer's easy version (melody in the
// right hand, bass in the left), its own ladder and drzazgi, the hand you do not practise played by Trener; the band
// plays drums only. Koncert (every odcinek in tempo): the whole form of the recording, no lights, Scena, a take and
// discreet applause; the style surprise once everything is golden; "Posłuchaj siebie" when takes are days apart.
// Data: modes.nauka = { song, minutes, songs: { <id>: { chunks, trans, records, tempo, plan, heard, part, hand,
// applause, dwie: { chunks, trans, records, plan, heard } } } }.
import * as bus from '../bus.js';
import * as store from '../store.js';
import { el, fill, toast } from '../ui.js';
import { playEvents } from './common.js';
import { GROOVE } from '../grooves.js';
import { bandSwing } from '../bandfeel.js';
import { songBand, chunkEvents, chordAt } from '../bandplay.js';
import { packFromText, validate, parseKeyName } from '../songpack.js';
import { parseChart, guessKeys, chordObj, STARTERS } from '../songs.js';
import { voicing, keyName } from '../theory.js';
import { parseMidi } from '../arranger.js';
import * as L from '../songlearn.js';

export const id = 'nauka';
const MINUTES = [5, 15, 30];
const KIND_NAME = { listen: 'Posłuchaj całości', cold: 'Zimny start', learn: 'Nowa porcja', splinter: 'Drzazga', mix: 'Przeplatanie', final: 'Finał: całość z zespołem', koncert: 'Koncert' };
const KEYS_CH = 0x92;      // Trener's piano (channel 3): the band's keys, and the hand you do not play
const HANDS = [['obie', 'Obie ręce'], ['prawa', 'Prawa (Trener lewa)'], ['lewa', 'Lewa (Trener prawa)']];
const bars = (n) => `${n} ${n === 1 ? 'takt' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'takty' : 'taktów'}`;
const dmy = (s) => { const d = new Date(s * 1000); return `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`; };

export function mount(stage, ctx) {
  const all = store.mode('nauka');
  all.songs = all.songs || {};
  if (!MINUTES.includes(all.minutes)) all.minutes = 15;
  const pios = store.mode('piosenki');
  const pre = ctx.preset || {};
  const songId = pre.song || all.song || (store.data.songs[0] || STARTERS[0]).id;
  let alive = true, err = '';
  let pack = null, key = null, model = null, cks = [], byId = {}, groove = 'pop', title = '';
  let hands = [];           // 2.16: the two-hand notes (empty = no melody in the pack)
  let handsBad = [];
  let task = null;          // what is being done now (see startStep)
  let run = null;           // one attempt in progress: { gen, kind, ... }
  let gen = 0, raf = 0, lightsUntil = 0;
  let verdict = null;       // { clean, tip, extra, label }
  let selfLink = null;      // "Posłuchaj siebie": { piece, first, last }

  const head = el('header', { class: 'mode-head nl-head' });
  const mapBox = el('div', { class: 'nl-map' });
  const progBox = el('p', { class: 'nl-progress muted' });
  const taskBox = el('section', { class: 'nl-task' });
  fill(stage, head, mapBox, progBox, taskBox);

  const rec = () => {
    const r = (all.songs[songId] = all.songs[songId] || {});
    r.chunks = r.chunks || {}; r.trans = r.trans || {}; r.records = r.records || {};
    return r;
  };
  /** Two hands only when the pack has a melody; else the chords. */
  const handsOn = () => hands.length > 0 && rec().part === 'dwie';
  /** Where the progress of the part you practise lives (each part has its own ladder, drzazgi and plan). */
  const prog = () => {
    const r = rec();
    if (!handsOn()) return r;
    const d = (r.dwie = r.dwie || {});
    d.chunks = d.chunks || {}; d.trans = d.trans || {}; d.records = d.records || {};
    return d;
  };
  const handPick = () => (HANDS.some(([v]) => v === rec().hand) ? rec().hand : 'obie');
  const today = () => store.today();
  const save = () => { all.song = songId; store.save(); };
  const target = () => Math.max(40, Math.min(240, Math.round(rec().tempo || (pack && pack.tempo) || pios.tempo || 100)));
  const chunkRec = (cid) => { const r = prog(); const ch = byId[cid]; r.chunks[cid] = L.reconcile(r.chunks[cid] || L.newChunkRec(ch ? ch.sig : ''), ch || { sig: '' }); return r.chunks[cid]; };
  const latency = () => (Number(store.data.settings.latencyMs) || 0) / 1000;
  const polish = () => store.mode('jam').polish !== false;
  const swingOf = (g, tempo) => (GROOVE[g] ? bandSwing(GROOVE[g], tempo, polish()) : 0);

  // --- the day's plan ---------------------------------------------------------------------------------------------
  function plan(fresh = false) {
    const r = prog();
    if (fresh || !r.plan || r.plan.day !== today() || r.plan.minutes !== all.minutes) {
      r.plan = { day: today(), minutes: all.minutes, i: 0, steps: L.planSession(r, model, cks, { minutes: all.minutes, day: today() }) };
      save();
    }
    return r.plan;
  }
  const step = () => { const p = plan(); return p.steps[p.i] || null; };

  // --- the keys ----------------------------------------------------------------------------------------------------------
  const voiceCache = new Map();
  function voiceOf(gci) {
    if (!voiceCache.has(gci)) {
      let prev = null;
      for (let g = 0; g <= gci; g++) { const v = voicing(chordObj(model.chords[g].c), { prev }); if (!voiceCache.has(g)) voiceCache.set(g, v); prev = voiceCache.get(g); }
    }
    return voiceCache.get(gci);
  }
  const markList = (ps) => ps.map((n) => ({ note: n, text: L.noteName(n) }));
  /** The keys of a chord (Akordy) or the written notes you play in it (Dwie ręce). */
  const chordNotes = (gci) => {
    if (!handsOn()) return voiceOf(gci);
    const c = model.chords[gci];
    return [...new Set(L.notesIn(model, hands, c.start, c.start + c.len, handPick()).map((n) => n.p))];
  };
  function light(gci, on) {
    ctx.keyboard.mark(on || bus.now() < lightsUntil ? markList(chordNotes(gci)) : []);
  }

  // --- one attempt with the band ------------------------------------------------------------------------------------------
  function stopRun(silence = true) {
    gen++;
    cancelAnimationFrame(raf);
    if (run && run.timers) for (const c of run.timers) { try { c(); } catch { /* gone */ } }
    run = null;
    ctx.keyboard.mark([]);
    document.body.classList.toggle('scena', !!store.data.settings.scena);
    if (silence) bus.stop();
  }

  /**
   * The band plays chords gcis; graded = which of them count; lights(gci, k) → show the keys; keysFor(gci) → Trener
   * also plays that chord on its piano (Akordy: the voicing; Dwie ręce: both hands) where you do not play yet.
   * listen: Trener plays your part too (posłuchaj). styleId: another band style for this pass. done(result | null).
   */
  async function bandAttempt({ gcis, graded, tempo, mode = 'rytm', lights = () => false, keysFor = () => false, listen = false, styleId = null, label, done, extraEnd = null, scena = false }) {
    stopRun(false);
    bus.stop();
    if (scena) document.body.classList.add('scena');   // Koncert: big letters, the hands' colours
    const my = gen;
    const g = styleId || groove;
    const two = handsOn();
    const steps = L.bandStepsOf(model, key, gcis);
    const pass = songBand({ key, steps, groove: g, tempo, mode: two ? 'perkusja' : mode, drummer: 3, lead: true, polish: polish() });
    const barSec = pass.lapSeconds / Math.max(1, pass.bars);
    const beatSec = barSec / model.meter;
    const extra = [];
    const notesAt = []; // [{ p, t (s from t0), d, hand, gci, bar }] the written notes in this pass (Dwie ręce)
    pass.chords.forEach((c, k) => {
      const gci = gcis[k], ch = model.chords[gci];
      if (two) {
        for (const n of L.notesIn(model, hands, ch.start, ch.start + ch.len, 'obie')) {
          const t = c.start + (n.b - ch.start * model.meter) * beatSec;
          notesAt.push({ p: n.p, t, d: n.d * beatSec, hand: n.hand, gci, bar: Math.floor(n.b / model.meter) });
        }
      } else if (keysFor(gci)) {
        for (const n of voiceOf(gci)) extra.push({ t: c.start, m: [KEYS_CH, n, 58] }, { t: Math.max(c.start + 0.05, c.end - 0.04), m: [KEYS_CH & 0x8f, n, 0] });
      }
    });
    const mine = (n) => handPick() === 'obie' || (handPick() === 'prawa' ? n.hand === 'R' : n.hand === 'L');
    if (two) {
      // Trener's piano plays what you do not: the other hand, everything where you do not play yet, or all (posłuchaj)
      for (const n of notesAt) if (listen || keysFor(n.gci) || !mine(n)) extra.push({ t: n.t, m: [KEYS_CH, n.p, n.hand === 'R' ? 74 : 62] }, { t: n.t + Math.max(0.06, n.d * 0.92), m: [KEYS_CH & 0x8f, n.p, 0] });
    }
    if (extraEnd) for (const e of extraEnd) extra.push({ ...e, t: pass.seconds + e.t });
    const parts = chunkEvents([...pass.events, ...extra]);
    run = { gen: my, kind: 'band', notes: [], timers: [], beatSec };
    render();
    let t0;
    try { t0 = await playEvents(parts[0].events, { lead: 0.3, label }); } catch { if (my === gen) { stopRun(false); toast('Serwer Trenera nie odpowiada.', 'bad'); render(); } return; }
    if (my !== gen || !alive) return;
    for (const p of parts.slice(1)) playEvents(p.events, { at: t0 + p.offset }).catch(() => {});
    const tl = pass.chords.map((c, k) => ({ gci: gcis[k], text: model.chords[gcis[k]].text, pcs: model.chords[gcis[k]].pcs, start: t0 + c.start, end: t0 + c.end }));
    const written = notesAt.filter(mine).map((n) => ({ ...n, t: t0 + n.t }));
    run.tl = tl;
    run.t0 = t0;
    run.end = t0 + pass.seconds;
    run.tStart = t0 + pass.leadIn;
    run.written = written;
    // for the fake pianist of the e2e tests: what to strike when (bus clock)
    const strikes = two
      ? written.map((n) => ({ start: n.t, end: n.t + n.d, text: L.noteName(n.p), notes: [n.p], graded: graded.has(n.gci) }))
      : tl.map((c) => ({ start: c.start, end: c.end, text: c.text, notes: voiceOf(c.gci), graded: graded.has(c.gci) }));
    taskBox.querySelector('.nl-run')?.setAttribute('data-attempt', JSON.stringify(strikes));
    let last = -2;
    const tick = () => {
      if (my !== gen || !alive || !run) return;
      const k = chordAt(pass.chords, bus.now() - t0);
      if (k !== last) {
        last = k;
        showChord(k >= 0 ? gcis[k] : null, k >= 0 && k + 1 < gcis.length ? gcis[k + 1] : null, k < 0 && bus.now() < run.tStart ? 'Odliczam takt…' : '');
        if (k >= 0) light(gcis[k], lights(gcis[k], k)); else if (bus.now() < run.tStart) light(gcis[0], lights(gcis[0], 0)); else ctx.keyboard.mark([]);
      } else if (k >= 0 && lightsUntil && bus.now() >= lightsUntil && !lights(gcis[k], k)) { lightsUntil = 0; ctx.keyboard.mark([]); }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    run.timers.push(bus.at(run.end + 0.25, () => {
      if (my !== gen || !run) return;
      const tlg = tl.filter((c) => graded.has(c.gci));
      let res = null;
      if (tlg.length && two) res = L.gradeNotes(run.notes, written.filter((n) => graded.has(n.gci)), { beatSec, latency: latency() });
      else if (tlg.length) res = L.grade(run.notes, tl.map((c) => ({ ...c, graded: graded.has(c.gci) })), { beatSec, latency: latency(), swing: swingOf(g, tempo) });
      if (res) { res.tempo = tempo; res.withContext = tlg.length && tl[0].gci !== tlg[0].gci; res.t0 = run.tStart; res.t1 = run.end; res.swing = swingOf(g, tempo); }
      stopRun(false);
      done(res);
    }));
  }

  /** Rung 1 and the splinter drill: no band; Trener waits for each chord (Akordy: 2+ good notes; Dwie ręce: the
   * written notes of each onset). */
  function waitAttempt({ gcis, lights = () => true, done }) {
    stopRun(false);
    bus.stop();
    const my = gen;
    const two = handsOn();
    // what to wait for: one chord, or one onset of written notes
    const items = two
      ? gcis.flatMap((g) => { const c = model.chords[g]; return L.noteGroups(model, L.notesIn(model, hands, c.start, c.start + c.len, handPick())).map((x) => ({ gci: g, ps: x.ps })); })
      : gcis.map((g) => ({ gci: g, ps: voiceOf(g) }));
    if (!items.length) { done(L.gradeWait([])); return; }
    run = { gen: my, kind: 'wait', k: 0, fresh: new Set(), log: [], wrong: 0, since: bus.now(), timers: [] };
    render();
    const show = () => {
      const it = items[run.k];
      showChord(it.gci, items[run.k + 1] ? items[run.k + 1].gci : null, '');
      if (two) { const now = taskBox.querySelector('.nl-now'); if (now) now.textContent = it.ps.map(L.noteName).join(' '); }
      ctx.keyboard.mark(lights(it.gci, run.k) || bus.now() < lightsUntil ? markList(it.ps) : []);
      const now = taskBox.querySelector('.nl-now');
      if (now) { now.setAttribute('data-notes', JSON.stringify(it.ps)); now.setAttribute('data-k', String(run.k)); }
    };
    // the notes of one strike arrive one after another: an item is taken 80 ms after its last note
    let settle = 0;
    run.timers.push(() => clearTimeout(settle));
    const fits = (it, n) => (two ? it.ps.some((p) => (p - n) % 12 === 0) : model.chords[it.gci].pcs.has(n % 12));
    run.note = (e) => {
      if (my !== gen || !run) return;
      if (!e.on) { run.fresh.delete(e.note); return; }
      run.fresh.add(e.note);
      const it = items[run.k];
      if (!fits(it, e.note)) { run.wrong++; say(two ? `${L.noteName(e.note)}: tu ${it.ps.map(L.noteName).join(' ')}.` : `${L.noteName(e.note)} nie pasuje do ${model.chords[it.gci].text}.`, 'bad'); return; }
      clearTimeout(settle);
      settle = setTimeout(() => accept(it), 80);
    };
    const accept = (it) => {
      if (my !== gen || !run || items[run.k] !== it) return;
      const ok = two ? L.groupJudge(run.fresh, it.ps) === 'ok' : L.waitJudge(run.fresh, model.chords[it.gci].pcs) === 'ok';
      if (!ok) return;
      const now = bus.now();
      run.log.push({ gci: it.gci, text: model.chords[it.gci].text, wrong: run.wrong, wait: run.k ? now - run.since : 0 });
      run.wrong = 0; run.since = now; run.fresh = new Set(); run.k++;
      if (run.k >= items.length) { const res = L.gradeWait(run.log); stopRun(false); done(res); return; }
      say('');
      show();
    };
    show();
  }

  // --- the task: what is being done now -----------------------------------------------------------------------------
  /** A task from a plan step (or a click on the map: free practice of one odcinek). */
  function startStep(s, free = false) {
    stopRun();
    verdict = null;
    task = s ? { ...s, free, attempts: 0, j: 0, reps: 0, done: false } : null;
    // a drzazga that already went out (played clean since the plan was made) has nothing left to do
    if (task && task.kind === 'splinter' && !L.splinters(prog().trans, model).some((x) => x.gci === task.gci)) { task.done = true; verdict = { clean: true, label: 'Zgaszona', tip: 'Ta drzazga już nie boli: grałeś to przejście czysto.' }; }
    render();
  }
  const chunkOfTask = () => (!task ? null : task.kind === 'mix' ? byId[task.chunks[task.j]] : byId[task.chunk]);

  /** The rung an attempt is played at, and whether it is the honest cold one. */
  function rungFor(ch) {
    const r = chunkRec(ch.id);
    const cold = r.gold ? L.goldDue(r, today()) && L.isCold(r, today()) : r.rung === 5 && L.isCold(r, today());
    if (task.kind === 'mix') return { rung: Math.max(3, Math.min(4, r.rung)), cold: false };
    if (task.kind === 'cold' || r.rung >= 5 || r.gold) return { rung: 5, cold };
    return { rung: r.rung, cold: false };
  }
  const tempoAt = (rung) => Math.max(40, Math.round(target() * L.RUNGS[Math.min(5, rung)].tempo));

  function play() {
    if (!model) return;
    if (!task) { startStep({ kind: 'final' }, true); }
    verdict = null;
    if (task.done) { nextStep(); return; }
    const k = task.kind;
    if (k === 'listen') {
      const gcis = model.chords.map((c) => c.gci);
      return bandAttempt({ gcis, graded: new Set(), tempo: target(), mode: 'calosc', listen: true, lights: () => true, label: `Nauka: ${title}`, done: () => afterListen(cks) });
    }
    if (k === 'final') return playFinal();
    if (k === 'koncert') return playKoncert();
    if (k === 'splinter') return playSplinter();
    const ch = chunkOfTask();
    if (!ch) { task.done = true; render(); return; }
    const { rung, cold } = rungFor(ch);
    if (rung === 5 && !cold) {
      task.done = true;
      verdict = { clean: true, label: 'Umiesz', tip: chunkRec(ch.id).gold ? 'Ten odcinek jest złoty. Wróci sam, kiedy przyjdzie czas.' : 'Ten odcinek już umiesz w tempie. Na zimno: jutro, pierwszy raz, bez rozgrzewki.' };
      render();
      return;
    }
    const label = `Nauka: ${title}, ${L.chunkName(ch, model)}`;
    if (rung === 0) return bandAttempt({ gcis: ch.chords, graded: new Set(), tempo: target(), mode: 'calosc', listen: true, lights: () => true, label, done: () => afterListen([ch]) });
    if (rung === 1) return waitAttempt({ gcis: ch.chords, done: (res) => afterChunk(ch, res, false) });
    const span = L.attemptSpan(model, ch, rung);
    bandAttempt({ gcis: span.gcis, graded: span.graded, tempo: tempoAt(rung), label,
      lights: (g, idx) => rung === 2 && g === ch.chords[0] && idx <= span.gcis.indexOf(ch.chords[0]),
      done: (res) => afterChunk(ch, res, cold) });
  }

  function afterListen(list) {
    const r = prog();
    r.heard = true;
    for (const ch of list) { const x = L.ladderStep(chunkRec(ch.id), { heard: true }, { day: today() }); r.chunks[ch.id] = x.rec; }
    task.attempts++;
    if (task.kind === 'listen') task.done = true;
    verdict = { clean: true, label: 'Usłyszane', tip: list.length > 1 ? 'Piosenka jest w uchu. Teraz po kawałku.' : handsOn() ? 'Teraz ty, dźwięk po dźwięku.' : 'Teraz ty, akord po akordzie.' };
    save();
    render();
  }

  function record(res) {
    const r = prog();
    r.trans = L.noteTrans(r.trans, res, today());
    if (res.clean && res.tempo) {
      const was = r.records.tempo || 0;
      if (res.tempo > was) { r.records.tempo = res.tempo; if (was) return `Rekord: ${res.tempo} BPM, było ${was}.`; }
    }
    return '';
  }

  function afterChunk(ch, res, cold) {
    if (!res) return;
    const r = prog();
    const { rung } = rungFor(ch);
    const before = chunkRec(ch.id);
    const x = L.ladderStep(before, res, { day: today(), cold });
    r.chunks[ch.id] = x.rec;
    const rec2 = rung >= 3 ? record(res) : (r.trans = L.noteTrans(r.trans, res, today()), '');
    task.attempts++;
    const words = {
      up: `Szczebel w górę: ${L.RUNGS[x.rec.rung].name}.`, down: `Krok niżej: ${L.RUNGS[x.rec.rung].name}. Spokojnie, to normalne.`,
      gold: 'Złoty odcinek! Zagrany na zimno.', kept: 'Dalej złoty.', faded: 'Przygasł: wraca do grania w tempie.',
    };
    if (x.change === 'up' || x.change === 'gold') toast(words[x.change], 'good');
    if (rec2) toast(rec2, 'good');
    if (x.change === 'up' && L.koncertOpen(prog(), cks) && !r.records.koncertSaid) { r.records.koncertSaid = today(); toast('Każdy odcinek w tempie: Koncert otwarty.', 'good'); }
    verdict = { clean: res.clean, tip: res.tip, extra: [x.change && words[x.change], rec2].filter(Boolean).join(' '), res };
    if (task.kind === 'mix') { task.j++; if (task.j >= task.chunks.length) task.done = true; }
    else if (task.kind === 'cold') task.done = true;
    else if (x.rec.rung >= 5 || task.attempts >= 30) task.done = true;   // a long evening on one odcinek: time for something else
    save();
    render();
  }

  // --- drzazga: two chords in a loop, then with the band in context -------------------------------------------------
  function playSplinter() {
    const to = model.chords[task.gci];
    const from = model.chords[task.gci > 0 ? task.gci - 1 : model.chords.length - 1];
    if (task.reps < 5) {
      const lit = task.reps < 2;
      return waitAttempt({ gcis: [from.gci, to.gci], lights: () => lit, done: (res) => {
        task.reps = res.clean ? task.reps + 1 : 0;
        verdict = { clean: res.clean, tip: res.clean ? `${task.reps} z 5 czysto${task.reps === 2 ? ': teraz bez świateł' : ''}.` : res.tip };
        if (task.reps < 5) setTimeout(() => { if (alive && task && task.kind === 'splinter' && !run) play(); }, 700);
        render();
      } });
    }
    // the bar before and the bar after, in the odcinek's tempo
    const bar0 = Math.floor(from.start), bar1 = Math.ceil(to.start + to.len);
    const gcis = L.chordsIn(model, Math.max(0, bar0 - (from.gci === to.gci - 1 ? 0 : 1)), Math.min(model.bars, bar1)).map((c) => c.gci);
    if (!gcis.length || to.gci < from.gci) gcis.splice(0, gcis.length, from.gci, to.gci);
    bandAttempt({ gcis, graded: new Set([to.gci]), tempo: tempoAt(3), label: `Nauka: ${title}, drzazga`, done: (res) => {
      task.attempts++;
      const r = prog();
      if (res && res.entries.find((e) => e.gci === to.gci && e.kind === 'ok') && !res.wrongNotes.length) {
        r.trans = L.fixSplinter(r.trans, to.gci);
        task.done = true;
        toast(`Drzazga zgaszona: ${from.text} → ${to.text}.`, 'good');
        verdict = { clean: true, tip: `${from.text} → ${to.text} siedzi. W kontekście też.` };
      } else {
        task.reps = 3;
        if (task.attempts >= 3) task.done = true;
        verdict = { clean: false, tip: res ? res.tip : '', extra: task.done ? 'Wróci jutro. Wystarczy na dziś.' : 'Jeszcze dwa razy w kółko i znów z zespołem.' };
      }
      save();
      render();
    } });
  }

  // --- finał: the whole song with the band; where you do not play yet, the band plays the keys ------------------------
  const known = (g) => { const ch = cks.find((c) => c.chords.includes(g)); const r = ch && prog().chunks[ch.id]; return !!r && (r.rung >= 3 || r.gold); };
  function playFinal() {
    const gcis = model.chords.map((c) => c.gci);
    const graded = new Set(gcis.filter(known));
    // 2.16: everything golden: once, the band plays it in another style (same meter), you play the same
    const r0 = prog();
    let styleId = null;
    if (L.allGold(r0, cks) && !r0.records.surprise) {
      styleId = L.surpriseStyle(groove);
      if (styleId) { r0.records.surprise = { day: today(), style: styleId }; toast(`Niespodzianka: dziś zespół gra w stylu ${GROOVE[styleId].name}. Ty grasz to samo.`, 'good'); save(); }
    }
    bandAttempt({ gcis, graded, tempo: target(), styleId, label: `Nauka: ${title}, całość`,
      lights: () => false, keysFor: (g) => !known(g),
      done: (res) => {
        const r = prog();
        task.attempts++;
        task.done = true;
        if (!res) { verdict = { clean: true, label: 'Posłuchane', tip: 'Zespół zagrał całość. Jutro zagrasz w niej więcej.' }; save(); render(); return; }
        const rec2 = record(res);
        const entries = model.chords.map((c) => res.entries.find((e) => e.gci === c.gci) || { gci: c.gci, kind: 'stop' });
        const longest = L.longestRun(entries, model);
        const msgs = [];
        if (longest > (r.records.longest || 0)) { if (r.records.longest) msgs.push(`Najdłużej bez zatrzymania: ${bars(longest)} (było ${bars(r.records.longest)}).`); r.records.longest = longest; }
        if (rec2) msgs.push(rec2);
        const whole = graded.size === gcis.length && res.stops === 0;
        if (whole && !r.records.whole) {
          r.records.whole = today();
          msgs.unshift('Pierwszy raz całość bez zatrzymania! Nagranie jest w Mojej muzyce → Wtedy i dziś.');
          saveTake(res, `nauka:${songId}`, title);
        } else if (whole) saveTake(res, `nauka:${songId}`, title);
        for (const m of msgs) toast(m, 'good');
        verdict = { clean: res.clean, tip: graded.size < gcis.length ? `${res.clean ? 'Twoje odcinki czysto.' : res.tip} Resztę zagrał zespół.` : res.tip, extra: msgs.join(' '), res };
        save();
        render();
      } });
  }
  async function saveTake(res, piece, name) {
    await bus.postJSON('/api/takes', { piece, name, t0: res.t0, t1: res.t1, meta: { bpm: res.tempo, beat0: res.t0, swing: res.swing || 0 } }).catch(() => null);
  }

  // --- Koncert: the whole form of the recording, no lights, Scena, a take, applause -----------------------------------------
  const APPLAUSE = [[0, 49, 92], [0, 36, 80], [0.18, 50, 70], [0.3, 48, 72], [0.42, 45, 76], [0.56, 43, 80], [0.72, 49, 100], [0.72, 36, 90], [0.72, 57, 84]];
  function playKoncert() {
    const fc = L.formChords(pack, model);
    const gcis = fc.map((x) => x.gci);
    const r = rec();
    const applause = r.applause !== false ? APPLAUSE.flatMap(([t, n, v]) => [{ t: t + 0.15, m: [0x99, n, v] }, { t: t + 0.35, m: [0x89, n, 0] }]) : null;
    bandAttempt({ gcis, graded: new Set(gcis), tempo: target(), lights: () => false, label: `Koncert: ${title}`, extraEnd: applause, scena: true,
      done: (res) => {
        task.attempts++;
        task.done = true;
        const p = prog();
        if (!res) { verdict = { clean: true, label: 'Koncert', tip: '' }; render(); return; }
        saveTake(res, `koncert:${songId}`, `${title} (koncert)`);
        p.records.koncert = { day: today(), stops: res.stops, tempo: res.tempo };
        record(res);
        const entries = gcis.map((g) => ({ gci: g, kind: (res.entries.find((e) => e.gci === g) || {}).kind || 'ok' }));
        const stops = entries.filter((e) => e.kind === 'stop').length;
        verdict = { clean: stops === 0, label: 'Koncert', tip: stops === 0 ? 'Cała piosenka, od pierwszego do ostatniego taktu, bez zatrzymania. Brawo.' : `Zagrane do końca. Zatrzymania: ${stops}.`, extra: 'Nagranie jest w Mojej muzyce → Wtedy i dziś.', res };
        save();
        render();
      } });
  }

  function nextStep() {
    const p = plan();
    if (task && !task.free) p.i = Math.min(p.steps.length, p.i + 1);
    save();
    startStep(p.steps[p.i] || null);
  }

  // --- drawing -------------------------------------------------------------------------------------------------------
  function say(text, kind = '') {
    const box = taskBox.querySelector('.nl-say');
    if (box) { box.textContent = text; box.className = `nl-say ${kind}`; }
  }
  function showChord(gci, next, msg) {
    const now = taskBox.querySelector('.nl-now');
    const nx = taskBox.querySelector('.nl-next');
    if (now) now.textContent = gci == null ? (msg || '·') : model.chords[gci].text;
    if (nx) nx.textContent = next != null ? `potem ${model.chords[next].text}` : '';
    for (const b of mapBox.querySelectorAll('.nl-bar.now')) b.classList.remove('now');
    if (gci != null) { const b = mapBox.querySelector(`.nl-bar[data-bar="${Math.floor(model.chords[gci].start + 1e-6)}"]`); if (b) b.classList.add('now'); }
  }

  function renderMap() {
    const ms = L.mapState(prog(), model, cks);
    const splinterBars = new Map(ms.marks.map((m) => [m.bar, m]));
    const cur = chunkOfTask();
    fill(mapBox, model.sections.map((s, si) => el('div', { class: 'nl-sec' },
      el('div', { class: 'nl-sec-name' }, s.name),
      el('div', { class: 'nl-bars' }, ms.bars.filter((b) => b.si === si).map((b) => {
        const ch = byId[b.chunk];
        const sp = splinterBars.get(b.bar);
        const chordsHere = L.chordsIn(model, b.bar, b.bar + 1).map((c) => c.text).join(' ');
        return el('button', {
          class: `nl-bar st-${b.state} r${b.rung}${sp ? ' splinter' : ''}${cur && cur.id === b.chunk ? ' cur' : ''}${b.bar === ch.from ? ' first' : ''}`,
          'data-bar': String(b.bar), 'data-chunk': b.chunk, 'data-state': b.state,
          style: sp ? `--sp: ${Math.round((model.chords[sp.gci].start - b.bar) * 100)}%` : null,
          title: `${chordsHere} · ${L.chunkName(ch, model)} · ${b.state === 'gold' ? 'złoty' : L.RUNGS[Math.min(5, b.rung)].name}${sp ? ` · drzazga ${sp.from} → ${sp.to}` : ''}`,
          onclick: () => { if (run) stopRun(); startStep({ kind: 'learn', chunk: b.chunk }, true); },
        }, el('span', {}, chordsHere));
      })))));
    fill(progBox, L.progressLine(prog(), cks, target()));
  }

  function taskWords() {
    if (!task) return { what: 'Sesja na dziś zrobiona.', how: 'Możesz zagrać całość jeszcze raz albo kliknąć takt na mapie i ćwiczyć, co chcesz.' };
    if (task.kind === 'listen') return { what: 'Posłuchaj całości z zespołem.', how: 'Bez grania. Klawisze świecą, żeby piosenka była w uchu.' };
    if (task.kind === 'final') return { what: 'Całość z zespołem.', how: 'Grasz tam, gdzie umiesz. Gdzie jeszcze nie, zespół gra za ciebie.' };
    if (task.kind === 'koncert') return { what: 'Koncert.', how: 'Cała piosenka jak na płycie, bez świateł i bez podpowiedzi. Nagrywam. Graj do końca, cokolwiek się stanie.' };
    if (task.kind === 'splinter') {
      const to = model.chords[task.gci], from = model.chords[task.gci > 0 ? task.gci - 1 : model.chords.length - 1];
      return { what: `Drzazga: ${from.text} → ${to.text}.`, how: task.reps < 5 ? `${handsOn() ? 'To przejście' : 'Te dwa akordy'} w kółko, aż 5 razy czysto (${task.reps} z 5)${task.reps < 2 ? ', najpierw ze światłami' : ', bez świateł'}.` : 'Teraz z zespołem: takt przed i takt po.' };
    }
    const ch = chunkOfTask();
    if (!ch) return { what: '', how: '' };
    const { rung, cold } = rungFor(ch);
    const pre2 = task.kind === 'cold' ? 'Zimny start: ' : task.kind === 'mix' ? `Przeplatanie ${task.j + 1} z ${task.chunks.length}: ` : '';
    const r = chunkRec(ch.id);
    if (r.gold && !cold) return { what: `${pre2}${L.chunkName(ch, model)}`, how: 'Złoty odcinek. Wróci sam, kiedy przyjdzie pora na powtórkę.' };
    const say1 = handsOn() && rung === 1 ? 'Graj dźwięk po dźwięku. Czekam na każdy, światła świecą.' : L.RUNGS[rung].say;
    return { what: `${pre2}${L.chunkName(ch, model)}`, how: rung === 5 && !cold ? 'Już w tempie. Złoty będzie po zimnym starcie jutro.' : `${L.RUNGS[rung].name}${rung >= 1 && rung <= 4 ? ` (${r.streak} z ${L.RUNGS[rung].need})` : ''}: ${say1}${rung >= 2 ? ` Tempo ${tempoAt(rung)}.` : ''}` };
  }

  function partRow() {
    if (!hands.length) return null;
    const r = rec();
    const setPart = (v) => { if ((r.part || 'akomp') === v) return; stopRun(); r.part = v; save(); startStep(plan().steps[plan().i] || null); };
    return el('div', { class: 'nl-parts' },
      el('div', { class: 'seg-ctl small nl-part', role: 'radiogroup', 'aria-label': 'Co grasz' },
        [['akomp', 'Akordy'], ['dwie', 'Dwie ręce']].map(([v, t]) => el('button', { class: (r.part || 'akomp') === v ? 'on' : '', role: 'radio', 'aria-checked': String((r.part || 'akomp') === v), onclick: () => setPart(v) }, t))),
      handsOn() ? el('div', { class: 'seg-ctl small nl-hand', role: 'radiogroup', 'aria-label': 'Którą ręką' },
        HANDS.map(([v, t]) => el('button', { class: handPick() === v ? 'on' : '', role: 'radio', 'aria-checked': String(handPick() === v), title: v === 'obie' ? 'Grasz obie ręce' : 'Trener gra drugą rękę na swoim pianinie',
          onclick: () => { if (handPick() === v) return; stopRun(); r.hand = v; save(); render(); } }, t))) : null,
      handsOn() && handsBad.length ? el('span', { class: 'muted small', title: handsBad.slice(0, 3).join('; ') }, 'Uwaga: wersja na dwie ręce ma miejsca poza twoimi granicami.') : null);
  }

  function render() {
    if (!alive) return;
    if (err) { fill(head, el('h1', {}, 'Nauka piosenki')); fill(taskBox, el('p', { class: 'bad' }, err), el('button', { class: 'btn', onclick: () => ctx.go && ctx.go('piosenki') }, 'Wróć do Piosenek')); return; }
    if (!model) { fill(head, el('h1', {}, 'Nauka piosenki'), el('p', { class: 'muted' }, 'Wczytuję piosenkę…')); return; }
    const p = plan();
    const open = L.koncertOpen(prog(), cks);
    const r = rec();
    fill(head,
      el('div', { class: 'mode-title' }, el('h1', {}, title),
        el('p', { class: 'nl-today' }, L.todayLine(p.steps.slice(p.i), model, cks))),
      el('div', { class: 'nl-controls' },
        partRow(),
        el('div', { class: 'seg-ctl small nl-minutes', role: 'radiogroup', 'aria-label': 'Długość sesji' },
          MINUTES.map((m) => el('button', { class: all.minutes === m ? 'on' : '', role: 'radio', 'aria-checked': String(all.minutes === m), title: 'Długość sesji dnia',
            onclick: () => { if (all.minutes === m) return; stopRun(); all.minutes = m; plan(true); startStep(step()); } }, `${m} min`))),
        el('div', { class: 'nl-koncert-row' },
          el('button', { class: `btn small nl-koncert${open ? ' open' : ''}`, disabled: !open, title: open ? 'Cała piosenka jak na płycie, bez świateł, z nagraniem' : 'Otworzy się, gdy każdy odcinek zagrasz w tempie',
            onclick: () => { stopRun(); startStep({ kind: 'koncert' }, true); } }, open ? 'Koncert' : 'Koncert (jeszcze zamknięty)'),
          open ? el('label', { class: 'nl-applause muted small' }, el('input', { type: 'checkbox', checked: r.applause !== false, onchange: (e) => { r.applause = e.target.checked; save(); } }), ' oklaski') : null),
        selfLink ? el('button', { class: 'linkish nl-self', onclick: () => ctx.go && ctx.go('muzyka', { preset: { thenNow: selfLink.piece } }) }, `Posłuchaj siebie: ${dmy(selfLink.first)} i ${dmy(selfLink.last)}`) : null));
    renderMap();
    const w = taskWords();
    const n = p.steps.length;
    const playing = !!run;
    fill(taskBox,
      el('div', { class: 'nl-step muted' }, task && !task.free ? `Krok ${Math.min(p.i + 1, n)} z ${n} · ${KIND_NAME[task.kind]}` : task ? (task.kind === 'koncert' ? 'Koncert' : 'Wolny wybór (klik na mapie)') : `${n} z ${n} · koniec planu`),
      el('h2', { class: 'nl-what' }, w.what),
      el('p', { class: 'nl-how' }, w.how),
      el('div', { class: `nl-run${playing ? ' on' : ''}` },
        el('div', { class: 'nl-now' }, playing ? '' : firstChord()), el('div', { class: 'nl-next muted' }, playing ? '' : firstChord() ? (handsOn() ? 'pierwsze dźwięki' : 'pierwszy akord') : '')),
      el('p', { class: 'nl-say' }, ''),
      verdict ? el('div', { class: `nl-verdict ${verdict.clean ? 'good' : 'try'}` },
        el('b', {}, verdict.label || (verdict.clean ? 'Czysto' : 'Jeszcze nie')), verdict.tip && verdict.tip !== 'Czysto.' ? el('span', {}, ` ${verdict.tip}`) : null,
        verdict.extra ? el('p', { class: 'nl-extra' }, verdict.extra) : null) : null,
      task && task.kind === 'splinter' && !handsOn() && L.splinters(prog().trans, model).find((s) => s.gci === task.gci && s.stubborn)
        ? el('button', { class: 'pick small', onclick: () => showComfy() }, 'Pokaż wygodny układ') : null,
      task && task.done ? el('p', { class: 'nl-nextstep' }, nextWords()) : null,
      verdict && verdict.res ? el('details', { class: 'nl-more' }, el('summary', {}, 'Szczegóły'),
        el('p', { class: 'muted' }, `Złe dźwięki: ${verdict.res.wrong} · spóźnione: ${verdict.res.late} · zatrzymania: ${verdict.res.stops}${verdict.res.missed != null ? ` (brakujące dźwięki: ${verdict.res.missed})` : ` · poza siatką: ${verdict.res.offgrid}`}${verdict.res.tempo ? ` · tempo ${verdict.res.tempo}` : ''}`)) : null);
    ctx.dock(dock());
  }
  function firstChord() {
    if (!task) return '';
    const first = (g) => (handsOn() ? chordNotes(g).slice(0, 3).map(L.noteName).join(' ') : model.chords[g].text);
    if (task.kind === 'splinter') { const g = task.gci > 0 ? task.gci - 1 : model.chords.length - 1; return model.chords[g] ? first(g) : ''; }
    const ch = chunkOfTask();
    return ch ? first(ch.chords[0]) : ['listen', 'final', 'koncert'].includes(task.kind) ? model.chords[0].text : '';
  }
  function nextWords() {
    const p = plan();
    if (task && task.free) return 'Dalej: wróć do planu dnia.';
    const nx = p.steps[p.i + 1];
    return nx ? `Dalej: ${KIND_NAME[nx.kind]}.` : 'To był ostatni krok. Dobra robota na dziś.';
  }
  function showComfy() {
    const to = model.chords[task.gci], from = model.chords[task.gci > 0 ? task.gci - 1 : model.chords.length - 1];
    const a = voicing(chordObj(from.c)), b = voicing(chordObj(to.c), { prev: a });
    ctx.keyboard.mark([...a.map((n) => ({ note: n, text: L.noteName(n), dim: true })), ...b.map((n) => ({ note: n, text: L.noteName(n) }))]);
    say(`Wygodnie: ${from.text} ${a.map(L.noteName).join(' ')} → ${to.text} ${b.map(L.noteName).join(' ')} (ręka prawie stoi).`);
  }

  function dock() {
    const playing = !!run;
    const doneNow = task && task.done;
    const main = el('button', { class: `btn ${doneNow ? '' : 'primary'} nl-play`, onclick: () => { if (run) { stopRun(); render(); } else play(); } },
      playing ? '■ Stop' : !task ? '▶ Całość jeszcze raz' : task.attempts || verdict ? '▶ Jeszcze raz' : '▶ Zaczynamy');
    const next = el('button', { class: `btn ${doneNow ? 'primary' : ''} nl-nextbtn`, title: 'Następny punkt planu (C59)', onclick: () => { stopRun(); nextStep(); } }, 'Dalej ›');
    const listen = el('button', { class: 'btn nl-listen', title: 'Posłuchaj odcinka z zespołem (C56)', onclick: () => listenNow() }, 'Posłuchaj');
    const tm = el('span', { class: 'nl-tempo' },
      el('button', { class: 'btn small', title: 'Wolniej', onclick: () => setTempo(-4) }, '−'),
      el('b', { title: 'Tempo piosenki (cel)' }, `${target()}`),
      el('button', { class: 'btn small', title: 'Szybciej', onclick: () => setTempo(4) }, '+'));
    return el('div', { class: 'play-row nl-dock' }, listen, main, next, tm);
  }
  function setTempo(d) { rec().tempo = Math.max(40, Math.min(240, target() + d)); save(); render(); }
  function listenNow() {
    if (run) { stopRun(); render(); return; }
    const ch = chunkOfTask();
    const gcis = ch ? ch.chords : task && task.kind === 'splinter' ? [task.gci > 0 ? task.gci - 1 : model.chords.length - 1, task.gci] : model.chords.map((c) => c.gci);
    bandAttempt({ gcis, graded: new Set(), tempo: tempoAt(ch ? Math.max(2, chunkRec(ch.id).rung) : 4), mode: 'calosc', listen: true, lights: () => true, label: `Nauka: ${title}`, done: () => render() });
  }

  // --- the song -----------------------------------------------------------------------------------------------------
  async function loadMelody(slug) {
    if (!pack.melody) return;
    try {
      const r = await fetch(`/api/song-pack-file?slug=${encodeURIComponent(slug)}&name=melodia.mid`);
      if (!r.ok) return;
      const midi = parseMidi(new Uint8Array(await r.arrayBuffer()));
      const mel = L.melodyFromMidi(model, midi, pack.melody);
      const h = L.handsOf(model, mel, { bpm: target() });
      hands = h.notes;
      handsBad = h.bad;
    } catch { hands = []; }
  }
  async function loadSelf() {
    try {
      const r = await bus.getJSON('/api/takes');
      const ps = (r.pieces || []).filter((p) => p.piece === `nauka:${songId}` || p.piece === `koncert:${songId}`);
      const takes = ps.flatMap((p) => p.takes.map((t) => ({ ...t, piece: p.piece }))).sort((a, b) => a.start - b.start);
      if (takes.length < 2) return;
      const first = takes[0], last = takes[takes.length - 1];
      if (last.start - first.start < 3 * 86400) return;    // days apart: your progress heard with your own ears
      const piece = ps.find((p) => p.takes.length > 1 && p.takes[p.takes.length - 1].start - p.takes[0].start >= 3 * 86400);
      if (!piece || !alive) return;
      selfLink = { piece: piece.piece, first: piece.takes[0].start, last: piece.takes[piece.takes.length - 1].start };
      render();
    } catch { /* no server: no link */ }
  }
  async function load() {
    try {
      if (String(songId).startsWith('pack:')) {
        const r = await fetch(`/api/song-pack?slug=${encodeURIComponent(songId.slice(5))}`);
        const p = r.ok ? await r.json() : null;
        if (!p || p.error || !validate(p).ok) { err = 'Tej paczki nie da się wczytać.'; render(); return; }
        pack = p; key = parseKeyName(p.key); title = p.title;
        groove = GROOVE[(pios.meta || {})[songId]?.style] ? pios.meta[songId].style : GROOVE[p.style] ? p.style : 'pop';
      } else {
        const song = store.data.songs.find((s) => s.id === songId) || STARTERS.find((s) => s.id === songId);
        if (!song) { err = 'Nie ma tej piosenki. Wybierz ją w Piosenkach.'; render(); return; }
        pack = packFromText(song);
        const g = guessKeys(parseChart(song.text).chords)[0];
        key = g ? g.key : parseKeyName('C major');
        title = song.title || 'Piosenka';
        const st = (pios.meta || {})[songId] || {};
        groove = GROOVE[st.style] ? st.style : GROOVE[pios.bandStyle] ? pios.bandStyle : 'pop';
      }
      if (!alive) return;
      model = L.learnModel(pack);
      if (!model.chords.length) { err = 'W tej piosence nie ma akordów do nauki.'; render(); return; }
      cks = L.chunks(model);
      byId = Object.fromEntries(cks.map((c) => [c.id, c]));
      if (String(songId).startsWith('pack:')) await loadMelody(songId.slice(5));
      if (!alive) return;
      all.song = songId;
      save();
      const p = plan();
      if (pre.chunk && byId[pre.chunk]) startStep({ kind: 'learn', chunk: pre.chunk }, true); else startStep(p.steps[p.i] || null);
      if (key) setTimeout(() => alive && say(`${keyName(key, true)} · ${GROOVE[groove] ? GROOVE[groove].name : groove}`), 0);
      loadSelf();
    } catch (e) { console.error(e); err = 'Serwer Trenera nie odpowiada.'; render(); }
  }
  render();
  load();

  return {
    onNote(e) {
      if (!run) return;
      if (run.kind === 'wait') { run.note(e); return; }
      if (e.on && run.notes.length < 4000) run.notes.push({ t: typeof e.ts === 'number' && Math.abs(e.ts - bus.now()) < 5 ? e.ts : bus.now(), note: e.note });
    },
    pilotLabels: () => ['Posłuchaj', 'Jeszcze raz', 'Światła na 4 s', 'Dalej', 'Stop'],
    onPilot(act) {
      if (!model) return;
      if (act === 'start') listenNow();
      if (act === 'repeat') { if (!run) play(); }
      if (act === 'hint' && !(task && task.kind === 'koncert')) {
        lightsUntil = bus.now() + 4;
        const k = run && run.tl ? chordAt(run.tl.map((c, i) => ({ k: i, start: c.start, end: c.end })), bus.now()) : -1;
        const g = run && run.tl && k >= 0 ? run.tl[k].gci : run && run.kind === 'wait' ? null : chunkOfTask()?.chords[0];
        if (g != null) light(g, true);
        else if (run && run.kind === 'wait') { const nowEl = taskBox.querySelector('.nl-now'); const notes = nowEl && nowEl.dataset.notes ? JSON.parse(nowEl.dataset.notes) : []; ctx.keyboard.mark(markList(notes)); }
      }
      if (act === 'pause') { stopRun(); nextStep(); }
      if (act === 'end') { stopRun(); render(); }
    },
    destroy() { alive = false; stopRun(false); ctx.keyboard.mark([]); },
  };
}
