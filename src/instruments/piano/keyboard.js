// The 25-key piano keyboard (Akai MPK Mini Play mk3): where the keys are, which finger plays what, and chord shapes.

import { chordTones, parseChord, transposeChord, chordName, QUALITIES } from '../guitar/fretboard.js';

/** @typedef {import('../guitar/fretboard').ChordQuality} ChordQuality */

/** Two octaves, C to C. Songs are laid out on these pitches; the keyboard's octave buttons are corrected for (see midi.js). */
export const LOW_KEY = 48, KEY_COUNT = 25, HIGH_KEY = LOW_KEY + KEY_COUNT - 1;
/** The C in the middle of the 25 keys. */
export const MIDDLE_C = 60;

const pc = (/** @type {number} */ midi) => ((Math.round(midi) % 12) + 12) % 12;
const BLACK = new Set([1, 3, 6, 8, 10]);
/** @param {number} midi */
export const isBlack = (midi) => BLACK.has(pc(midi));
/** Same note name, in any octave. @param {number} a @param {number} b */
export const sameKeyName = (a, b) => pc(a) === pc(b);

/** White keys on the 25-key keyboard. */
export const WHITE_COUNT = 15;
/** White keys from the left edge up to (not including) each pitch class. */
const WHITES_BEFORE = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6];

/**
 * Where a key sits, in white-key widths from the left edge.
 * @param {number} midi LOW_KEY…HIGH_KEY
 * @returns {{ x: number, w: number, black: boolean }}
 */
export function keyRect(midi) {
  const before = Math.floor((midi - LOW_KEY) / 12) * 7 + WHITES_BEFORE[pc(midi)];
  return isBlack(midi) ? { x: before - 0.31, w: 0.62, black: true } : { x: before, w: 1, black: false };
}

/** Every key, white ones first so black ones are drawn on top. */
export const ALL_KEYS = Array.from({ length: KEY_COUNT }, (_, i) => LOW_KEY + i).sort((a, b) => Number(isBlack(a)) - Number(isBlack(b)) || a - b);

/** Moves a note by octaves until it's on the keyboard (any octave counts, so nothing is unplayable). @param {number} midi */
export function onKeyboard(midi) {
  let m = Math.round(midi);
  while (m < LOW_KEY) m += 12;
  while (m > HIGH_KEY) m -= 12;
  return m;
}

/** Order to try key changes in: the smallest ones that matter first. */
const SHIFTS = [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6];

/**
 * The key change (−5…+6) that puts a melody on the white keys, as far as possible.
 * @param {number[]} pitches
 */
export function easiestMelodyShift(pitches) {
  let best = 0, bestCost = Infinity;
  for (const s of SHIFTS) {
    const cost = pitches.filter((p) => isBlack(p + s)).length + Math.abs(s) * 0.01;
    if (cost < bestCost) { bestCost = cost; best = s; }
  }
  return best;
}

/** The key change that makes a song's chords use the fewest black keys. @param {string[]} names */
export function easiestChordShift(names) {
  const unique = [...new Set(names)];
  let best = 0, bestCost = Infinity;
  for (const s of SHIFTS) {
    const cost = unique.reduce((sum, n) => sum + chordTones(transposeChord(n, s)).filter(isBlack).length, Math.abs(s) * 0.01);
    if (cost < bestCost) { bestCost = cost; best = s; }
  }
  return best;
}

/** The octave that fits a melody on the keyboard, near the right hand's place above middle C. @param {number[]} pitches */
export function bestKeyboardOctave(pitches) {
  if (!pitches.length) return 0;
  const mean = pitches.reduce((a, b) => a + b, 0) / pitches.length;
  let best = 0, bestCost = Infinity;
  for (const shift of [0, -12, 12, -24, 24]) {
    const out = pitches.filter((p) => p + shift < LOW_KEY || p + shift > HIGH_KEY).length;
    const cost = out * 10 + Math.abs(mean + shift - 65) * 0.01;
    if (cost < bestCost) { bestCost = cost; best = shift; }
  }
  return best;
}

/** Finger for a distance (semitones) from the thumb: C D E F G → 1 2 3 4 5. */
const FINGER = [1, 2, 2, 3, 3, 4, 4, 5];

/**
 * Finger for every note (1 = thumb … 5 = pinkie): the hand stays in one five-key position as long as the tune allows,
 * then moves to the next.
 * @param {number[]} pitches @param {'left' | 'right'} [hand]
 * @returns {number[]}
 */
export function fingerKeys(pitches, hand = 'right') {
  /** @type {number[]} */ const out = [];
  for (let from = 0; from < pitches.length;) {
    let lo = pitches[from], hi = lo, to = from + 1;
    for (; to < pitches.length; to++) {
      const l = Math.min(lo, pitches[to]), h = Math.max(hi, pitches[to]);
      if (h - l > 7) break;
      lo = l; hi = h;
    }
    for (; from < to; from++) out.push(FINGER[hand === 'left' ? hi - pitches[from] : pitches[from] - lo]);
  }
  return out;
}

/** Keys to press for a chord, near the middle of the keyboard, with right-hand fingers. @param {string} name */
export function chordKeys(name) {
  const { root, quality } = parseChord(name);
  const tones = QUALITIES[quality];
  let low = MIDDLE_C + root;
  if (low + tones[tones.length - 1] > HIGH_KEY) low -= 12;
  return { keys: tones.map((i) => low + i), fingers: tones.length === 4 ? [1, 2, 3, 5] : [1, 3, 5] };
}

/** The chord made by exactly these note names, if any. @param {Set<number>} tones Pitch classes held down. */
export function nameKeys(tones) {
  for (const q of /** @type {ChordQuality[]} */ (['', 'm', '7', 'm7'])) {
    if (QUALITIES[q].length !== tones.size) continue;
    for (const root of tones) if (QUALITIES[q].every((i) => tones.has((root + i) % 12))) return chordName(root, q);
  }
  return null;
}
