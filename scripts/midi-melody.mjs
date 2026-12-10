// Prints a MIDI file's melody as app notation tokens (pitch:beats, ~:beats for rests), one bar per line.
// Usage: node scripts/midi-melody.mjs file.mid [channel] [beatsPerBar] [--lowest]
// Without a channel, lists the channels with their note counts and ranges.
import { readFileSync } from 'node:fs';
import { BasicMIDI } from 'spessasynth_core';

const lowest = process.argv.includes('--lowest');
const [file, chArg, barArg] = process.argv.slice(2).filter((a) => a !== '--lowest');
const buf = readFileSync(file);
const midi = BasicMIDI.fromArrayBuffer(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), file);
const tpb = midi.timeDivision;
const NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const name = (m) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

/** Collect notes per channel in beats. */
const chans = Array.from({ length: 16 }, () => []);
for (const track of midi.tracks) {
  const open = new Map();
  for (const ev of track.events) {
    const type = ev.statusByte & 0xf0, ch = ev.statusByte & 0x0f;
    if (type !== 0x90 && type !== 0x80) continue;
    const key = ch * 128 + ev.data[0];
    if (type === 0x90 && ev.data[1] > 0) open.set(key, ev.ticks);
    else if (open.has(key)) {
      const start = open.get(key);
      chans[ch].push({ midi: ev.data[0], start: start / tpb, len: (ev.ticks - start) / tpb });
      open.delete(key);
    }
  }
}
const lyrics = midi.lyrics.map((l) => new TextDecoder().decode(l.data));
if (chArg === undefined) {
  chans.forEach((n, ch) => n.length && console.log(`channel ${ch}: ${n.length} notes, ${name(Math.min(...n.map((x) => x.midi)))}–${name(Math.max(...n.map((x) => x.midi)))}`));
  console.log(`tempo ${midi.tempoChanges.at(-1)?.tempo}, ${tpb} ticks/beat, ${lyrics.length} lyric events`);
  if (lyrics.length) console.log('lyrics:', lyrics.join('|'));
  process.exit(0);
}
const bar = Number(barArg ?? 4);
// Melody = the top note at each start time (or the bottom one with --lowest).
const byStart = new Map();
for (const n of chans[Number(chArg)]) {
  const k = Math.round(n.start * 48) / 48;
  if (!byStart.has(k) || (lowest ? byStart.get(k).midi > n.midi : byStart.get(k).midi < n.midi)) byStart.set(k, { ...n, start: k });
}
const notes = [...byStart.values()].sort((a, b) => a.start - b.start);
const r = (x) => Math.round(x * 100) / 100;
let line = [], t = 0, barNo = 0;
const flush = () => { if (line.length) console.log(`${String(barNo).padStart(3)}| ${line.join(' ')}`); line = []; };
notes.forEach((n, i) => {
  if (Math.floor(n.start / bar + 1e-6) !== barNo) { flush(); barNo = Math.floor(n.start / bar + 1e-6); }
  if (n.start - t > 0.05) line.push(`~:${r(n.start - t)}`);
  const next = notes[i + 1]?.start ?? n.start + n.len;
  const len = Math.min(next, n.start + n.len) - n.start;
  // Use the gap to the next note as the length (legato), unless there's a clear rest.
  const span = next - n.start - len > 0.25 ? len : next - n.start;
  line.push(`${name(n.midi)}:${r(span)}`);
  t = n.start + span;
});
flush();
