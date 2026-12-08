import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeFragment } from '../web/js/review.js';
import { gameFacts } from '../web/js/mygame.js';

// your phrase: C – Fmaj7 – G7 – C twice, bass alone in the left hand, a melody with passing notes on top
function phrase() {
  const notes = [];
  let t = 0;
  for (let lap = 0; lap < 2; lap++) for (const [b, tr] of [[48, [64, 67, 72]], [53, [65, 69, 72]], [55, [62, 65, 67, 71]], [48, [64, 67, 72]]]) {
    [b, ...tr].forEach((p) => notes.push([p, t, 0.9, 80]));
    notes.push([76, t + 0.5, 0.25, 70], [74, t + 0.75, 0.2, 70]);
    t += 1;
  }
  return notes;
}

test('each idea of Teoria in your own playing, with the phrase that shows it', () => {
  const an = analyzeFragment(phrase());
  const { n, facts } = gameFacts([{ id: 7, start: 100, an }, { id: 8, start: 200, an }]);
  assert.equal(n, 2);
  for (const t of ['numery', 'akord', 'tonacja', 'ruch', 'uklad', 'nad', 'rytm', 'akomp']) assert.ok(facts[t] && facts[t].length, t);
  assert.equal(facts.tonacja[0].text, 'C-dur: 2 frazy');
  assert.match(facts.numery[0].text, /1, 4, 5/);
  assert.match(facts.ruch[0].text, /C – Fmaj7 – G7/);
  assert.match(facts.akomp[0].text, /sam bas w 100%/);
  assert.equal(facts.tonacja[0].frag, 7);
});

test('nothing played: nothing invented', () => {
  assert.deepEqual(gameFacts([]), { n: 0, facts: {} });
  assert.equal(gameFacts([{ id: 1, start: 1, an: { empty: true } }]).n, 0);
});
