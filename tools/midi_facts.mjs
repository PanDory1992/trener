// 2.12 Fakty z pliku MIDI (narzędzie Claude, wydanie A planu „Nauka piosenki”): the third, independent source of a
// song's chords and the source of its tempo, meter, length and melody. Uses Trener's own Aranżer code (parseMidi,
// mainBpm, guessParts, songFrom), so the MIDI is read exactly as Trener would read it. Pure functions
// (tests/midifacts.test.js) + a CLI:
//   node tools/midi_facts.mjs <plik.mid>   → JSON: tempo, meter, seconds, tracks, melody track, key, chords per bar
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
import { parseMidi, mainBpm, trackInfo, guessParts, songFrom } from '../web/js/arranger.js';
import { keyName } from '../web/js/theory.js';

/** Seconds of the whole file, through every tempo change. */
export function midiSeconds(midi) {
  const end = Math.max(0, ...midi.tracks.flatMap((tr) => tr.notes.map((n) => n[1] + n[2])));
  let sec = 0, t = 0, us = 500000;
  for (const [tick, u] of midi.tempos) {
    if (tick >= end) break;
    sec += ((tick - t) / midi.tpb) * (us / 1e6);
    t = tick; us = u;
  }
  return sec + ((end - t) / midi.tpb) * (us / 1e6);
}

/** Chords bar by bar ([[name]]), from songFrom's chords in beats: a chord is in a bar when it starts there or holds it. */
export function chordsByBar(chords, barBeats, end) {
  const bars = [];
  const n = Math.ceil(end / barBeats - 1e-6);
  for (let k = 0; k < n; k++) {
    const b0 = k * barBeats, b1 = b0 + barBeats;
    const inBar = chords.filter((c) => c.b0 < b1 - 1e-6 && c.b1 > b0 + 1e-6).map((c) => c.name);
    bars.push(inBar.filter((x, i) => i === 0 || x !== inBar[i - 1]));
  }
  return bars;
}

/** Everything a pack needs from one MIDI file. */
export function midiFacts(bytes, parts = null) {
  const midi = parseMidi(bytes);
  const guess = parts || guessParts(midi);
  const song = songFrom(midi, guess);
  return {
    bpm: mainBpm(midi),
    meter: `${midi.meter[0]}/${midi.meter[1]}`,
    seconds: Math.round(midiSeconds(midi) * 10) / 10,
    tracks: trackInfo(midi).map((t) => ({ k: t.k, name: t.name, notes: t.n, low: t.low, high: t.high, poly: Math.round(t.poly * 100) / 100, drums: t.drums })),
    melody: guess.melody,
    harmony: guess.harmony,
    key: keyName(song.key, true),
    bars: chordsByBar(song.chords, song.barBeats, song.end),
  };
}

// --- CLI -------------------------------------------------------------------------------------------------------
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const file = process.argv[2];
  if (!file) { console.error('użycie: node tools/midi_facts.mjs <plik.mid>'); process.exit(2); }
  const f = midiFacts(new Uint8Array(readFileSync(file)));
  console.log(JSON.stringify({ ...f, bars: f.bars.map((b, i) => `${i + 1}: ${b.join(' ')}`) }, null, 1));
}
