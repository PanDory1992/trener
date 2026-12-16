// 2.12 iReal Pro → paczka piosenki (narzędzie Claude, wydanie A planu „Nauka piosenki”).
// Reads the free playlists from the iReal Pro forum ("irealb://…" links) and turns one song into what a song pack
// needs: meter, key, style, tempo and the form as sections of bars with chords in Trener's spelling.
// The format (field order, the 50-character unscrambling, the chart tokens) follows the MIT-licensed
// pianosnake/ireal-reader; this is an own implementation that also keeps sections and N1/N2 endings and skips
// alternate chords in brackets. Pure functions (tests/ireal.test.js) + a CLI:
//   node tools/ireal.mjs <file with irealb:// text> ["part of the title"]   → JSON of the matching songs
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import path from 'node:path';

const MUSIC_PREFIX = '1r34LbKcu7';

/** The 50-character blocks of the music string with characters 0–4 and 10–23 swapped end for end. */
export function unscramble(s) {
  let out = '';
  let rest = String(s || '');
  while (rest.length > 50) {
    const p = rest.slice(0, 50);
    rest = rest.slice(50);
    if (rest.length < 2) { out += p; continue; }
    const a = p.split('');
    for (let i = 0; i < 5; i++) { a[49 - i] = p[i]; a[i] = p[49 - i]; }
    for (let i = 10; i < 24; i++) { a[49 - i] = p[i]; a[i] = p[49 - i]; }
    out += a.join('');
  }
  return out + rest;
}

/** The same swap again (the swap undoes itself): builds test data and proves the round trip. */
export const scramble = (s) => unscramble(s);

/** "irealb://…" text → { name, songs: [{ title, composer, style, key, music (unscrambled), bpm, repeats }] }. */
export function parsePlaylist(text) {
  const m = /irealb(?:ook)?:\/\/([^"'\s<>]*)/.exec(String(text || ''));
  if (!m) return { name: null, songs: [] };
  let decoded;
  try { decoded = decodeURIComponent(m[1]); } catch { return { name: null, songs: [] }; }
  const parts = decoded.split('===');
  const name = parts.length > 1 ? parts.pop() : null;
  const songs = [];
  for (const raw of parts) {
    const f = raw.split(/=+/).filter((x) => x !== '');
    const mi = f.findIndex((x) => x.startsWith(MUSIC_PREFIX));
    if (mi < 4) continue;
    const [title, composer, style, key] = f;
    const after = f.slice(mi + 1);
    const nums = after.filter((x) => /^\d+$/.test(x)).map(Number);
    songs.push({ title, composer, style, key, music: unscramble(f[mi].slice(MUSIC_PREFIX.length)), bpm: nums.length >= 2 ? nums[nums.length - 2] : nums[0] || 0, repeats: nums.length >= 2 ? nums[nums.length - 1] : 0, compStyle: after.find((x) => !/^\d+$/.test(x)) || null });
  }
  return { name, songs };
}

/** "Eb-" / "C" / "A-" (iReal key) → "Eb minor" / "C major" for a pack. */
export function keyOf(k) {
  const m = /^([A-G][b#]?)(-?)/.exec(String(k || ''));
  return m ? `${m[1]} ${m[2] ? 'minor' : 'major'}` : null;
}

/** "T44" digits → "4/4"; T12 = 12/8, T68 = 6/8. */
export function meterOf(digits) {
  const d = String(digits);
  if (d === '12') return '12/8';
  if (d.length === 2) return `${d[0]}/${d[1]}`;
  return null;
}

/** iReal chord spelling → Trener's: "-7" m7, "^7" maj7, "h7" m7b5, "o7" dim7, "+" aug, "sus" sus4. */
export function chordName(sym) {
  const m = /^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/.exec(String(sym || ''));
  if (!m) return null;
  let q = m[2];
  q = q.replace(/^-\^/, 'mmaj').replace(/^-/, 'm').replace(/^\^/, 'maj').replace(/^h7?/, 'm7b5').replace(/^o7/, 'dim7').replace(/^o/, 'dim').replace(/^\+/, 'aug');
  if (/^maj$/.test(q)) q = 'maj7';
  if (/^mmaj$/.test(q)) q = 'mmaj7';
  q = q.replace(/sus$/, 'sus4');
  return `${m[1]}${q}${m[3] ? `/${m[3]}` : ''}`;
}

/**
 * The chart of one song (unscrambled music) → { meter, sections: [{ mark, bars: [[chord]] }] } in the order the
 * song is played: { } repeats with N1/N2 endings and x / r / Kcl bar repeats written out, alternate chords in ( )
 * and comments in < > left out. "n" (no chord) is "N.C.". Chords of a bar share it equally (iReal's cell positions
 * are not kept: an uneven bar like 3 + 2 in 5/4 has to be written by hand with "Ebm:3").
 */
export function parseChart(music) {
  const s = String(music || '').replace(/r\|XyQ/g, ' r ').replace(/Kcl/g, ' x ').replace(/XyQ/g, ' ').replace(/LZ/g, '|');
  const bars = [];             // { mark: 'A' | null (starts a section), chords: [] }
  let meter = null, cur = null, mark = null;
  let repeatFrom = null, ending1 = null;
  const open = () => { if (!cur) { cur = { mark, chords: [] }; bars.push(cur); mark = null; } };
  const close = () => { if (cur && !cur.chords.length && cur.mark == null) { bars.pop(); } cur = null; };
  const copy = (b, keepMark = true) => ({ mark: keepMark ? b.mark : null, chords: [...b.chords] });
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '<') { const j = s.indexOf('>', i); i = j < 0 ? s.length : j + 1; continue; }
    if (ch === '(') { const j = s.indexOf(')', i); i = j < 0 ? s.length : j + 1; continue; }
    if (ch === '*' && i + 1 < s.length) { close(); mark = s[i + 1]; i += 2; continue; }
    if (ch === 'T' && /\d/.test(s[i + 1] || '')) { const d = /^T(\d{2})/.exec(s.slice(i)); if (d) { meter = meter || meterOf(d[1]); i += 3; continue; } }
    if (ch === 'N' && /\d/.test(s[i + 1] || '')) { close(); if (s[i + 1] === '1') ending1 = bars.length; i += 2; continue; }
    if (ch === '{') { close(); repeatFrom = bars.length; i++; continue; }
    if (ch === '}') {
      close();
      if (repeatFrom != null) {
        const end = ending1 != null ? ending1 : bars.length;
        const again = bars.slice(repeatFrom, end).map((b) => copy(b));
        bars.push(...again);
      }
      repeatFrom = null; ending1 = null; i++; continue;
    }
    if ('|[]Z'.includes(ch)) { close(); i++; continue; }
    if (ch === 'x' || ch === 'r') {
      close();
      const prev = bars.filter((b) => b.chords.length);
      const take = ch === 'x' ? prev.slice(-1) : prev.slice(-2);
      for (const b of take) { const c = copy(b, false); if (mark != null) { c.mark = mark; mark = null; } bars.push(c); }
      i++; continue;
    }
    if (ch === 'n') { open(); cur.chords.push('N.C.'); i++; continue; }
    if (/[A-GW]/.test(ch)) {
      const m = /^([A-GW][b#]?)([+\-^\dhob#suadlt]*)(\/[A-G][b#]?)?/.exec(s.slice(i));
      open();
      if (m[1] === 'W') {      // invisible root: the chord before it, again (only a new bass)
        const last = [...bars].reverse().flatMap((b) => [...b.chords].reverse()).find((c) => c !== 'N.C.');
        if (last) cur.chords.push(m[3] ? `${last.split('/')[0]}${m[3]}` : last);
      } else {
        const c = chordName(m[0]);
        if (c) cur.chords.push(c);
      }
      i += m[0].length;
      continue;
    }
    i++;     // spaces, commas, p (slash), s/l (small/large), f, Y, U, S, Q, stray letters
  }
  close();
  const sections = [];
  for (const b of bars.filter((x) => x.chords.length)) {
    if (b.mark != null || !sections.length) sections.push({ mark: b.mark || '?', bars: [] });
    sections[sections.length - 1].bars.push(b.chords);
  }
  return { meter, sections };
}

/** Bars → a pack chart: "| Dm7 G7 | Cmaj7 |", four bars a line. */
export function chartText(bars) {
  const lines = [];
  for (let k = 0; k < bars.length; k += 4) lines.push(`| ${bars.slice(k, k + 4).map((b) => b.join(' ')).join(' | ')} |`);
  return lines.join('\n');
}

/** One iReal song as a draft for a pack: facts + sections (identical passes merged) + form. */
export function packDraft(song) {
  const c = parseChart(song.music);
  const sections = [];
  const form = [];
  for (const sec of c.sections) {
    const chart = chartText(sec.bars);
    let hit = sections.find((x) => x.chart === chart);
    if (!hit) {
      const base = sec.mark === 'i' ? 'intro' : sec.mark === 'v' ? 'zwrotka' : sec.mark;
      const id = sections.some((x) => x.id === base) ? `${base}${sections.filter((x) => x.id.startsWith(base)).length + 1}` : base;
      hit = { id, name: id, chart };
      sections.push(hit);
    }
    form.push(hit.id);
  }
  return { title: song.title, composer: song.composer, style: song.style, key: keyOf(song.key), tempo: song.bpm || null, meter: c.meter || '4/4', sections, form };
}

// --- CLI -------------------------------------------------------------------------------------------------------
if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [file, filter = ''] = process.argv.slice(2);
  if (!file) { console.error('użycie: node tools/ireal.mjs <plik z irealb://…> ["część tytułu"]'); process.exit(2); }
  const pl = parsePlaylist(readFileSync(file, 'utf8'));
  const hits = pl.songs.filter((x) => x.title.toLowerCase().includes(filter.toLowerCase()));
  console.log(JSON.stringify({ playlist: pl.name, count: pl.songs.length, songs: hits.slice(0, 20).map(packDraft) }, null, 1));
}
