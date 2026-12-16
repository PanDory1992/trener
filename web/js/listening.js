// Odsłuch zespołu (2.7, W4 przed E4): why does the band sound "basic"? Eight A/B pairs, each changing ONE thing in
// what the band plays, through your own instruments in Studio One. A = the band as it is now, B = the same loop with
// one change. Your answers (and whether it is the instrument's sound itself) decide what E4 changes. Pure: tests in
// listening.test.js. Same seed for A and B, so the only difference is the change.
import { jamCycle, KEYS_CH } from './grooves.js';
import { progFor } from './progs.js';
import { makeKey } from './theory.js';
import { toNotes, toEvents } from './bandfeel.js';

const DRUM = 9, BASS = 1, KEYS = KEYS_CH;
const HATS = new Set([42, 44, 46, 51, 53]), SNARE = new Set([37, 38, 40]);

export { toNotes, toEvents };

// where a time falls in the beat: 0 = on the beat, 0.5 = the straight "and"
const frac = (t, beat) => { const x = t / beat; return x - Math.floor(x + 1e-6); };
const beatIn = (t, beat, beats) => Math.floor(t / beat + 1e-6) % beats;

export const TESTS = [
  { id: 'akcenty', title: 'Akcenty perkusji', groove: 'swing', prog: 'iiVI', key: ['C', 0, 'major'], tempo: 132,
    b: 'Ride i hi-hat z akcentem na 2 i 4, ciche uderzenia między nimi, werbel tylko tam, gdzie ma coś powiedzieć.',
    change: (ns, { beat, beats }) => ns.map((n) => {
      if (n.ch !== DRUM) return n;
      const off = Math.abs(frac(n.t, beat)) > 0.08 && Math.abs(frac(n.t, beat) - 1) > 0.08;
      const b = beatIn(n.t, beat, beats);
      if (HATS.has(n.p)) return { ...n, v: off ? n.v * 0.55 : b % 2 ? Math.max(n.v, 96) : n.v * 0.8 };
      if (SNARE.has(n.p)) return { ...n, v: off || b % 2 === 0 ? n.v * 0.35 : n.v };
      return n;
    }) },
  { id: 'swing', title: 'Ósemki bardziej bujające', groove: 'swing', prog: 'iiVI', key: ['F', 0, 'major'], tempo: 120,
    b: 'Druga ósemka w każdym uderzeniu później (bliżej 2,5 : 1), w perkusji i basie.',
    change: (ns, { beat }) => ns.map((n) => {
      if (n.ch !== DRUM && n.ch !== BASS) return n;
      const f = frac(n.t, beat);
      if (f < 0.5 || f > 0.75) return n;
      const d = (0.72 - f) * beat;
      return { ...n, t: n.t + d, end: n.end + d };
    }) },
  { id: 'luz', title: 'Luz: werbel lekko za bitem', groove: 'funk', prog: 'dorycki', key: ['D', 0, 'minor'], tempo: 96,
    b: 'Werbel 18 ms później, bas na „raz” odrobinę wcześniej: groove „siedzi” zamiast stać.',
    change: (ns, { beat, beats }) => ns.map((n) => {
      if (n.ch === DRUM && SNARE.has(n.p)) return { ...n, t: n.t + 0.018, end: n.end + 0.018 };
      if (n.ch === BASS && beatIn(n.t, beat, beats) === 0 && frac(n.t, beat) < 0.05) return { ...n, t: n.t - 0.008 };
      return n;
    }) },
  { id: 'bas', title: 'Artykulacja basu', groove: 'bossa', prog: 'jazzMoll', key: ['C', 0, 'minor'], tempo: 120,
    b: 'Bas krótszy (oddycha między dźwiękami), mocniej na „raz”, ciszej dźwięki prowadzące.',
    change: (ns, { beat, beats }) => ns.map((n) => {
      if (n.ch !== BASS) return n;
      const one = beatIn(n.t, beat, beats) === 0 && frac(n.t, beat) < 0.05;
      return { ...n, end: n.t + (n.end - n.t) * 0.6, v: one ? n.v + 14 : n.v - 10 };
    }) },
  { id: 'uklad', title: 'Klawisze: lżejszy układ', groove: 'ballada', prog: 'ballada', key: ['G', 0, 'major'], tempo: 72,
    b: 'Akordy klawiszy najwyżej z trzech dźwięków, bez dublowania, wyżej i ciszej: zostawiają miejsce tobie.',
    change: (ns) => {
      const out = ns.filter((n) => n.ch !== KEYS);
      const groups = new Map();
      for (const n of ns.filter((x) => x.ch === KEYS)) { const k = Math.round(n.t * 100); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(n); }
      for (const g of groups.values()) {
        const seen = new Set();
        const uniq = g.sort((a, b) => b.p - a.p).filter((n) => !seen.has(n.p % 12) && seen.add(n.p % 12)).slice(0, 3);
        const lift = Math.max(...uniq.map((n) => n.p)) < 72 ? 12 : 0;
        uniq.forEach((n) => out.push({ ...n, p: n.p + lift, v: n.v - 12 }));
      }
      return out;
    } },
  { id: 'mniej', title: 'Klawisze: mniej uderzeń', groove: 'manouche', prog: 'gypsy', key: ['A', 0, 'minor'], tempo: 160,
    b: 'Co drugie uderzenie klawiszy znika: więcej powietrza, zespół nie zagaduje.',
    change: (ns) => {
      const times = [...new Set(ns.filter((n) => n.ch === KEYS).map((n) => Math.round(n.t * 100)))].sort((a, b) => a - b);
      const drop = new Set(times.filter((_, k) => k % 2 === 1));
      return ns.filter((n) => n.ch !== KEYS || !drop.has(Math.round(n.t * 100)));
    } },
  { id: 'balans', title: 'Balans: bas i perkusja przed klawiszami', groove: 'neosoul', prog: 'neoMinor', key: ['E', 0, 'minor'], tempo: 84,
    b: 'Bas głośniej, klawisze ciszej: dół niesie, środek zostaje dla ciebie.',
    change: (ns) => ns.map((n) => (n.ch === BASS ? { ...n, v: n.v + 16 } : n.ch === KEYS ? { ...n, v: n.v - 20 } : n)) },
  { id: 'luk', title: 'Dynamika w czasie', groove: 'pop', prog: 'ballad', key: ['D', 0, 'major'], tempo: 92,
    b: 'Cały zespół zaczyna cicho, rośnie do połowy i wraca: muzyka oddycha zamiast stać na jednej głośności.',
    change: (ns, { total }) => ns.map((n) => ({ ...n, v: n.v * (0.7 + 0.45 * Math.sin(Math.PI * Math.min(1, n.t / total))) })) },
];
export const TEST = Object.fromEntries(TESTS.map((t) => [t.id, t]));

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

/** The two versions of one test: { a, b } as bus events (about 14 s of the loop), and seconds. */
export function pair(id) {
  const T = TEST[id];
  const key = makeKey(...T.key);
  const prog = progFor(T.prog);
  const laps = [];
  let at = 0, prevVoicing = null, beat = 0.5, beats = 4;
  const rng = seeded(7);
  // laps until about 14 s (one lap if the loop is long), the last one with a fill: long enough to hear, short enough to compare
  const lapLen = jamCycle({ key, prog, groove: T.groove, tempo: T.tempo, band: true, polish: false, rng: seeded(1) }).seconds;
  const n = Math.max(1, Math.min(4, Math.round(14 / lapLen)));
  for (let lap = 0; lap < n; lap++) {
    const c = jamCycle({ key, prog, groove: T.groove, tempo: T.tempo, band: true, role: 'sluchaj', keysOwn: true, drummer: 3, polish: false, fill: n > 1 && lap === n - 1, crash: lap > 0, prevVoicing, rng });
    laps.push(...c.events.map((e) => ({ ...e, t: e.t + at })));
    prevVoicing = c.chords[c.chords.length - 1].voicing;
    beat = c.tm.beat; beats = c.groove.beats || 4;
    at += c.seconds;
  }
  const a = laps.sort((x, y) => x.t - y.t);
  const b = toEvents(T.change(toNotes(a), { beat, beats, total: at }));
  return { a, b, seconds: at };
}

// 2.14: a new band style is heard before a song uses it (plan „Nauka piosenki”, ryzyko „nowy styl brzmi sztucznie”).
// The band exactly as it will play the song (with the polish of 2.8), about 16 s, and one question.
export const NEW_STYLES = [
  { id: 'chacha', groove: 'chacha', prog: 'jazzMoll', key: ['D', 0, 'minor'], tempo: 120, song: 'Sway',
    ask: 'Czy to brzmi jak cha-cha-chá z płyt lat 50.? Słuchaj dzwonka na każdą ćwierćnutę i „cza-cza” na czwórce.' },
  { id: 'jazz54', groove: 'jazz54', prog: 'jazzMoll', key: ['E', -1, 'minor'], tempo: 172, song: 'Take Five',
    ask: 'Czy to buja w pięciu jak kwartet Brubecka? Słuchaj, czy takt dzieli się na 3+2 (akcent na 1 i 4) i czy ride swinguje.' },
];

/** One new style as bus events: { events, seconds }. */
export function styleDemo(id) {
  const T = NEW_STYLES.find((x) => x.id === id);
  const key = makeKey(...T.key);
  const prog = progFor(T.prog);
  const rng = seeded(11);
  const events = [];
  let at = 0, prevVoicing = null;
  for (let lap = 0; at < 15; lap++) {
    const c = jamCycle({ key, prog, groove: T.groove, tempo: T.tempo, band: true, role: 'sluchaj', keysOwn: true, drummer: 3, fill: at + 8 >= 15, crash: lap > 0, barOffset: lap * 4, prevVoicing, rng });
    events.push(...c.events.map((e) => ({ ...e, t: e.t + at })));
    prevVoicing = c.chords[c.chords.length - 1].voicing;
    at += c.seconds;
  }
  return { events: events.sort((x, y) => x.t - y.t), seconds: at };
}
