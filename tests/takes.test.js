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

// 2.9.3: a swung take was measured against straight eighths, so good swing looked uneven
test('swung eighths played with the band are even when the take knows the swing', () => {
  const bpm = 120, beat = 0.5, sw = 0.22;
  const notes = [];
  for (let i = 0; i < 16; i++) { notes.push([62, 10 + i * beat, 0.2, 70]); notes.push([64, 10 + (i + 0.5 + sw) * beat, 0.15, 60]); }
  const swung = takeStats({ start: 10, notes, meta: { bpm, beat0: 10, swing: sw } });
  const straight = takeStats({ start: 10, notes, meta: { bpm, beat0: 10 } });
  assert.ok(swung.spreadMs <= 5, `with the swing: ±${swung.spreadMs} ms`);
  assert.ok(straight.spreadMs > 40, `against straight eighths it looked uneven: ±${straight.spreadMs} ms`);
});
