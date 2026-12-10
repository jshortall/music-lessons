/** @typedef {import('../../types').Note} Note */
/** @typedef {import('../../types').Song} Song */

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const STEPS = /** @type {Record<string, number>} */ ({ C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 });

/** @param {number} midi */
export const noteName = (midi) => {
  const m = Math.round(midi);
  return `${NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
};

const SOLFEGE = ['Do', 'Do♯', 'Re', 'Mi♭', 'Mi', 'Fa', 'Fa♯', 'Sol', 'La♭', 'La', 'Ti♭', 'Ti'];

/** @typedef {'letters' | 'solfege' | 'off'} NoteNames How note names are shown while singing. */

/**
 * The name of a note without its octave, for learning: "C", "F♯" or "Do", "Fa♯" (fixed do: C is always Do).
 * @param {number} midi
 * @param {NoteNames} style
 */
export function pitchLabel(midi, style) {
  if (style === 'off') return '';
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  return (style === 'solfege' ? SOLFEGE : NAMES)[pc];
}

/**
 * "C4" → 60, "F#3" → 54, "Bb4" → 70.
 * @param {string} name
 */
export function parsePitch(name) {
  const m = /^([A-G])([#b♯♭]?)(-?\d)$/.exec(name.trim());
  if (!m) throw new Error(`Bad pitch "${name}"`);
  const acc = m[2] === '#' || m[2] === '♯' ? 1 : m[2] === 'b' || m[2] === '♭' ? -1 : 0;
  return 12 * (Number(m[3]) + 1) + STEPS[m[1]] + acc;
}

/** @param {number} hz */
export const hzToMidi = (hz) => 69 + 12 * Math.log2(hz / 440);
/** @param {number} midi */
export const midiToHz = (midi) => 440 * 2 ** ((midi - 69) / 12);

/**
 * @typedef {object} Line
 * @property {number} start Time the first note starts.
 * @property {number} end Time the last note ends.
 * @property {number} from Index of the first note.
 * @property {number} to Index after the last note.
 * @property {string} text
 * @property {boolean} listen Every note in the line is one to listen to (echo exercises).
 */

/**
 * @param {Song} song
 * @returns {Line[]}
 */
export function songLines(song) {
  const starts = song.lineStarts.length ? song.lineStarts : [0];
  return starts.map((from, i) => {
    const to = i + 1 < starts.length ? starts[i + 1] : song.notes.length;
    const notes = song.notes.slice(from, to);
    const last = notes[notes.length - 1];
    return {
      from, to,
      start: notes[0]?.t ?? 0,
      end: last ? last.t + last.dur : 0,
      text: notes.map((n) => n.lyric).join('').replace(/~/g, '').trim(),
      listen: notes.every((n) => n.listen),
    };
  }).filter((l) => l.to > l.from);
}

/**
 * The lowest and highest notes, ignoring freestyle notes.
 * @param {Note[]} notes
 */
export function pitchRange(notes) {
  let lo = Infinity, hi = -Infinity;
  for (const n of notes) {
    if (n.freestyle) continue;
    lo = Math.min(lo, n.midi);
    hi = Math.max(hi, n.midi);
  }
  return lo === Infinity ? { lo: 60, hi: 72 } : { lo, hi };
}

/**
 * Index of the note playing at time t (or -1).
 * @param {Note[]} notes
 * @param {number} t
 */
export function noteAt(notes, t) {
  let lo = 0, hi = notes.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const n = notes[mid];
    if (t < n.t) hi = mid - 1;
    else if (t >= n.t + n.dur) lo = mid + 1;
    else return mid;
  }
  return -1;
}

/**
 * Replace "{name}" in lyrics (Happy Birthday) with the kid's name.
 * @param {Song} song
 * @param {string} name
 * @returns {Song}
 */
export function personalize(song, name) {
  if (!song.notes.some((n) => n.lyric.includes('{name}'))) return song;
  return { ...song, notes: song.notes.map((n) => ({ ...n, lyric: n.lyric.replace('{name}', name) })) };
}

/** How far a song is moved, for the key buttons: "Key", "−1 oct", "+3", "−1 oct −2"… @param {number} s */
export function shiftLabel(s) {
  if (!s) return 'Key';
  const oct = Math.round(s / 12), rest = s - oct * 12;
  const sign = (/** @type {number} */ n) => (n > 0 ? '+' : '−');
  return [oct && `${sign(oct)}${Math.abs(oct)} oct`, rest && `${sign(rest)}${Math.abs(rest)}`].filter(Boolean).join(' ');
}
