// Granie (2.3, C5): the first screen and the main place. Nothing to decide before the first note:
// a mirror of what you hold (big, readable from a metre away), one "Zespół" button, a quiet "Ostatnio" line that
// goes away when you play, and after two minutes of silence a quiet button for the session's review (never a pop-up:
// decision 08.12, "Przegląd na żądanie"). The band is the Jam, mounted compact: every Jam setting is still there,
// in the bar or under "Więcej".
import * as store from '../store.js';
import { MODES } from '../store.js';
import * as bus from '../bus.js';
import { el, fill } from '../ui.js';
import { getKey } from '../key.js';
import { keyName } from '../theory.js';
import { mirrorOf, keyFromRecent } from '../mirror.js';
import { mount as jamMount } from './jam.js';
import { estimateTempo } from '../spartito/notes.js';

export { mirrorOf, keyFromRecent };
const QUIET_FOR_REVIEW = 120;      // seconds of silence after real playing
const MIN_NOTES_FOR_REVIEW = 30;

export function mount(stage, ctx) {
  const jamSt = store.mode('jam');
  jamSt.keyPicked = false;                       // each visit: the band follows what you play until you pick a key
  const held = new Set();
  const sustained = new Set();
  let pedal = false;
  const recent = [];                             // {pc, t, at} of your notes
  let notesHere = 0, lastNote = 0, reviewShown = false;

  const big = el('div', { class: 'gr-big' }, 'Zagraj cokolwiek');
  const nums = el('div', { class: 'gr-nums' });
  const small = el('div', { class: 'gr-small' });
  const lastLine = el('div', { class: 'gr-last' });
  const reviewBtn = el('button', { class: 'btn gr-review', hidden: true, onclick: () => ctx.go && ctx.go('muzyka', { preset: { review: 'today' } }) }, 'Przegląd tej sesji');
  const top = el('div', { class: 'granie' },
    lastLine,
    el('div', { class: 'gr-mirror', 'aria-live': 'polite' }, big, nums, small),
    el('div', { class: 'gr-after' }, reviewBtn));

  function renderMirror() {
    const key = getKey();
    const m = mirrorOf(new Set([...held, ...sustained]), key);
    const t = recent.length >= 8 ? estimateTempo(recent.slice(-40).map((x) => [x.p, x.at, 0.2, 80])) : null;
    small.textContent = `${keyName(key, true)}${t ? ` · około ${t} BPM` : ''}`;
    if (!m) { if (!notesHere) big.textContent = 'Zagraj cokolwiek'; fill(nums); return; }
    big.textContent = m.name;
    fill(nums, el('span', { class: 'gr-num' }, m.number), m.nums.map((x) => el('span', {}, x)));
  }

  // "Ostatnio": one quiet line, a click goes back exactly there; it disappears when you play
  (async () => {
    const parts = [];
    try {
      const r = await bus.getJSON('/api/fragments?kept=1');
      const f = (r.fragments || [])[0];
      if (f) {
        const d = new Date(f.start * 1000);
        parts.push(el('button', { class: 'linkish', onclick: () => ctx.go && ctx.go('muzyka', { preset: { fragment: f.id } }) }, `${f.name || 'fraza'} z ${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} (zachowana)`));
      }
    } catch { /* no server: no line */ }
    const last = (store.data.modes.start || {}).last;
    if (last && last.view && MODES[last.view] && !['granie', 'start', 'jam'].includes(last.view)) parts.push(el('button', { class: 'linkish', onclick: () => ctx.go && ctx.go(last.view) }, MODES[last.view].title));
    if (parts.length && !notesHere) fill(lastLine, el('span', { class: 'muted' }, 'Ostatnio: '), parts.flatMap((p, i) => (i ? [' · ', p] : [p])));
  })();

  const quiet = setInterval(() => {
    if (!reviewShown && notesHere >= MIN_NOTES_FOR_REVIEW && lastNote && performance.now() / 1000 - lastNote > QUIET_FOR_REVIEW) {
      reviewShown = true; reviewBtn.hidden = false;
    }
  }, 5000);

  const inner = jamMount(stage, { ...ctx, granie: { top, keyHint: () => keyFromRecent(recent, performance.now() / 1000) } });
  renderMirror();
  return {
    ...inner,
    onNote(e) {
      if (e.on) {
        held.add(e.note); sustained.delete(e.note);
        const now = performance.now() / 1000;
        recent.push({ pc: e.note % 12, p: e.note, t: now, at: now }); if (recent.length > 400) recent.shift();
        notesHere++; lastNote = now;
        if (notesHere === 1) fill(lastLine);
        reviewBtn.hidden = true; reviewShown = false;
      } else { held.delete(e.note); if (pedal) sustained.add(e.note); }
      renderMirror();
      inner.onNote && inner.onNote(e);
    },
    onPedal(down) {
      pedal = down; if (!down) { sustained.clear(); renderMirror(); }
      inner.onPedal && inner.onPedal(down);
    },
    destroy() { clearInterval(quiet); inner.destroy(); },
  };
}
