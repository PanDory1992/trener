// 1.26 (W-21): style phrases for Echo. Short original phrases in the idiom of four styles (no quotes from records):
// blues, manouche, soul, funk. Notes are semitones from the root, durations in beats. styleMotif() returns a motif in
// the shape of music.echoMotif, so Echo plays and grades it the same way. Pure; phrases.test.js.

export const PHRASE_STYLES = [['', 'zwykłe'], ['blues', 'blues'], ['manouche', 'manouche'], ['soul', 'soul'], ['funk', 'funk']];

// [level, notes, durations]
export const PHRASES = {
  blues: [
    [1, [0, 3, 5, 3, 0], [0.5, 0.5, 1, 0.5, 1.5]],
    [2, [7, 5, 3, 0], [0.5, 0.5, 0.5, 2.5]],
    [3, [0, 3, 5, 6, 7], [0.5, 0.5, 0.5, 0.5, 2]],
    [4, [10, 7, 5, 3, 0], [0.5, 0.5, 0.5, 0.5, 2]],
    [5, [3, 4, 7, 9, 10, 9, 7], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1]],
    [7, [12, 10, 7, 6, 5, 3, 0], [0.5, 0.5, 0.5, 0.25, 0.25, 0.5, 1.5]],
  ],
  manouche: [
    [1, [0, 3, 7, 3], [1, 1, 1, 1]],
    [2, [0, 3, 7, 9, 7], [0.5, 0.5, 0.5, 0.5, 2]],
    [3, [12, 9, 7, 3, 0], [0.5, 0.5, 0.5, 0.5, 2]],
    [5, [0, 3, 7, 9, 12, 9, 7, 3], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5]],
    [6, [7, 8, 7, 5, 3, 2, 0], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1]],
    [8, [-1, 0, 3, 7, 11, 12, 7, 3], [0.25, 0.25, 0.5, 0.5, 0.5, 1, 0.5, 0.5]],
  ],
  soul: [
    [1, [4, 2, 0], [1, 1, 2]],
    [2, [7, 9, 7, 4], [0.5, 0.5, 1, 2]],
    [3, [2, 4, 7, 4, 2, 0], [0.75, 0.25, 0.5, 0.5, 0.5, 1.5]],
    [5, [7, 9, 12, 9, 7, 4, 2, 0], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 1]],
    [7, [9, 7, 4, 3, 2, 0], [0.75, 0.25, 0.5, 0.25, 0.25, 2]],
  ],
  funk: [
    [1, [0, 0, 7, 0], [0.5, 0.5, 0.5, 2.5]],
    [3, [0, 0, 10, 0], [0.25, 0.25, 0.5, 1]],
    [4, [0, 12, 10, 7], [0.5, 0.25, 0.25, 1]],
    [6, [0, 0, 10, 0, 3, 0], [0.25, 0.25, 0.5, 0.25, 0.75, 1]],
    [8, [12, 10, 7, 10, 7, 5, 3, 0], [0.25, 0.25, 0.25, 0.25, 0.5, 0.25, 0.25, 1]],
  ],
};
const MINOR = { blues: true, manouche: true, funk: true, soul: false };
const FLAT_ROOTS = new Set([5, 10, 3, 8, 1]);

/** A phrase of a style near your level, in a key that moves with the level. */
export function styleMotif(style, axes = {}, seed = 1, { hand = 'right' } = {}) {
  const list = PHRASES[style] || PHRASES.blues;
  const L = Math.max(1, Math.min(10, Number(axes.melodia) || 1));
  const fit = list.filter(([lv]) => lv <= L + 0.5);
  const pool = (fit.length ? fit : list.slice(0, 1)).slice(-3);
  let x = Math.abs(Math.sin(seed * 12.9898) * 43758.5453); x -= Math.floor(x);
  const [lv, rel, durs] = pool[Math.floor(x * pool.length) % pool.length];
  const roots = style === 'manouche' ? [9, 2, 7, 4] : [0, 7, 5, 2, 10];
  const rootPc = L < 4 ? roots[0] : roots[Math.floor(x * 97) % roots.length];
  const base = (hand === 'left' ? 48 : 60) + rootPc - (rootPc > 6 ? 12 : 0);
  const R = Number(axes.rytm) || L;
  return {
    kind: 'motif', style, level: lv, scale: MINOR[style] ? 'minor' : 'major', rootPc, tempo: Math.round(66 + R * 4),
    notes: rel.map((r, i) => ({ p: base + r, dur: durs[i], v: 80 })), withDynamics: false, flat: FLAT_ROOTS.has(rootPc),
    focus: 'all', hand, tested: ['melodia', 'rytm'],
  };
}
