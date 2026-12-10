import { describe, expect, it, vi } from 'vitest';
vi.mock('../player.js', () => ({ audioContext: () => ({}), Player: class {} }));
vi.mock('../recorder-worklet.js?raw', () => ({ default: '' }));
const { findDelay, safeGuideIndex } = await import('../calibrate.js');

describe('findDelay', () => {
  const sr = 48000;
  const beeps = [0, 0.45, 1.05, 1.45, 2.15, 2.6].map((t) => Math.round((0.4 + t) * sr));
  /** @param {number | null} delay @param {number} noise */
  const recording = (delay, noise) => {
    const x = new Float32Array(sr * 4.5);
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5);
    for (let i = 0; i < x.length; i++) x[i] = rand() * noise;
    if (delay != null) for (const f of beeps) {
      const s = f + Math.round(delay * sr);
      for (let i = 0; i < 0.06 * sr; i++) x[s + i] += 0.1 * Math.sin((2 * Math.PI * 1000 * i) / sr);
    }
    return x;
  };
  it('finds the speaker-to-mic delay', () => {
    expect(findDelay(recording(0.18, 0.01), 0, beeps, sr)).toBeCloseTo(0.18, 2);
    expect(findDelay(recording(0.42, 0.02), 0, beeps, sr)).toBeCloseTo(0.42, 2);
  });
  it('gives up when the beeps were not heard', () => {
    expect(findDelay(recording(null, 0.02), 0, beeps, sr)).toBeNull();
  });
});

describe('safeGuideIndex', () => {
  it('turns the guide down when the mic hears it', () => {
    expect(safeGuideIndex(undefined)).toBe(0);
    expect(safeGuideIndex({ at: 0, roundTripMs: 100, headphones: false, leak: { loud: 0.05, soft: 0 } })).toBe(0);
    expect(safeGuideIndex({ at: 0, roundTripMs: 100, headphones: false, leak: { loud: 0.6, soft: 0.1 } })).toBe(1);
    expect(safeGuideIndex({ at: 0, roundTripMs: 100, headphones: false, leak: { loud: 0.9, soft: 0.5 } })).toBe(2);
  });
});
