import test from 'node:test';
import assert from 'node:assert/strict';
import { beatOffset, swingFeel, lengths, pompe, afterJam } from '../web/js/detectors.js';

const beatSec = 0.375;   // 160 BPM
// la pompe, 4 bars: left on 1 and 3 (a little late), right short chords on 2 and 4
const laPompe = (late = 0.04, rdur = 0.2) => Array.from({ length: 16 }, (_, b) => (b % 2 === 0
  ? [{ b: b + late, dur: 0.8, note: 45 }]
  : [60, 64, 69].map((n) => ({ b: b + late, dur: rdur, note: n })))).flat();

test('la pompe is recognised; long right hand gets a word', () => {
  const p = pompe(laPompe(), { beats: 4, beatSec });
  assert.deepEqual([p.bars, p.good], [4, 4]);
  assert.ok(p.rightLen <= 0.25);
  const lines = afterJam(laPompe(0.04, 0.9), { beats: 4, swing: 0.12, beatSec, pompe: true });
  assert.ok(lines.some((l) => /La pompe: 4 z 4/.test(l) && /krócej/.test(l)), lines.join(' | '));
});

test('where you sit against the beat', () => {
  const ahead = Array.from({ length: 12 }, (_, b) => ({ b: b - 0.08, dur: 0.5, note: 60 }));
  assert.ok(beatOffset(ahead, { beatSec: 0.5 }).ms <= -35);
  assert.match(afterJam(ahead, { beats: 4, beatSec: 0.5 })[0], /przed bitem/);
});

test('swing: yours against the band’s', () => {
  const straightish = Array.from({ length: 8 }, (_, b) => [{ b, dur: 0.5, note: 64 }, { b: b + 0.55, dur: 0.45, note: 65 }]).flat();
  const sw = swingFeel(straightish, { swing: 0.16, beatSec: 0.5 });
  assert.ok(sw.you < 1.3 && sw.band > 1.9);
  assert.ok(afterJam(straightish, { beats: 4, swing: 0.16, beatSec: 0.5 }).some((l) => /później i lżej/.test(l)));
  assert.equal(lengths(straightish).kind, 'średnio');
});
