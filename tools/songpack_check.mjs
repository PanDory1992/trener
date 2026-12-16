// 2.12 Sprawdzenia paczki (krok 6 drogi piosenki): every automatic check of a song pack in one command, the report
// into the pack's zrodla.md. Checks: format (songpack.validate), length of the form against the recording, the key
// Przegląd hears in what the band plays, the band plays the whole form within the server's limits, and (with a MIDI
// file) the chords of the MIDI against the pack. Pure `runChecks` (tests/songpack_check.test.js) + a CLI:
//   node tools/songpack_check.mjs <folder paczki> [--midi plik.mid] [--write]
//   --write: the report replaces the "## Sprawdzenia automatyczne" part of zrodla.md
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import * as P from '../web/js/songpack.js';
import { songBand, chunkEvents } from '../web/js/bandplay.js';
import { analyzeFragment } from '../web/js/review.js';
import { keyName } from '../web/js/theory.js';
import { midiFacts } from './midi_facts.mjs';
import { parseMidi } from '../web/js/arranger.js';

/** Bus events (note on / off) → notes [pitch, t, dur, vel] of one or more channels (0-based). */
export function eventsToNotes(events, channels) {
  const open = new Map(), out = [];
  for (const e of [...events].sort((a, b) => a.t - b.t)) {
    const st = e.m[0] & 0xf0, ch = e.m[0] & 15;
    if (!channels.includes(ch)) continue;
    const k = ch * 128 + e.m[1];
    if (st === 0x90 && e.m[2] > 0) open.set(k, [e.m[1], e.t, e.m[2]]);
    else if (st === 0x80 || st === 0x90) { const o = open.get(k); if (o) { out.push([o[0], o[1], Math.max(0.05, e.t - o[1]), o[2]]); open.delete(k); } }
  }
  return out;
}

const root = (n) => String(n).replace('♭', 'b').replace('♯', '#').replace(/^([A-G][b#]?).*$/, '$1');
const ENH = { 'C#': 'Db', 'D#': 'Eb', 'F#': 'Gb', 'G#': 'Ab', 'A#': 'Bb', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C' };
const same = (a, b) => (ENH[a] || a) === (ENH[b] || b);

/** Longest common subsequence of two lists of roots (one-beat chords may be missing on one side), 0–1. */
export function rootAgreement(want, got) {
  const L = Array.from({ length: want.length + 1 }, () => new Array(got.length + 1).fill(0));
  for (let i = 1; i <= want.length; i++) for (let j = 1; j <= got.length; j++) L[i][j] = same(want[i - 1], got[j - 1]) ? L[i - 1][j - 1] + 1 : Math.max(L[i - 1][j], L[i][j - 1]);
  // against the longer list: extra chords on either side count against (a long MIDI matches anything by chance)
  return want.length ? L[want.length][got.length] / Math.max(want.length, got.length) : 0;
}
const squash = (xs) => xs.filter((x, i) => i === 0 || !same(x, xs[i - 1]));

/** All checks: [{ name, ok (true / false / null = could not check), detail }]. */
export function runChecks(pack, { midiBytes = null } = {}) {
  const out = [];
  const v = P.validate(pack);
  out.push({ name: 'Format', ok: v.ok, detail: v.ok ? (v.warnings.length ? `uwagi: ${v.warnings.join(' ')}` : 'bez uwag') : v.errors.join(' ') });
  if (!v.ok) return out;
  const lc = P.lengthCheck(pack);
  out.push({ name: 'Długość', ok: lc.ok, detail: lc.ok == null ? 'brak długości nagrania (ref.seconds)' : `forma ${lc.expected.toFixed(0)} s, nagranie ${lc.actual} s (${Math.round(lc.ratio * 100)}%)` });
  let pass = null;
  try {
    const { key, steps } = P.bandSteps(pack);
    pass = songBand({ key, steps, groove: pack.style, tempo: pack.tempo, mode: 'calosc', lead: false, rng: () => 0.5, polish: false });
    const parts = chunkEvents(pass.events);
    out.push({ name: 'Zespół', ok: Math.abs(pass.bars - P.formBars(pack)) < 1e-6, detail: `${pass.bars} taktów, ${pass.events.length} zdarzeń w ${parts.length} częściach` });
  } catch (e) {
    out.push({ name: 'Zespół', ok: false, detail: `zespół nie zagrał: ${e.message}` });
  }
  if (pass) {
    const notes = eventsToNotes(pass.events, [1, 2]);
    const an = analyzeFragment(notes, []);
    const want = keyName(P.parseKeyName(pack.key), true);
    const ok = an.key === want || (an.keyConf < 0.2 && an.keyAlt === want);
    out.push({ name: 'Tonacja', ok, detail: `paczka: ${want}, Przegląd słyszy: ${an.key}${an.keyConf < 0.2 ? ` albo ${an.keyAlt}` : ''}` });
  }
  if (midiBytes) {
    try {
      const midi = parseMidi(midiBytes);
      const f = midiFacts(midiBytes, { melody: -1, harmony: midi.tracks.map((t, k) => (t.drums ? -1 : k)).filter((k) => k >= 0) });
      const want = squash(P.formSections(pack).flatMap((x) => x.chart.chords.map((c) => root(c.text))));
      const got = squash(f.bars.flat().map(root));
      const agree = rootAgreement(want, got);
      out.push({ name: 'MIDI: akordy', ok: agree >= 0.85, detail: `zgodność ${Math.round(agree * 100)}% (${got.length} akordów w MIDI, ${want.length} w paczce)` });
      out.push({ name: 'MIDI: tempo', ok: Math.abs(f.bpm - pack.tempo) <= Math.max(3, pack.tempo * 0.03), detail: `MIDI ${f.bpm}, paczka ${pack.tempo}` });
      const m = P.parseMeter(pack.meter);
      out.push({ name: 'MIDI: metrum', ok: f.meter === `${m.num}/${m.den}`, detail: `MIDI ${f.meter}, paczka ${pack.meter}` });
    } catch (e) {
      out.push({ name: 'MIDI', ok: false, detail: `nie odczytałem pliku: ${e.message}` });
    }
  }
  return out;
}

/** The report as markdown (the part of zrodla.md this tool owns). */
export function report(pack, checks, when = new Date()) {
  const mark = (ok) => (ok === true ? 'OK' : ok === false ? 'BŁĄD' : '—');
  const all = checks.every((c) => c.ok !== false);
  return [`## Sprawdzenia automatyczne (${when.toISOString().slice(0, 10)})`, '',
    ...checks.map((c) => `- **${c.name}**: ${mark(c.ok)}, ${c.detail}`), '',
    all ? (pack.state === 'szkic' ? 'Wszystko przeszło: paczka może mieć stan „sprawdzona”.' : 'Wszystko przeszło.') : 'Są błędy: paczka zostaje szkicem.', ''].join('\n');
}

/** zrodla.md with this tool's part replaced (or added at the end). */
export function withReport(md, rep) {
  const start = md.indexOf('## Sprawdzenia automatyczne');
  if (start < 0) return `${md.replace(/\s*$/, '')}\n\n${rep}`;
  const next = md.indexOf('\n## ', start + 3);
  return md.slice(0, start) + rep + (next >= 0 ? md.slice(next + 1) : '');
}

// --- CLI -------------------------------------------------------------------------------------------------------
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const args = process.argv.slice(2);
  const dir = args.find((a) => !a.startsWith('--') && args[args.indexOf(a) - 1] !== '--midi');
  if (!dir) { console.error('użycie: node tools/songpack_check.mjs <folder paczki> [--midi plik.mid] [--write]'); process.exit(2); }
  const pack = JSON.parse(readFileSync(path.join(dir, 'piosenka.json'), 'utf8'));
  const mi = args.indexOf('--midi');
  const midiPath = mi >= 0 ? args[mi + 1] : existsSync(path.join(dir, 'melodia.mid')) ? path.join(dir, 'melodia.mid') : null;
  const checks = runChecks(pack, { midiBytes: midiPath ? new Uint8Array(readFileSync(midiPath)) : null });
  const rep = report(pack, checks);
  console.log(rep);
  if (args.includes('--write')) {
    const f = path.join(dir, 'zrodla.md');
    writeFileSync(f, withReport(existsSync(f) ? readFileSync(f, 'utf8') : `# ${pack.artist} – ${pack.title}: źródła\n`, rep), 'utf8');
  }
  process.exit(checks.some((c) => c.ok === false) ? 1 : 0);
}
