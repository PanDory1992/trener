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

/** The key of what you just played (last 30 s, weighted by how often): for the band's "Jak pasuje". */
export function keyFromRecent(recent, now) {
  const hist = new Array(12).fill(0);
  let n = 0;
  for (const x of recent) if (now - x.t <= 30) { hist[x.pc] += 1; n++; }
  if (n < 8) return null;
  return detectKey(hist)[0].key;
}

