import { parsePitch } from '../song-model.js';
import { transposeChord } from '../../guitar/fretboard.js';

/** Chords written with sharps or flats stay as written unless the song is transposed. @param {string} name @param {number} by */
const transposeName = (name, by) => (by ? transposeChord(name, by) : name);

/** @typedef {import('../../../types').Note} Note */
/** @typedef {import('../../../types').Song} Song */
/** @typedef {import('../../../types').Chord} Chord */

/**
 * A hand-written song. Each line is a list of `lyric=pitch[:beats]` tokens:
 * - `Twin-=C4` a syllable joined to the next one ("Twin" + "kle" → "Twinkle")
 * - `one--=E4` joined with a visible hyphen ("one-" + "horse" → "one-horse")
 * - `star=G4:2` a two-beat note (default is one beat)
 * - `+=A4` holds the previous syllable over a new pitch
 * - `~:2` a two-beat rest
 * - `*` before the lyric marks a golden note (`*star=G4:2`)
 * - `@` before the lyric marks a "listen" note: the app plays it for the kid to copy, and it isn't scored (`@la=C4:2`)
 * - `[G7]` in front of a token starts a guitar chord there (`[C]Twin-=C4`, `[G]~:2`); it lasts until the next one
 * @typedef {object} SongSource
 * @property {string} slug
 * @property {string} title
 * @property {string} emoji
 * @property {number} bpm Beats per minute, where a beat is one unit of `:beats`.
 * @property {number} countIn Beats of clicks before the first note.
 * @property {'song' | 'warmup'} [kind]
 * @property {'kids' | 'christmas' | 'hymn' | 'lesson'} [category] Section on the song screen (default kids).
 * @property {import('../../../types').Lesson} [lesson] For guitar lessons.
 * @property {number} [program] General MIDI instrument for the melody (default 0, piano).
 * @property {number} [transpose] Semitones to shift every pitch.
 * @property {'off'} [guide] Start with the guide melody off (echo exercises: the kid sings alone after listening).
 * @property {string[]} lines
 */

/**
 * @param {SongSource} src
 * @returns {Song}
 */
export function parseSong(src) {
  const beat = 60 / src.bpm;
  let t = src.countIn * beat;
  /** @type {Note[]} */
  const notes = [];
  /** @type {number[]} */
  const lineStarts = [];
  /** @type {Chord[]} */
  const chords = [];
  for (const line of src.lines) {
    const tokens = line.trim().split(/\s+/);
    let lineStart = notes.length;
    for (const tok of tokens) {
      const m = /^(?:\[([A-G][#b]?(?:m7|m|7)?)\])?(\*?)(@?)(.+?)(?:=([A-G][#b]?-?\d))?(?::([\d.]+))?$/.exec(tok);
      if (!m) throw new Error(`${src.slug}: bad token "${tok}"`);
      const [, chord, gold, listen, lyricRaw, pitch, beatsStr] = m;
      const beats = beatsStr ? Number(beatsStr) : 1;
      if (chord) {
        const prev = chords[chords.length - 1];
        if (prev) prev.dur = t - prev.t;
        chords.push({ t, dur: 0, name: transposeName(chord, src.transpose ?? 0) });
      }
      if (lyricRaw === '~') { t += beats * beat; continue; }
      if (!pitch) throw new Error(`${src.slug}: "${tok}" needs a pitch`);
      let lyric;
      if (lyricRaw === '+') lyric = '~';
      else if (lyricRaw.endsWith('--')) lyric = lyricRaw.slice(0, -1);
      else if (lyricRaw.endsWith('-')) lyric = lyricRaw.slice(0, -1);
      else lyric = `${lyricRaw} `;
      if (lyric === '~') {
        // A held syllable: move the previous note's trailing space onto this note.
        const prev = notes[notes.length - 1];
        if (prev?.lyric.endsWith(' ')) { prev.lyric = prev.lyric.slice(0, -1); lyric = '~ '; }
      }
      notes.push({
        t, dur: beats * beat * 0.95, midi: parsePitch(pitch) + (src.transpose ?? 0), lyric,
        ...(gold ? { golden: true } : {}), ...(listen ? { listen: true } : {}),
      });
      t += beats * beat;
    }
    if (notes.length > lineStart) lineStarts.push(lineStart);
  }
  const lastChord = chords[chords.length - 1];
  if (lastChord) {
    const last = notes[notes.length - 1];
    lastChord.dur = Math.max(last ? last.t + last.dur : t, t) - lastChord.t;
  }
  return {
    id: `builtin:${src.slug}`,
    title: src.title,
    source: 'builtin',
    kind: src.kind ?? 'song',
    category: src.category ?? 'kids',
    emoji: src.emoji,
    ...(src.guide ? { guide: src.guide } : {}),
    ...(chords.length ? { chords } : {}),
    ...(src.lesson ? { lesson: src.lesson } : {}),
    bpm: src.bpm,
    countIn: src.countIn,
    notes,
    lineStarts,
    duration: t + 1.5,
  };
}

/**
 * Fits one verse's words onto a tune, so hymns can reuse a tune for every verse.
 * Tune tokens are `pitch[:beats]`, optionally after a `[chord]`; `^pitch` holds the previous syllable over a new pitch,
 * `*pitch` makes a golden note, and `~:beats` is a rest. Words are space-separated syllables
 * (end one with "-" to join it to the next).
 * @param {string} tune
 * @param {string} words
 */
export function fit(tune, words) {
  const syl = words.trim().split(/\s+/);
  let i = 0;
  const out = tune.trim().split(/\s+/).map((whole) => {
    // A chord in front of a tune token stays in front of the note it becomes.
    const chord = /^\[[^\]]+\]/.exec(whole)?.[0] ?? '';
    const tok = whole.slice(chord.length);
    if (tok.startsWith('~')) return chord + tok;
    if (tok.startsWith('^')) return `${chord}+=${tok.slice(1)}`;
    const gold = tok.startsWith('*');
    const s = syl[i++];
    if (s === undefined) throw new Error(`Too few words for tune: "${words}"`);
    return `${chord}${gold ? '*' : ''}${s}=${gold ? tok.slice(1) : tok}`;
  });
  if (i !== syl.length) throw new Error(`Too many words for tune: "${words}"`);
  return out.join(' ');
}
