import { decodeText } from './text.js';

/** @typedef {import('../../../types').Note} Note */
/** @typedef {import('../../../types').Song} Song */

/**
 * @typedef {object} UltrastarResult
 * @property {Omit<Song, 'id'>} song
 * @property {string | null} audioFile The MP3/OGG file name the chart expects (#MP3 or #AUDIO; #INSTRUMENTAL is preferred when there's also #VOCALS).
 * @property {string | null} vocalsFile The singer-only file (#VOCALS), played as the guide.
 * @property {Record<string, string>} headers
 */

/**
 * Parses an UltraStar .txt chart (the SingStar-style format: https://usdx.eu/format/).
 * Only the first singer of a duet is kept.
 * @param {string | ArrayBuffer | Uint8Array} input
 * @returns {UltrastarResult}
 */
export function parseUltrastar(input) {
  const text = typeof input === 'string' ? input : decodeText(input);
  /** @type {Record<string, string>} */
  const headers = {};
  /** @type {Note[]} */
  const notes = [];
  /** @type {number[]} */
  const lineStarts = [];
  let lineOffset = 0; // for #RELATIVE:YES files
  let player = 1;
  let bpm = 0, gap = 0, relative = false;
  let pendingBreak = true;

  for (const raw of text.split(/\r?\n/)) {
    // Keep trailing spaces: they separate words ("lo " + "world").
    const line = raw.replace(/\r$/, '');
    if (!line.trim()) continue;
    if (line.startsWith('#')) {
      const i = line.indexOf(':');
      if (i < 0) continue;
      headers[line.slice(1, i).trim().toUpperCase()] = line.slice(i + 1).trim();
      continue;
    }
    if (!bpm) {
      bpm = num(headers.BPM);
      gap = num(headers.GAP ?? '0');
      relative = (headers.RELATIVE ?? '').toUpperCase() === 'YES';
      if (!(bpm > 0)) throw new Error('This UltraStar file has no #BPM.');
    }
    const kind = line[0];
    if (kind === 'E') break;
    if (kind === 'P') { player = parseInt(line.slice(1), 10) || 1; continue; }
    if (player !== 1) continue;
    if (kind === '-') {
      const [a, b] = line.slice(1).trim().split(/\s+/).map(Number);
      if (relative) lineOffset += Number.isFinite(b) ? b : a;
      pendingBreak = true;
      continue;
    }
    if (!':*FRG'.includes(kind)) continue;
    // ": start length pitch text" (text may start with a space and may be empty)
    const m = /^.\s+(-?\d+)\s+(\d+)\s+(-?\d+)\s?(.*)$/.exec(line);
    if (!m) continue;
    const beat = 60 / (bpm * 4);
    const start = Number(m[1]) + lineOffset;
    const len = Number(m[2]);
    if (pendingBreak) { lineStarts.push(notes.length); pendingBreak = false; }
    notes.push({
      t: gap / 1000 + start * beat,
      dur: Math.max(len, 0.5) * beat,
      midi: 60 + Number(m[3]),
      lyric: m[4],
      ...(kind === '*' || kind === 'G' ? { golden: true } : {}),
      ...(kind === 'F' || kind === 'R' || kind === 'G' ? { freestyle: true } : {}),
    });
  }
  if (!notes.length) throw new Error('No notes found in this UltraStar file.');
  const last = notes[notes.length - 1];
  return {
    song: {
      title: headers.TITLE || 'Untitled',
      artist: headers.ARTIST || undefined,
      source: 'ultrastar',
      kind: 'song',
      notes,
      lineStarts,
      duration: last.t + last.dur + 2,
    },
    audioFile: (headers.VOCALS && headers.INSTRUMENTAL) || headers.AUDIO || headers.MP3 || null,
    vocalsFile: headers.VOCALS || null,
    headers,
  };
}

/** UltraStar numbers can use a decimal comma ("#BPM:272,5"). @param {string | undefined} s */
const num = (s) => Number((s ?? '').replace(',', '.'));
