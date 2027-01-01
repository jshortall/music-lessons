// Shared JSDoc types. This file has no runtime code.

/**
 * One sung note. Times are in seconds from the start of the backing track.
 * `lyric` keeps its own spacing like UltraStar does: "Twin" + "kle " + "star ".
 * @typedef {object} Note
 * @property {number} t Start time (s).
 * @property {number} dur Length (s).
 * @property {number} midi MIDI note number (60 = middle C).
 * @property {string} lyric
 * @property {boolean} [golden] Counts double.
 * @property {boolean} [freestyle] Shown but not scored.
 * @property {boolean} [listen] Played by the app for the kid to copy (echo exercises): not scored, always audible.
 */

/**
 * A chord to strum. Lasts until the next chord.
 * @typedef {object} Chord
 * @property {number} t Start time (s).
 * @property {number} dur Length (s).
 * @property {string} name "C", "G7", "Am", "F#m", "Bb"…
 */

/**
 * A song in the app's own format, whatever it was imported from.
 * @typedef {object} Song
 * @property {string} id `builtin:<slug>` or a Firestore id.
 * @property {string} title
 * @property {string} [artist]
 * @property {'builtin' | 'kar' | 'ultrastar'} source
 * @property {'song' | 'warmup'} [kind]
 * @property {'kids' | 'christmas' | 'hymn' | 'lesson'} [category] Section on the song screen (default kids). Lessons have their own path.
 * @property {Lesson} [lesson] Set on instrument lessons.
 * @property {Note[]} notes Sorted by time.
 * @property {number[]} lineStarts Index into `notes` where each lyric line starts (always begins with 0).
 * @property {number} duration Length of the backing track (s).
 * @property {number} [bpm] For generated backing tracks.
 * @property {number} [countIn] Beats of count-in clicks before the first note (generated backing tracks).
 * @property {string} [midiPath] Storage path of an imported MIDI/KAR backing track.
 * @property {number} [melodyChannel] MIDI channel (0–15) of the melody in that file.
 * @property {string} [audioPath] Storage path of an MP3 backing track.
 * @property {string} [vocalsPath] Storage path of the singer on their own (played with audioPath; the guide control sets its volume).
 * @property {number} [transpose] Semitones applied to the melody notes on import (already included in `notes`).
 * @property {string} [emoji] Shown on the song tile.
 * @property {'off'} [guide] Start with the guide melody off (echo exercises).
 * @property {Chord[]} [chords] Chords for guitar and piano (built-in songs only for now).
 */

/**
 * A step on an instrument's lesson path.
 * @typedef {object} Lesson
 * @property {'guitar' | 'loog' | 'piano'} instrument
 * @property {number} step 1, 2, 3… in order.
 * @property {'notes' | 'chords' | 'strum'} mode strum: scored on strumming in time, not on the chord.
 * @property {'left'} [hand] Piano: played with the left hand (finger numbers).
 */

/** @typedef {'little' | 'early' | 'older'} AgeBand */

/** @typedef {'voice' | 'guitar' | 'loog' | 'piano'} InstrumentId Singing counts as an instrument. */

/**
 * How a kid plays one song: e.g. "voice", "guitar" (melody notes), "loog-chords", "guitar-chords-sing" (strum and sing).
 * @typedef {string} PlayKey
 */

/**
 * @typedef {object} Kid
 * @property {string} id
 * @property {string} name
 * @property {string} avatar Emoji.
 * @property {string} color CSS color.
 * @property {AgeBand} ageBand
 * @property {string[]} allowedSongIds
 * @property {Record<string, number>} [best] Best stars (1–5) per song id.
 * @property {number} [sort]
 * @property {number} [transpose] Semitones to move every song up or down for this kid's voice (set while singing).
 * @property {Record<string, number>} [speeds] Song speed per song id (1 = normal), set while singing.
 * @property {import('./instruments/singing/song-model.js').NoteNames} [noteNames] Note names on the bars and the voice (default letters).
 * @property {InstrumentId[]} [instruments] What this kid plays (default: singing only).
 * @property {boolean} [chords] Chords are allowed (otherwise instruments play the melody only).
 * @property {Record<string, PlayKey>} [plays] The way they last played each song, by song id.
 * @property {Record<string, number>} [keys] Key change per song on an instrument, by "<songId>|<instrument>".
 * @property {boolean} [waitMode] "Wait for me" on instruments: the song stops at each note until it's played (default on for under 6).
 * @property {{ days: number, last: string }} [streak] Days in a row with practice; `last` is the local date (YYYY-MM-DD).
 * @property {string[]} [stickers] Sticker ids earned (see src/stickers.js).
 */

/**
 * @typedef {object} Family
 * @property {string} [pinHash]
 * @property {string} [pinSalt]
 * @property {number} [syncOffsetMs] Extra delay added to latency compensation.
 * @property {boolean} [headphones] Turns off echo cancellation on the mic.
 * @property {SongSection[]} [sections] Sections a grown-up added to the song screen, in display order.
 * @property {Record<string, string>} [songSections] Section id per song id, for songs a grown-up moved.
 */

/**
 * A section on the song screen that a grown-up added.
 * @typedef {object} SongSection
 * @property {string} id `custom:<uuid>`.
 * @property {string} name
 */

/**
 * @typedef {object} Session
 * @property {string} id
 * @property {string} songId
 * @property {string} songTitle
 * @property {number} score 0–1
 * @property {number} stars 1–5
 * @property {number} [effort] Share of notes sung at all (0–1), separate from accuracy.
 * @property {number} [speed] Song speed it was sung at (1 = normal).
 * @property {PlayKey} [play] How it was played (missing = singing).
 * @property {number} [singScore] Singing score when singing and playing at once (0–1).
 * @property {boolean} [wait] Played with "wait for me".
 * @property {number} [seconds] How long it took, including waits.
 * @property {Record<string, number>} [missed] How many times each note ("F♯") or chord ("G7") was missed.
 * @property {import('firebase/firestore').Timestamp} [at]
 */

export {};
