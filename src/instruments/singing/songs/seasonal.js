import { fit } from './notation.js';

/** @typedef {import('./notation').SongSource} SongSource */

// Old Christmas carols and hymns. Words and tunes are all public domain (published long before 1929).
// Melodies come from published scores, not memory: the LilyPond scores in the Wikipedia articles,
// Mutopia Project scores, and public-domain/CC0 MIDI files on Wikimedia Commons. See
// scripts/README.md for each song's source and the scripts that turn them into this notation.
// A beat is a quarter note unless a song says otherwise. Keys are moved to fit kids' voices (G3–D5).

// --- Christmas ---

/** Jingle Bells refrain: Commons "Jingle Bells refrain vector.mid" (public domain), key G. */
const jingleA = '[G]Jin-=B4:0.5 gle=B4:0.5 bells=B4 jin-=B4:0.5 gle=B4:0.5 bells=B4 jin-=B4:0.5 gle=D5:0.5 all=G4:0.75 the=A4:0.25 way=B4:2';
const jingleRide = '[C]Oh=C5:0.5 what=C5:0.5 fun=C5:0.75 it=C5:0.25 [G]is=C5:0.5 to=B4:0.5 ride=B4:0.5 in=B4:0.25 a=B4:0.25';

/** Deck the Halls: Commons "Deck the Halls.mid" (CC0), key D. */
const deckLine = 'A4:1.5 G4:0.5 F#4 E4 D4 E4 F#4 D4';
const deckFa = 'E4:0.5 F#4:0.5 G4:0.5 E4:0.5 F#4:1.5 E4:0.5 D4 C#4 D4:2';
const fa9 = 'Fa la la la la la la la la';

/** We Wish You a Merry Christmas: Commons "We Wish You A Merry Christmas.mid" (CC0), key G, 3/4. */
const wishTune = [
  'D4 [G]G4 G4:0.5 A4:0.5 G4:0.5 F#4:0.5 [C]E4 E4',
  'E4 [A7]A4 A4:0.5 B4:0.5 A4:0.5 G4:0.5 [D]F#4 D4',
  'F#4 [B7]B4 B4:0.5 C5:0.5 B4:0.5 A4:0.5 [Em]G4 E4',
  'D4:0.5 D4:0.5 [C]E4 A4 [D]F#4 [G]G4:2',
];
/** @param {string} line8 @param {string} last @param {boolean} [end] */
const wishVerse = (line8, last, end = false) => [
  fit(wishTune[0], line8), fit(wishTune[1], line8), fit(wishTune[2], line8),
  fit(end ? wishTune[3].replace(/G4:2$/, '*G4:2') : wishTune[3], last),
];

/** O Christmas Tree: Wikipedia "O Tannenbaum" score, moved from G to F, 3/4. */
const treeA = 'C4:0.5 F4:0.75 F4:0.25 F4 G4 A4:0.75 A4:0.25 A4:1.5';
const treeB = 'A4:0.5 G4:0.5 A4:0.5 Bb4 E4 G4 F4 ~:0.5';

/** Away in a Manger (Murray's tune "Mueller"): Wikipedia score, key F, 3/4. */
const awayTune = [
  'C5 [F]C5:1.5 Bb4:0.5 A4 A4:1.5 G4:0.5 F4 [Bb]F4 E4 D4 [F]C4:2',
  'C4 [F]C4:1.5 D4:0.5 C4 [C7]C4 G4 E4 [F]D4 C4 F4 A4:2',
  'C5 [F]C5:1.5 Bb4:0.5 A4 A4:1.5 G4:0.5 F4 [Bb]F4 E4 D4 [F]C4:2',
  'C4 [C7]Bb4:1.5 A4:0.5 G4 [F]A4 G4 F4 [C7]G4 D4 E4 [F]F4:2',
];
const awayVerses = [
  ['A- way in a man- ger no crib for a bed', 'the lit- tle Lord Je- sus laid down His sweet head',
    'The stars in the bright sky looked down where He lay', 'the lit- tle Lord Je- sus a- sleep on the hay'],
  ['The cat- tle are low- ing the ba- by a- wakes', 'but lit- tle Lord Je- sus no cry- ing He makes',
    'I love Thee Lord Je- sus look down from the sky', 'and stay by my cra- dle till morn- ing is nigh'],
];

/** Angels We Have Heard on High: Wikipedia score, key F. */
const angelsVerse = 'A4 A4 A4 C5 C5:1.5 Bb4:0.5 A4:2 A4 G4 A4 C5 A4:1.5 G4:0.5 F4:2';
const gloria = 'Glo-=C5:2 +=D5:0.5 +=C5:0.5 +=Bb4:0.5 +=A4:0.5 +=Bb4:2 +=C5:0.5 +=Bb4:0.5 +=A4:0.5 +=G4:0.5 '
  + '+=A4:2 +=Bb4:0.5 +=A4:0.5 +=G4:0.5 +=F4:0.5 +=G4:1.5 ri-=C4:0.5 a=C4:2';
const inExcelsis = 'in=F4 ex-=G4 cel-=A4 sis=Bb4';

/** Good King Wenceslas: Mutopia score (with its words), moved from A to G. */
const wencesA = 'G4 G4 G4 A4 G4 G4 D4:2';
const wencesB = 'E4 D4 E4 F#4 G4:2 G4:2';

// --- Hymns ---

/** Amazing Grace (tune: New Britain): Wikipedia score, key G, 3/4. */
const graceTune = [
  'D4 [G]G4:2 B4:0.5 ^G4:0.5 [G7]B4:2 A4 [C]G4:2 E4 [G]D4:2',
  'D4 [G]G4:2 B4:0.5 ^G4:0.5 B4:2 A4 [D]D5:2',
  'B4 [G]D5:1.5 ^B4:0.5 D5:0.5 ^B4:0.5 [G7]G4:2 D4 [C]E4:1.5 ^G4:0.5 G4:0.5 ^E4:0.5 [G]D4:2',
  'D4 [G]G4:2 B4:0.5 ^G4:0.5 B4:2 [D]A4 [G]G4:3',
];
const graceVerses = [
  ['A- maz- ing grace how sweet the sound', 'that saved a wretch like me', 'I once was lost but now am found', 'was blind but now I see'],
  ["'Twas grace that taught my heart to fear", 'and grace my fears re- lieved', 'how pre- cious did that grace ap- pear', 'the hour I first be- lieved'],
  ['Through ma- ny dan- gers toils and snares', 'I have al- read- y come', "'Tis grace hath brought me safe thus far", 'and grace will lead me home'],
];

// Jesus Loves Me (Bradbury, 1862). No full score was reachable; the first two phrases match
// Hymnary.org's incipit (5332355 6616655), the rest is the standard tune.
const lovesTune = ['[C]G4 E4 E4 D4 E4 G4 G4:2', '[F]A4 A4 C5 A4 A4 [C]G4 G4:2', '[C]G4 E4 E4 D4 E4 G4 G4:2', '[F]A4 A4 [C]G4 C4 E4 [G]D4 [C]C4:2'];
const lovesRefrain = [
  fit('[C]G4:2 E4 G4 [F]A4 C5:3', 'Yes Je- sus loves me'),
  fit('[F]A4:2 C5 A4 [C]G4 E4:3', 'Yes Je- sus loves me'),
  fit('[C]G4:2 E4 G4 [F]A4 C5:3', 'Yes Je- sus loves me'),
  fit('[F]A4 A4 [C]G4 C4 E4 [G]^D4 [C]*C4:2', 'the Bi- ble tells me so'),
];

/** @type {SongSource[]} */
export const SEASONAL = [
  {
    slug: 'jingle-bells', title: 'Jingle Bells', emoji: '🛷', bpm: 120, countIn: 4, category: 'christmas',
    lines: [
      jingleA,
      `${jingleRide} [A7]one--=B4:0.5 horse=A4:0.5 o-=A4:0.5 pen=B4:0.5 [D7]sleigh=A4 Oh=D5`,
      jingleA,
      `${jingleRide} [D7]one--=D5:0.5 horse=D5:0.5 o-=C5:0.5 pen=A4:0.5 [G]*sleigh=G4:2`,
    ],
  },
  {
    slug: 'deck-the-halls', title: 'Deck the Halls', emoji: '🎁', bpm: 132, countIn: 4, category: 'christmas',
    lines: [
      fit(deckLine, 'Deck the halls with boughs of hol- ly'),
      fit(deckFa, fa9),
      fit(deckLine, "'Tis the sea- son to be jol- ly"),
      fit(deckFa, fa9),
      fit('E4:1.5 F#4:0.5 G4 E4 F#4:1.5 G4:0.5 A4 E4', 'Don we now our gay ap- par- el'),
      fit('F#4:0.5 G4:0.5 A4 B4:0.5 C#5:0.5 D5 C#5 B4 A4:2', fa9),
      fit(deckLine, 'Troll the an- cient Yule- tide car- ol'),
      fit('B4:0.5 B4:0.5 B4:0.5 B4:0.5 A4:1.5 G4:0.5 F#4 E4 *D4:2', fa9),
    ],
  },
  {
    slug: 'we-wish-you', title: 'We Wish You a Merry Christmas', emoji: '🎅', bpm: 144, countIn: 3, category: 'christmas',
    lines: [
      ...wishVerse('We wish you a mer- ry Christ- mas', 'and a hap- py new year'),
      ...wishVerse('Oh bring us a fig- gy pud- ding', 'and a cup of good cheer', true),
    ],
  },
  {
    // Gruber's tune as sung today (Wikipedia's "contemporary version"), moved from D to A, 6/8.
    slug: 'silent-night', title: 'Silent Night', emoji: '🌙', bpm: 72, countIn: 3, category: 'christmas',
    lines: [
      '[A]Si-=E4:0.75 +=F#4:0.25 lent=E4:0.5 night=C#4:1.5',
      'ho-=E4:0.75 +=F#4:0.25 ly=E4:0.5 night=C#4:1.5',
      '[E7]All=B4 is=B4:0.5 calm=G#4:1.5',
      '[A]all=A4 is=A4:0.5 bright=E4:1.5',
      '[D]Round=F#4 yon=F#4:0.5 Vir-=A4:0.75 +=G#4:0.25 gin=F#4:0.5 [A]Mo-=E4:0.75 ther=F#4:0.25 and=E4:0.5 Child=C#4:1.5',
      '[D]Ho-=F#4 ly=F#4:0.5 In-=A4:0.75 fant=G#4:0.25 so=F#4:0.5 [A]ten-=E4:0.75 der=F#4:0.25 and=E4:0.5 mild=C#4:1.5',
      '[E7]Sleep=B4 in=B4:0.5 hea-=D5:0.75 ven-=B4:0.25 ly=G#4:0.5 [A]peace=A4:1.5 +=C#5 ~:0.5',
      '[A]Sleep=A4:0.75 +=E4:0.25 in=C#4:0.5 [E7]hea-=E4:0.75 ven-=D4:0.25 ly=B3:0.5 [A]*peace=A3:2.5',
    ],
  },
  {
    // Lowell Mason's tune (Antioch), with the words placed as in the Wikipedia score. Key D, 2/4.
    slug: 'joy-to-the-world', title: 'Joy to the World', emoji: '🌍', bpm: 100, countIn: 4, category: 'christmas',
    lines: [
      'Joy=D5 to=C#5:0.75 the=B4:0.25 world=A4:1.5 the=G4:0.5 Lord=F#4 is=E4 come=D4:1.5',
      'Let=A4:0.5 earth=B4:1.5 re-=B4:0.5 ceive=C#5:1.5 her=C#5:0.5 King=D5:3.5',
      "Let=D5:0.5 ev'-=D5:0.5 +=C#5:0.5 ry=B4:0.5 +=A4:0.5 heart=A4:0.75 +=G4:0.25 +=F#4:0.5 "
        + 'pre-=D5:0.5 pare=D5:0.5 +=C#5:0.5 Him=B4:0.5 +=A4:0.5 room=A4:0.75 +=G4:0.25 +=F#4:0.5',
      "And=F#4:0.5 heav'n=F#4:0.5 and=F#4:0.5 na-=F#4:0.5 ture=F#4:0.25 +=G4:0.25 sing=A4:1.5",
      "And=G4:0.25 +=F#4:0.25 heav'n=E4:0.5 and=E4:0.5 na-=E4:0.5 ture=E4:0.25 +=F#4:0.25 sing=G4:1.5",
      'and=F#4:0.25 +=E4:0.25 hea-=F#4:0.5 ven=D5 and=B4:0.5 hea-=A4:0.75 +=G4:0.25 ven=F#4:0.5 and=G4:0.5 na-=F#4 ture=E4 *sing=D4:2',
    ],
  },
  {
    slug: 'o-christmas-tree', title: 'O Christmas Tree', emoji: '🎄', bpm: 108, countIn: 3, category: 'christmas',
    lines: [
      fit(treeA, 'O Christ- mas tree O Christ- mas tree'),
      fit(treeB, 'how love- ly are thy bran- ches'),
      fit('C5:0.5 C5:0.5 A4:0.5 D5:1.5 C5:0.5 C5:0.5 Bb4:0.5 Bb4:1.5', "Not on- ly green when sum- mer's here"),
      fit('Bb4:0.5 Bb4:0.5 G4:0.5 C5:1.5 Bb4:0.5 Bb4:0.5 A4:0.5 A4 ~:0.5', "but al- so when it's cold and drear"),
      fit(treeA, 'O Christ- mas tree O Christ- mas tree'),
      fit(treeB.replace('F4 ~:0.5', '*F4:2'), 'how love- ly are thy bran- ches'),
    ],
  },
  {
    slug: 'away-in-a-manger', title: 'Away in a Manger', emoji: '🐂', bpm: 96, countIn: 3, category: 'christmas',
    lines: awayVerses.flatMap((verse, v) => verse.map((words, i) =>
      fit(v === awayVerses.length - 1 && i === 3 ? awayTune[i].replace(/F4:2$/, '*F4:2') : awayTune[i], words))),
  },
  {
    // Tune "Adeste Fideles": Wikipedia score, key G.
    slug: 'o-come-all-ye-faithful', title: 'O Come, All Ye Faithful', emoji: '✨', bpm: 100, countIn: 4, category: 'christmas',
    lines: [
      fit('G4 G4:2 D4 G4 A4:2 D4:2', 'O come all ye faith- ful'),
      fit('B4 A4 B4 C5 B4:2 A4', 'joy- ful and tri- um- phant'),
      fit('G4 G4:2 F#4 E4 F#4 ^G4 A4 B4 F#4:2 ^E4:1.5 D4:0.5 D4:4', 'O come ye O come ye to Beth- le- hem'),
      fit('D5:2 C5 B4 C5:2 B4:2', 'Come and be- hold Him'),
      fit('A4 B4 G4 A4 F#4:2 D4', 'born the King of an- gels'),
      fit('G4 G4 F#4 G4 A4 G4:2 D4', 'O come let us a- dore Him'),
      fit('B4 B4 A4 B4 C5 B4:2 A4', 'O come let us a- dore Him'),
      fit('B4 C5 B4 A4 G4 F#4:2 G4 ^C5', 'O come let us a- dore Him'),
      fit('B4:2 ^A4:1.5 G4:0.5 *G4:4', 'Christ the Lord'),
    ],
  },
  {
    // Mendelssohn's tune, words placed as in the Wikipedia score. Key F.
    slug: 'hark-the-herald', title: 'Hark! The Herald Angels Sing', emoji: '📯', bpm: 96, countIn: 4, category: 'christmas',
    lines: [
      'Hark=C4 the=F4 her-=F4:1.5 ald=E4:0.5 an-=F4 gels=A4 sing=A4 +=G4',
      'Glo-=C5 ry=C5 to=C5:1.5 the=Bb4:0.5 new-=A4 born=G4 King=A4:2',
      'Peace=C4 on=F4 earth=F4:1.5 and=E4:0.5 mer-=F4 cy=A4 mild=A4 +=G4',
      'God=C5 and=G4 sin-=G4:1.5 ners=E4:0.5 rec-=E4 on-=D4 ciled=C4:2',
      'Joy-=C5 ful=C5 all=C5 ye=F4 na-=Bb4 tions=A4 rise=A4 +=G4',
      'join=C5 the=C5 tri-=C5 umph=F4 of=Bb4 the=A4 skies=A4 +=G4',
      "With=D5 th'an-=D5 gel-=D5 ic=C5 host=Bb4 pro-=A4 claim=Bb4:2",
      'Christ=G4 is=A4:0.5 +=Bb4:0.5 born=C5:1.5 in=F4:0.5 Beth-=F4 le-=G4 hem=A4:2',
      'Hark=D5:1.5 the=D5:0.5 her-=D5 ald=C5 an-=Bb4 gels=A4 sing=Bb4:2',
      'Glo-=G4 ry=A4:0.5 +=Bb4:0.5 to=C5:1.5 the=F4:0.5 new-=F4 born=G4 *King=F4:2',
    ],
  },
  {
    slug: 'angels-we-have-heard', title: 'Angels We Have Heard on High', emoji: '😇', bpm: 108, countIn: 4, category: 'christmas',
    lines: [
      fit(angelsVerse, "An- gels we have heard on high sweet- ly sing- ing o'er the plains"),
      fit(angelsVerse, 'And the moun- tains in re- ply ech- o- ing their joy- ous strains'),
      gloria,
      `${inExcelsis} De-=A4:2 o=G4:2`,
      gloria,
      `${inExcelsis} De-=A4:2 +=G4:2 *o=F4:4`,
    ],
  },
  {
    slug: 'good-king-wenceslas', title: 'Good King Wenceslas', emoji: '👑', bpm: 112, countIn: 4, category: 'christmas',
    lines: [
      fit(wencesA, 'Good King Wen- ces- las looked out'),
      fit(wencesB, 'on the Feast of Ste- phen'),
      fit(wencesA, 'When the snow lay round a- bout'),
      fit(wencesB, 'deep and crisp and e- ven'),
      fit('D5 C5 B4 A4 B4 A4 G4:2', 'Bright- ly shone the moon that night'),
      fit(wencesB, 'though the frost was cru- el'),
      fit('D4 D4 E4 F#4 G4 G4 A4:2', 'When a poor man came in sight'),
      fit('D5 C5 B4 A4 G4:2 ^C5:2 *G4:4', "gath'- ring win- ter fu- el"),
    ],
  },
  {
    slug: 'amazing-grace', title: 'Amazing Grace', emoji: '🕊️', bpm: 84, countIn: 3, category: 'hymn',
    lines: graceVerses.flatMap((verse) => verse.map((words, i) => fit(graceTune[i], words))),
  },
  {
    slug: 'jesus-loves-me', title: 'Jesus Loves Me', emoji: '❤️', bpm: 104, countIn: 4, category: 'hymn',
    lines: [
      ...['Je- sus loves me this I know', 'for the Bi- ble tells me so', 'Lit- tle ones to Him be- long', 'they are weak but He is strong']
        .map((words, i) => fit(lovesTune[i], words)),
      ...lovesRefrain,
    ],
  },
  {
    // Tune "Old Hundredth": Wikipedia score, key G.
    slug: 'doxology', title: 'Doxology (Praise God from Whom All Blessings Flow)', emoji: '🙏', bpm: 120, countIn: 4, category: 'hymn',
    lines: [
      fit('[G]G4:2 G4 [D]F#4 [Em]E4 [D]D4 [G]G4:2 [D]A4:2 [G]B4:2', 'Praise God from whom all bless- ings flow'),
      fit('[G]B4:2 B4 B4 [D]A4 [G]G4 [C]C5:2 [G]B4:2 [D]A4:2', 'Praise Him all crea- tures here be- low'),
      fit('[G]G4:2 [D]A4 [G]B4 [D]A4 [G]G4 [C]E4:2 [D]F#4:2 [G]G4:2', "Praise Him a- bove ye heav'n- ly host"),
      fit('[G]D5:2 B4:2 G4:2 [D]A4 [C]C5 [G]B4:2 [D]A4:2 [G]*G4:4', 'Praise Fa- ther Son and Ho- ly Ghost'),
    ],
  },
  {
    // Tune "Nicaea" (Dykes): Wikipedia score, key D. A beat here is a half note.
    slug: 'holy-holy-holy', title: 'Holy, Holy, Holy', emoji: '👼', bpm: 60, countIn: 2, category: 'hymn',
    lines: [
      fit('D4 D4 F#4 F#4 A4:2 A4:2', 'Ho- ly ho- ly ho- ly'),
      fit('B4:2 B4 B4 A4:2 F#4:2', 'Lord God Al- might- y'),
      fit('A4:1.5 A4:0.5 A4 A4 D5:2 C#5 A4', 'Ear- ly in the morn- ing our'),
      fit('E4 A4 B4:1.5 A4:0.5 A4:4', 'song shall rise to Thee'),
      fit('D4 D4 F#4 F#4 A4:2 A4:2', 'Ho- ly ho- ly ho- ly'),
      fit('B4:1.5 B4:0.5 B4 B4 A4:2 A4:2', 'mer- ci- ful and might- y'),
      fit('D5:2 A4 A4 B4:2 F#4:2', 'God in three Per- sons'),
      fit('G4 E4 E4:1.5 D4:0.5 *D4:4', 'bless- ed Trin- i- ty'),
    ],
  },
  {
    // Tune "Nettleton": Wikipedia score (with its words), key C, 3/4.
    slug: 'come-thou-fount', title: 'Come, Thou Fount of Every Blessing', emoji: '⛲', bpm: 96, countIn: 3, category: 'hymn',
    lines: [
      "Come=E4:0.5 Thou=D4:0.5 fount=C4 of=C4 ev'-=E4:0.5 ry=G4:0.5 bless-=D4 ing=D4",
      'Tune=E4:0.5 my=G4:0.5 heart=A4 to=G4 sing=E4:0.5 Thy=D4:0.5 grace=C4:2',
      'Streams=E4:0.5 of=D4:0.5 mer-=C4 cy=C4 ne-=E4:0.5 ver=G4:0.5 ceas-=D4 ing=D4',
      'Call=E4:0.5 for=G4:0.5 songs=A4 of=G4 loud-=E4:0.5 est=D4:0.5 praise=C4:2',
      'Teach=G4:0.5 me=A4:0.25 +=B4:0.25 some=C5 me-=B4 lo-=A4:0.5 dious=G4:0.5 son-=A4:0.5 +=G4:0.5 net=E4',
      'Sung=G4:0.5 by=A4:0.25 +=B4:0.25 flam-=C5 ing=B4 tongues=A4:0.5 a-=G4:0.5 bove=C5:2',
      "Praise=E4:0.5 the=D4:0.5 mount=C4 I'm=C4 fixed=E4:0.5 u-=G4:0.5 pon=D4 it=D4",
      'Mount=E4:0.5 of=G4:0.5 Thy=A4 re-=G4 deem-=E4:0.5 ing=D4:0.5 *love=C4:2',
    ],
  },
];
