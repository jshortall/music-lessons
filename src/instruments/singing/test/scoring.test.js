import { describe, expect, it } from 'vitest';
import { foldOctave, judge, Scorer, starsFor, LEVELS, effortOf } from '../scoring.js';

describe('foldOctave', () => {
  it('moves a kid singing an octave up onto the target', () => {
    expect(foldOctave(72, 60)).toBe(60);
    expect(foldOctave(48.4, 60)).toBeCloseTo(60.4);
    expect(foldOctave(66, 60)).toBe(66); // a tritone stays put (rounds to the same octave)
  });
});

describe('judge', () => {
  it('gives full credit near the note, tapering credit further away', () => {
    expect(judge(60.2, 60, LEVELS.older)).toMatchObject({ verdict: 'on', credit: 1 });
    const close = judge(60.8, 60, LEVELS.older);
    expect(close.verdict).toBe('close');
    expect(close.credit).toBeGreaterThan(0);
    expect(close.credit).toBeLessThan(1);
    expect(judge(62.5, 60, LEVELS.older)).toMatchObject({ verdict: 'high', credit: 0 });
    expect(judge(57, 60, LEVELS.little)).toMatchObject({ verdict: 'low', credit: 0 });
    expect(judge(58, 60, LEVELS.little).verdict).toBe('close');
    expect(judge(61, 60, LEVELS.little)).toMatchObject({ verdict: 'on', credit: 1 });
  });
});

describe('Scorer', () => {
  const notes = [
    { t: 1, dur: 1, midi: 60, lyric: 'a ' },
    { t: 2, dur: 1, midi: 62, lyric: 'b ', golden: true },
    { t: 3, dur: 1, midi: 64, lyric: 'c ', freestyle: true },
  ];
  /** @param {import('../scoring.js').Scorer} s @param {(t: number) => number | null} pitchAt */
  const sing = (s, pitchAt) => { for (let t = 0; t <= 4.2; t += 1 / 60) s.add(t, pitchAt(t)); };

  it('gives full marks for singing every note (an octave up is fine)', () => {
    const s = new Scorer(notes, 'older');
    sing(s, (t) => (t < 2 ? 72 : t < 3 ? 74 : 50));
    expect(s.score()).toBeCloseTo(1, 1);
    expect(starsFor(s.score())).toBe(5);
  });

  it('gives nothing for silence and weights golden notes double', () => {
    const silent = new Scorer(notes, 'older');
    sing(silent, () => null);
    expect(silent.score()).toBe(0);
    const onlySecond = new Scorer(notes, 'older');
    sing(onlySecond, (t) => (t >= 2 && t < 3 ? 62 : null));
    expect(onlySecond.score()).toBeCloseTo(2 / 3, 1);
  });

  it('is more forgiving for little kids', () => {
    const little = new Scorer(notes, 'little');
    const older = new Scorer(notes, 'older');
    sing(little, () => 61.5);
    sing(older, () => 61.5);
    expect(little.score()).toBeGreaterThan(older.score());
  });

  it('a half step off is not perfect for older kids', () => {
    const s = new Scorer(notes, 'older');
    sing(s, (t) => (t < 2 ? 61 : t < 3 ? 63 : null));
    expect(s.score()).toBeLessThan(0.5);
  });

  it('counts effort separately from accuracy, and skips listen notes', () => {
    const withListen = [...notes, { t: 4, dur: 1, midi: 65, lyric: 'd ', listen: true }];
    const s = new Scorer(withListen, 'older');
    for (let t = 0; t <= 5.2; t += 1 / 60) s.add(t, 70); // sings every note, all wrong
    expect(s.score()).toBe(0);
    expect(effortOf(s)).toBe(1);
    expect(s.noteCredit(3)).toBe(0);
  });

  it('copes with seeking back', () => {
    const s = new Scorer(notes, 'older');
    s.add(2.5, 62);
    s.add(1.5, 60);
    expect(s.add(1.6, 60)?.index).toBe(0);
  });
});
