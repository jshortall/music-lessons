import { describe, expect, it } from 'vitest';
import { detectPitch, makeDetector } from '../pitch.js';
import { songToMidi } from '../to-midi.js';
import { BasicMIDI } from 'spessasynth_core';
import { BUILTIN_BY_ID } from '../songs/builtin.js';

/** @param {number} hz @param {number} [amp] */
function tone(hz, amp = 0.3, sr = 48000, n = 2048) {
  const f = new Float32Array(n);
  // A voice-like tone: fundamental plus a couple of harmonics.
  for (let i = 0; i < n; i++) {
    const x = (2 * Math.PI * hz * i) / sr;
    f[i] = amp * (Math.sin(x) + 0.5 * Math.sin(2 * x) + 0.25 * Math.sin(3 * x)) / 1.75;
  }
  return f;
}

describe('detectPitch', () => {
  const d = makeDetector();
  it('hears A4 and middle C', () => {
    expect(detectPitch(d, tone(440), 48000).midi).toBeCloseTo(69, 1);
    expect(detectPitch(d, tone(261.63), 48000).midi).toBeCloseTo(60, 1);
    expect(detectPitch(d, tone(880), 48000).midi).toBeCloseTo(81, 1);
  });
  it('ignores silence and noise', () => {
    expect(detectPitch(d, tone(440, 0.001), 48000).midi).toBeNull();
    const noise = new Float32Array(2048).map(() => Math.random() * 0.6 - 0.3);
    expect(detectPitch(d, noise, 48000).midi).toBeNull();
  });
});

describe('songToMidi', () => {
  it('plays the melody at the right times', () => {
    const song = /** @type {any} */ (BUILTIN_BY_ID.get('builtin:twinkle'));
    const midi = BasicMIDI.fromArrayBuffer(songToMidi(song));
    const melody = midi.getNoteTimes()[0];
    expect(melody).toHaveLength(song.notes.length);
    expect(melody[0].start).toBeCloseTo(song.notes[0].t, 2);
    expect(melody[5].midiNote).toBe(song.notes[5].midi);
    expect(midi.getNoteTimes()[9]).toHaveLength(4); // count-in clicks
  });
});
