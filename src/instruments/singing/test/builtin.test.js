import { describe, expect, it } from 'vitest';
import { BUILTIN_SONGS, DEFAULT_SONG_IDS, BUILTIN_BY_ID } from '../songs/builtin.js';
import { parseSong } from '../songs/notation.js';
import { personalize, songLines, parsePitch, noteName, noteAt, shiftLabel } from '../song-model.js';

describe('notation', () => {
  it('parses syllables, joins words and holds', () => {
    const s = parseSong({ slug: 't', title: 'T', emoji: '', bpm: 60, countIn: 2, lines: ['Twin-=C4 kle=C4 *star=G4:2 +=A4', '~:1 Next=F#4'] });
    expect(s.notes.map((n) => n.lyric)).toEqual(['Twin', 'kle ', 'star', '~ ', 'Next ']);
    expect(s.notes[0].t).toBe(2);
    expect(s.notes[2].golden).toBe(true);
    expect(s.notes[4].t).toBe(2 + 1 + 1 + 2 + 1 + 1);
    expect(s.notes[4].midi).toBe(66);
    expect(s.lineStarts).toEqual([0, 4]);
    expect(songLines(s).map((l) => l.text)).toEqual(['Twinkle star', 'Next']);
  });
});

describe('built-in songs', () => {
  it('all parse, are in order and sit in a singable range', () => {
    for (const song of BUILTIN_SONGS) {
      expect(song.notes.length, song.id).toBeGreaterThan(4);
      for (let i = 1; i < song.notes.length; i++) expect(song.notes[i].t).toBeGreaterThan(song.notes[i - 1].t);
      for (const n of song.notes) {
        expect(n.midi, `${song.id} ${n.lyric}`).toBeGreaterThanOrEqual(parsePitch('G3'));
        expect(n.midi, `${song.id} ${n.lyric}`).toBeLessThanOrEqual(parsePitch('D5'));
      }
    }
    for (const id of DEFAULT_SONG_IDS) expect(BUILTIN_BY_ID.has(id)).toBe(true);
  });

  it('has Christmas songs and hymns', () => {
    const cats = new Set(BUILTIN_SONGS.map((s) => s.category));
    expect(cats).toEqual(new Set(['kids', 'christmas', 'hymn']));
    const grace = /** @type {any} */ (BUILTIN_BY_ID.get('builtin:amazing-grace'));
    expect(songLines(grace)[0].text).toBe('Amazing grace how sweet the sound');
    expect(songLines(grace)).toHaveLength(12);
    const night = /** @type {any} */ (BUILTIN_BY_ID.get('builtin:silent-night'));
    expect(songLines(night).map((l) => l.text).slice(0, 2)).toEqual(['Silent night', 'holy night']);
  });

  it('puts the kid\'s name into Happy Birthday', () => {
    const song = personalize(/** @type {any} */ (BUILTIN_BY_ID.get('builtin:happy-birthday')), 'Ava');
    expect(songLines(song)[2].text).toBe('Happy birthday dear Ava');
  });

  it('twinkle reads correctly', () => {
    const song = /** @type {any} */ (BUILTIN_BY_ID.get('builtin:twinkle'));
    expect(songLines(song)[0].text).toBe('Twinkle twinkle little star');
    expect(noteName(song.notes[2].midi)).toBe('G4');
    expect(noteAt(song.notes, song.notes[3].t + 0.01)).toBe(3);
    expect(noteAt(song.notes, 0)).toBe(-1);
  });
});

describe('key shift label', () => {
  it('shows octaves and half steps', () => {
    expect(shiftLabel(0)).toBe('Key');
    expect(shiftLabel(-12)).toBe('−1 oct');
    expect(shiftLabel(3)).toBe('+3');
    expect(shiftLabel(-14)).toBe('−1 oct −2');
    expect(shiftLabel(-24)).toBe('−2 oct');
    expect(shiftLabel(-11)).toBe('−1 oct +1');
  });
});

describe('exercises', () => {
  it('echo songs alternate listen and sing lines, with the guide off', async () => {
    for (const slug of ['match-note', 'echo-me', 'hold-steady']) {
      const song = /** @type {import('../../../types').Song} */ (BUILTIN_BY_ID.get(`builtin:${slug}`));
      expect(song.guide).toBe('off');
      expect(song.notes.some((n) => n.listen)).toBe(true);
      expect(song.notes.some((n) => !n.listen)).toBe(true);
    }
  });
});
