// 1.30: every chord in Trener is the same object on screen. Click: you hear it and see it on the keys.
// Hover for half a second: a card like the ones in Koło tonacji (number and function, name, its notes by role).
// Sites only add attributes: el('b', { ...chordAttrs(chord, key) }, chord.number). The chord is rebuilt from its name
// (songs.parseChord → chordObj gives back exactly the same notes for every chord of the catalogue, see tests).
import { el } from './ui.js';
import { parseChord, chordObj } from './songs.js';
import { voicing, bassNote } from './theory.js';
import { fnOf, fnClass, FN } from './colors.js';
import { playEvents } from './modes/common.js';

export const ROLE_TONE = { 1: 'var(--role-1)', 3: 'var(--role-3)', 5: 'var(--role-5)', 7: 'var(--role-7)', 6: 'var(--role-7)', 9: 'var(--role-t)', 2: 'var(--role-t)', 4: 'var(--role-t)', 11: 'var(--role-t)', 13: 'var(--role-t)' };

/** Attributes that make an element a chord. own: the element already plays the chord on click (only the card is added). */
/** plays: the element already plays these MIDI notes on click; here they are only shown on the keyboard. */
export function chordAttrs(c, key = null, { own = false, fn = null, plays = null } = {}) {
  if (!c || !c.name || !chordOf(c.name)) return {};
  const f = fn || (key ? fnOf(key, c) : '');
  const a = { 'data-chord': c.name };
  if (c.number && key) a['data-num'] = c.number;
  if (f) a['data-fn'] = f;
  if (own) a['data-own'] = '1';
  if (plays && plays.length) a['data-notes'] = plays.filter((n) => n != null).join(',');
  return a;
}
/** For a chord known only by its symbol (songs, typed text). */
export function nameAttrs(name, { own = false, num = '', fn = '', plays = null } = {}) {
  if (!name || !chordOf(name)) return {};
  const a = { 'data-chord': String(name).replace(/\s+/g, '') };
  if (num) a['data-num'] = String(num);
  if (fn) a['data-fn'] = fn;
  if (own) a['data-own'] = '1';
  if (plays && plays.length) a['data-notes'] = plays.filter((n) => n != null).join(',');
  return a;
}

/** The chord object behind a symbol, or null. */
export function chordOf(name) {
  try { const p = parseChord(String(name || '').replace(/\s+/g, '')); return p ? chordObj(p) : null; } catch { return null; }
}

/** The notes Trener plays for a chord (bass + a voicing around middle C). */
export function chordNotes(c) {
  const v = voicing(c, { center: 62, lo: 55, hi: 72 });
  const b = bassNote(c, 43);
  return [...new Set([b, ...v])].sort((x, y) => x - y);
}

export function chordMarks(c, notes) {
  return notes.map((n) => {
    const idx = c.tones.findIndex((t) => t.pc === ((n % 12) + 12) % 12);
    const role = idx >= 0 ? c.roles[idx] : '';
    const bass = idx < 0;
    return { note: n, text: idx >= 0 ? c.tones[idx].name : c.name.split('/').pop(), sub: bass ? 'bas' : role, tone: ROLE_TONE[role] || 'var(--mode)' };
  });
}

/** The card (same look as the family cards in Koło tonacji). */
export function chordCard(c, { num = '', fn = '' } = {}) {
  return el('div', { class: `fam-card chord-pop q-${c.quality} ${fn ? `fn ${fnClass(fn)}` : ''}`, role: 'tooltip' },
    num ? el('span', { class: 'fc-num' }, num, fn && FN[fn] ? el('span', { class: 'fn-tag', 'aria-hidden': 'true' }, FN[fn].short) : null) : null,
    el('span', { class: num ? 'fc-name' : 'fc-num' }, c.name),
    fn && FN[fn] ? el('span', { class: 'cp-fn' }, FN[fn].name) : null,
    el('span', { class: 'fc-tones' }, c.tones.map((t, j) => el('i', { style: { '--t': ROLE_TONE[c.roles[j]] || 'var(--mode)' } }, t.name))));
}

let installed = false;
/** Once, from app.js: the delegated click and hover for every [data-chord] on the page. */
export function installChordUI(getKeyboard) {
  if (installed || typeof document === 'undefined') return;
  installed = true;
  let timer = null; let pop = null; let over = null;
  const hide = () => { clearTimeout(timer); timer = null; if (pop) { pop.remove(); pop = null; } over = null; };
  const show = (node) => {
    const c = chordOf(node.dataset.chord);
    if (!c || !document.body.contains(node)) return;
    pop = chordCard(c, { num: node.dataset.num || '', fn: node.dataset.fn || '' });
    pop.style.position = 'fixed';
    pop.style.visibility = 'hidden';
    document.body.append(pop);
    const r = node.getBoundingClientRect(); const pr = pop.getBoundingClientRect();
    const top = r.bottom + 8 + pr.height < window.innerHeight ? r.bottom + 8 : Math.max(4, r.top - 8 - pr.height);
    pop.style.left = `${Math.max(4, Math.min(window.innerWidth - pr.width - 4, r.left + r.width / 2 - pr.width / 2))}px`;
    pop.style.top = `${top}px`;
    pop.style.visibility = '';
  };
  document.addEventListener('mouseover', (e) => {
    const node = e.target.closest && e.target.closest('[data-chord]');
    if (node === over) return;
    hide();
    if (!node) return;
    over = node;
    timer = setTimeout(() => show(node), 500);
  });
  document.addEventListener('mouseout', (e) => { if (over && !over.contains(e.relatedTarget)) hide(); });
  document.addEventListener('scroll', hide, true);
  document.addEventListener('click', (e) => {
    const node = e.target.closest && e.target.closest('[data-chord]');
    hide();
    if (!node || node.dataset.own) return;
    const c = chordOf(node.dataset.chord);
    if (!c) return;
    const given = node.dataset.notes ? node.dataset.notes.split(',').map(Number).filter((n) => Number.isFinite(n)) : null;
    const notes = given && given.length ? given : chordNotes(c);
    const kb = getKeyboard && getKeyboard();
    if (kb) kb.mark(chordMarks(c, notes));
    if (given && given.length) return;        // the element plays them itself
    const ev = [];
    notes.forEach((n, i) => ev.push({ t: i * 0.012, m: [0x90, n, 54] }, { t: 1.2, m: [0x80, n, 0] }));
    playEvents(ev, { lead: 0.05 }).catch(() => {});
  });
}
