import { describe, it, expect } from 'vitest';
import { chroma, bestChord, chordMatch, CHROMA_FRAME } from '../chroma.js';
import { GUITAR, LOOG } from '../fretboard.js';

const SR = 48000;

/**
 * A strummed chord: each string with decaying harmonics, slightly out of tune, plus noise.
 * @param {number[]} shape @param {number[]} strings @param {{ detune?: number, noise?: number, seed?: number }} [opts]
 */
function strum(shape, strings, { detune = 0.1, noise = 0.01, seed = 1 } = {}) {
  let s = seed;
  const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const out = new Float32Array(CHROMA_FRAME);
  shape.forEach((fret, i) => {
    if (fret < 0) return;
    const midi = strings[i] + fret + (rand() - 0.5) * 2 * detune;
    const hz = 440 * 2 ** ((midi - 69) / 12);
    for (let h = 1; h <= 6; h++) {
      const amp = 0.2 / h ** 1.3, ph = rand() * 6.28;
      for (let n = 0; n < out.length; n++) out[n] += amp * Math.sin((2 * Math.PI * hz * h * n) / SR + ph);
    }
  });
  for (let n = 0; n < out.length; n++) out[n] += (rand() - 0.5) * noise;
  return out;
}

describe('chord detection', () => {
  for (const [guitar, names] of /** @type {const} */ ([[GUITAR, ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'Dm', 'F']], [LOOG, ['C', 'G', 'D', 'A', 'E', 'Am', 'Em', 'F']]])) {
    for (const name of names) {
      it(`hears ${guitar.label} ${name}`, () => {
        const c = chroma(strum(guitar.shapes[name], guitar.strings, { seed: name.length * 7 + 3 }), SR);
        expect(bestChord(c)?.name).toBe(name);
        expect(chordMatch(c, name)).toBeGreaterThan(0.8);
      });
    }
  }

  it('a seventh chord matches its plain chord well', () => {
    const c = chroma(strum(GUITAR.shapes.G, GUITAR.strings), SR);
    expect(chordMatch(c, 'G7')).toBeGreaterThan(0.8);
  });

  it('a different chord matches poorly', () => {
    const c = chroma(strum(GUITAR.shapes.C, GUITAR.strings), SR);
    expect(chordMatch(c, 'D')).toBeLessThan(0.6);
    expect(chordMatch(c, 'G')).toBeLessThan(0.75);
  });

  it('silence has no chord', () => {
    const c = chroma(new Float32Array(CHROMA_FRAME), SR);
    expect(bestChord(c)).toBeNull();
  });
});
