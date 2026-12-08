import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placesUsage } from '../web/js/usage.js';

test('F3: seconds per place over 14 days, most used first, older days left out', () => {
  const days = {
    '2026-11-20': { places: { kolo: 9999 } },                     // outside the 14 days
    '2026-12-06': { sec: 100, places: { jam: 600, teoria: 120 } },
    '2026-12-08': { places: { jam: 300, start: 60, nuty: 0 } },
    '2026-12-07': { sec: 50 },                                     // no places recorded (before 2.0)
  };
  const u = placesUsage(days, '2026-12-08');
  assert.deepEqual(u.rows.map((r) => [r.view, r.sec, r.days]), [['jam', 900, 2], ['teoria', 120, 1], ['start', 60, 1]]);
  assert.equal(u.total, 1080);
  assert.equal(u.daysWithData, 2);
  assert.equal(u.since, '2026-12-06');
  assert.deepEqual(placesUsage({}, '2026-12-08').rows, []);
});
