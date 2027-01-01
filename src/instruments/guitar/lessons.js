// The lesson path for brand-new players: open strings, first fingers, a first tune, first chords, strumming.
// Written in the song notation (see singing/songs/notation.js). Exercises are original; Hot Cross Buns is a
// traditional (public-domain) tune. Pitches are where the guitar actually plays them (guitar sounds an octave
// below written music), and lessons are never moved to another key or octave.

import { parseSong } from '../singing/songs/notation.js';

/** @typedef {import('../singing/songs/notation').SongSource} SongSource */
/** @typedef {import('../../types').Song} Song */
/** @typedef {import('../../types').Lesson} Lesson */

/**
 * Listen, then play it back: the app plays each note (🎧, not scored), then the kid plays it.
 * @param {Array<[string, string]>} notes [pitch, name shown]
 */
export const echo = (notes) => notes.flatMap(([pitch, name], i) => [
  `@${name}=${pitch}:2 ~:1`,
  `${i === notes.length - 1 ? '*' : ''}${name}=${pitch}:3 ~:1`,
]);

/** One bar of strumming a chord, counting 1 2 3 4 (the notes are only the guide and the words). @param {string} chord @param {string[]} pitches */
const bar = (chord, pitches) => `[${chord}]1=${pitches[0]} 2=${pitches[1]} 3=${pitches[2]} 4=${pitches[3]}`;
const ARP = /** @type {Record<string, string[]>} */ ({
  Em: ['E4', 'G4', 'B4', 'G4'],
  G: ['G4', 'B4', 'D5', 'B4'],
  C: ['C4', 'E4', 'G4', 'E4'],
  D: ['D4', 'F#4', 'A4', 'F#4'],
});
/** @param {...string} chords */
const bars = (...chords) => chords.map((c) => bar(c, ARP[c]));

const hotCrossBuns = [
  'Hot=B3 cross=A3 buns=G3:2',
  'Hot=B3 cross=A3 buns=G3:2',
  'One=G3:0.5 a=G3:0.5 pen-=G3:0.5 ny=G3:0.5 two=A3:0.5 a=A3:0.5 pen-=A3:0.5 ny=A3:0.5',
  'Hot=B3 cross=A3 *buns=G3:2',
];

/** @typedef {Omit<SongSource, 'lesson' | 'category'> & { mode: Lesson['mode'] }} LessonSource */

/** @type {Record<'guitar' | 'loog', LessonSource[]>} */
const PATHS = {
  guitar: [
    { slug: 'open-low', title: 'Open strings: E, A, D', emoji: '👋', bpm: 80, countIn: 2, mode: 'notes',
      lines: echo([['E2', 'E'], ['A2', 'A'], ['D3', 'D'], ['A2', 'A'], ['E2', 'E'], ['D3', 'D']]) },
    { slug: 'open-high', title: 'Open strings: G, B, E', emoji: '✋', bpm: 80, countIn: 2, mode: 'notes',
      lines: echo([['G3', 'G'], ['B3', 'B'], ['E4', 'E'], ['B3', 'B'], ['G3', 'G'], ['E4', 'E']]) },
    { slug: 'first-fingers', title: 'First fingers: B, C, D', emoji: '☝️', bpm: 76, countIn: 2, mode: 'notes',
      lines: echo([['B3', 'B'], ['C4', 'C'], ['D4', 'D'], ['C4', 'C'], ['B3', 'B'], ['D4', 'D']]) },
    { slug: 'hot-cross-buns', title: 'First tune: Hot Cross Buns', emoji: '🥯', bpm: 84, countIn: 4, mode: 'notes', lines: hotCrossBuns },
    { slug: 'chord-em', title: 'First chord: Em', emoji: '🤘', bpm: 72, countIn: 4, mode: 'chords', lines: bars('Em', 'Em', 'Em', 'Em') },
    { slug: 'chords-em-g', title: 'Changing: Em and G', emoji: '🔄', bpm: 72, countIn: 4, mode: 'chords', lines: bars('Em', 'G', 'Em', 'G', 'Em', 'G', 'Em') },
    { slug: 'chords-gcd', title: 'Three chords: G, C, D', emoji: '🎶', bpm: 72, countIn: 4, mode: 'chords', lines: bars('G', 'C', 'G', 'D', 'G', 'C', 'D', 'G') },
    { slug: 'strum', title: 'Strum on the beat', emoji: '🥁', bpm: 80, countIn: 4, mode: 'strum', lines: bars('Em', 'Em', 'Em', 'Em', 'Em', 'Em') },
  ],
  loog: [
    { slug: 'open', title: 'Open strings: G, B, E', emoji: '👋', bpm: 80, countIn: 2, mode: 'notes',
      lines: echo([['G3', 'G'], ['B3', 'B'], ['E4', 'E'], ['B3', 'B'], ['G3', 'G'], ['E4', 'E']]) },
    { slug: 'first-fingers', title: 'First fingers: B, C, D', emoji: '☝️', bpm: 76, countIn: 2, mode: 'notes',
      lines: echo([['B3', 'B'], ['C4', 'C'], ['D4', 'D'], ['C4', 'C'], ['B3', 'B'], ['D4', 'D']]) },
    { slug: 'hot-cross-buns', title: 'First tune: Hot Cross Buns', emoji: '🥯', bpm: 84, countIn: 4, mode: 'notes', lines: hotCrossBuns },
    { slug: 'chord-em', title: 'First chord: Em (no fingers!)', emoji: '🤘', bpm: 72, countIn: 4, mode: 'chords', lines: bars('Em', 'Em', 'Em', 'Em') },
    { slug: 'chords-g-c', title: 'One-finger chords: G and C', emoji: '🔄', bpm: 72, countIn: 4, mode: 'chords', lines: bars('G', 'C', 'G', 'C', 'G', 'C', 'G') },
    { slug: 'chords-gcd', title: 'Three chords: G, C, D', emoji: '🎶', bpm: 72, countIn: 4, mode: 'chords', lines: bars('G', 'C', 'G', 'D', 'G', 'C', 'D', 'G') },
    { slug: 'strum', title: 'Strum on the beat', emoji: '🥁', bpm: 80, countIn: 4, mode: 'strum', lines: bars('Em', 'Em', 'Em', 'Em', 'Em', 'Em') },
  ],
};

/** Every guitar and Loog lesson, guitar first, in path order. @type {Song[]} */
export const LESSONS = /** @type {const} */ (['guitar', 'loog']).flatMap((instrument) => PATHS[instrument].map(({ mode, ...src }, i) => parseSong({
  ...src,
  slug: `lesson-${instrument}-${src.slug}`,
  category: 'lesson',
  // Echo lessons: the kid copies what the app played, so no guide. Strumming: the guide's notes on every beat
  // would count as strums through a mic, so it starts off (it can be turned on with headphones).
  ...((mode === 'notes' && src.lines.some((l) => l.startsWith('@'))) || mode === 'strum' ? { guide: /** @type {const} */ ('off') } : {}),
  lesson: { instrument, step: i + 1, mode },
})));

/** The lesson path for one instrument, in order. @param {'guitar' | 'loog'} instrument */
export const lessonsFor = (instrument) => LESSONS.filter((s) => s.lesson?.instrument === instrument);
