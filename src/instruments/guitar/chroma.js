// Chord detection: which of the 12 notes (C, C♯, D…) are sounding, compared against chord shapes.
// A strummed chord has several notes at once, so the single-note pitch detector can't hear it.

import { QUALITIES, chordName, chordTones } from './fretboard.js';

/** Samples per analysis window: long enough to tell apart the low notes of a guitar (≈ 6 Hz per bin at 48 kHz). */
export const CHROMA_FRAME = 8192;
const MIN_HZ = 75, MAX_HZ = 1400;

/**
 * In-place radix-2 FFT.
 * @param {Float64Array} re @param {Float64Array} im
 */
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2;
        const tr = re[b] * cr - im[b] * ci, ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr; im[b] = im[a] - ti;
        re[a] += tr; im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr; cr = nr;
      }
    }
  }
}

/** @type {Map<number, Float64Array>} */
const windows = new Map();
/** @param {number} n */
function hann(n) {
  let w = windows.get(n);
  if (!w) {
    w = new Float64Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    windows.set(n, w);
  }
  return w;
}

/**
 * How strongly each pitch class sounds in a block of samples, normalised to length 1 (all zeros in silence).
 * Uses spectral peaks only, so the blur between notes doesn't count.
 * @param {Float32Array} samples Length must be a power of two.
 * @param {number} sampleRate
 * @returns {Float64Array} 12 values, C first.
 */
export function chroma(samples, sampleRate) {
  const n = samples.length, w = hann(n);
  const re = new Float64Array(n), im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = samples[i] * w[i];
  fft(re, im);
  const half = n / 2, mag = new Float64Array(half);
  for (let k = 0; k < half; k++) mag[k] = Math.hypot(re[k], im[k]);
  const out = new Float64Array(12);
  const k0 = Math.max(2, Math.floor((MIN_HZ * n) / sampleRate)), k1 = Math.min(half - 2, Math.ceil((MAX_HZ * n) / sampleRate));
  let peak = 0;
  for (let k = k0; k <= k1; k++) peak = Math.max(peak, mag[k]);
  for (let k = k0; k <= k1; k++) {
    const m = mag[k];
    if (m < peak * 0.05 || m < mag[k - 1] || m < mag[k + 1]) continue;
    // Parabolic interpolation for the peak's true frequency.
    const a = mag[k - 1], b = m, c = mag[k + 1];
    const d = (a - c) / (2 * (a - 2 * b + c) || 1);
    const hz = ((k + d) * sampleRate) / n;
    const midi = 69 + 12 * Math.log2(hz / 440);
    const off = Math.abs(midi - Math.round(midi));
    if (off > 0.35) continue;
    out[((Math.round(midi) % 12) + 12) % 12] += Math.sqrt(m) * (1 - off);
  }
  let norm = 0;
  for (const v of out) norm += v * v;
  norm = Math.sqrt(norm);
  if (norm > 0) for (let i = 0; i < 12; i++) out[i] /= norm;
  return out;
}

/** @param {Float64Array} c @param {number[]} tones */
function similarity(c, tones) {
  let dot = 0;
  for (const t of tones) dot += c[t];
  return dot / Math.sqrt(tones.length);
}

/** Every chord the detector names: major, minor and seventh chords on all 12 roots. */
const CANDIDATES = /** @type {Array<{ name: string, tones: number[] }>} */ ([]);
for (let root = 0; root < 12; root++) {
  for (const q of /** @type {const} */ (['', 'm', '7'])) {
    CANDIDATES.push({ name: chordName(root, q), tones: QUALITIES[q].map((i) => (root + i) % 12) });
  }
}

/**
 * The chord that best matches what's sounding, if any matches well.
 * @param {Float64Array} c from `chroma`
 * @returns {{ name: string, match: number } | null}
 */
export function bestChord(c) {
  let best = null, bestMatch = 0;
  for (const cand of CANDIDATES) {
    // Small preference for plain chords, so a G isn't named G7 because of a stray note.
    const m = similarity(c, cand.tones) - (cand.tones.length > 3 ? 0.03 : 0);
    if (m > bestMatch) { bestMatch = m; best = cand.name; }
  }
  return best && bestMatch >= 0.72 ? { name: best, match: bestMatch } : null;
}

/** How well what's sounding matches a chord, 0–1. @param {Float64Array} c @param {string} name */
export function chordMatch(c, name) {
  const tones = chordTones(name);
  // A seventh chord played without its seventh (or the other way round) still counts.
  const triad = tones.slice(0, 3);
  return Math.max(similarity(c, tones), similarity(c, triad));
}
