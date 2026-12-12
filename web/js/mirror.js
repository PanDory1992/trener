// Granie's mirror and its "Jak pasuje" (2.3): pure, tests in granie.test.js.
import { identify, detectKey } from './chords.js';
import { nameInKey } from './theory.js';

/** What the mirror says for the notes you hold (pure; tests in granie.test.js). */
export function mirrorOf(held, key) {
  const notes = [...held].sort((a, b) => a - b);
  if (!notes.length) return null;
  const id = identify(notes, key);
  if (!id) return null;
  const nums = [...new Set(notes.map((n) => nameInKey(key, n % 12)))].map((x) => `${x.name} ${x.deg}`);
  return { name: id.name, number: id.number || '', detail: id.kind === 'chord' ? id.detail : id.detail || '', nums, kind: id.kind };
}

/** 2.10, motyw Warszawa nocą: pieczęć kwintowa. Każda klasa dźwięku ma miejsce na kole kwintowym (C u góry,
 *  zgodnie z zegarem: G, D, A…); figura łączy trzymane dźwięki w kolejności na kole. Czyste, test w granie.test.js. */
export const SEAL_NAMES = ['C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'D♭', 'A♭', 'E♭', 'B♭', 'F'];
export function sealSlot(pc) { return (((pc % 12) + 12) % 12 * 7) % 12; }
export function sealPoint(slot, r, c = 0) {
  const a = (-90 + slot * 30) * Math.PI / 180;
  return [Math.round((c + r * Math.cos(a)) * 10) / 10, Math.round((c + r * Math.sin(a)) * 10) / 10];
}
export function sealFigure(notes, r, c = 0) {
  const slots = [...new Set([...notes].map(sealSlot))].sort((a, b) => a - b);
  return { slots, points: slots.map((s) => sealPoint(s, r, c)) };
}

/** The key of what you just played (last 30 s, weighted by how often): for the band's "Jak pasuje". */
export function keyFromRecent(recent, now) {
  const hist = new Array(12).fill(0);
  let n = 0;
  for (const x of recent) if (now - x.t <= 30) { hist[x.pc] += 1; n++; }
  if (n < 8) return null;
  return detectKey(hist)[0].key;
}

