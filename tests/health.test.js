import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ago, healthIssues, healthSources } from '../web/js/health.js';

const NOW = 1796720000;
const ok = { now: NOW, router: true, capturing: true, log_age: 600, log: { last: NOW - 600, check: { format: 'mega', lines: 200, bad: 0 } }, bus_last: NOW - 1, data_last: NOW - 30 };

test('F1: all well = no issues, every source named with its last sign of life', () => {
  assert.deepEqual(healthIssues(ok), []);
  const s = healthSources(ok);
  assert.deepEqual(s.map((x) => x.label), ['Router (szyna)', 'Zapis twojej gry', 'Format zapisu', 'Zapis postępów']);
  assert.ok(s.every((x) => x.cls === 'ok'), JSON.stringify(s));
  assert.match(s[1].value, /10 min temu/);
  assert.match(s[2].value, /zgodny \(Mega, 200 wierszy\)/);
});

test('F1: a log quiet for over a day while the router runs = a yellow dot by itself', () => {
  const quiet = { ...ok, log_age: 3 * 86400, log: { ...ok.log, last: NOW - 3 * 86400 } };
  const [i] = healthIssues(quiet);
  assert.equal(i.cls, 'warn');
  assert.equal(i.short, 'Zapis gry milczy');
  assert.deepEqual(healthIssues({ ...quiet, router: false }), []);   // router off: nothing to blame on the log (the dot is red anyway)
  assert.equal(healthIssues({ ...ok, capturing: false })[0].short, 'Zapis gry wyłączony');
});

test('F4: a changed log format = red, before anything else', () => {
  const bad = { ...ok, log: { ...ok.log, check: { format: 'mega', lines: 200, bad: 200, example: '1,on,60' } } };
  const issues = healthIssues(bad);
  assert.equal(issues[0].cls, 'bad');
  assert.match(issues[0].text, /200 z 200/);
  assert.equal(healthSources(bad)[2].cls, 'bad');
  // a few odd lines (a half-written last line) are not an alarm
  assert.deepEqual(healthIssues({ ...ok, log: { ...ok.log, check: { format: 'mega', lines: 200, bad: 1 } } }), []);
});

test('ago: words, not numbers to decode', () => {
  assert.equal(ago(null), 'nigdy');
  assert.equal(ago(30), 'przed chwilą');
  assert.equal(ago(600), '10 min temu');
  assert.equal(ago(2 * 3600), '2 godz. temu');
  assert.match(ago(30 * 3600, NOW - 30 * 3600), /^wczoraj o \d\d:\d\d$/);
  assert.match(ago(5 * 86400, NOW - 5 * 86400), /^\d+\.\d\d o \d\d:\d\d$/);
});
