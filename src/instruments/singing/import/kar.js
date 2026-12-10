import { BasicMIDI } from 'spessasynth_core';
import { decodeText } from './text.js';

/** @typedef {import('../../../types').Note} Note */
/** @typedef {import('../../../types').Song} Song */
/** @typedef {{ t: number, text: string }} Lyric */
/** @typedef {{ midiNote: number, start: number, length: number }} RawNote */

/**
 * @typedef {object} ChannelInfo
 * @property {number} channel 0–15
 * @property {number} noteCount
 * @property {number} match Share of lyric syllables that line up with a note on this channel (0–1).
 */

/**
 * @typedef {object} KarFile
 * @property {string} title
 * @property {Lyric[]} lyrics
 * @property {RawNote[][]} channels Notes per MIDI channel.
 * @property {ChannelInfo[]} candidates Channels that could be the melody, best first.
 * @property {number} duration
 */

const MATCH_WINDOW = 0.08; // seconds between a syllable and its note

/**
 * Reads a karaoke MIDI (.kar) or a MIDI file with lyric events.
 * @param {ArrayBuffer} buffer
 * @param {string} [fileName]
 * @returns {KarFile}
 */
export function readKar(buffer, fileName = 'song.mid') {
  const midi = BasicMIDI.fromArrayBuffer(buffer.slice(0), fileName);
  const lyrics = midi.lyrics
    .map((ev) => ({ t: midi.midiTicksToSeconds(ev.ticks), text: decodeText(ev.data) }))
    .filter((l) => l.text.length > 0)
    .sort((a, b) => a.t - b.t);
  const channels = midi.getNoteTimes();
  const candidates = channels
    .map((notes, channel) => ({ channel, noteCount: notes.length, match: matchShare(notes, lyrics) }))
    .filter((c) => c.channel !== 9 && c.noteCount > 0)
    .sort((a, b) => b.match - a.match || b.noteCount - a.noteCount);
  return { title: titleOf(midi, fileName), lyrics, channels, candidates, duration: midi.duration };
}

/**
 * @param {RawNote[]} notes
 * @param {Lyric[]} lyrics
 */
function matchShare(notes, lyrics) {
  if (!lyrics.length) return 0;
  const starts = notes.map((n) => n.start).sort((a, b) => a - b);
  let hits = 0;
  for (const l of lyrics) if (nearest(starts, l.t) <= MATCH_WINDOW) hits++;
  return hits / lyrics.length;
}

/** Distance from t to the closest value in a sorted list. @param {number[]} sorted @param {number} t */
function nearest(sorted, t) {
  let lo = 0, hi = sorted.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < t) lo = mid + 1; else hi = mid;
  }
  let best = Infinity;
  for (const i of [lo - 1, lo]) if (i >= 0 && i < sorted.length) best = Math.min(best, Math.abs(sorted[i] - t));
  return best;
}

/**
 * @param {BasicMIDI} midi
 * @param {string} fileName
 */
function titleOf(midi, fileName) {
  // Soft Karaoke puts "@T<title>" in a text event.
  for (const track of midi.tracks) {
    for (const ev of track.events) {
      if (ev.statusByte !== 1) continue;
      const s = decodeText(ev.data);
      if (s.startsWith('@T')) return s.slice(2).trim();
    }
  }
  const name = midi.tracks[0]?.name?.trim();
  if (name && !/^(untitled|track ?\d*|words)$/i.test(name)) return name;
  return fileName.replace(/\.(kar|midi?)$/i, '').replace(/[_-]+/g, ' ').trim();
}

/**
 * Turns the chosen melody channel and the lyrics into sung notes.
 * @param {KarFile} kar
 * @param {number} channel
 * @param {number} [transpose] Semitones to shift the melody (for a kid's range).
 * @returns {Omit<Song, 'id'>}
 */
export function karToSong(kar, channel, transpose = 0) {
  const raw = monophonic(kar.channels[channel] ?? []);
  const lyrics = kar.lyrics;
  /** @type {Note[]} */
  const notes = [];
  /** @type {number[]} */
  const lineStarts = [];
  let li = 0;
  let lastLyricEnd = -Infinity;
  let breakNext = true;

  for (const n of raw) {
    // Syllables up to this note's start belong to it (or to line breaks before it).
    let lyric = null;
    while (li < lyrics.length && lyrics[li].t <= n.start + MATCH_WINDOW) {
      const l = lyrics[li++];
      if (l.t < n.start - 0.6 && lyric == null) {
        // A syllable with no note: keep its line breaks but don't invent a note.
        if (/^[\\/]/.test(l.text) || /[\r\n]$/.test(l.text)) breakNext = true;
        continue;
      }
      lyric = (lyric ?? '') + l.text;
    }
    const t = n.start, dur = Math.max(0.05, n.length);
    if (lyric == null) {
      // An unsung note right after a syllable is the same syllable held over a new pitch.
      if (t - lastLyricEnd < 0.35 && notes.length) {
        notes.push({ t, dur, midi: n.midiNote + transpose, lyric: '~' });
        lastLyricEnd = t + dur;
      }
      continue;
    }
    const startsLine = /^[\\/]/.test(lyric) || breakNext;
    const endsLine = /[\r\n]+$/.test(lyric);
    const clean = lyric.replace(/[\\/]/g, '').replace(/[\r\n]+/g, ' ');
    if (startsLine || (notes.length && t - lastLyricEnd > 2.5)) lineStarts.push(notes.length);
    breakNext = endsLine;
    notes.push({ t, dur, midi: n.midiNote + transpose, lyric: clean });
    lastLyricEnd = t + dur;
  }
  if (!notes.length) throw new Error('Could not match the lyrics to that track. Try another track.');
  if (lineStarts[0] !== 0) lineStarts.unshift(0);
  return {
    title: kar.title,
    source: 'kar',
    kind: 'song',
    notes,
    lineStarts: splitLongLines(notes, [...new Set(lineStarts)].sort((a, b) => a - b)),
    duration: kar.duration,
    melodyChannel: channel,
    ...(transpose ? { transpose } : {}),
  };
}

/**
 * Keeps one note at a time (the highest when chords overlap), trimming overlaps.
 * @param {RawNote[]} notes
 */
function monophonic(notes) {
  const sorted = [...notes].sort((a, b) => a.start - b.start || b.midiNote - a.midiNote);
  /** @type {RawNote[]} */
  const out = [];
  for (const n of sorted) {
    const prev = out[out.length - 1];
    if (prev && Math.abs(n.start - prev.start) < 0.03) continue; // chord: keep the top note
    if (prev && prev.start + prev.length > n.start) out[out.length - 1] = { ...prev, length: n.start - prev.start };
    out.push({ ...n });
  }
  return out;
}

/**
 * Files without line markers would show one endless line; break them every ~10 syllables at a word boundary.
 * @param {Note[]} notes
 * @param {number[]} starts
 */
function splitLongLines(notes, starts) {
  /** @type {number[]} */
  const out = [];
  starts.forEach((from, i) => {
    const to = starts[i + 1] ?? notes.length;
    out.push(from);
    let count = 0;
    for (let k = from + 1; k < to; k++) {
      count++;
      if (count >= 10 && /\s$/.test(notes[k - 1].lyric) && to - k > 3) { out.push(k); count = 0; }
    }
  });
  return out;
}
