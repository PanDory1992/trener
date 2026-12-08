import { test } from 'node:test';
import assert from 'node:assert/strict';
import { takeStats, compareTakes, thenAndNow } from '../web/js/takes.js';

// a take at 120 BPM (eighths every 0.25 s): 16 eighths, `jitter` ms off the grid, alternating, a fixed 30 ms delay
function take(jitter, { stop = false, vel = [70, 70] } = {}) {
  const notes = [];
  let t = 0;
  for (let k = 0; k < 16; k++) {
    if (stop && k === 8) t += 1.5;                   // 1.5 s of silence = 3 beats: a stop
    notes.push([60 + (k % 5), t + 0.03 + (k % 2 ? jitter : -jitter) / 1000, 0.2, vel[k % 2]]);
    t += 0.25;
  }
  return { start: 1000, notes, meta: { bpm: 120, beat0: 1000 } };
}

test('a take: evenness against the band (the fixed delay is not counted), stops, dynamics', () => {
  const s = takeStats(take(40, { stop: true, vel: [50, 90] }));
  assert.equal(s.n, 16);
  assert.ok(Math.abs(s.spreadMs - 40) <= 2, `${s.spreadMs}`);
  assert.equal(s.stops, 1);
  assert.deepEqual([s.velLo, s.velHi], [50, 90]);
  assert.ok(takeStats(take(0)).spreadMs <= 1);
});

test('then and now: what got better', () => {
  const c = compareTakes(take(45, { stop: true, vel: [70, 74] }), take(15, { vel: [50, 95] }));
  const t = c.lines.map((l) => l.text).join(' | ');
  assert.match(t, /±45 ms → ±15 ms \(równiej\)/);
  assert.match(t, /Zatrzymania .*: 1 → 0/);
  assert.match(t, /Dynamika: .* \(szerzej\)/);
  assert.equal(c.better, 3);
  assert.match(compareTakes(take(10), take(10)).lines[0].text, /prawie takie same/);
});

test('both takes one after the other, with a gap', () => {
  const r = thenAndNow({ notes: [[60, 0, 1, 80]] }, { notes: [[62, 0, 0.5, 80]] });
  assert.equal(r.second, 3);
  assert.deepEqual(r.events.map((e) => e.t), [0, 1, 3, 3.5]);
});
