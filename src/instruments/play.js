// What a kid plays and how: singing, guitar or Loog melody notes, guitar chords, or chords while singing.

/** @typedef {import('../types').Kid} Kid */
/** @typedef {import('../types').Song} Song */
/** @typedef {import('../types').InstrumentId} InstrumentId */
/** @typedef {import('../types').PlayKey} PlayKey */

/** @type {Record<InstrumentId, { id: InstrumentId, label: string, emoji: string }>} */
export const INSTRUMENTS = {
  voice: { id: 'voice', label: 'Singing', emoji: '🎤' },
  guitar: { id: 'guitar', label: 'Guitar', emoji: '🎸' },
  loog: { id: 'loog', label: 'Loog Pro', emoji: '🎸' },
};

/**
 * @typedef {object} Play
 * @property {InstrumentId} instrument
 * @property {boolean} chords Strum chords instead of playing the melody (guitars only).
 * @property {boolean} sing Also sing (with chords).
 */

/** @param {Kid} kid @returns {InstrumentId[]} */
export const kidInstruments = (kid) => (kid.instruments?.length ? kid.instruments : ['voice']);

/** @param {Play} p @returns {PlayKey} */
export function playKey(p) {
  if (p.instrument === 'voice') return 'voice';
  return [p.instrument, p.chords && 'chords', p.chords && p.sing && 'sing'].filter(Boolean).join('-');
}

/** @param {string | undefined} key @returns {Play | null} */
export function parsePlay(key) {
  if (!key) return null;
  const [instrument, ...rest] = key.split('-');
  if (!(instrument in INSTRUMENTS)) return null;
  const chords = rest.includes('chords');
  return { instrument: /** @type {InstrumentId} */ (instrument), chords, sing: chords && rest.includes('sing') };
}

/** @param {Play} p */
export function playLabel(p) {
  const inst = INSTRUMENTS[p.instrument];
  if (p.instrument === 'voice') return `${inst.emoji} Sing`;
  if (!p.chords) return `${inst.emoji} ${inst.label}: notes`;
  return p.sing ? `${inst.emoji}🎤 ${inst.label} chords + sing` : `${inst.emoji} ${inst.label}: chords`;
}

/**
 * The ways this kid can play this song.
 * @param {Kid} kid @param {Song} song
 * @param {{ twoInputs: boolean }} device Singing while playing needs a separate input for each.
 * @returns {Play[]}
 */
export function playOptions(kid, song, { twoInputs }) {
  const insts = kidInstruments(kid);
  const sings = insts.includes('voice');
  const chordsOk = !!kid.chords && !!song.chords?.length;
  /** @type {Play[]} */ const out = [];
  if (sings) out.push({ instrument: 'voice', chords: false, sing: false });
  for (const instrument of insts) {
    if (instrument === 'voice') continue;
    out.push({ instrument, chords: false, sing: false });
    if (chordsOk) {
      out.push({ instrument, chords: true, sing: false });
      if (sings && twoInputs) out.push({ instrument, chords: true, sing: true });
    }
  }
  return out;
}

/**
 * The way to play a song when none is picked: the kid's last choice for it if still allowed, else the first option.
 * @param {Kid} kid @param {Song} song @param {{ twoInputs: boolean }} device
 */
export function defaultPlay(kid, song, device) {
  const options = playOptions(kid, song, device);
  const last = kid.plays?.[song.id];
  return options.find((p) => playKey(p) === last) ?? options[0];
}

/** Key for best stars: singing keeps the plain song id (as before instruments existed). @param {string} songId @param {Play} p */
export const bestKey = (songId, p) => (p.instrument === 'voice' ? songId : `${songId}|${playKey(p)}`);

/** Best stars for a song, however it was played. @param {Kid} kid @param {string} songId */
export function bestStars(kid, songId) {
  let best = 0;
  for (const [k, v] of Object.entries(kid.best ?? {})) {
    if (k === songId || k.startsWith(`${songId}|`)) best = Math.max(best, v);
  }
  return best;
}
