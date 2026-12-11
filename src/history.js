// Practice history for grown-ups: minutes per week and what gets missed most.

/** @typedef {import('./types').Session} Session */

/** Plays saved before practice time was recorded count as this many seconds. */
export const OLD_PLAY_SECONDS = 90;

/** Monday 00:00 (local) of the week a date falls in. @param {Date} d */
export function weekStart(d) {
  const m = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  m.setDate(m.getDate() - ((m.getDay() + 6) % 7));
  return m;
}

/**
 * Practice minutes in each of the last `weeks` weeks, oldest first (this week last).
 * @param {Array<{ at: Date, seconds?: number }>} plays
 * @param {Date} [now] @param {number} [weeks]
 * @returns {Array<{ start: Date, minutes: number, plays: number }>}
 */
export function minutesPerWeek(plays, now = new Date(), weeks = 8) {
  const thisWeek = weekStart(now);
  const out = Array.from({ length: weeks }, (_, i) => {
    const start = new Date(thisWeek); start.setDate(start.getDate() - 7 * (weeks - 1 - i));
    return { start, minutes: 0, plays: 0 };
  });
  for (const p of plays) {
    const w = weekStart(p.at);
    const i = out.findIndex((x) => x.start.getTime() === w.getTime());
    if (i < 0) continue;
    out[i].minutes += (p.seconds ?? OLD_PLAY_SECONDS) / 60;
    out[i].plays++;
  }
  return out;
}

/**
 * The notes and chords missed most often, with how many times.
 * @param {Array<{ missed?: Record<string, number> }>} plays @param {number} [n]
 * @returns {Array<[string, number]>}
 */
export function oftenMissed(plays, n = 5) {
  /** @type {Map<string, number>} */ const total = new Map();
  for (const p of plays) for (const [k, v] of Object.entries(p.missed ?? {})) total.set(k, (total.get(k) ?? 0) + v);
  return [...total].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);
}
