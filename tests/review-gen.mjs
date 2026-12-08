import { CATALOG, keyFor } from '../web/js/progs.js';
import { stepChords } from '../web/js/chords.js';
import { ALL_KEYS } from '../web/js/theory.js';
// deterministic random
export function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }
/** A progression played like a person: bass held, chord struck with spread, melody with passing tones, pedal per chord. */
export function play(prog, key, seed, { beat = 0.66, beatsPer = 2, laps = 2, melody = true } = {}) {
  const R = rng(seed);
  const cs = stepChords(key, prog.steps, {});
  const notes = [], pedal = [], truth = [];
  let t = 0;
  for (let lap = 0; lap < laps; lap++) for (const c of cs) {
    if (c.rest) continue;
    const len = beat * beatsPer * Math.max(1, c.bars || 1);
    const j = () => (R() - 0.5) * 0.05;
    pedal.push([Math.max(0, t - 0.02), 0], [t + 0.05, 127]);
    notes.push([c.bass, t + j(), len * 0.95, 70]);
    for (const p of c.voicing) notes.push([p, t + 0.02 + j(), len * (0.4 + R() * 0.5), 60]);
    if (melody) {
      const tones = c.voicing.map((p) => p + 12).filter((p) => p < 90);
      let m = tones[tones.length - 1];
      const nMel = beatsPer * 2;
      for (let k = 0; k < nMel; k++) {
        const tt = t + k * (len / nMel) + j();
        let p = k % 2 === 1 && R() < 0.5 ? m + (R() < 0.5 ? 2 : -1) : tones[Math.floor(R() * tones.length)];  // off-beats: sometimes a step
        notes.push([p, Math.max(0, tt), len / nMel * 0.9, 75]);
        m = p;
      }
    }
    truth.push({ t0: t, t1: t + len, rootPc: c.chord.root.pc, q: c.chord.quality, name: c.chord.name });
    t += len;
  }
  return { notes: notes.map(([p, tt, d, v]) => [p, Math.round(tt * 1000) / 1000, Math.round(d * 1000) / 1000, v]), pedal, truth, key };
}
export const progs = CATALOG;
export { keyFor, ALL_KEYS };
