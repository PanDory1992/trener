import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sessionTimeline } from '../web/js/timeline.js';

test('oś czasu sesji: frazy w miejscu, długości i gęstości', () => {
  const s = { start: 1000, end: 1100, fragments: [{ start: 1000, dur: 10, n: 40 }, { start: 1050, dur: 20, n: 20 }, { start: 1099, dur: 0, n: 3 }] };
  const t = sessionTimeline(s);
  assert.deepEqual(t[0], { left: 0, width: 10, h: 100 });          // 4 dźwięki/s, najgęstsza
  assert.deepEqual(t[1], { left: 50, width: 20, h: 48 });          // 1 dźwięk/s
  assert.equal(t[2].left, 99);
  assert.equal(t[2].width, 0.6);                                     // krótka fraza dalej widoczna
  assert.deepEqual(sessionTimeline({ start: 0, end: 10, fragments: [] }), []);
});
