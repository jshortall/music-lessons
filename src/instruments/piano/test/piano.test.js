import { describe, it, expect } from 'vitest';
import { bestKeyboardOctave, chordKeys, easiestChordShift, easiestMelodyShift, fingerKeys, isBlack, keyRect, nameKeys, onKeyboard, HIGH_KEY, LOW_KEY } from '../keyboard.js';
import { KeyScorer, judgeKeys } from '../scoring.js';
import { MidiKeyboard, pickInputs } from '../midi.js';
import { PIANO_LESSONS } from '../lessons.js';
import { Waiter } from '../../guitar/wait.js';
import { BUILTIN_BY_ID, BUILTIN_SONGS } from '../../singing/songs/builtin.js';
import { bestKey, lessonPaths, parsePlay, playKey, playOptions } from '../../play.js';

const note = (/** @type {number} */ t, /** @type {number} */ midi, extra = {}) => ({ t, dur: 0.5, midi, lyric: '', ...extra });

describe('keys', () => {
  it('lays out 25 keys, C to C', () => {
    expect(keyRect(48).x).toBe(0);
    expect(keyRect(60).x).toBe(7);
    expect(keyRect(72).x).toBe(14);
    expect(keyRect(61).black).toBe(true);
    expect(onKeyboard(74)).toBe(62);
    expect(onKeyboard(40)).toBe(52);
  });

  it('five-finger positions', () => {
    expect(fingerKeys([60, 62, 64, 65, 67])).toEqual([1, 2, 3, 4, 5]);
    expect(fingerKeys([62, 64, 66, 67, 69])).toEqual([1, 2, 3, 4, 5]);
    expect(fingerKeys([48, 50, 52, 53, 55], 'left')).toEqual([5, 4, 3, 2, 1]);
    expect(fingerKeys([60, 72])).toEqual([1, 1]);
  });

  it('chord shapes stay on the keyboard', () => {
    expect(chordKeys('C').keys).toEqual([60, 64, 67]);
    for (const n of ['C', 'F', 'G7', 'Bm7', 'Bb']) for (const k of chordKeys(n).keys) expect(k >= LOW_KEY && k <= HIGH_KEY).toBe(true);
    expect(nameKeys(new Set([0, 4, 7]))).toBe('C');
    expect(nameKeys(new Set([0, 1]))).toBe(null);
  });

  it('moves songs to white keys', () => {
    expect(easiestChordShift(['D', 'G', 'A'])).toBe(-2);
    for (const s of BUILTIN_SONGS.filter((x) => x.category === 'kids' && x.kind === 'song')) {
      const p = s.notes.map((n) => n.midi), by = easiestMelodyShift(p), oct = bestKeyboardOctave(p.map((m) => m + by));
      for (const m of p) expect(m + by + oct >= LOW_KEY && m + by + oct <= HIGH_KEY, s.title).toBe(true);
    }
  });
});

describe('key presses', () => {
  const notes = [note(1, 60), note(2, 60), note(3, 64, { golden: true })];

  it('right keys in time, any octave', () => {
    const s = new KeyScorer(notes, 'early');
    expect(s.press(1.05, 60)).toBe(0);
    expect(s.press(2, 72)).toBe(1);
    expect(s.press(3.25, 64)).toBe(2);
    expect(s.hit[2]).toBeLessThan(1);
    expect(s.score(0, 2)).toBe(1);
    expect(s.effort()).toBe(1);
  });

  it('each note needs its own press', () => {
    const s = new KeyScorer(notes, 'early');
    s.press(1, 60);
    expect(s.hit[1]).toBe(0);
  });

  it('pressing everything does not win', () => {
    const s = new KeyScorer(notes, 'little');
    for (const t of [1, 2, 3]) for (let k = 48; k <= 72; k++) s.press(t, k);
    expect(s.score()).toBe(0);
  });

  it('playing along while listening costs nothing', () => {
    const s = new KeyScorer([note(1, 60, { listen: true }), note(2, 60)], 'older');
    expect(s.press(1.2, 65)).toBe(-2);
    expect(s.press(0.2, 65)).toBe(-2);
    s.press(2, 60);
    expect(s.score()).toBe(1);
  });

  it('a line can be started over without touching the others', () => {
    const s = new KeyScorer(notes, 'early');
    s.press(1, 60); s.press(2, 61); s.press(2, 60);
    s.reset(1, 2);
    expect([...s.hit]).toEqual([1, 0, 0]);
    expect(s.wrong).toEqual([]);
  });

  it('wait for me: one press plays one note', () => {
    const w = new Waiter([{ t: 0, dur: 1 }, { t: 0.1, dur: 1 }], { hold: 0 });
    expect(w.update(0, 1, () => false)).toMatchObject({ pause: true, hit: -1 });
    expect(w.update(0, 1.1, () => true)).toMatchObject({ resume: true, hit: 0 });
    expect(w.update(0.1, 1.2, () => false).hit).toBe(-1);
  });
});

describe('chords', () => {
  it('judges the keys held', () => {
    expect(judgeKeys(new Set([0, 4, 7]), 'C', 'older')).toEqual({ credit: 1, heard: 'C' });
    expect(judgeKeys(new Set([7, 11, 2]), 'G7', 'early').credit).toBeGreaterThan(0.5);
    expect(judgeKeys(new Set([0, 4]), 'C', 'little').credit).toBeGreaterThanOrEqual(0.5);
    expect(judgeKeys(new Set([0, 4]), 'C', 'older').credit).toBeLessThan(0.5);
    expect(judgeKeys(new Set([5, 9, 0]), 'C', 'little').credit).toBe(0);
    expect(judgeKeys(new Set([0, 1, 2, 3, 4, 5, 6, 7]), 'C', 'little').credit).toBe(0);
  });
});

describe('MIDI keyboard', () => {
  it('reads keys, and ignores the drum pads', () => {
    const kb = new MidiKeyboard();
    kb.handle([0x99, 36, 100], 1); // pad
    kb.handle([0x90, 60, 90], 2);
    kb.handle([0x90, 64, 90], 3);
    kb.handle([0x80, 60, 0], 4);
    expect(kb.takePresses().map((p) => p.midi)).toEqual([60, 64]);
    expect(kb.takePresses()).toEqual([]);
    expect([...(kb.heldTones() ?? [])]).toEqual([4]);
    kb.handle([0x90, 64, 0], 5); // "note on" with no velocity = key up
    expect(kb.heldTones()).toBe(null);
  });

  it('follows the octave buttons', () => {
    /** @type {number[]} */ const saved = [];
    const kb = new MidiKeyboard({ onBase: (b) => saved.push(b) });
    kb.handle([0x90, 84, 90], 1);
    expect(kb.base).toBe(60);
    expect(kb.takePresses()[0].midi).toBe(72);
    kb.handle([0x90, 36, 90], 2);
    expect(kb.takePresses()[0].midi).toBe(48);
    expect(saved).toEqual([60, 36]);
  });

  it('picks the Akai over other ports', () => {
    const port = (/** @type {string} */ name, state = 'connected') => /** @type {any} */ ({ name, manufacturer: '', state });
    const akai = port('MPK mini Play mk3'), other = port('Some Piano');
    expect(pickInputs([port('Midi Through Port-0'), other, akai])).toEqual([akai]);
    expect(pickInputs([port('Midi Through Port-0'), other])).toEqual([other]);
    expect(pickInputs([port('MPK mini Play mk3', 'disconnected')])).toEqual([]);
  });
});

describe('piano in the app', () => {
  const kid = /** @type {any} */ ({ instruments: ['voice', 'piano'], chords: true, best: {} });
  const twinkle = /** @type {any} */ (BUILTIN_BY_ID.get('builtin:twinkle'));

  it('offers notes and chords, but not singing along', () => {
    expect(playOptions(kid, twinkle, { twoInputs: true }).map(playKey)).toEqual(['voice', 'piano', 'piano-chords']);
    expect(playOptions({ ...kid, chords: false }, twinkle, { twoInputs: true }).map(playKey)).toEqual(['voice', 'piano']);
    expect(parsePlay('piano-chords')).toEqual({ instrument: 'piano', chords: true, sing: false });
    expect(bestKey('x', { instrument: 'piano', chords: false, sing: false })).toBe('x|piano');
  });

  it('lessons: numbered, on white keys, found by id', () => {
    expect(PIANO_LESSONS.map((l) => l.lesson?.step)).toEqual(PIANO_LESSONS.map((_, i) => i + 1));
    expect(lessonPaths({ ...kid, chords: false }, PIANO_LESSONS)[0].lessons.length).toBe(6);
    for (const l of PIANO_LESSONS) {
      expect(BUILTIN_BY_ID.get(l.id)).toBe(l);
      for (const n of l.notes) expect(n.midi >= LOW_KEY && n.midi <= HIGH_KEY && !isBlack(n.midi), l.title).toBe(true);
    }
  });
});
