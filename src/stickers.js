// Stickers and the practice streak: small rewards for showing up and for firsts.

/** @typedef {import('./types').Kid} Kid */
/** @typedef {import('./types').Song} Song */

/** @typedef {{ id: string, emoji: string, name: string, how: string }} Sticker */

/** @type {Sticker[]} */
export const STICKERS = [
  { id: 'first-song', emoji: '🎵', name: 'First song', how: 'Finish any song' },
  { id: 'five-stars', emoji: '⭐', name: 'Superstar', how: 'Get 5 stars on a song' },
  { id: 'ten-songs', emoji: '📚', name: 'Ten songs', how: 'Play 10 different songs' },
  { id: 'every-chord', emoji: '🎸', name: 'Every chord', how: 'Strum every chord in a song' },
  { id: 'first-lesson', emoji: '🎓', name: 'First lesson', how: 'Pass a lesson with 3 stars' },
  { id: 'all-lessons', emoji: '🏆', name: 'Lessons done', how: 'Pass every lesson on an instrument' },
  { id: 'no-waiting', emoji: '🚀', name: 'No waiting', how: 'Get 3 stars without "wait for me" on a song you passed with it' },
  { id: 'streak-3', emoji: '🔥', name: '3 days', how: 'Practise 3 days in a row' },
  { id: 'streak-7', emoji: '🌟', name: 'A whole week', how: 'Practise 7 days in a row' },
  { id: 'streak-30', emoji: '👑', name: 'A month', how: 'Practise 30 days in a row' },
];

/** A local date as YYYY-MM-DD. @param {Date} d */
export const dayOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/**
 * The streak after practising today: unchanged if they already practised today, +1 if they practised yesterday, else 1.
 * @param {{ days: number, last: string } | undefined} streak
 * @param {Date} [now]
 */
export function nextStreak(streak, now = new Date()) {
  const today = dayOf(now);
  if (streak?.last === today) return streak;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  return { days: streak?.last === dayOf(y) ? streak.days + 1 : 1, last: today };
}

/** The streak as it stands today: 0 if they missed yesterday. @param {{ days: number, last: string } | undefined} streak @param {Date} [now] */
export function currentStreak(streak, now = new Date()) {
  if (!streak) return 0;
  const y = new Date(now); y.setDate(y.getDate() - 1);
  return streak.last === dayOf(now) || streak.last === dayOf(y) ? streak.days : 0;
}

/**
 * @typedef {object} Earned What just happened, after the session's stars are counted.
 * @property {Kid} kid The kid before this session (for stickers they already have).
 * @property {Record<string, number>} best Best stars after this session (same keys as Kid.best).
 * @property {number} streak Streak days after this session.
 * @property {number} stars This session's stars.
 * @property {boolean} chords Played chords.
 * @property {number} effort Share of notes/chords played (0–1).
 * @property {boolean} wait Played with "wait for me".
 * @property {string} bestKey Best-stars key of this session (without "|wait").
 * @property {Song[]} lessons Lessons on the instrument played (empty if none).
 */

/** Song ids that have any stars, however they were played. @param {Record<string, number>} best */
const songsPlayed = (best) => new Set(Object.entries(best).filter(([, v]) => v > 0).map(([k]) => k.split('|')[0]));

/**
 * Stickers earned by this session that the kid doesn't have yet.
 * @param {Earned} e
 * @returns {string[]}
 */
export function newStickers(e) {
  const have = new Set(e.kid.stickers ?? []);
  /** @type {string[]} */ const out = [];
  const add = (/** @type {string} */ id, /** @type {boolean} */ cond) => { if (cond && !have.has(id)) out.push(id); };
  add('first-song', true);
  add('five-stars', e.stars >= 5);
  add('ten-songs', songsPlayed(e.best).size >= 10);
  add('every-chord', e.chords && e.effort >= 0.999);
  const passed = (/** @type {Song} */ l) => Object.entries(e.best).some(([k, v]) => k.split('|')[0] === l.id && v >= 3);
  add('first-lesson', e.lessons.some(passed));
  add('all-lessons', e.lessons.length > 0 && e.lessons.every(passed));
  add('no-waiting', !e.wait && e.stars >= 3 && (e.best[`${e.bestKey}|wait`] ?? 0) >= 3);
  add('streak-3', e.streak >= 3);
  add('streak-7', e.streak >= 7);
  add('streak-30', e.streak >= 30);
  return out;
}

/** @param {string} id */
export const stickerById = (id) => STICKERS.find((s) => s.id === id);
