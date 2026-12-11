import { describe, it, expect } from 'vitest';
import { nextStreak, currentStreak, newStickers, dayOf } from '../stickers.js';

const day = (/** @type {string} */ s) => new Date(`${s}T12:00:00`);

describe('streak', () => {
  it('counts days in a row', () => {
    let s = nextStreak(undefined, day('2026-12-01'));
    expect(s).toEqual({ days: 1, last: '2026-12-01' });
    s = nextStreak(s, day('2026-12-01'));
    expect(s.days).toBe(1);
    s = nextStreak(s, day('2026-12-02'));
    expect(s.days).toBe(2);
    s = nextStreak(s, day('2026-12-04'));
    expect(s.days).toBe(1);
  });

  it('crosses month ends', () => {
    expect(nextStreak({ days: 4, last: '2026-11-30' }, day('2026-12-01')).days).toBe(5);
  });

  it('shows 0 once a day is missed', () => {
    expect(currentStreak({ days: 5, last: '2026-12-01' }, day('2026-12-02'))).toBe(5);
    expect(currentStreak({ days: 5, last: '2026-12-01' }, day('2026-12-03'))).toBe(0);
    expect(dayOf(day('2026-01-05'))).toBe('2026-01-05');
  });
});

describe('stickers', () => {
  const base = { kid: /** @type {any} */ ({ stickers: [] }), best: { a: 2 }, streak: 1, stars: 2, chords: false, effort: 0.5, wait: false, bestKey: 'a', lessons: [] };

  it('first song, once', () => {
    expect(newStickers(base)).toEqual(['first-song']);
    expect(newStickers({ ...base, kid: /** @type {any} */ ({ stickers: ['first-song'] }) })).toEqual([]);
  });

  it('every chord, streaks, lessons and no waiting', () => {
    const lessons = /** @type {any} */ ([{ id: 'l1' }, { id: 'l2' }]);
    const got = newStickers({
      ...base, chords: true, effort: 1, streak: 7, stars: 3, bestKey: 'a|guitar',
      best: { 'a|guitar': 3, 'a|guitar|wait': 4, 'l1|guitar': 3, 'l2|guitar|wait': 5 }, lessons,
    });
    expect(got).toEqual(['first-song', 'every-chord', 'first-lesson', 'all-lessons', 'no-waiting', 'streak-3', 'streak-7']);
  });

  it('ten different songs, however they were played', () => {
    const best = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`s${i}|guitar`, 1]));
    expect(newStickers({ ...base, best })).toContain('ten-songs');
    expect(newStickers({ ...base, best: { a: 1, 'a|guitar': 2 } })).not.toContain('ten-songs');
  });
});
