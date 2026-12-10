import { describe, expect, it } from 'vitest';
import { MIDIBuilder } from 'spessasynth_core';
import { readKar, karToSong } from '../import/kar.js';
import { songLines } from '../song-model.js';

const enc = (/** @type {string} */ s) => new TextEncoder().encode(s);

/** A small .kar: lyrics in a Words track, melody on channel 3, chords on channel 0, drums on 9. */
function makeKar() {
  const m = new MIDIBuilder({ format: 1, name: 'Untitled', timeDivision: 480, initialTempo: 120 });
  m.addTrack('Words'); m.addTrack('Melody'); m.addTrack('Chords'); m.addTrack('Drums');
  m.addEvent(0, 1, 1, enc('@KMIDI KARAOKE FILE'));
  m.addEvent(0, 1, 1, enc('@TTwinkle Test'));
  const syl = ['\\Twin', 'kle ', 'twin', 'kle ', '/lit', 'tle ', 'star'];
  const pitches = [60, 60, 67, 67, 69, 69, 67];
  syl.forEach((s, i) => {
    const tick = 480 * (i + 2);
    m.addEvent(tick, 1, 1, enc(s));
    m.noteOn(tick, 2, 3, pitches[i], 100);
    m.noteOff(tick + 400, 2, 3, pitches[i]);
    m.noteOn(tick + 240, 4, 9, 36, 100); m.noteOff(tick + 300, 4, 9, 36);
  });
  // melisma: an extra unsung note right after "star"
  m.noteOn(480 * 8 + 420, 2, 3, 65, 100); m.noteOff(480 * 8 + 800, 2, 3, 65);
  for (let b = 0; b < 4; b++) { m.noteOn(480 * 2 * b + 120, 3, 0, 48, 80); m.noteOff(480 * 2 * b + 900, 3, 0, 48); }
  m.flush();
  return m.writeMIDI();
}

describe('readKar / karToSong', () => {
  const kar = readKar(makeKar(), 'twinkle.kar');
  it('finds the title, lyrics and the melody channel', () => {
    expect(kar.title).toBe('Twinkle Test');
    expect(kar.lyrics).toHaveLength(7);
    expect(kar.candidates[0].channel).toBe(3);
    expect(kar.candidates.some((c) => c.channel === 9)).toBe(false);
  });
  it('builds sung notes with lines and held syllables', () => {
    const song = karToSong(kar, 3);
    expect(song.melodyChannel).toBe(3);
    expect(song.notes.map((n) => n.lyric)).toEqual(['Twin', 'kle ', 'twin', 'kle ', 'lit', 'tle ', 'star', '~']);
    expect(song.notes[0].t).toBeCloseTo(1);
    expect(songLines(/** @type {any} */ (song)).map((l) => l.text)).toEqual(['Twinkle twinkle', 'little star']);
  });
  it('transposes', () => {
    expect(karToSong(kar, 3, -12).notes[0].midi).toBe(48);
  });
});
