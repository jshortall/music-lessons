import { describe, expect, it } from 'vitest';
import { groupBySection, sectionOf } from '../sections.js';

/** @param {string} id @param {Partial<import('../types').Song>} [extra] */
const song = (id, extra = {}) => /** @type {import('../types').Song} */ ({ id, title: id, source: 'builtin', notes: [], lineStarts: [0], duration: 1, ...extra });

describe('song sections', () => {
  const songs = [song('a'), song('w', { kind: 'warmup' }), song('x', { category: 'christmas' }), song('k')];

  it('uses the built-in sections by default', () => {
    const groups = groupBySection(songs, {});
    expect(groups.map((g) => [g.id, g.songs.map((s) => s.id)])).toEqual([
      ['warmup', ['w']], ['kids', ['a', 'k']], ['christmas', ['x']], ['hymn', []],
    ]);
  });

  it('puts moved songs in added sections, after the built-in ones', () => {
    const family = { sections: [{ id: 'custom:1', name: 'Recital' }], songSections: { k: 'custom:1', x: 'hymn' } };
    const groups = groupBySection(songs, family);
    expect(groups.map((g) => [g.name, g.custom, g.songs.map((s) => s.id)])).toEqual([
      ['Warm-ups', false, ['w']], ['Songs', false, ['a']], ['Christmas', false, []], ['Hymns', false, ['x']],
      ['Recital', true, ['k']],
    ]);
  });

  it('falls back to the usual section when a section is gone', () => {
    expect(sectionOf(song('k'), { songSections: { k: 'custom:gone' } })).toBe('kids');
  });
});
