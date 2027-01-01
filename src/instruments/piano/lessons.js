// The piano lesson path: five fingers on C D E F G, first tunes, the left hand, first chords.
// Exercises are original; Hot Cross Buns is traditional and Ode to Joy is Beethoven's (both public domain).
// Pitches are the actual keys on the 25-key keyboard (C4 = the middle C), and lessons never change key.

import { parseSong } from '../singing/songs/notation.js';
import { echo } from '../guitar/lessons.js';

/** @typedef {import('../../types').Song} Song */
/** @typedef {Omit<import('../singing/songs/notation').SongSource, 'lesson' | 'category'> & { mode: 'notes' | 'chords', hand?: 'left' }} LessonSource */

/** One bar of a chord, held for four beats (the notes are only the guide and the counting). */
const ARP = /** @type {Record<string, string[]>} */ ({
  C: ['C4', 'E4', 'G4', 'E4'], F: ['F4', 'A4', 'C5', 'A4'], G: ['G3', 'B3', 'D4', 'B3'],
});
/** @param {...string} chords */
const bars = (...chords) => chords.map((c) => `[${c}]${ARP[c].map((p, i) => `${i + 1}=${p}`).join(' ')}`);

/** @type {LessonSource[]} */
const PATH = [
  { slug: 'find-c', title: 'Find C, D, E', emoji: '👍', bpm: 80, countIn: 2, mode: 'notes',
    lines: echo([['C4', 'C'], ['D4', 'D'], ['E4', 'E'], ['D4', 'D'], ['C4', 'C'], ['E4', 'E']]) },
  { slug: 'five-fingers', title: 'Five fingers: C to G', emoji: '🖐️', bpm: 80, countIn: 2, mode: 'notes',
    lines: echo([['E4', 'E'], ['F4', 'F'], ['G4', 'G'], ['F4', 'F'], ['C4', 'C'], ['G4', 'G']]) },
  { slug: 'finger-walk', title: 'Finger walk', emoji: '🚶', bpm: 72, countIn: 4, mode: 'notes',
    lines: ['C=C4 D=D4 E=E4 F=F4 G=G4:2 ~:2', 'G=G4 F=F4 E=E4 D=D4 C=C4:2 ~:2', 'C=C4 E=E4 D=D4 F=F4 E=E4 G=G4 *C=C4:2'] },
  { slug: 'hot-cross-buns', title: 'First tune: Hot Cross Buns', emoji: '🥯', bpm: 80, countIn: 4, mode: 'notes',
    lines: [
      'Hot=E4 cross=D4 buns=C4:2',
      'Hot=E4 cross=D4 buns=C4:2',
      'One=C4:0.5 a=C4:0.5 pen-=C4:0.5 ny=C4:0.5 two=D4:0.5 a=D4:0.5 pen-=D4:0.5 ny=D4:0.5',
      'Hot=E4 cross=D4 *buns=C4:2',
    ] },
  { slug: 'ode-to-joy', title: 'Ode to Joy', emoji: '🎼', bpm: 88, countIn: 4, mode: 'notes',
    lines: [
      'E=E4 E=E4 F=F4 G=G4 G=G4 F=F4 E=E4 D=D4',
      'C=C4 C=C4 D=D4 E=E4 E=E4:1.5 D=D4:0.5 D=D4:2',
      'E=E4 E=E4 F=F4 G=G4 G=G4 F=F4 E=E4 D=D4',
      'C=C4 C=C4 D=D4 E=E4 D=D4:1.5 C=C4:0.5 *C=C4:2',
    ] },
  { slug: 'left-hand', title: 'Left hand: C to G', emoji: '🤚', bpm: 76, countIn: 2, mode: 'notes', hand: 'left',
    lines: echo([['C3', 'C'], ['D3', 'D'], ['E3', 'E'], ['F3', 'F'], ['G3', 'G'], ['C3', 'C']]) },
  { slug: 'chord-c', title: 'First chord: C', emoji: '🤟', bpm: 72, countIn: 4, mode: 'chords', lines: bars('C', 'C', 'C', 'C') },
  { slug: 'chords-c-g', title: 'Changing: C and G', emoji: '🔄', bpm: 66, countIn: 4, mode: 'chords', lines: bars('C', 'G', 'C', 'G', 'C', 'G', 'C') },
  { slug: 'chords-cfg', title: 'Three chords: C, F, G', emoji: '🎶', bpm: 66, countIn: 4, mode: 'chords', lines: bars('C', 'F', 'C', 'G', 'C', 'F', 'G', 'C') },
];

/** @type {Song[]} */
export const PIANO_LESSONS = PATH.map(({ mode, hand, ...src }, i) => parseSong({
  ...src,
  slug: `lesson-piano-${src.slug}`,
  category: 'lesson',
  ...(src.lines[0].startsWith('@') ? { guide: /** @type {const} */ ('off') } : {}),
  lesson: { instrument: 'piano', step: i + 1, mode, ...(hand ? { hand } : {}) },
}));
