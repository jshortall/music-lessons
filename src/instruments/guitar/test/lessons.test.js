import { describe, it, expect } from 'vitest';
import { LESSONS, lessonsFor } from '../lessons.js';
import { GUITAR, LOOG, fingerMelody } from '../fretboard.js';
import { BUILTIN_BY_ID, BUILTIN_SONGS } from '../../singing/songs/builtin.js';

describe('lessons', () => {
  it('each instrument has a numbered path', () => {
    for (const inst of /** @type {const} */ (['guitar', 'loog'])) {
      const path = lessonsFor(inst);
      expect(path.length).toBeGreaterThanOrEqual(6);
      expect(path.map((l) => l.lesson?.step)).toEqual(path.map((_, i) => i + 1));
    }
  });

  it('lessons are found by id but are not in the song list', () => {
    for (const l of LESSONS) expect(BUILTIN_BY_ID.get(l.id)).toBe(l);
    expect(BUILTIN_SONGS.some((s) => s.lesson)).toBe(false);
  });

  for (const l of LESSONS) {
    const g = l.lesson?.instrument === 'loog' ? LOOG : GUITAR;
    it(`${g.label}: ${l.title} fits beginner fingers`, () => {
      if (l.lesson?.mode === 'notes') {
        const f = fingerMelody(l.notes.map((n) => n.midi), g.strings);
        f.forEach((x) => { expect(x).not.toBeNull(); expect(/** @type {any} */ (x).fret).toBeLessThanOrEqual(3); });
      } else {
        expect(l.chords?.length).toBeGreaterThan(0);
        for (const c of l.chords ?? []) expect(g.shapes[c.name], c.name).toBeTruthy();
      }
    });
  }

  it('open-string lessons stay on open strings', () => {
    for (const l of LESSONS.filter((x) => x.title.startsWith('Open strings'))) {
      const g = l.lesson?.instrument === 'loog' ? LOOG : GUITAR;
      for (const n of l.notes) expect(g.strings).toContain(n.midi);
    }
  });
});
