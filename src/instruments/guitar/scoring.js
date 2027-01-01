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
 * How chords are recognised: by ear (chroma) for guitars; the piano passes its own, which looks at the keys held down.
 * @template T
 * @typedef {object} ChordEar
 * @property {(heard: T, target: string, band: AgeBand) => { credit: number, heard: string | null }} judge
 * @property {(heard: T) => string | null} name
 */

/** @type {ChordEar<Float64Array>} */
export const GUITAR_EAR = { judge: judgeChord, name: (c) => bestChord(c)?.name ?? null };

/**
 * Collects what's heard while a song plays and scores the chords. Feed it with `add(time, heard | null)`.
 */
export class ChordScorer {
  /** @param {Chord[]} chords @param {AgeBand} band @param {ChordEar<any>} [ear] */
  constructor(chords, band, ear = GUITAR_EAR) {
    this.ear = ear;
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
   * @param {any} c What the ear understands (chroma, or keys held), or null when silent.
   * @returns {{ index: number, credit: number, heard: string | null }}
   */
  add(t, c) {
    const dt = this.lastTime < 0 ? 0 : Math.min(0.1, Math.max(0, t - this.lastTime));
    this.lastTime = t;
    const i = this.indexAt(t);
    if (!c) return { index: i, credit: 0, heard: null };
    if (i < 0) return { index: i, credit: 0, heard: this.ear.name(c) };
    const j = this.ear.judge(c, this.chords[i].name, this.band);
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

/**
 * Finds strums (and plucks): moments the input level jumps up.
 * Feed it the level of every frame with `add(time, rms)`; it returns true on a new strum.
 */
export class OnsetDetector {
  /** @param {number} gate Level below which it's silence. */
  constructor(gate) {
    this.gate = gate;
    /** Recent levels (time, rms), about the last 80 ms. @type {Array<[number, number]>} */
    this.recent = [];
    this.lastOnset = -Infinity;
  }

  /** @param {number} t seconds @param {number} rms */
  add(t, rms) {
    while (this.recent.length && this.recent[0][0] < t - 0.08) this.recent.shift();
    const floor = this.recent.reduce((m, [, r]) => Math.min(m, r), Infinity);
    this.recent.push([t, rms]);
    if (floor === Infinity) return false;
    const onset = rms > this.gate * 1.5 && rms > Math.max(floor, this.gate * 0.5) * 2.2 && t - this.lastOnset > 0.12;
    if (onset) this.lastOnset = t;
    return onset;
  }
}

/** How far from the beat a strum may land and still count (s). */
export const STRUM_WINDOW = /** @type {const} */ ({ little: 0.18, early: 0.14, older: 0.11 });

/**
 * Scores strumming in time: each beat counts once if a strum lands close to it.
 * Strums between beats count against the score, so strumming nonstop doesn't win.
 */
export class StrumScorer {
  /** @param {number[]} beats Beat times (song seconds). @param {AgeBand} band */
  constructor(beats, band) {
    this.beats = beats;
    this.window = STRUM_WINDOW[band];
    this.hit = new Uint8Array(beats.length);
    /** Times of strums that weren't on a beat (or hit a beat twice). @type {number[]} */
    this.extra = [];
  }

  /**
   * A strum at song time t. Returns the beat it counts for, or -1 (too far from any beat, or that beat already counted).
   * @param {number} t
   */
  strum(t) {
    let best = -1, bestD = Infinity;
    this.beats.forEach((b, i) => {
      const d = Math.abs(b - t);
      if (d < bestD) { bestD = d; best = i; }
    });
    if (best < 0 || bestD > this.window || this.hit[best]) {
      // Ringing on after the last beat doesn't count against anyone.
      if (best >= 0 && t < this.beats[this.beats.length - 1] + this.window) this.extra.push(t);
      return -1;
    }
    this.hit[best] = 1;
    return best;
  }

  /** Share of beats (starting between t0 and t1) strummed in time; each strum off the beat takes away half a beat. */
  score(t0 = -Infinity, t1 = Infinity) {
    let n = 0, got = 0;
    this.beats.forEach((b, i) => { if (b >= t0 && b < t1) { n++; got += this.hit[i]; } });
    const extra = this.extra.filter((t) => t >= t0 && t < t1).length;
    return n ? Math.max(0, got - extra * 0.5) / n : 0;
  }

  /** Share of beats strummed in time (no penalty), for "you strummed N% of the beats". */
  effort() {
    return this.beats.length ? this.hit.reduce((a, b) => a + b, 0) / this.beats.length : 0;
  }
}
