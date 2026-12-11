import { bestChord, chordMatch } from './chroma.js';
import { parseChord } from './fretboard.js';

/** @typedef {import('../../types').Chord} Chord */
/** @typedef {import('../../types').AgeBand} AgeBand */

/**
 * How strict melody scoring is on a guitar, per age band. Frets make pitches exact, so a wrong fret
 * (a half step off) should get little or no credit; an out-of-tune string still gets some.
 */
export const GUITAR_LEVELS = /** @type {const} */ ({
  little: { exact: 0.6, tolerance: 1.2, fullCredit: 0.5 },
  early: { exact: 0.5, tolerance: 1.0, fullCredit: 0.5 },
  older: { exact: 0.4, tolerance: 0.9, fullCredit: 0.5 },
});

/**
 * How well a strum must match the chord: no credit below `lo`, full credit from `hi`.
 * A clean strum of the right chord matches about 0.9; chords sharing two notes match about 0.6–0.8.
 */
export const CHORD_LEVELS = /** @type {const} */ ({
  little: { lo: 0.55, hi: 0.7 },
  early: { lo: 0.6, hi: 0.78 },
  older: { lo: 0.65, hi: 0.85 },
});

/** Share of a chord's length that must ring with the right chord for full credit (strums fade). */
const CHORD_FULL_CREDIT = 0.35;
/** A different chord matching this much better means the kid is playing something else. */
const OTHER_CHORD_MARGIN = 0.12;

/** Same chord apart from a seventh: G and G7. @param {string} a @param {string} b */
function sameTriad(a, b) {
  const x = parseChord(a), y = parseChord(b);
  return x.root === y.root && (x.quality.startsWith('m') === y.quality.startsWith('m'));
}

/**
 * Credit for one moment of sound against the chord that should be playing.
 * @param {Float64Array} c chroma
 * @param {string} target
 * @param {AgeBand} band
 * @returns {{ credit: number, heard: string | null }}
 */
export function judgeChord(c, target, band) {
  const { lo, hi } = CHORD_LEVELS[band];
  const m = chordMatch(c, target);
  const best = bestChord(c);
  const heard = best?.name ?? null;
  if (best && !sameTriad(best.name, target) && best.match - m > OTHER_CHORD_MARGIN) return { credit: 0, heard };
  const credit = m <= lo ? 0 : m >= hi ? 1 : (m - lo) / (hi - lo);
  return { credit, heard: credit >= 0.5 ? target : heard };
}

/**
 * Collects what's heard while a song plays and scores the chords. Feed it with `add(time, chroma | null)`.
 */
export class ChordScorer {
  /** @param {Chord[]} chords @param {AgeBand} band */
  constructor(chords, band) {
    this.chords = chords;
    this.band = band;
    this.hit = new Float64Array(chords.length);
    this.played = new Float64Array(chords.length);
    this.lastTime = -1;
  }

  /** Index of the chord at time t, or -1. @param {number} t */
  indexAt(t) {
    const cs = this.chords;
    let lo = 0, hi = cs.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (t < cs[mid].t) hi = mid - 1;
      else if (t >= cs[mid].t + cs[mid].dur) lo = mid + 1;
      else return mid;
    }
    return -1;
  }

  /**
   * @param {number} t Song time of this sample.
   * @param {Float64Array | null} c chroma, or null when silent.
   * @returns {{ index: number, credit: number, heard: string | null }}
   */
  add(t, c) {
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.lastTime));
    this.lastTime = t;
    const i = this.indexAt(t);
    if (!c) return { index: i, credit: 0, heard: null };
    if (i < 0) return { index: i, credit: 0, heard: bestChord(c)?.name ?? null };
    const j = judgeChord(c, this.chords[i].name, this.band);
    this.played[i] += dt;
    this.hit[i] += dt * j.credit;
    return { index: i, ...j };
  }

  /** @param {number} i */
  chordCredit(i) {
    const d = this.chords[i].dur;
    return d > 0 ? Math.min(1, this.hit[i] / (d * CHORD_FULL_CREDIT)) : 0;
  }

  /** Score of the chords that start between t0 and t1 (default: all), 0–1, weighted by length. */
  score(t0 = -Infinity, t1 = Infinity) {
    let got = 0, total = 0;
    this.chords.forEach((c, i) => {
      if (c.t < t0 || c.t >= t1) return;
      total += c.dur;
      got += c.dur * this.chordCredit(i);
    });
    return total ? got / total : 0;
  }

  /** Share of chords the kid played at all. */
  effort() {
    if (!this.chords.length) return 0;
    let n = 0;
    this.chords.forEach((c, i) => { if (this.played[i] >= Math.min(c.dur * 0.3, 0.3)) n++; });
    return n / this.chords.length;
  }
}
