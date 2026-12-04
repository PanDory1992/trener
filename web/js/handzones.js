// 1.24 (W-07, W-09): hand zones and register for "Graj ze mną". A step that knows which notes are the left hand and
// which the right (lh / rh) is judged by pitch class *in the right hand's zone*: the bass played by the right hand,
// or the chord two octaves too high, is not the same thing as the written one. Octave moves inside a zone are fine.
// Also the words after a wrong note (what you played, what is still missing). Pure, no DOM; handzones.test.js.

const pcOf = (n) => ((n % 12) + 12) % 12;

/**
 * Zones of one step. lh, rh: midi notes. split: the first note of the right hand's zone, halfway between the hands
 * (no left hand: everything is the right hand's). The zones reach one octave past the written notes.
 * frame { lh, rh }: the whole chord, for the zones of a step that holds only a part of it.
 * Returns null when the step has no hands to judge.
 */
export function zoneSpec(lh = [], rh = [], frame = null) {
  if (!lh.length && !rh.length) return null;
  // frame: the whole chord's hands, when this step is only a part of it (the bass alone, one note of an arpeggio)
  const keys = new Set([...lh.map((n) => `L${pcOf(n)}`), ...rh.map((n) => `R${pcOf(n)}`)]);
  if (frame && (frame.lh || []).length + (frame.rh || []).length) { lh = frame.lh || []; rh = frame.rh || []; }
  const maxL = lh.length ? Math.max(...lh) : null;
  const minR = rh.length ? Math.min(...rh) : null;
  let split;
  if (maxL == null) split = -Infinity;
  else if (minR == null) split = Infinity;
  else split = Math.floor((maxL + minR) / 2) + 1;
  const lo = lh.length ? Math.min(...lh) - 12 : minR - 12;
  const hi = rh.length ? Math.max(...rh) + 12 : maxL + 12;
  return { split, lo, hi, keys };
}

/** Which hand's zone a note is in ('L' | 'R'), or null outside the register. */
export function zoneOf(spec, note) {
  if (note < spec.lo || note > spec.hi) return null;
  return note < spec.split ? 'L' : 'R';
}

/** The key a note fills in a zoned step ('L0', 'R4'), or null (outside the register). */
export function noteKey(spec, note) {
  const z = zoneOf(spec, note);
  return z ? `${z}${pcOf(note)}` : null;
}

const HAND = { L: 'lewą', R: 'prawą' };
const HAND_TO = { L: 'w lewej', R: 'w prawej' };

/**
 * One short sentence after a wrong note: what was played and why it does not count.
 * names: pc → note name (from the step's marks); foreign(pc): a name for a note outside the chord;
 * chord: the chord's name for "nie należy do …"; missing: the names still to press.
 */
export function wrongWords(spec, note, { names = new Map(), foreign = (pc) => String(pc), chord = '', missing = [], single = false } = {}) {
  const pc = pcOf(note);
  const name = names.get(pc) || foreign(pc);
  if (single && !spec) return `Zagrane ${name}. Teraz: ${missing.join(' ') || 'następny dźwięk'}.`;
  const rest = missing.length ? ` Brakuje: ${missing.join(' ')}.` : '';
  if (spec) {
    const z = zoneOf(spec, note);
    if (!z) return `${name} ${note < spec.lo ? 'za nisko' : 'za wysoko'}: graj bliżej zapisanego miejsca.${rest}`;
    const other = z === 'L' ? 'R' : 'L';
    if (!spec.keys.has(`${z}${pc}`) && spec.keys.has(`${other}${pc}`)) return `${name} zagrane ${HAND[z]} ręką, a tu ma być ${HAND_TO[other]}.${rest}`;
  }
  return `${name} nie należy do ${chord || 'tego akordu'}.${rest}`;
}

/** [[note, 'L'|'R'], …] (a pattern's notes with their hand) → { lh, rh } without repeats. */
export function handsOf(pairs = []) {
  const lh = [...new Set(pairs.filter(([, h]) => h === 'L').map(([n]) => n))];
  const rh = [...new Set(pairs.filter(([, h]) => h !== 'L').map(([n]) => n))];
  return { lh, rh };
}
