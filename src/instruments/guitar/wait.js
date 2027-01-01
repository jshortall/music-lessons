// "Wait for me": the song stops at each note or chord until the kid plays it.

/** A right note or chord heard this soon before it's due counts, and the song doesn't stop. */
export const EARLY = 0.4;
/** How long (real seconds) the right sound must last to count. */
export const HOLD = 0.12;
/** Waiting this long (real seconds) or more halves an item's credit. */
const SLOW = 3;

/**
 * @typedef {object} WaitItem
 * @property {number} t Start (song seconds).
 * @property {number} dur
 * @property {boolean} [skip] Not played by the kid (listen notes, freestyle): never waited for.
 */

/**
 * Decides when to stop the song and when to go on, and scores each item: 1 when played in time,
 * down to 0.5 after a long wait (finishing always counts for something).
 */
export class Waiter {
  /**
   * @param {WaitItem[]} items Sorted by time.
   * @param {{ hold?: number }} [opts] hold: how long the right sound must last (0 for a piano key: pressing it is enough).
   */
  constructor(items, { hold = HOLD } = {}) {
    this.items = items;
    this.hold = hold;
    /** Credit per item (0 until played). */
    this.credit = new Float64Array(items.length);
    this.index = this.nextFrom(0);
    /** The song is stopped, waiting for `index`. */
    this.waiting = false;
    /** Real time the wait started (s). */
    this.waitStart = 0;
    /** Real seconds the right sound has lasted. */
    this.held = 0;
    this.lastNow = -1;
  }

  /** @param {number} i */
  nextFrom(i) {
    while (i < this.items.length && this.items[i].skip) i++;
    return i;
  }

  get done() { return this.index >= this.items.length; }

  /**
   * Call every frame.
   * @param {number} songTime Where the song is (song seconds; stands still while stopped).
   * @param {number} now Real time (s).
   * @param {(i: number) => boolean} isRight Whether what's heard right now is item i.
   * @returns {{ pause: boolean, resume: boolean, hit: number }} pause/resume: stop or restart the song now; hit: index just played (-1 if none).
   */
  update(songTime, now, isRight) {
    const dt = this.lastNow < 0 ? 0 : Math.min(0.1, Math.max(0, now - this.lastNow));
    this.lastNow = now;
    const out = { pause: false, resume: false, hit: -1 };
    if (this.done) {
      if (this.waiting) { this.waiting = false; out.resume = true; }
      return out;
    }
    const i = this.index, item = this.items[i];
    const inWindow = this.waiting || songTime >= item.t - EARLY;
    const right = inWindow && isRight(i);
    if (right) this.held += dt;
    else this.held = 0;
    if (right && this.held >= this.hold) {
      const waited = this.waiting ? now - this.waitStart : 0;
      this.credit[i] = 1 - 0.5 * Math.min(1, waited / SLOW);
      out.hit = i;
      this.held = 0;
      this.index = this.nextFrom(i + 1);
      if (this.waiting) { this.waiting = false; out.resume = true; }
      return out;
    }
    // Don't stop while the right sound is already ringing (it's about to count).
    if (!this.waiting && songTime >= item.t && this.held === 0) {
      this.waiting = true;
      this.waitStart = now;
      out.pause = true;
    }
    return out;
  }

  /** Average credit of the items (that the kid plays) whose index passes `keep`, 0–1. @param {(i: number) => boolean} [keep] */
  score(keep = () => true) {
    let got = 0, n = 0;
    this.items.forEach((it, i) => {
      if (it.skip || !keep(i)) return;
      n++;
      got += this.credit[i];
    });
    return n ? got / n : 0;
  }

  /** Share of items played at all. */
  effort() {
    let hit = 0, n = 0;
    this.items.forEach((it, i) => { if (!it.skip) { n++; if (this.credit[i] > 0) hit++; } });
    return n ? hit / n : 0;
  }
}
