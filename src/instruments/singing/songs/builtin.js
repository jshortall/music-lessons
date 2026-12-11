import { parseSong } from './notation.js';
import { SEASONAL } from './seasonal.js';
import { LESSONS } from '../../guitar/lessons.js';

/** @typedef {import('./notation').SongSource} SongSource */
/** @typedef {import('../../../types').Song} Song */

// Traditional, public-domain songs. Notation is explained in notation.js.
// Melodies are taken from published scores, not memory (see scripts/README.md for the sources):
// Wikipedia's article scores for most, a public-domain score image (Mary) and a CC0 MIDI file
// (Old MacDonald) from Wikimedia Commons. A beat is a quarter note.
/** @type {SongSource[]} */
const SOURCES = [
  {
    slug: 'twinkle', title: 'Twinkle Twinkle Little Star', emoji: '⭐', bpm: 92, countIn: 4,
    lines: [
      '[C]Twin-=C4 kle=C4 twin-=G4 kle=G4 [F]lit-=A4 tle=A4 [C]*star=G4:2',
      '[F]How=F4 I=F4 [C]won-=E4 der=E4 [G]what=D4 you=D4 [C]are=C4:2',
      '[C]Up=G4 a-=G4 [F]bove=F4 the=F4 [C]world=E4 so=E4 [G]high=D4:2',
      '[C]Like=G4 a=G4 [F]dia-=F4 mond=F4 [C]in=E4 the=E4 [G]sky=D4:2',
      '[C]Twin-=C4 kle=C4 twin-=G4 kle=G4 [F]lit-=A4 tle=A4 [C]star=G4:2',
      '[F]How=F4 I=F4 [C]won-=E4 der=E4 [G]what=D4 you=D4 [C]*are=C4:2',
    ],
  },
  {
    // Score is in C5; sung an octave lower.
    slug: 'mary-lamb', title: 'Mary Had a Little Lamb', emoji: '🐑', bpm: 104, countIn: 4,
    lines: [
      '[C]Ma-=E4 ry=D4 had=C4 a=D4 lit-=E4 tle=E4 lamb=E4:2',
      '[G]lit-=D4 tle=D4 lamb=D4:2 [C]lit-=E4 tle=G4 *lamb=G4:2',
      '[C]Ma-=E4 ry=D4 had=C4 a=D4 lit-=E4 tle=E4 lamb=E4:2',
      '[G]whose=D4 fleece=D4:0.75 was=D4:0.25 white=E4 as=D4 [C]*snow=C4:4',
    ],
  },
  {
    slug: 'row-your-boat', title: 'Row, Row, Row Your Boat', emoji: '🚣', bpm: 104, countIn: 3,
    lines: [
      '[C]Row=C4:1.5 row=C4:1.5 row=C4 your=D4:0.5 boat=E4:1.5',
      'gent-=E4 ly=D4:0.5 down=E4 the=F4:0.5 *stream=G4:3',
      'Mer-=C5:0.5 ri-=C5:0.5 ly=C5:0.5 mer-=G4:0.5 ri-=G4:0.5 ly=G4:0.5 mer-=E4:0.5 ri-=E4:0.5 ly=E4:0.5 mer-=C4:0.5 ri-=C4:0.5 ly=C4:0.5',
      '[G]life=G4 is=F4:0.5 but=E4 a=D4:0.5 [C]*dream=C4:3',
    ],
  },
  {
    slug: 'old-macdonald', title: 'Old MacDonald Had a Farm', emoji: '🐄', bpm: 120, countIn: 4,
    lines: [
      '[G]Old=G4 Mac-=G4 Don-=G4 ald=D4 [C]had=E4 a=E4 [G]farm=D4:2',
      '[G]E=B4 I=B4 [D]E=A4 I=A4 [G]*O=G4:3 And=D4',
      '[G]on=G4 his=G4 farm=G4 he=D4 [C]had=E4 a=E4 [G]cow=D4:2',
      '[G]E=B4 I=B4 [D]E=A4 I=A4 [G]*O=G4:3 With=D4:0.5 a=D4:0.5',
      '[G]moo=G4 moo=G4 here=G4 and=D4:0.5 a=D4:0.5 moo=G4 moo=G4 there=G4:2',
      'here=G4:0.5 a=G4:0.5 moo=G4 there=G4:0.5 a=G4:0.5 moo=G4',
      'ev-=G4:0.5 ery-=G4:0.5 where=G4:0.5 a=G4:0.5 moo=G4 moo=G4',
      'Old=G4 Mac-=G4 Don-=G4 ald=D4 [C]had=E4 a=E4 [G]farm=D4:2',
      '[G]E=B4 I=B4 [D]E=A4 I=A4 [G]*O=G4:4',
    ],
  },
  {
    slug: 'happy-birthday', title: 'Happy Birthday', emoji: '🎂', bpm: 96, countIn: 3,
    lines: [
      'Hap-=D4:0.75 py=D4:0.25 [G]birth-=E4 day=D4 to=G4 [D]you=F#4:2',
      'Hap-=D4:0.75 py=D4:0.25 birth-=E4 day=D4 to=A4 [G]you=G4:2',
      'Hap-=D4:0.75 py=D4:0.25 birth-=D5 day=B4 dear=G4 [C]*{name}=F#4 +=E4',
      'Hap-=C5:0.75 py=C5:0.25 [G]birth-=B4 day=G4 [D]to=A4 [G]*you=G4:3',
    ],
  },
  {
    slug: 'itsy-bitsy', title: 'The Itsy Bitsy Spider', emoji: '🕷️', bpm: 100, countIn: 3,
    lines: [
      'The=D4:0.5 [G]it-=G4 sy=G4:0.5 bit-=G4 sy=A4:0.5 spi-=B4:1.5 der=B4 crawled=B4:0.5 [D]up=A4 the=G4:0.5 wa-=A4 ter=B4:0.5 [G]spout=G4:3',
      '[G]Down=B4:1.5 came=B4 the=C5:0.5 rain=D5:1.5 and=D5:1.5 [D]washed=C5 the=B4:0.5 spi-=C5 der=D5:0.5 [G]out=B4:3',
      '[G]Up=G4:1.5 came=G4 the=A4:0.5 sun=B4:1.5 and=B4:1.5 [D]dried=A4 up=G4:0.5 all=A4 the=B4:0.5 [G]rain=G4:1.5',
      'And=F#4 the=F#4:0.5 [G]it-=G4 sy=G4:0.5 bit-=G4 sy=A4:0.5 spi-=B4:1.5 der=B4 went=B4:0.5 [D]up=A4 the=G4:0.5 spout=A4 a-=B4:0.5 [G]*gain=G4:2.5',
    ],
  },
  {
    // Score is in E major; moved down to C.
    slug: 'baa-baa', title: 'Baa Baa Black Sheep', emoji: '🐏', bpm: 100, countIn: 4,
    lines: [
      '[C]Baa=C4 baa=C4 black=G4 sheep=G4 [F]have=A4:0.5 you=B4:0.5 an-=C5:0.5 y=A4:0.5 [C]wool=G4:2',
      '[F]Yes=F4 sir=F4 [C]yes=E4 sir=E4 [G]three=D4 bags=D4 [C]full=C4:2',
      '[C]One=G4 for=G4:0.5 the=G4:0.5 [F]mas-=F4 ter=F4:0.5 and=F4:0.5 [C]one=E4 for=E4:0.5 the=E4:0.5 [G]dame=D4:1.5',
      'And=D4:0.5 [C]one=G4 for=G4:0.5 the=G4:0.5 [F]lit-=F4:0.5 tle=G4:0.5 boy=A4:0.5 who=F4:0.5 [C]lives=E4 [G]down=D4:0.5 the=D4:0.5 [C]*lane=C4:2',
    ],
  },
  {
    slug: 'frere-jacques', title: 'Are You Sleeping (Frère Jacques)', emoji: '🔔', bpm: 104, countIn: 4,
    lines: [
      '[F]Are=F4 you=G4 sleep-=A4 ing=F4 are=F4 you=G4 sleep-=A4 ing=F4',
      'Bro-=A4 ther=Bb4 John=C5:2 Bro-=A4 ther=Bb4 John=C5:2',
      'Mor-=C5:0.5 ning=D5:0.5 bells=C5:0.5 are=Bb4:0.5 ring-=A4 ing=F4 mor-=C5:0.5 ning=D5:0.5 bells=C5:0.5 are=Bb4:0.5 ring-=A4 ing=F4',
      '[F]ding=F4 [C]dang=C4 [F]dong=F4:2 ding=F4 [C]dang=C4 [F]*dong=F4:2',
    ],
  },
  {
    slug: 'london-bridge', title: 'London Bridge', emoji: '🌉', bpm: 104, countIn: 4,
    lines: [
      '[F]Lon-=C5:0.75 don=D5:0.25 Bridge=C5:0.5 is=Bb4:0.5 fall-=A4:0.5 ing=Bb4:0.5 down=C5',
      '[C]fall-=G4:0.5 ing=A4:0.5 down=Bb4 [F]fall-=A4:0.5 ing=Bb4:0.5 down=C5',
      '[F]Lon-=C5:0.75 don=D5:0.25 Bridge=C5:0.5 is=Bb4:0.5 fall-=A4:0.5 ing=Bb4:0.5 down=C5',
      '[C]my=G4 fair=C5 [F]la-=A4:0.5 *dy=F4:1.5',
    ],
  },
  {
    slug: 'wheels-on-the-bus', title: 'The Wheels on the Bus', emoji: '🚌', bpm: 100, countIn: 4,
    lines: [
      'The=D4:0.5 [G]wheels=G4:0.5 on=G4:0.25 the=G4:0.25 bus=G4:0.5 go=B4:0.5 round=D5:0.5 and=B4:0.5 round=G4',
      '[D]round=A4:0.5 and=A4:0.5 round=A4 [G]round=F#4:0.5 and=E4:0.5 round=D4:0.75',
      'The=D4:0.25 [G]wheels=G4:0.5 on=G4:0.25 the=G4:0.25 bus=G4:0.5 go=B4:0.5 round=D5:0.5 and=B4:0.5 round=G4',
      '[D]all=A4 through=D4:0.75 the=D4:0.25 [G]*town=G4:1.5',
    ],
  },
  // Ear-training exercises: the app plays (🎧, not scored), then the kid copies on their own, guide off.
  {
    slug: 'match-note', title: 'Match the Note', emoji: '🎯', bpm: 80, countIn: 2, kind: 'warmup', guide: 'off',
    lines: ['E4', 'G4', 'C4', 'A4', 'D4', 'F4', 'G4', 'C5'].flatMap((p, i, all) => [
      `@Listen=${p}:2 ~:1`,
      `${i === all.length - 1 ? '*' : ''}Laaa=${p}:3 ~:1`,
    ]),
  },
  {
    slug: 'echo-me', title: 'Echo Me', emoji: '🦜', bpm: 96, countIn: 2, kind: 'warmup', guide: 'off',
    lines: [
      'Sol=G4 Mi=E4:2',
      'Sol=G4 Sol=G4 Mi=E4:2',
      'Sol=G4 La=A4 Sol=G4 Mi=E4:2',
      'Do=C4 Re=D4 Mi=E4:2',
      'Mi=E4 Re=D4 Do=C4:2',
      'Do=C4 Mi=E4 Sol=G4:2',
      'Sol=G4:0.5 Fa=F4:0.5 Mi=E4:0.5 Re=D4:0.5 *Do=C4:2',
    ].flatMap((phrase) => [
      `${phrase.split(' ').map((tok) => `@${tok.replace(/^\*/, '')}`).join(' ')} ~:1`,
      `${phrase} ~:1`,
    ]),
  },
  {
    slug: 'hold-steady', title: 'Hold It Steady', emoji: '🌊', bpm: 72, countIn: 2, kind: 'warmup', guide: 'off',
    lines: ['D4', 'F4', 'A4', 'G4', 'E4'].flatMap((p, i, all) => [
      `@Listen=${p}:2 ~:1`,
      `${i === all.length - 1 ? '*' : ''}Ooo=${p}:6 ~:1`,
    ]),
  },
  // Warm-ups
  {
    slug: 'warmup-scale', title: 'Do Re Mi Scale', emoji: '🪜', bpm: 84, countIn: 4, kind: 'warmup',
    lines: [
      'Do=C4 Re=D4 Mi=E4 Fa=F4 Sol=G4 La=A4 Ti=B4 *Do=C5:2',
      'Do=C5 Ti=B4 La=A4 Sol=G4 Fa=F4 Mi=E4 Re=D4 *Do=C4:2',
    ],
  },
  {
    slug: 'warmup-five', title: 'Five-Note La La La', emoji: '🎵', bpm: 96, countIn: 4, kind: 'warmup',
    lines: [
      'La=C4 la=D4 la=E4 la=F4 la=G4:2 la=F4 la=E4 la=D4 la=C4:2',
      'La=D4 la=E4 la=F#4 la=G4 la=A4:2 la=G4 la=F#4 la=E4 la=D4:2',
      'La=E4 la=F#4 la=G#4 la=A4 la=B4:2 la=A4 la=G#4 la=F#4 *la=E4:2',
    ],
  },
  {
    slug: 'warmup-hum', title: 'Long Notes: Hmm', emoji: '🐝', bpm: 72, countIn: 4, kind: 'warmup',
    lines: [
      'Hmm=C4:3 ~ Hmm=E4:3 ~ Hmm=G4:3 ~ *Hmm=C5:4',
      'Hmm=G4:3 ~ Hmm=E4:3 ~ *Hmm=C4:4',
    ],
  },
];

/** @type {Song[]} */
export const BUILTIN_SONGS = [...SOURCES, ...SEASONAL].map(parseSong);

/** Built-in songs and guitar lessons, by id (lessons aren't in BUILTIN_SONGS: they have their own path). @type {Map<string, Song>} */
export const BUILTIN_BY_ID = new Map([...BUILTIN_SONGS, ...LESSONS].map((s) => [s.id, s]));

/** Songs a new kid profile gets. */
export const DEFAULT_SONG_IDS = ['builtin:twinkle', 'builtin:mary-lamb', 'builtin:happy-birthday', 'builtin:warmup-scale', 'builtin:match-note', 'builtin:echo-me'];
