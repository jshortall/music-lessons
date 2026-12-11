import { describe, it, expect } from 'vitest';
import { minutesPerWeek, oftenMissed, weekStart, OLD_PLAY_SECONDS } from '../history.js';

const at = (/** @type {string} */ s) => new Date(`${s}T10:00:00`);

describe('history', () => {
  it('weeks start on Monday', () => {
    expect(weekStart(at('2026-12-13')).getDate()).toBe(7); // Sunday → Monday before
    expect(weekStart(at('2026-12-07')).getDate()).toBe(7);
  });

  it('adds up minutes per week, oldest first', () => {
    const now = at('2026-12-11');
    const weeks = minutesPerWeek([
      { at: at('2026-12-10'), seconds: 120 },
      { at: at('2026-12-07'), seconds: 60 },
      { at: at('2026-12-01') },
      { at: at('2025-01-01'), seconds: 600 }, // too old
    ], now, 4);
    expect(weeks.map((w) => w.plays)).toEqual([0, 0, 1, 2]);
    expect(weeks[3].minutes).toBe(3);
    expect(weeks[2].minutes).toBe(OLD_PLAY_SECONDS / 60);
  });

  it('finds what gets missed most', () => {
    expect(oftenMissed([{ missed: { G: 2, 'F♯': 1 } }, { missed: { 'F♯': 3 } }, {}], 2)).toEqual([['F♯', 4], ['G', 2]]);
  });
});
