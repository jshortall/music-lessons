# Song sources and tools

The built-in melodies (`src/instruments/singing/songs/`) were taken from published, public-domain
scores, not written from memory. Keys were moved where needed to fit kids' voices (G3–D5).

## Tools

- `lily2song.py score.ly --music <var|first> [--tune] [--transpose N] [--lyrics FILE | --lyrics-var V]`
  reads the melody of a simple LilyPond score (the kind in Wikipedia `<score>` blocks and Mutopia
  files) and prints it in the app's notation: `lyric=pitch:beats` lines paired with the score's own
  words, or with `--tune` the bare notes bar by bar for `fit()`. It handles `\relative`/`\fixed`/absolute
  pitches, nederlands/deutsch/english note names, ties, slurs, manual beams (melismas under
  `\autoBeamOff`), rests and `\repeat unfold`. It does not handle `\alternative` endings or `\breve`.
- `midi-melody.mjs file.mid [channel] [beatsPerBar] [--lowest]` lists a MIDI file's channels, or
  prints one channel's melody (top or bottom note of each chord) bar by bar.

Melismas follow the English words (a score's beams often follow other-language words), and
syllables were checked against the score's own words where it had them.

## Sources

| Song | Source |
|---|---|
| Twinkle, Row Row Row, Happy Birthday, Itsy Bitsy, Baa Baa, Frère Jacques, London Bridge, Wheels on the Bus | Score in the English Wikipedia article |
| Mary Had a Little Lamb | Wikimedia Commons `Mary Had a Little Lamb.png` (public domain) |
| Old MacDonald | Wikimedia Commons `Old MacDonald Had a Farm.mid` (CC0) |
| Jingle Bells (refrain) | Wikimedia Commons `Jingle Bells refrain vector.mid` (public domain) |
| Deck the Halls | Wikimedia Commons `Deck the Halls.mid` (CC0) |
| We Wish You a Merry Christmas | Wikimedia Commons `We Wish You A Merry Christmas.mid` (CC0) |
| Silent Night | Wikipedia "Silent Night", the contemporary-version score |
| Joy to the World, O Christmas Tree (O Tannenbaum), Away in a Manger (Mueller), O Come All Ye Faithful, Hark! The Herald Angels Sing, Angels We Have Heard on High | Score in the English Wikipedia article |
| Good King Wenceslas | Mutopia Project `Anonymous/GoodKingWenceslas` (public domain) |
| Amazing Grace, Doxology (Old 100th), Holy Holy Holy (Nicaea), Come Thou Fount (Nettleton) | Score in the English Wikipedia article |
| Guitar and Loog lessons (`src/instruments/guitar/lessons.js`) | Original exercises (open strings, first frets, chord changes, strumming), plus Hot Cross Buns: the standard traditional three-note tune (B A G), in the key used for beginner guitar |
| Piano lessons (`src/instruments/piano/lessons.js`) | Original exercises (five-finger patterns, chords C, F, G), Hot Cross Buns (E D C), and the main theme of Ode to Joy (Beethoven, public domain), simplified to C position and written from memory rather than a score |
| Jesus Loves Me | No full score was reachable. The first two phrases match Hymnary.org's incipit; the rest is the standard tune |
