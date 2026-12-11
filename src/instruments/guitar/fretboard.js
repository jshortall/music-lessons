// Guitars: strings, where to play each melody note, chord names and chord shapes.

/** @typedef {import('../../types').Note} Note */
/** @typedef {import('../../types').Chord} Chord */
/** @typedef {import('../../types').AgeBand} AgeBand */

/**
 * @typedef {object} Guitar
 * @property {'guitar' | 'loog'} id
 * @property {string} label
 * @property {number[]} strings Open-string pitches (MIDI), lowest string first.
 * @property {string[]} stringNames
 * @property {Record<string, number[]>} shapes Chord shapes: one fret per string, lowest first (-1 = don't play, 0 = open).
 * @property {Record<string, number[]>} fingers Which finger presses each string in a shape (1 = pointer … 4 = pinkie, 0 = none).
 */

/** @type {Guitar} */
export const GUITAR = {
  id: 'guitar',
  label: 'Guitar',
  strings: [40, 45, 50, 55, 59, 64], // E2 A2 D3 G3 B3 E4
  stringNames: ['E', 'A', 'D', 'G', 'B', 'e'],
  shapes: {
    C: [-1, 3, 2, 0, 1, 0], G: [3, 2, 0, 0, 0, 3], D: [-1, -1, 0, 2, 3, 2], A: [-1, 0, 2, 2, 2, 0],
    E: [0, 2, 2, 1, 0, 0], F: [-1, -1, 3, 2, 1, 1], Bb: [-1, 1, 3, 3, 3, 1],
    Am: [-1, 0, 2, 2, 1, 0], Em: [0, 2, 2, 0, 0, 0], Dm: [-1, -1, 0, 2, 3, 1], Bm: [-1, 2, 4, 4, 3, 2],
    C7: [-1, 3, 2, 3, 1, 0], G7: [3, 2, 0, 0, 0, 1], D7: [-1, -1, 0, 2, 1, 2], A7: [-1, 0, 2, 0, 2, 0],
    E7: [0, 2, 0, 1, 0, 0], B7: [-1, 2, 1, 2, 0, 2],
  },
  fingers: {
    C: [0, 3, 2, 0, 1, 0], G: [2, 1, 0, 0, 0, 3], D: [0, 0, 0, 1, 3, 2], A: [0, 0, 1, 2, 3, 0],
    E: [0, 2, 3, 1, 0, 0], F: [0, 0, 3, 2, 1, 1], Bb: [0, 1, 2, 3, 4, 1],
    Am: [0, 0, 2, 3, 1, 0], Em: [0, 2, 3, 0, 0, 0], Dm: [0, 0, 0, 2, 3, 1], Bm: [0, 1, 3, 4, 2, 1],
    C7: [0, 3, 2, 4, 1, 0], G7: [3, 2, 0, 0, 0, 1], D7: [0, 0, 0, 2, 1, 3], A7: [0, 0, 2, 0, 3, 0],
    E7: [0, 2, 0, 1, 0, 0], B7: [0, 2, 1, 3, 0, 4],
  },
};

/** Loog Pro: three strings, tuned like a guitar's top three (G B E). */
/** @type {Guitar} */
export const LOOG = {
  id: 'loog',
  label: 'Loog Pro',
  strings: [55, 59, 64], // G3 B3 E4
  stringNames: ['G', 'B', 'E'],
  shapes: {
    C: [0, 1, 0], G: [0, 0, 3], D: [2, 3, 2], A: [2, 2, 0], E: [1, 0, 0], F: [2, 1, 1], Bb: [3, 3, 1],
    Am: [2, 1, 0], Em: [0, 0, 0], Dm: [2, 3, 1], Bm: [4, 3, 2],
    C7: [3, 1, 0], G7: [0, 0, 1], D7: [2, 1, 2], A7: [0, 2, 0], E7: [1, 3, 0], B7: [2, 0, 2],
  },
  fingers: {
    C: [0, 1, 0], G: [0, 0, 3], D: [1, 3, 2], A: [1, 2, 0], E: [1, 0, 0], F: [2, 1, 1], Bb: [2, 3, 1],
    Am: [2, 1, 0], Em: [0, 0, 0], Dm: [2, 3, 1], Bm: [3, 2, 1],
    C7: [3, 1, 0], G7: [0, 0, 1], D7: [2, 1, 3], A7: [0, 2, 0], E7: [1, 3, 0], B7: [1, 0, 2],
  },
};

export const GUITARS = { guitar: GUITAR, loog: LOOG };

/** Highest fret used for melodies. */
const MAX_FRET = 12;

/**
 * @typedef {object} Fingering
 * @property {number} string Index into `strings` (0 = lowest).
 * @property {number} fret
 */

/** How hard a fret is to reach for a beginner: open strings and the first frets are easy. @param {number} fret */
const fretCost = (fret) => fret + (fret > 4 ? (fret - 4) * 1.5 : 0);

/**
 * Places every melody note on a string and fret, keeping to low frets and not jumping strings more than needed.
 * Notes that can't be played (too low or too high) get null.
 * @param {number[]} pitches MIDI notes.
 * @param {number[]} strings Open-string pitches, lowest first.
 * @returns {(Fingering | null)[]}
 */
export function fingerMelody(pitches, strings) {
  /** @type {(Fingering | null)[]} */ const out = [];
  let prev = -1;
  for (const p of pitches) {
    const midi = Math.round(p);
    let best = null, bestCost = Infinity;
    for (let s = 0; s < strings.length; s++) {
      const fret = midi - strings[s];
      if (fret < 0 || fret > MAX_FRET) continue;
      const cost = fretCost(fret) + (prev < 0 ? 0 : 0.3 * Math.abs(s - prev));
      if (cost < bestCost) { bestCost = cost; best = { string: s, fret }; }
    }
    out.push(best);
    if (best) prev = best.string;
  }
  return out;
}

/**
 * The octave to move a melody by so it sits best on the instrument (fewest unplayable notes, lowest frets).
 * @param {number[]} pitches
 * @param {number[]} strings
 */
export function bestOctave(pitches, strings) {
  let best = 0, bestCost = Infinity;
  for (const shift of [0, -12, 12, -24]) {
    const cost = fingerMelody(pitches.map((p) => p + shift), strings)
      .reduce((sum, f) => sum + (f ? fretCost(f.fret) : 100), 0);
    if (cost < bestCost - 1e-9) { bestCost = cost; best = shift; }
  }
  return best;
}

// --- Chord names ---

const SHARP_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const ROOTS = /** @type {Record<string, number>} */ ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });

/** @typedef {'' | 'm' | '7' | 'm7'} ChordQuality */
/** Pitch classes above the root for each chord quality. */
export const QUALITIES = /** @type {Record<ChordQuality, number[]>} */ ({ '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10] });

/**
 * "F#m" → { root: 6, quality: 'm' }.
 * @param {string} name
 * @returns {{ root: number, quality: ChordQuality }}
 */
export function parseChord(name) {
  const m = /^([A-G])([#b♯♭]?)(m7|m|7)?$/.exec(name.trim());
  if (!m) throw new Error(`Unknown chord "${name}"`);
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  return { root: (ROOTS[m[1]] + acc + 12) % 12, quality: /** @type {ChordQuality} */ (m[3] ?? '') };
}

/** @param {number} root @param {ChordQuality} quality */
export const chordName = (root, quality) => `${SHARP_NAMES[((root % 12) + 12) % 12]}${quality}`;

/** Moves a chord name by semitones: transposeChord('G7', 2) → 'A7'. @param {string} name @param {number} semitones */
export function transposeChord(name, semitones) {
  const { root, quality } = parseChord(name);
  return chordName(root + semitones, quality);
}

/** Drops sevenths for the youngest players: G7 → G. @param {string} name */
export function simpleChord(name) {
  const { root, quality } = parseChord(name);
  return chordName(root, quality === 'm7' ? 'm' : quality === '7' ? '' : quality);
}

/** For display: "Bb" → "B♭", "F#m" → "F♯m". @param {string} name */
export const prettyChord = (name) => name.replace('#', '♯').replace(/^([A-G])b/, '$1♭');

/** Pitch classes in a chord. @param {string} name */
export function chordTones(name) {
  const { root, quality } = parseChord(name);
  return QUALITIES[quality].map((i) => (root + i) % 12);
}

/** @param {string} name @param {Guitar} guitar @returns {number[] | undefined} */
export function shapeFor(name, guitar) {
  return guitar.shapes[name];
}

/** Fingers for a chord shape (same order as the shape). @param {string} name @param {Guitar} guitar @returns {number[] | undefined} */
export function fingersFor(name, guitar) {
  return guitar.fingers[name];
}

/** Finger for a melody note in first position: fret 1–4 → finger 1–4; open strings and higher frets: none (0). @param {number} fret */
export const fingerForFret = (fret) => (fret >= 1 && fret <= 4 ? fret : 0);

/**
 * The key change (−5…+6 semitones) that makes a song's chords easiest on this instrument:
 * every chord has a shape, with as few barre-ish chords (F, B♭, Bm) as possible.
 * @param {string[]} names
 * @param {Guitar} guitar
 */
export function easiestShift(names, guitar) {
  const unique = [...new Set(names)];
  if (!unique.length) return 0;
  const hard = new Set(['F', 'Bb', 'Bm', 'B7']);
  let best = 0, bestCost = Infinity;
  for (const shift of [0, 2, -2, -5, 5, 3, -3, 1, -1, 4, -4, 6]) {
    let cost = Math.abs(shift) * 0.01;
    for (const n of unique) {
      const t = transposeChord(n, shift);
      cost += !guitar.shapes[t] ? 10 : hard.has(t) ? 2 : 0;
    }
    if (cost < bestCost) { bestCost = cost; best = shift; }
  }
  return best;
}

/**
 * The song's chords in the kid's key, simplified for the youngest.
 * @param {Chord[]} chords
 * @param {number} shift
 * @param {AgeBand} band
 * @returns {Chord[]}
 */
export function playableChords(chords, shift, band) {
  return chords.map((c) => {
    const moved = transposeChord(c.name, shift);
    return { ...c, name: band === 'little' ? simpleChord(moved) : moved };
  });
}
