import { noteAt } from '../singing/song-model.js';
import { unscored } from '../singing/scoring.js';
import { chordTones, parseChord } from '../guitar/fretboard.js';
import { nameKeys, sameKeyName } from './keyboard.js';

/** @typedef {import('../../types').Note} Note */
/** @typedef {import('../../types').AgeBand} AgeBand */

/** How close to its time (s) a key press must be: full credit within `full`, less up to `window`. */
export const KEY_TIMING = /** @type {const} */ ({
  little: { full: 0.28, window: 0.5 },
  early: { full: 0.18, window: 0.35 },
  older: { full: 0.12, window: 0.25 },
});

/** Credit for the right key pressed late, but in the first half of a long note. */
const LATE_CREDIT = 0.4;
/** What a wrong key takes away, in notes. */
const WRONG_COST = 0.25;

/**
 * Scores a melody from key presses. Each note needs its own press (holding a key down doesn't play the next note),
 * any octave counts, and wrong keys cost a little, so pressing everything doesn't win.
 */
export class KeyScorer {
  /** @param {Note[]} notes @param {AgeBand} band */
  constructor(notes, band) {
    this.notes = notes;
    this.timing = KEY_TIMING[band];
    /** Credit per note, 0–1. */
    this.hit = new Float64Array(notes.length);
    /** Notes where some key, right or wrong, was pressed in time. */
    this.tried = new Uint8Array(notes.length);
    /** Times of wrong presses. @type {number[]} */
    this.wrong = [];
  }

  /**
   * A key was pressed at song time t.
   * @param {number} t @param {number} midi
   * @returns {number} The note it counts for, -1 for a wrong key, or -2 when it doesn't matter (listening, or outside the song).
   */
  press(t, midi) {
    const { full, window } = this.timing;
    let best = -1, bestD = Infinity, near = -1, nearD = Infinity;
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t > t + window) break;
      if (unscored(n) || t - n.t > Math.max(window, n.dur * 0.5)) continue;
      const d = Math.abs(t - n.t);
      if (d < nearD) { nearD = d; near = i; }
      if (!this.hit[i] && d < bestD && sameKeyName(midi, n.midi)) { bestD = d; best = i; }
    }
    if (near >= 0) this.tried[near] = 1;
    if (best >= 0) {
      this.tried[best] = 1;
      this.hit[best] = bestD <= full ? 1 : bestD <= window ? 1 - (1 - LATE_CREDIT) * (bestD - full) / (window - full) : LATE_CREDIT;
      return best;
    }
    const first = this.notes[0], last = this.notes[this.notes.length - 1], now = this.notes[noteAt(this.notes, t)];
    if (!first || t < first.t - window || t > last.t + last.dur || (now ? unscored(now) : near < 0)) return -2;
    this.wrong.push(t);
    return -1;
  }

  /** @param {number} i */
  noteCredit(i) { return this.hit[i]; }

  /** Score for notes from..to (exclusive), 0–1. Golden notes count double. */
  score(from = 0, to = this.notes.length) {
    let got = 0, total = 0;
    for (let i = from; i < to; i++) {
      if (unscored(this.notes[i])) continue;
      const w = this.notes[i].golden ? 2 : 1;
      total += w;
      got += w * this.hit[i];
    }
    if (!total) return 0;
    const [t0, t1] = this.span(from, to);
    return Math.max(0, got - WRONG_COST * this.wrong.filter((t) => t >= t0 && t < t1).length) / total;
  }

  /** Share of notes where a key was pressed at all. */
  effort() {
    let n = 0, tried = 0;
    this.notes.forEach((note, i) => { if (!unscored(note)) { n++; tried += this.tried[i]; } });
    return n ? tried / n : 0;
  }

  /** Forgets notes from..to, to play them again. @param {number} from @param {number} to */
  reset(from, to) {
    this.hit.fill(0, from, to);
    this.tried.fill(0, from, to);
    const [t0, t1] = this.span(from, to);
    this.wrong = this.wrong.filter((t) => t < t0 || t >= t1);
  }

  /** Time the presses for notes from..to fall in: up to where the next notes' presses begin. @param {number} from @param {number} to */
  span(from, to) {
    const w = this.timing.window, a = this.notes[from], b = this.notes[to], last = this.notes[to - 1];
    return [a ? a.t - w : 0, b ? b.t - w : last ? last.t + last.dur + w : 0];
  }
}

/** Credit when one key of a chord is missing. */
const ONE_MISSING = /** @type {const} */ ({ little: 0.6, early: 0.4, older: 0.25 });

/**
 * Credit for the keys held down against the chord that should be playing. Any octave and any order of keys counts.
 * @param {Set<number>} held Pitch classes.
 * @param {string} target
 * @param {AgeBand} band
 * @returns {{ credit: number, heard: string | null }}
 */
export function judgeKeys(held, target, band) {
  const tones = chordTones(target);
  const missing = tones.filter((p) => !held.has(p));
  const extra = held.size - (tones.length - missing.length);
  let credit = 0;
  if (!missing.length) credit = extra === 0 ? 1 : extra === 1 ? 0.4 : 0;
  // G for G7 is nearly right.
  else if (!extra && missing.length === 1) credit = parseChord(target).quality.endsWith('7') && missing[0] === tones[3] ? 0.8 : ONE_MISSING[band];
  return { credit, heard: nameKeys(held) };
}
