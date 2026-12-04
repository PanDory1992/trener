// 1.26 (W-08, W-19): the rhythm of the accompaniment as a parameter. The same chords (Jak zagrać: which notes) played
// in the rhythm of a style: block, eighths, Charleston, la pompe, stride, boogie, funk sixteenths, montuno, skank,
// bossa. Each pattern is a lab with its one rule (`say`). Pure, no DOM; patterns.test.js.
//
// A hit: [beat in the bar (0–4), parts]. Parts: 'R' the right hand's chord, 'L' all the left hand's notes, 'L1' the
// bass, 'L5' its fifth, 'L6' its sixth, 'Lb7' its seventh, 'L8' the bass in octaves.

export const RHYTHMS = [
  { id: 'blok', name: 'Blok', hits: [[0, 'L R']], say: 'Cały akord na „raz” i trzymasz. Najpierw to, żeby ręce znały chwyty.' },
  { id: 'osemki', name: 'Ósemki', hits: [[0, 'L R'], [0.5, 'R'], [1, 'R'], [1.5, 'R'], [2, 'L R'], [2.5, 'R'], [3, 'R'], [3.5, 'R']], say: 'Prawa równe ósemki, lewa na 1 i 3. Pop i rock: ręka jak metronom, nadgarstek luźny.' },
  { id: 'charleston', name: 'Charleston', hits: [[0, 'L R'], [1.5, 'R']], say: 'Akord na „raz” i na „i” po dwójce. Najprostszy jazzowy comping: krótko, lekko, z powietrzem.' },
  { id: 'pompe', name: 'La pompe', hits: [[0, 'L1'], [1, 'R'], [2, 'L5'], [3, 'R']], say: 'Lewa bas na 1 i 3 (pryma, potem kwinta), prawa krótki akord na 2 i 4. Prawa odbija się od klawiszy jak gitara Django.' },
  { id: 'stride', name: 'Stride', hits: [[0, 'L8'], [1, 'R'], [2, 'L5'], [3, 'R']], say: 'Lewa skacze: bas oktawą na 1, akord na 2, kwinta na 3, akord na 4. Patrz na cel skoku, nie na rękę.' },
  { id: 'boogie', name: 'Boogie', hits: [[0, 'L1 L5 R'], [0.5, 'L1 L5'], [1, 'L1 L6'], [1.5, 'L1 L6'], [2, 'L1 Lb7'], [2.5, 'L1 Lb7'], [3, 'L1 L6'], [3.5, 'L1 L6']], say: 'Lewa ósemkami: kwinta, seksta, septyma, seksta nad prymą. Kciuk chodzi, mały palec stoi. Najpierw sama lewa, wolno.' },
  { id: 'funk16', name: 'Funk 16', hits: [[0, 'L1 R'], [0.75, 'R'], [1.5, 'R'], [2.5, 'L1'], [2.75, 'R'], [3.5, 'R']], say: 'Krótkie uderzenia prawej w szesnastkach, dużo pauz. Licz „raz-i-e-a”: liczy się to, czego nie grasz.' },
  { id: 'montuno', name: 'Montuno', hits: [[0, 'R'], [0.5, 'R'], [1.5, 'L5 R'], [2, 'R'], [3, 'L1 R'], [3.5, 'R']], say: 'Prawa w kółko jak kubański pianista, bas wyprzedza akord: na „i” po dwójce i na 4. Na „raz” bas milczy.' },
  { id: 'skank', name: 'Skank', hits: [[0, 'L1'], [0.5, 'R'], [1.5, 'R'], [2, 'L1'], [2.5, 'R'], [3.5, 'R']], say: 'Prawa tylko na „i”, krótko jak skrobnięcie. Reggae: „raz” zostaw basowi.' },
  { id: 'bossa', name: 'Bossa', hits: [[0, 'L1 R'], [1.5, 'R'], [2, 'L5'], [3, 'R']], say: 'Bas na 1 i 3 (pryma, kwinta), prawa synkopuje jak gitara. Cicho, równo, bez akcentów.' },
];
export const RHYTHM = Object.fromEntries(RHYTHMS.map((r) => [r.id, r]));

const OFF = { L5: 7, L6: 9, Lb7: 10 };

/**
 * plan: wayPlan's chords ([{ chord, bars, lh, rh }]) → hits for "Graj ze mną":
 * [{ chord, lh, rh, frame: {lh, rh}, beats, first, part: 'akord' | 'bas' | 'oba' }]. bassOf(chord): the bass when the
 * way to play has no left hand (patterns that need one get it).
 */
export function applyRhythm(plan, id = 'blok', bassOf = () => 36) {
  const R = RHYTHM[id] || RHYTHM.blok;
  const out = [];
  for (const x of plan) {
    const bars = Math.max(1, Math.round(x.bars || 1));
    const root = x.lh && x.lh.length ? Math.min(...x.lh) : bassOf(x.chord);
    const allL = new Set();
    const hits = [];
    for (let b = 0; b < bars; b++) {
      R.hits.forEach(([t, parts], j) => {
        const lh = new Set(), rh = [];
        for (const p of parts.split(' ')) {
          if (p === 'R') rh.push(...x.rh);
          else if (p === 'L') (x.lh && x.lh.length ? x.lh : [root]).forEach((n) => lh.add(n));
          else if (p === 'L1') lh.add(root);
          else if (p === 'L8') { lh.add(root); lh.add(root + 12); }
          else if (OFF[p] != null) { lh.add(root); lh.add(root + OFF[p]); }
        }
        if (parts === 'L5') { lh.delete(root); lh.add(root + 7); }   // la pompe / stride / bossa: the fifth alone on 3
        [...lh].forEach((n) => allL.add(n));
        hits.push({ t: b * 4 + t, lh: [...lh].sort((a, c) => a - c), rh: [...new Set(rh)], first: b === 0 && j === 0 });
      });
    }
    // R.hits with only R and a right hand that plays nothing (no rh): drop empty hits
    const real = hits.filter((h) => h.lh.length || h.rh.length);
    real.forEach((h, k) => {
      const next = k + 1 < real.length ? real[k + 1].t : bars * 4;
      const part = h.lh.length && h.rh.length ? 'oba' : h.lh.length ? 'bas' : 'akord';
      out.push({ chord: x.chord, lh: h.lh, rh: h.rh, frame: { lh: [...allL], rh: x.rh }, beats: next - h.t, first: k === 0, part });
    });
  }
  return out;
}

/** What each rhythm trains (learner.js, W-29). */
export const RHYTHM_TAGS = { blok: [], osemki: ['A1', 'R2'], charleston: ['A1', 'A3'], pompe: ['A2', 'R5', 'R3'], stride: ['A2', 'T3', 'R5'], boogie: ['A2', 'R5'], funk16: ['A1', 'R4'], montuno: ['A1', 'R4'], skank: ['A1', 'R4'], bossa: ['A1', 'R4'] };
