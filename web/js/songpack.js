// 2.12 Paczka piosenki (wydanie A planu „Nauka piosenki”): one format for every song learned in Trener.
// A pack is a folder on the PC (CodexPedalModes/piosenki-nauka/<slug>/piosenka.json, never in the public repo):
// facts about the recording, key, tempo, meter, band style, sections (each once) with chords bar by bar, the form
// in the order of the recording, figures (riffs, vamps) and how sure each part is. Pure (tested in node).
// A song pasted in Piosenki is a minimal pack: sections only (`packFromText`), so one code handles both.

import { parseChart, parseChord, degreeIn } from './songs.js';
import { GROOVE, timing } from './grooves.js';
import { makeKey } from './theory.js';

export const PACK_V = 1;
export const STATES = ['szkic', 'sprawdzona', 'potwierdzona'];
export const STATE_NAMES = { szkic: 'szkic', sprawdzona: 'sprawdzona automatycznie', potwierdzona: 'potwierdzona' };
const SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/;
const NOISE = /^(\||\|\||-+|x\d+|\(x\d+\)|\d+x|N\.?C\.?|%|\/|:\||\|:|\.\.\.|…)$/i;

/** "Eb minor", "E♭ moll", "C", "f#m" → key or null. */
export function parseKeyName(s) {
  const m = /^\s*([A-Ga-gH])\s*(bb|##|b|#|♭|♯)?\s*(major|minor|dur|moll|maj|min|m)?\s*$/i.exec(String(s || ''));
  if (!m) return null;
  let letter = m[1].toUpperCase();
  if (letter === 'H') letter = 'B';
  const acc = { b: -1, '♭': -1, bb: -2, '#': 1, '♯': 1, '##': 2 }[m[2] || ''] || 0;
  const w = (m[3] || '').toLowerCase();
  const minor = w === 'minor' || w === 'moll' || w === 'min' || w === 'm' || (!w && m[1] === m[1].toLowerCase());
  return makeKey(letter, acc, minor ? 'minor' : 'major');
}

/** Meter "5/4" → { num, den } or null. */
export function parseMeter(m) {
  const x = /^\s*(\d{1,2})\s*\/\s*(2|4|8|16)\s*$/.exec(String(m || ''));
  return x ? { num: Number(x[1]), den: Number(x[2]) } : null;
}

/** Beats in one bar as a chart counts them ("Ebm:3" in 5/4): the meter's numerator. */
export const meterBeats = (pack) => (parseMeter(pack && pack.meter) || { num: 4 }).num;

/** An older pack brought up to PACK_V (today only v1 exists; the place where later formats are converted). */
export function migrate(p) {
  if (!p || typeof p !== 'object') return p;
  const out = JSON.parse(JSON.stringify(p));
  if (out.v == null) out.v = 1;
  return out;
}

/** Tokens of a chart that are neither chords ("Ebm", "Ebm:3") nor bar lines and repeat marks. */
export function unknownTokens(chart) {
  const bad = [];
  for (const line of String(chart || '').split('\n')) {
    const body = line.replace(/^\s*\[[^\]]*\]/, '');
    for (const raw of body.split(/\s+/).filter(Boolean)) {
      if (NOISE.test(raw)) continue;
      const t = raw.replace(/^\|+|\|+$/g, '');
      if (!t) continue;
      const m = /^(.+):(\d+(?:[.,]\d+)?)$/.exec(t);
      if (!parseChord(m ? m[1] : t)) bad.push(t);
    }
  }
  return bad;
}

/** One section's chart, parsed in the pack's meter: { chords, beats (quarters of a bar), bars (beats per bar) }. */
export function sectionChart(pack, sec) {
  const s = parseChart(sec.chart, { meterBeats: meterBeats(pack) }).sections[0];
  return s || { name: sec.name, chords: [], beats: [], bars: [] };
}

/** Problems that stop a pack (errors) and things to look at (warnings). Never throws. */
export function validate(input) {
  const errors = [];
  const warnings = [];
  const p = migrate(input);
  if (!p || typeof p !== 'object' || Array.isArray(p)) return { ok: false, errors: ['Paczka nie jest obiektem JSON.'], warnings };
  const str = (v) => typeof v === 'string' && v.trim().length > 0;
  if (typeof p.v !== 'number' || p.v > PACK_V) errors.push(`Wersja formatu ${p.v} nieznana (znam do ${PACK_V}).`);
  if (!SLUG.test(p.slug || '')) errors.push('slug: małe litery, cyfry i myślniki, np. "sway".');
  if (!str(p.artist)) errors.push('artist: brak wykonawcy.');
  if (!str(p.title)) errors.push('title: brak tytułu.');
  if (!STATES.includes(p.state)) errors.push(`state: jedno z ${STATES.join(', ')}.`);
  if (!parseKeyName(p.key)) errors.push(`key: nie rozumiem tonacji „${p.key}” (np. "Eb minor").`);
  if (!(typeof p.tempo === 'number' && p.tempo >= 30 && p.tempo <= 320)) errors.push('tempo: liczba 30–320.');
  const meter = parseMeter(p.meter);
  if (!meter) errors.push(`meter: nie rozumiem metrum „${p.meter}” (np. "4/4", "5/4").`);
  const g = GROOVE[p.style];
  if (!g) errors.push(`style: nie ma stylu zespołu „${p.style}”.`);
  else if (meter && !String(g.meter).startsWith(`${meter.num}/${meter.den}`)) errors.push(`style: styl „${g.name}” gra w ${g.meter}, a piosenka w ${p.meter}.`);
  if (g && typeof p.tempo === 'number' && g.range && (p.tempo < g.range[0] || p.tempo > g.range[1])) warnings.push(`tempo ${p.tempo} poza zwykłym zakresem stylu ${g.name} (${g.range[0]}–${g.range[1]}).`);
  const secs = Array.isArray(p.sections) ? p.sections : [];
  if (!secs.length) errors.push('sections: co najmniej jedna sekcja.');
  const ids = new Set();
  for (const [i, s] of secs.entries()) {
    const where = `sekcja ${s && s.id ? `„${s.id}”` : i + 1}`;
    if (!s || !str(s.id)) { errors.push(`${where}: brak id.`); continue; }
    if (ids.has(s.id)) errors.push(`${where}: id się powtarza.`);
    ids.add(s.id);
    if (!str(s.chart)) { errors.push(`${where}: brak akordów.`); continue; }
    const bad = unknownTokens(s.chart);
    if (bad.length) errors.push(`${where}: nieznane akordy ${bad.slice(0, 5).join(', ')}.`);
    if (meter) {
      const c = sectionChart(p, s);
      if (!c.chords.length) errors.push(`${where}: nie widzę akordów.`);
      c.bars.forEach((b, k) => { if (Math.abs(b - meter.num) > 1e-6) errors.push(`${where}, takt ${k + 1}: ${fmt(b)} uderzeń zamiast ${meter.num}.`); });
    }
    if (s.sure != null && !(typeof s.sure === 'number' && s.sure >= 0 && s.sure <= 1)) errors.push(`${where}: sure to liczba 0–1.`);
    if (typeof s.sure === 'number' && s.sure < 0.75) warnings.push(`${where}: pewność ${s.sure}${s.why ? ` (${s.why})` : ''}, do odsłuchu.`);
  }
  const form = Array.isArray(p.form) ? p.form : [];
  if (!form.length) errors.push('form: kolejność sekcji jak w nagraniu, np. ["intro","A","A","B","A"].');
  for (const f of form) if (!ids.has(f)) errors.push(`form: nie ma sekcji „${f}”.`);
  for (const id of ids) if (form.length && !form.includes(id)) warnings.push(`Sekcja „${id}” nie występuje w formie.`);
  for (const [i, f] of (Array.isArray(p.figures) ? p.figures : []).entries()) {
    const where = `figura ${f && f.id ? `„${f.id}”` : i + 1}`;
    if (!f || !str(f.id) || !str(f.name)) errors.push(`${where}: potrzebne id i nazwa.`);
    else if (f.section != null && !ids.has(f.section)) errors.push(`${where}: nie ma sekcji „${f.section}”.`);
    else if (f.section == null && (!Number.isInteger(f.track) || f.track < 0)) errors.push(`${where}: track to numer ścieżki w melodia.mid (od 0), albo section: figura w sekcji.`);
    else if (f.track != null && (!Number.isInteger(f.track) || f.track < 0)) errors.push(`${where}: track to numer ścieżki w melodia.mid (od 0).`);
    else if (!Number.isInteger(f.startBar) || f.startBar < 1 || !(f.bars > 0)) errors.push(`${where}: startBar od 1 i bars > 0.`);
  }
  if (p.figures && !Array.isArray(p.figures)) errors.push('figures: lista.');
  // 2.16: the melody in melodia.mid, section by section
  if (p.melody != null) {
    const m = p.melody;
    if (typeof m !== 'object' || !Number.isInteger(m.track) || m.track < 0) errors.push('melody: track to numer ścieżki w melodia.mid (od 0).');
    else if (m.shift != null && !(Number.isInteger(m.shift) && Math.abs(m.shift) <= 24)) errors.push('melody: shift to liczba półtonów od −24 do 24.');
    else if (!m.sections || typeof m.sections !== 'object' || !Object.keys(m.sections).length) errors.push('melody: sections, np. {"A": 5} (takt, w którym sekcja zaczyna się w pliku).');
    else for (const [id, bar] of Object.entries(m.sections)) {
      if (!ids.has(id)) errors.push(`melody: nie ma sekcji „${id}”.`);
      else if (!Number.isInteger(bar) || bar < 1) errors.push(`melody: sekcja „${id}” zaczyna się w takcie od 1.`);
    }
  }
  if (p.ref && p.ref.seconds != null && !(p.ref.seconds > 0)) errors.push('ref.seconds: długość nagrania w sekundach.');
  return { ok: errors.length === 0, errors, warnings };
}
const fmt = (x) => (Number.isInteger(x) ? String(x) : x.toFixed(2).replace(/\.?0+$/, ''));

/** The form, section by section: [{ sec, n (1 = first time this section sounds), chart }]. */
export function formSections(pack) {
  const byId = Object.fromEntries((pack.sections || []).map((s) => [s.id, s]));
  const seen = {};
  return (pack.form || []).filter((id) => byId[id]).map((id) => {
    seen[id] = (seen[id] || 0) + 1;
    return { sec: byId[id], n: seen[id], chart: sectionChart(pack, byId[id]) };
  });
}

/** Bars of the whole form (the recording, head to tail). */
export const formBars = (pack) => formSections(pack).reduce((s, f) => s + f.chart.beats.reduce((a, b) => a + b, 0) / 4, 0);

/** How long the form lasts at the pack's tempo, in seconds (from the band style's own bar). */
export function formSeconds(pack) {
  const g = GROOVE[pack.style];
  if (!g || !(pack.tempo > 0)) return 0;
  return formBars(pack) * timing(g, pack.tempo).bar;
}

/** The recording's length against the form: { expected, actual, ratio, ok } (ok = within 10%). */
export function lengthCheck(pack, seconds = pack.ref && pack.ref.seconds) {
  const expected = formSeconds(pack);
  if (!(seconds > 0) || !(expected > 0)) return { expected, actual: seconds || 0, ratio: 0, ok: null };
  const ratio = seconds / expected;
  return { expected, actual: seconds, ratio, ok: Math.abs(ratio - 1) <= 0.1 };
}

/** Name of one pass of a section in the form: "A", "A (2. raz)". */
export const passName = (f) => `${f.sec.name || f.sec.id}${f.n > 1 ? ` (${f.n}. raz)` : ''}`;

/**
 * A pack as a song for Piosenki and the band: the chart in the order of the form (so "Cała piosenka" plays the
 * recording's form), plus what the pack knows (key, style, tempo, meter) so nothing has to be guessed.
 */
export function packToSong(pack) {
  const text = formSections(pack).map((f) => `[${passName(f)}]\n${String(f.sec.chart).trim()}`).join('\n\n');
  return {
    id: `pack:${pack.slug}`,
    title: pack.title,
    note: `${pack.artist} · ${STATE_NAMES[pack.state] || pack.state}`,
    text,
    pack: { slug: pack.slug, state: pack.state, key: pack.key, style: pack.style, tempo: pack.tempo, meter: pack.meter, artist: pack.artist },
    meterBeats: meterBeats(pack),
  };
}

/** A pasted song as a minimal pack: its sections in order, each once in the form (no form, figures, facts). */
export function packFromText(song) {
  const chart = parseChart(song.text);
  // bars rebuilt from the chords' lengths (4/4): "| Fmaj7 | Em7:2 D#m7:2 |"
  const barsOf = (s) => {
    const out = [];
    let bar = [], used = 0;
    s.chords.forEach((c, k) => {
      const b = s.beats[k];
      bar.push(b === 4 ? c.text : `${c.text}:${fmt(b)}`);
      used += b;
      if (used >= 4 - 1e-6) { out.push(`| ${bar.join(' ')} `); bar = []; used = 0; }
    });
    if (bar.length) out.push(`| ${bar.join(' ')} `);
    return out.join('') + '|';
  };
  const sections = chart.sections.filter((s) => s.chords.length).map((s, i) => ({ id: `s${i + 1}`, name: s.name, chart: barsOf(s) }));
  return { v: PACK_V, minimal: true, slug: String(song.id || 'piosenka').toLowerCase().replace(/[^a-z0-9-]/g, '-').slice(0, 60) || 'piosenka', artist: '', title: song.title || '', state: 'potwierdzona', meter: '4/4', sections, form: sections.map((s) => s.id) };
}

/**
 * Steps for the band (songBand / jamCycle) from passes of the form (formSections or a part of it), in the pack's
 * key: { key, steps, where: [{ pass, ci }] } — `where[k]` says which pass and chord the band's chord k is.
 */
export function bandSteps(pack, passes = formSections(pack)) {
  const key = parseKeyName(pack.key);
  const steps = [];
  const where = [];
  if (!key) return { key, steps, where };
  passes.forEach((f, pass) => f.chart.chords.forEach((c, ci) => {
    const d = degreeIn(key, c);
    const st = { k: 'chord', d: d.deg, a: d.alt, q: c.quality, bars: f.chart.beats[ci] / 4, lock: 1 };
    if (c.bass && c.bass.pc !== c.pc) st.bass = (((c.bass.pc - c.pc) % 12) + 12) % 12;
    steps.push(st);
    where.push({ pass, ci });
  }));
  return { key, steps, where };
}
