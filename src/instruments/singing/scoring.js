/** @typedef {import('../../types').Note} Note */
/** @typedef {import('../../types').AgeBand} AgeBand */

/**
 * How forgiving scoring is for each age band. Credit is graded, not pass/fail:
 * - exact: semitones away from the note that still get full credit
 * - tolerance: semitones away where credit has tapered to nothing (and the trail turns yellow)
 * - fullCredit: share of a note's length that must be sung (with full credit) for full marks
 */
export const LEVELS = /** @type {const} */ ({
  little: { exact: 1, tolerance: 2.5, fullCredit: 0.5, label: 'Under 6' },
  early: { exact: 0.5, tolerance: 1.75, fullCredit: 0.6, label: '6–9' },
  older: { exact: 0.3, tolerance: 1.25, fullCredit: 0.7, label: '10–13' },
});

/** @typedef {{ exact: number, tolerance: number }} Level */

/** A plucked note fades, so this many seconds on the right note are enough for full credit. */
export const PLUCK_SECONDS = 0.25;

/**
 * Moves the sung pitch by whole octaves so it's as close as possible to the target.
 * Kids usually sing an octave above songs written for adults; they shouldn't lose points for that.
 * @param {number} sung MIDI (fractional)
 * @param {number} target MIDI
 */
export function foldOctave(sung, target) {
  return sung + 12 * Math.round((target - sung) / 12);
}

/**
 * @typedef {object} Judgement
 * @property {number} folded Sung pitch moved to the target's octave.
 * @property {number} diff folded − target, in semitones.
 * @property {number} credit 0–1 for this moment: 1 within `exact`, tapering to 0 at `tolerance`.
 * @property {'on' | 'close' | 'high' | 'low'} verdict on = full credit, close = some credit.
 */

/**
 * @param {number} sung
 * @param {number} target
 * @param {Level} level
 * @returns {Judgement}
 */
export function judge(sung, target, level) {
  const folded = foldOctave(sung, target);
  const diff = folded - target;
  const off = Math.abs(diff);
  const credit = off <= level.exact ? 1 : off >= level.tolerance ? 0 : 1 - (off - level.exact) / (level.tolerance - level.exact);
  const verdict = off <= level.exact ? 'on' : off < level.tolerance ? 'close' : diff > 0 ? 'high' : 'low';
  return { folded, diff, credit, verdict };
}

/** Notes that aren't scored: freestyle, and "listen" notes the app plays for the kid to copy. @param {import('../../types').Note} n */
export const unscored = (n) => !!(n.freestyle || n.listen);

/**
 * Collects pitch samples while a song plays and works out the score.
 * Feed it every analysis frame with `add(time, sungMidi | null)`.
 */
export class Scorer {
  /**
   * @param {Note[]} notes
   * @param {AgeBand} band
   * @param {{ level?: Level & { fullCredit: number }, pluck?: boolean }} [opts] An instrument's own strictness;
   *   pluck: notes fade after they're played (guitar), so a short time on the note is enough.
   */
  constructor(notes, band, { level, pluck = false } = {}) {
    this.notes = notes;
    this.level = level ?? LEVELS[band];
    this.pluck = pluck;
    /** Seconds on pitch per note. */
    this.hit = new Float64Array(notes.length);
    /** Seconds of samples inside each note (voiced or not). */
    this.seen = new Float64Array(notes.length);
    /** Seconds the kid was singing (any pitch) during each note, for the effort score. */
    this.voiced = new Float64Array(notes.length);
    this.lastTime = -1;
    this.cursor = 0;
    this.cursorTime = -Infinity;
  }

  /**
   * @param {number} t Song time of this sample (after latency compensation).
   * @param {number | null} sung Detected pitch in MIDI, or null when silent.
   * @returns {Judgement & { index: number } | null} The judgement against the current note, if any.
   */
  add(t, sung) {
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.lastTime));
    this.lastTime = t;
    const i = this.indexAt(t);
    if (i < 0) return null;
    const note = this.notes[i];
    this.seen[i] += dt;
    if (sung == null || unscored(note)) return null;
    this.voiced[i] += dt;
    const j = judge(sung, note.midi, this.level);
    this.hit[i] += dt * j.credit;
    return { ...j, index: i };
  }

  /** @param {number} t */
  indexAt(t) {
    const notes = this.notes;
    // Samples arrive in order, so walk forward from the last position (start over after a seek back).
    if (t < this.cursorTime) this.cursor = 0;
    this.cursorTime = t;
    while (this.cursor < notes.length && t >= notes[this.cursor].t + notes[this.cursor].dur) this.cursor++;
    const n = notes[this.cursor];
    return n && t >= n.t ? this.cursor : -1;
  }

  /**
   * Credit for one note, 0–1.
   * @param {number} i
   */
  noteCredit(i) {
    const n = this.notes[i];
    if (unscored(n) || n.dur <= 0) return 0;
    const need = n.dur * this.level.fullCredit;
    return Math.min(1, this.hit[i] / (this.pluck ? Math.min(need, PLUCK_SECONDS) : need));
  }

  /**
   * Score for the notes from..to (exclusive), 0–1. Golden notes count double.
   * @param {number} [from]
   * @param {number} [to]
   */
  score(from = 0, to = this.notes.length) {
    let got = 0, total = 0;
    for (let i = from; i < to; i++) {
      const n = this.notes[i];
      if (unscored(n)) continue;
      const w = n.dur * (n.golden ? 2 : 1);
      total += w;
      got += w * this.noteCredit(i);
    }
    return total ? got / total : 0;
  }
}

/**
 * Effort, separate from accuracy: the share of notes the kid sang at all (any pitch, for at least
 * a third of the note). Rewards joining in, which matters more than accuracy for little ones.
 * @param {Scorer} scorer
 */
export function effortOf(scorer) {
  let sang = 0, total = 0;
  scorer.notes.forEach((n, i) => {
    if (unscored(n) || n.dur <= 0) return;
    total++;
    if (scorer.voiced[i] >= (scorer.pluck ? Math.min(n.dur * 0.33, 0.12) : n.dur * 0.33)) sang++;
  });
  return total ? sang / total : 0;
}

/**
 * Stars for a score. Everyone who sings gets at least one.
 * @param {number} score 0–1
 */
export function starsFor(score) {
  if (score >= 0.85) return 5;
  if (score >= 0.7) return 4;
  if (score >= 0.5) return 3;
  if (score >= 0.3) return 2;
  return 1;
}

/** Short praise for a line, by how well it went. @param {number} score */
export function lineRating(score) {
  if (score >= 0.85) return 'Perfect!';
  if (score >= 0.65) return 'Great!';
  if (score >= 0.4) return 'Good';
  if (score >= 0.15) return 'Keep going';
  return '';
}
