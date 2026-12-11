import { describe, it, expect } from 'vitest';
import { Waiter, EARLY } from '../wait.js';
import { OnsetDetector, StrumScorer } from '../scoring.js';

/**
 * Runs a waiter at 60 frames/s. The song moves only while not stopped.
 * @param {Waiter} waiter
 * @param {{ seconds: number, rightAt: (i: number, song: number, now: number) => boolean }} opts
 */
function run(waiter, { seconds, rightAt }) {
  let song = 0, stops = 0;
  /** @type {Array<Array<string | number>>} */ const events = [];
  for (let k = 0; k < seconds * 60; k++) {
    const now = k / 60;
    const r = waiter.update(song, now, (i) => rightAt(i, song, now));
    if (r.pause) { stops++; events.push(['pause', waiter.index, now]); }
    if (r.resume) events.push(['resume', now]);
    if (!waiter.waiting) song += 1 / 60;
  }
  return { stops, events, song };
}

describe('wait for me', () => {
  const items = [{ t: 1, dur: 0.5 }, { t: 1.5, dur: 0.5, skip: true }, { t: 2, dur: 0.5 }];

  it('stops at a note nobody plays, and goes on once it is played', () => {
    const w = new Waiter(items);
    // Item 0 is played 2 s after the song stops for it; item 2 is played right on time.
    const { stops } = run(w, { seconds: 6, rightAt: (i, song, now) => (i === 0 ? now >= 3 : song >= 1.9) });
    expect(stops).toBe(1);
    expect(w.done).toBe(true);
    expect(w.credit[0]).toBeGreaterThan(0.6);
    expect(w.credit[0]).toBeLessThan(0.8);
    expect(w.credit[2]).toBe(1);
    expect(w.score()).toBeCloseTo((w.credit[0] + 1) / 2, 6);
  });

  it('a note played a little early counts without stopping', () => {
    const w = new Waiter([{ t: 1, dur: 0.5 }]);
    const { stops } = run(w, { seconds: 2, rightAt: (_, song) => song >= 1 - EARLY + 0.05 });
    expect(stops).toBe(0);
    expect(w.credit[0]).toBe(1);
  });

  it('never waits for notes the kid only listens to', () => {
    const w = new Waiter([{ t: 0.5, dur: 1, skip: true }]);
    expect(w.done).toBe(true);
    expect(run(w, { seconds: 2, rightAt: () => false }).stops).toBe(0);
  });

  it('a long wait still earns half', () => {
    const w = new Waiter([{ t: 0.2, dur: 0.5 }]);
    run(w, { seconds: 12, rightAt: (_, __, now) => now > 10 });
    expect(w.credit[0]).toBe(0.5);
  });
});

describe('strumming', () => {
  /** Level of a strum every `every` seconds, decaying. @param {number} every @param {number} seconds @param {number} [offset] */
  function levels(every, seconds, offset = 0) {
    /** @type {Array<[number, number]>} */ const out = [];
    for (let k = 0; k < seconds * 60; k++) {
      const t = k / 60;
      const since = ((t - offset) % every + every) % every;
      out.push([t, 0.004 + 0.2 * Math.exp(-since * 6)]);
    }
    return out;
  }

  it('finds one onset per strum', () => {
    const d = new OnsetDetector(0.01);
    const onsets = levels(0.5, 4, 0.1).filter(([t, r]) => d.add(t, r)).map(([t]) => t);
    expect(onsets.length).toBe(8);
    onsets.forEach((t, i) => expect(t).toBeCloseTo(0.1 + 0.5 * i, 1));
  });

  it('counts strums near the beat, once per beat', () => {
    const s = new StrumScorer([1, 2, 3, 4], 'early');
    expect(s.strum(1.05)).toBe(0);
    expect(s.strum(1.1)).toBe(-1); // same beat again
    expect(s.strum(2.9)).toBe(2);
    expect(s.score()).toBe(0.375); // 2 of 4 beats, less half a beat for the double strum
    expect(s.score(2.5, 5)).toBe(0.5);
  });

  it('strumming nonstop does not score', () => {
    const s = new StrumScorer([1, 2, 3, 4], 'little');
    for (let t = 0.5; t < 4.5; t += 0.15) s.strum(t);
    expect(s.effort()).toBe(1);
    expect(s.score()).toBe(0);
  });
});
