import { parsePitch } from '../song-model.js';

/** @typedef {import('../../../types').Note} Note */
/** @typedef {import('../../../types').Song} Song */

/**
 * A hand-written song. Each line is a list of `lyric=pitch[:beats]` tokens:
 * - `Twin-=C4` a syllable joined to the next one ("Twin" + "kle" → "Twinkle")
 * - `one--=E4` joined with a visible hyphen ("one-" + "horse" → "one-horse")
 * - `star=G4:2` a two-beat note (default is one beat)
 * - `+=A4` holds the previous syllable over a new pitch
 * - `~:2` a two-beat rest
 * - `*` before the lyric marks a golden note (`*star=G4:2`)
 * - `@` before the lyric marks a "listen" note: the app plays it for the kid to copy, and it isn't scored (`@la=C4:2`)
 * @typedef {object} SongSource
 * @property {string} slug
 * @property {string} title
 * @property {string} emoji
 * @property {number} bpm Beats per minute, where a beat is one unit of `:beats`.
 * @property {number} countIn Beats of clicks before the first note.
 * @property {'song' | 'warmup'} [kind]
 * @property {'kids' | 'christmas' | 'hymn'} [category] Section on the song screen (default kids).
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
  for (const line of src.lines) {
    const tokens = line.trim().split(/\s+/);
    let lineStart = notes.length;
    for (const tok of tokens) {
      const m = /^(\*?)(@?)(.+?)(?:=([A-G][#b]?-?\d))?(?::([\d.]+))?$/.exec(tok);
      if (!m) throw new Error(`${src.slug}: bad token "${tok}"`);
      const [, gold, listen, lyricRaw, pitch, beatsStr] = m;
      const beats = beatsStr ? Number(beatsStr) : 1;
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
  return {
    id: `builtin:${src.slug}`,
    title: src.title,
    source: 'builtin',
    kind: src.kind ?? 'song',
    category: src.category ?? 'kids',
    emoji: src.emoji,
    ...(src.guide ? { guide: src.guide } : {}),
    bpm: src.bpm,
    countIn: src.countIn,
    notes,
    lineStarts,
    duration: t + 1.5,
  };
}

/**
 * Fits one verse's words onto a tune, so hymns can reuse a tune for every verse.
 * Tune tokens are `pitch[:beats]`; `^pitch` holds the previous syllable over a new pitch,
 * `*pitch` makes a golden note, and `~:beats` is a rest. Words are space-separated syllables
 * (end one with "-" to join it to the next).
 * @param {string} tune
 * @param {string} words
 */
export function fit(tune, words) {
  const syl = words.trim().split(/\s+/);
  let i = 0;
  const out = tune.trim().split(/\s+/).map((tok) => {
    if (tok.startsWith('~')) return tok;
    if (tok.startsWith('^')) return `+=${tok.slice(1)}`;
    const gold = tok.startsWith('*');
    const s = syl[i++];
    if (s === undefined) throw new Error(`Too few words for tune: "${words}"`);
    return `${gold ? '*' : ''}${s}=${gold ? tok.slice(1) : tok}`;
  });
  if (i !== syl.length) throw new Error(`Too many words for tune: "${words}"`);
  return out.join(' ');
}
