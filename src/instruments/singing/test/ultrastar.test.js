import { describe, expect, it } from 'vitest';
import { parseUltrastar } from '../import/ultrastar.js';
import { songLines } from '../song-model.js';

const TXT = `#TITLE:Little Song
#ARTIST:Someone
#MP3:Someone - Little Song.mp3
#BPM:150,5
#GAP:2000
: 0 2 0 Hel
: 2 2 2 lo 
* 4 4 4 world
- 10
F 12 2 5  hey
: 14 2 -3  there
P2
: 20 2 0 duet
E
: 99 1 1 ignored`;

describe('parseUltrastar', () => {
  const { song, audioFile } = parseUltrastar(TXT);
  it('reads headers', () => {
    expect(song.title).toBe('Little Song');
    expect(song.artist).toBe('Someone');
    expect(audioFile).toBe('Someone - Little Song.mp3');
  });
  it('times notes from BPM and GAP', () => {
    const beat = 60 / (150.5 * 4);
    expect(song.notes[0].t).toBeCloseTo(2);
    expect(song.notes[1].t).toBeCloseTo(2 + 2 * beat);
    expect(song.notes[1].dur).toBeCloseTo(2 * beat);
    expect(song.notes[0].midi).toBe(60);
    expect(song.notes[4].midi).toBe(57);
  });
  it('marks golden and freestyle notes and keeps only the first singer', () => {
    expect(song.notes[2].golden).toBe(true);
    expect(song.notes[3].freestyle).toBe(true);
    expect(song.notes).toHaveLength(5);
  });
  it('splits lines', () => {
    expect(songLines(/** @type {any} */ (song)).map((l) => l.text)).toEqual(['Hello world', 'hey there']);
  });
  it('handles relative timing and Windows-1252 bytes', () => {
    const rel = parseUltrastar('#TITLE:R\n#BPM:60\n#RELATIVE:YES\n: 0 1 0 a\n- 4 4\n: 0 1 0 b\n');
    expect(rel.song.notes[1].t).toBeCloseTo(1);
    const bytes = new Uint8Array([...new TextEncoder().encode('#TITLE:Caf'), 0xe9, ...new TextEncoder().encode('\n#BPM:100\n: 0 1 0 x\n')]);
    expect(parseUltrastar(bytes).song.title).toBe('Café');
  });
  it('rejects files with no BPM', () => {
    expect(() => parseUltrastar('#TITLE:x\n: 0 1 0 a')).toThrow(/BPM/);
  });
});

describe('separate vocals', () => {
  it('reads #VOCALS and prefers #INSTRUMENTAL as the music', () => {
    const txt = '#TITLE:T\n#BPM:600\n#GAP:0\n#MP3:song.mp3\n#INSTRUMENTAL:music.mp3\n#VOCALS:vocals.mp3\n: 0 10 2 la \nE\n';
    const r = parseUltrastar(new TextEncoder().encode(txt).buffer);
    expect(r.audioFile).toBe('music.mp3');
    expect(r.vocalsFile).toBe('vocals.mp3');
    const plain = parseUltrastar(new TextEncoder().encode('#TITLE:T\n#BPM:600\n#MP3:a.mp3\n: 0 10 2 la \nE\n').buffer);
    expect(plain.audioFile).toBe('a.mp3');
    expect(plain.vocalsFile).toBeNull();
  });
});
