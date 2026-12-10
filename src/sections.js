// Sections on the song screen: the built-in ones plus any a grown-up adds.

/** @typedef {import('./types').Song} Song */
/** @typedef {import('./types').Family} Family */
/** @typedef {import('./types').SongSection} SongSection */

/** Built-in sections, in display order. Ids match `Song.kind === 'warmup'` and `Song.category`. */
export const BUILTIN_SECTIONS = /** @type {const} */ ([
  { id: 'warmup', name: 'Warm-ups' },
  { id: 'kids', name: 'Songs' },
  { id: 'christmas', name: 'Christmas' },
  { id: 'hymn', name: 'Hymns' },
]);

/** The section a song starts in, before a grown-up moves it. @param {Song} song */
export function defaultSectionId(song) {
  return song.kind === 'warmup' ? 'warmup' : (song.category ?? 'kids');
}

/** Every section, built-in first, then the family's own in the order they were added. @param {Family} family */
export function allSections(family) {
  return [...BUILTIN_SECTIONS, ...(family.sections ?? [])];
}

/**
 * Which section a song is in: where a grown-up put it, if that section still exists, else its default.
 * @param {Song} song @param {Family} family @param {Set<string>} [known] Ids of sections that exist.
 */
export function sectionOf(song, family, known = new Set(allSections(family).map((s) => s.id))) {
  const placed = family.songSections?.[song.id];
  return placed && known.has(placed) ? placed : defaultSectionId(song);
}

/**
 * Songs grouped into sections, in section order. Empty sections are kept (the caller can drop them).
 * @param {Song[]} songs @param {Family} family
 * @returns {Array<{ id: string, name: string, custom: boolean, songs: Song[] }>}
 */
export function groupBySection(songs, family) {
  const sections = allSections(family);
  const known = new Set(sections.map((s) => s.id));
  const builtinIds = new Set(/** @type {string[]} */ (BUILTIN_SECTIONS.map((s) => s.id)));
  const groups = sections.map((s) => ({ id: s.id, name: s.name, custom: !builtinIds.has(s.id), songs: /** @type {Song[]} */ ([]) }));
  const byId = new Map(groups.map((g) => [g.id, g]));
  for (const song of songs) byId.get(sectionOf(song, family, known))?.songs.push(song);
  return groups;
}
