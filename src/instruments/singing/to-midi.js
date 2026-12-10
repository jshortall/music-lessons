import { MIDIBuilder } from 'spessasynth_core';

/** @typedef {import('../../types').Song} Song */

// At a fixed 120 BPM with 480 ticks per beat, one second is 960 ticks.
const TICKS_PER_SECOND = 960;
const ticks = (/** @type {number} */ s) => Math.max(0, Math.round(s * TICKS_PER_SECOND));

export const MELODY_CHANNEL = 0;
/** Notes the kid always hears, whatever the guide level: the starting note and "listen" notes in echo exercises. */
export const CUE_CHANNEL = 1;
const DRUM_CHANNEL = 9;
const SIDE_STICK = 37;

/**
 * Builds a MIDI file that plays a song's melody, with count-in clicks before it and the first note
 * played during the count-in so the kid starts in the right key.
 * Used for built-in songs and for UltraStar songs that have no MP3.
 * @param {Song} song
 * @param {{ program?: number }} [opts]
 * @returns {ArrayBuffer}
 */
export function songToMidi(song, { program = 0 } = {}) {
  const midi = new MIDIBuilder({ format: 1, name: song.title, timeDivision: 480, initialTempo: 120 });
  midi.addTrack('Melody');
  midi.addTrack('Clicks');
  midi.addTrack('Cues');
  midi.programChange(0, 1, MELODY_CHANNEL, program);
  midi.programChange(0, 3, CUE_CHANNEL, program);
  /** @param {number} track @param {number} ch @param {number} t @param {number} dur @param {number} pitch @param {number} vel */
  const play = (track, ch, t, dur, pitch, vel) => {
    const note = Math.max(0, Math.min(127, Math.round(pitch)));
    midi.noteOn(ticks(t), track, ch, note, vel);
    midi.noteOff(ticks(t + dur), track, ch, note);
  };
  for (const n of song.notes) {
    if (n.listen) play(3, CUE_CHANNEL, n.t, n.dur, n.midi, 100);
    else play(1, MELODY_CHANNEL, n.t, n.dur, n.midi, 96);
  }
  const firstNote = song.notes[0];
  const first = firstNote?.t ?? 0;
  const beat = song.bpm ? 60 / song.bpm : 0.5;
  if (song.bpm && song.countIn) {
    for (let k = 0; k < song.countIn; k++) {
      const t = first - (song.countIn - k) * beat;
      if (t < 0) continue;
      midi.noteOn(ticks(t), 2, DRUM_CHANNEL, SIDE_STICK, k === 0 ? 110 : 80);
      midi.noteOff(ticks(t + 0.1), 2, DRUM_CHANNEL, SIDE_STICK);
    }
  }
  // The starting note, held through the count-in and stopping a beat before the singing starts.
  // Echo exercises begin with a note to listen to anyway, so they don't need one.
  if (firstNote && !firstNote.listen) {
    const lead = Math.min(first, (song.countIn ?? 3) * beat);
    const start = first - lead;
    const len = lead - beat;
    if (len >= 0.3) play(3, CUE_CHANNEL, start, len, firstNote.midi, 72);
  }
  // A silent event at the end keeps the file as long as the song.
  midi.controllerChange(ticks(song.duration), 1, MELODY_CHANNEL, 7, 100);
  midi.flush();
  return midi.writeMIDI();
}
