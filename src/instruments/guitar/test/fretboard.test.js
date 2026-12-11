import { describe, it, expect } from 'vitest';
import {
  GUITAR, LOOG, fingerMelody, bestOctave, parseChord, transposeChord, simpleChord, chordTones, easiestShift, playableChords,
} from '../fretboard.js';
import { BUILTIN_SONGS } from '../../singing/songs/builtin.js';

describe('melody fingering', () => {
  it('plays a C major scale in first position on guitar', () => {
    const f = fingerMelody([48, 50, 52, 53, 55, 57, 59, 60], GUITAR.strings);
    expect(f.map((x) => x && x.fret)).toEqual([3, 0, 2, 3, 0, 2, 0, 1]);
    expect(f.map((x) => x && GUITAR.stringNames[x.string])).toEqual(['A', 'D', 'D', 'D', 'G', 'G', 'B', 'B']);
  });

  it('marks notes below the lowest string as unplayable', () => {
    expect(fingerMelody([50], LOOG.strings)).toEqual([null]);
  });

  it('every shape plays the notes of its chord', () => {
    for (const g of [GUITAR, LOOG]) {
      for (const [name, shape] of Object.entries(g.shapes)) {
        const pcs = new Set(shape.flatMap((fret, s) => (fret < 0 ? [] : [(g.strings[s] + fret) % 12])));
        const tones = chordTones(name);
        for (const pc of pcs) expect(tones, `${g.label} ${name}`).toContain(pc);
        // Three strings can't hold all four notes of a seventh chord; some Loog sevenths leave out the root.
        if (!(g === LOOG && name.endsWith('7'))) expect(pcs.has(tones[0]), `${g.label} ${name} has its root`).toBe(true);
      }
    }
  });

  it('every shape says which finger presses each fretted string', () => {
    for (const g of [GUITAR, LOOG]) {
      expect(Object.keys(g.fingers).sort()).toEqual(Object.keys(g.shapes).sort());
      for (const [name, shape] of Object.entries(g.shapes)) {
        const fingers = g.fingers[name];
        expect(fingers.length, `${g.label} ${name}`).toBe(shape.length);
        shape.forEach((fret, s) => {
          if (fret > 0) expect(fingers[s], `${g.label} ${name} string ${s}`).toBeGreaterThanOrEqual(1);
          else expect(fingers[s], `${g.label} ${name} string ${s}`).toBe(0);
          expect(fingers[s]).toBeLessThanOrEqual(4);
        });
        // One finger can't be on two frets (a barre holds one fret).
        const byFinger = new Map();
        shape.forEach((fret, s) => {
          const f = fingers[s];
          if (!f) return;
          if (byFinger.has(f)) expect(byFinger.get(f), `${g.label} ${name} finger ${f}`).toBe(fret);
          byFinger.set(f, fret);
        });
      }
    }
  });

  it('moves a kids melody to the octave that sits best', () => {
    const twinkle = [60, 60, 67, 67, 69, 69, 67];
    expect(bestOctave(twinkle, LOOG.strings)).toBe(0);
    expect(bestOctave(twinkle.map((p) => p + 12), LOOG.strings)).toBe(-12);
  });
});

describe('chord names', () => {
  it('parses and transposes', () => {
    expect(parseChord('F#m')).toEqual({ root: 6, quality: 'm' });
    expect(transposeChord('G7', 2)).toBe('A7');
    expect(transposeChord('F', -5)).toBe('C');
    expect(transposeChord('C', 10)).toBe('Bb');
    expect(simpleChord('D7')).toBe('D');
  });

  it('picks an easy key', () => {
    expect(easiestShift(['F', 'C', 'Bb'], GUITAR)).toBe(2); // → G D C
    expect(easiestShift(['G', 'C', 'D'], GUITAR)).toBe(0);
  });

  it('simplifies sevenths for the youngest', () => {
    const c = [{ t: 0, dur: 1, name: 'G7' }];
    expect(playableChords(c, 0, 'little')[0].name).toBe('G');
    expect(playableChords(c, 2, 'older')[0].name).toBe('A7');
  });
});

describe('built-in song chords', () => {
  const withChords = BUILTIN_SONGS.filter((s) => s.chords);
  it('the kids songs and some carols have chords', () => {
    expect(withChords.length).toBeGreaterThanOrEqual(17);
  });
  for (const song of withChords) {
    it(`${song.title}: chords follow each other and last to the end`, () => {
      const cs = /** @type {import('../../../types').Chord[]} */ (song.chords);
      cs.forEach((c, i) => {
        expect(c.dur, `${c.name} at ${c.t}`).toBeGreaterThan(0.2);
        if (i > 0) expect(c.t).toBeCloseTo(cs[i - 1].t + cs[i - 1].dur, 6);
        expect(GUITAR.shapes[c.name], c.name).toBeTruthy();
        expect(LOOG.shapes[c.name], c.name).toBeTruthy();
      });
      const last = song.notes[song.notes.length - 1];
      expect(cs[cs.length - 1].t + cs[cs.length - 1].dur).toBeGreaterThanOrEqual(last.t + last.dur);
      // The first chord starts by the second note at the latest (only a pickup comes before it).
      expect(cs[0].t).toBeLessThanOrEqual(song.notes[Math.min(3, song.notes.length - 1)].t);
    });
  }
});
