# Music Lessons

A singing app for kids: pick your profile, sing into the microphone, and watch your voice line hit (or miss) the notes as they scroll by, like the old Wii and SingStar singing games. A grown-up signs in with Google, sets a PIN, adds a profile for each kid and picks which songs each one can sing.

Built with Lit + Vite, Firebase Auth / Firestore / Storage / Hosting, and one pair of Cloud Functions.

## Run it locally

```sh
npm install
npm run dev        # Firebase emulators + Vite on http://127.0.0.1:5174
```

Click **Use the test parent** to sign in on the emulator. Nothing touches the cloud.

```sh
npm test           # unit tests (vitest) + Firestore/Storage rules tests (emulators)
npm run typecheck
npm run build
```

The microphone needs `localhost` or HTTPS, so a phone on the LAN can't sing against the dev server over plain http.

## How it works

| Part | Where |
| --- | --- |
| Pitch detection (McLeod method via `pitchy`, about 60 frames/s, behind a 1.6 kHz low-pass so breathy voices still register) | `src/instruments/singing/pitch.js` |
| Scoring: octave folding, graded per-age credit, golden notes, stars, plus a separate effort score | `src/instruments/singing/scoring.js` |
| Grown-ups' sound check: speaker-to-mic delay and whether the mic hears the guide melody | `src/instruments/singing/calibrate.js` |
| Per-device settings (timing, mic threshold, guide level, sound check) in localStorage | `src/device.js` |
| Scrolling note lane (canvas) | `src/instruments/singing/lane.js` |
| Playback: MIDI through `spessasynth_lib` + GeneralUser GS SoundFont, or an MP3 | `src/instruments/singing/player.js` |
| Built-in songs (public domain) and their notation | `src/instruments/singing/songs/` |
| Importers: karaoke MIDI (.kar) and UltraStar .txt | `src/instruments/singing/import/` |
| UltraStar search (usdb.animux.de, with your own account) | `functions/src/usdb.js` |

Age bands (full credit within / no credit beyond, in semitones): **Under 6**: 1 / 2.5, very forgiving, the kid's avatar floats at their pitch. **6–9**: 0.5 / 1.75. **10–13**: 0.3 / 1.25, with the octave, cents sharp/flat and a % score. Singing an octave higher or lower than the song always counts. The results screen also shows effort ("You sang every line!"), separately from accuracy.

While singing:
- **Key**: ▲▼ (or arrow keys) move an octave, ♯♭ (Shift+arrows) a half step. Saved per kid.
- **Speed**: 🐢/🐇 (or `[` `]`) from 50% to 125%. Saved per kid and song. MP3s keep their pitch.
- **Note names**: 🎵 switches between letters (C D E), Do Re Mi (fixed do) and off. Saved per kid, also set in the kid's profile. Each bar shows its note, and a badge next to the voice shows the note being sung, green when it matches.
- **Guide**: loud / soft / off. Starts soft (or quieter if the sound check found the mic picks it up) and is remembered per device.
- The first note plays during the count-in, so every song starts in the right key.
- Long notes show a 🌊 steadiness meter.

The first time a kid sings on a device there's a mic check (a moment of quiet, then a long "laaa") that sets how loud counts as singing in that room. Grown-ups can re-run it, and run the **sound check**, in Settings → This device.

Exercises: **Match the Note** (hear a note, sing it back), **Echo Me** (copy short phrases), **Hold It Steady**. In the song notation, `@` marks a note the app plays for the kid to copy (not scored), and `guide: 'off'` starts the song with the guide off.

### Guitar and Loog Pro

In a kid's profile, grown-ups tick which instruments they play: **Singing**, **Guitar**, **Loog Pro** (3 strings, G B E) and **Piano**, and whether **chords** are allowed. With more than one way to play a song, the kid picks one when they tap it (the last choice is highlighted).

- **Notes:** the melody on the strings, like tab: each note sits on its string with the fret number and note name. The melody moves to the octave that sits best on the instrument. Plucked notes fade, so a moment on the right note gets full credit.
- **Chords:** chord blocks scroll by with a tick on each beat, with finger charts for the chord now and the next one. The app listens for which notes ring together (`src/instruments/guitar/chroma.js`) and matches them to the chord. At first the song moves to the key with the easiest chords (e.g. F → G). Under 6 plays plain chords (G for G7). Chords are written into the built-in songs with `[G7]` in the notation; imported songs have none yet.
- **Strum and sing:** chords plus singing, both scored. Needs two inputs on the device (e.g. a USB guitar interface and a headset mic), set in Settings → Inputs on this device.
- A **tuner** is on the start screen, and the first guitar song on a device runs a short "play a string" check that sets how loud counts as playing.
- **Finger numbers:** chord charts show which finger presses each string (1 pointer … 4 pinkie), and tab notes on frets 1–4 have a gold finger circle.
- **Wait for me** (⏯ in the top bar; on by default for under 6): the song stops at each note or chord until it's played, then goes on. Stars earned this way are kept apart (`<song>|<play>|wait`). Not for singing.
- **Lessons:** a short path per instrument at the top of the kid's song list: open strings (echo: the app plays a note, the kid copies it), first fingers, a first tune, first chords and changes, then strumming on the beat (scored on timing, not on the chord). Each opens once the one before has 3 ⭐; songs are never locked.

### Piano (Akai MPK Mini Play mk3)

The 25-key keyboard plugs in with USB (power switch on **USB**) and plays through its own speaker (**Internal Sounds** on). The app reads the key presses over Web MIDI, so it knows exactly which key was pressed and doesn't use the microphone. Needs Chrome, Edge or Firefox on a computer, or Chrome on Android: Safari, iPhones and iPads have no Web MIDI. Other class-compliant MIDI keyboards work too, but the picture shows 25 keys.

- **Notes:** bars fall onto a picture of the keyboard. The key to press turns gold with its finger number (1 = thumb), then green when it's right or orange when it isn't. At first a song moves to the key with the fewest black keys, in the octave that fits.
- **Scoring:** by when each key is pressed. Every note needs its own press, any octave counts, wrong keys cost a quarter of a note, and how long a key is held isn't scored.
- **Chords:** hold all the keys of the chord, in any octave or order. Singing while playing isn't offered, because the mic would hear the keyboard's speaker.
- **First time on a device:** the app asks for the leftmost key, so the picture lines up whatever the octave buttons are set to. If they're pressed later, it follows along. Drum pads are ignored.
- **Lessons:** C D E, five fingers, a finger walk, Hot Cross Buns, Ode to Joy, the left hand, then the chords C, G and F.
- Wait for me, line practice, tricky spots, stickers and history work as for guitar.

| Part | Where |
| --- | --- |
| Web MIDI input, octave buttons | `src/instruments/piano/midi.js` |
| Key layout, fingering, easiest key, chord shapes | `src/instruments/piano/keyboard.js` |
| Scoring key presses and chords | `src/instruments/piano/scoring.js` |
| Falling notes | `src/instruments/piano/piano-lane.js` |
| Lessons | `src/instruments/piano/lessons.js` |

For everyone (singing too):

- **Practise one line:** tap the words while playing to loop that line. It starts at 60% speed and speeds up after each clean pass; looped lines don't count toward the score.
- **Tricky spots:** the results list the two worst lines with a "Practise it" button.
- **Streak and stickers:** days in a row and stickers for firsts (song, 5 stars, every chord, lessons, streaks) show on the results and the song list (🏅 opens the shelf).
- **History** (Grown-ups): minutes of practice per week for 8 weeks, the streak, stickers, lessons passed and the notes or chords missed most.

Guitars play into the microphone or a USB interface (Settings → Inputs on this device). An unplugged electric guitar is very quiet to a mic, so it works best through the interface.

| Part | Where |
| --- | --- |
| Strings, fingering, chord names and shapes | `src/instruments/guitar/fretboard.js` |
| Chord detection | `src/instruments/guitar/chroma.js` |
| Chord and guitar-note scoring | `src/instruments/guitar/scoring.js` |
| Tab and chord lanes | `src/instruments/guitar/tab-lane.js`, `chord-lane.js` |
| Which ways a kid can play a song, lesson unlocking | `src/instruments/play.js` |
| Wait for me | `src/instruments/guitar/wait.js` |
| Lessons | `src/instruments/guitar/lessons.js` |
| Stickers and streak; history charts | `src/stickers.js`; `src/history.js` |

### Adding songs

- **Built-in:** add an entry to `src/instruments/singing/songs/builtin.js` (kids' songs) or `seasonal.js` (carols and hymns); the notation is described in `notation.js`. Take the melody from a published public-domain score: `scripts/lily2song.py` converts LilyPond (Wikipedia/Mutopia) and `scripts/midi-melody.mjs` reads MIDI. `scripts/README.md` lists where each built-in melody came from.
- **Karaoke MIDI:** Grown-ups → Add songs → drop a `.kar` file (or a `.mid` that has lyric events). The melody track is detected automatically, and you can change it in the preview.
- **UltraStar:** drop the `.txt` together with the song's MP3, or search for it in the app (see below). Without an MP3, a piano plays the melody.

### Songs from videos

`scripts/video/video2song.sh` turns a sing-along video (lyrics on screen) into an UltraStar chart plus
separate music and singer MP3s; see [scripts/video/README.md](scripts/video/README.md). Imported with a
singer track, the Guide button controls the original singer's volume.

### UltraStar search setup

usdb.animux.de has no API, and downloads need a (free) account. The Cloud Functions log in with **your** account:

```sh
firebase functions:secrets:set USDB_USER
firebase functions:secrets:set USDB_PASSWORD
```

For the emulator, put `USDB_USER=...` and `USDB_PASSWORD=...` in `functions/.secret.local` (gitignored). The scraper is in `functions/src/usdb.js`; if the site changes, only that file needs fixing.

There's no in-app MIDI search: BitMidi blocks server requests with a Cloudflare check, and most of its files have no lyrics. The MIDI tab opens a web search instead.

## Deploy

The config for the real project goes in `.env.production.local` (gitignored):

```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=<project>.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=<project>
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_STORAGE_BUCKET=<project>.firebasestorage.app
```

```sh
npm run build
firebase deploy --project <project> --only hosting,firestore            # free (Spark) plan
firebase deploy --project <project> --only hosting,firestore,storage,functions   # needs Blaze
```

On the free plan, everything works except importing files (Storage) and UltraStar search (Functions).

## Credits

- [GeneralUser GS](https://www.schristiancollins.com/generaluser) SoundFont by S. Christian Collins (license in `public/soundfont/`).
- [spessasynth_lib](https://github.com/spessasus/spessasynth_lib) (Apache-2.0), [pitchy](https://github.com/ianprime0509/pitchy) (MIT), [Lit](https://lit.dev).
