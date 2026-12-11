import { PitchDetector } from 'pitchy';
import { hzToMidi } from './song-model.js';
import { chroma, CHROMA_FRAME } from '../guitar/chroma.js';

export const FRAME = 2048;
/**
 * Cutoff of the low-pass filter in front of the detector. Breath noise is mostly high frequencies;
 * cutting them rescues breathy kids' voices that the clarity check would otherwise throw away,
 * while leaving room for a kid singing an octave above the song (up to ~1.2 kHz).
 */
export const LOWPASS_HZ = 1600;
/** Default level below which the mic counts as silent (RMS of the filtered signal). The mic check tunes it per device. */
export const DEFAULT_GATE = 0.01;
// Singing range we listen for (about C2–C7); anything else is noise.
const MIN_HZ = 65, MAX_HZ = 2100;

/**
 * Detects the pitch of one frame of audio.
 * @param {PitchDetector<Float32Array>} detector
 * @param {Float32Array} frame
 * @param {number} sampleRate
 * @param {{ minClarity?: number, minRms?: number }} [opts]
 * @returns {{ midi: number | null, clarity: number, rms: number }}
 */
export function detectPitch(detector, frame, sampleRate, { minClarity = 0.88, minRms = 0.01 } = {}) {
  let sum = 0;
  for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
  const rms = Math.sqrt(sum / frame.length);
  if (rms < minRms) return { midi: null, clarity: 0, rms };
  const [hz, clarity] = detector.findPitch(frame, sampleRate);
  if (clarity < minClarity || hz < MIN_HZ || hz > MAX_HZ) return { midi: null, clarity, rms };
  return { midi: hzToMidi(hz), clarity, rms };
}

/** @param {number} [size] */
export const makeDetector = (size = FRAME) => PitchDetector.forFloat32Array(size);

/**
 * Listens to the microphone and reports the sung pitch.
 */
export class Microphone {
  /** @type {MediaStream | null} */ stream = null;
  /** @type {AnalyserNode | null} */ analyser = null;
  /** @type {MediaStreamAudioSourceNode | null} */ source = null;
  detector = makeDetector();
  buffer = new Float32Array(FRAME);
  /** Smoothed level 0–1 for a mic meter. */
  level = 0;
  /** RMS of the last frame (filtered), for the mic check. */
  rms = 0;
  /** RMS below which a frame counts as silence. */
  gate = DEFAULT_GATE;
  /** Recent pitches, for a light median filter that hides single-frame glitches. */
  /** @type {number[]} */ recent = [];

  /** Long-window analyser for chord detection (only when asked for). @type {AnalyserNode | null} */
  chromaAnalyser = null;
  /** @type {Float32Array<ArrayBuffer> | null} */ chromaBuffer = null;

  /**
   * @param {AudioContext} ctx
   * @param {{ headphones?: boolean, gate?: number, echoCancellation?: boolean, deviceId?: string, chords?: boolean }} [opts]
   *   With headphones there's no echo to cancel, and cancelling it can blur the voice. `echoCancellation` overrides
   *   that (the sound check uses it, and a guitar plugged into an interface never needs it).
   *   deviceId: a particular input (a USB guitar interface, a headset mic); default: the system's microphone.
   *   chords: also listen for chords (`readChroma`).
   */
  async start(ctx, { headphones = false, gate = DEFAULT_GATE, echoCancellation = !headphones, deviceId, chords = false } = {}) {
    this.gate = gate;
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
        echoCancellation,
        noiseSuppression: false,
        autoGainControl: false,
        channelCount: 1,
      },
    });
    this.source = ctx.createMediaStreamSource(this.stream);
    if (chords) {
      this.chromaAnalyser = ctx.createAnalyser();
      this.chromaAnalyser.fftSize = CHROMA_FRAME;
      this.chromaBuffer = new Float32Array(CHROMA_FRAME);
      this.source.connect(this.chromaAnalyser);
    }
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = FRAME;
    // Two low-pass stages (24 dB/octave) between the mic and the detector.
    /** @type {AudioNode} */ let node = this.source;
    for (let k = 0; k < 2; k++) {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = LOWPASS_HZ;
      lp.Q.value = Math.SQRT1_2;
      node.connect(lp);
      node = lp;
    }
    node.connect(this.analyser);
    this.sampleRate = ctx.sampleRate;
  }

  /** @returns {number | null} The current pitch in MIDI, or null when not singing. */
  read() {
    if (!this.analyser) return null;
    this.analyser.getFloatTimeDomainData(this.buffer);
    const { midi, rms } = detectPitch(this.detector, this.buffer, /** @type {number} */ (this.sampleRate), { minRms: this.gate });
    this.rms = rms;
    this.level = this.level * 0.7 + Math.min(1, rms * 8) * 0.3;
    if (midi == null) { this.recent = []; return null; }
    this.recent.push(midi);
    if (this.recent.length > 3) this.recent.shift();
    return [...this.recent].sort((a, b) => a - b)[this.recent.length >> 1];
  }

  /**
   * Which notes are sounding (for chords), or null when it's quiet. Call after `read()`, which measures the level.
   * @returns {Float64Array | null}
   */
  readChroma() {
    if (!this.chromaAnalyser || !this.chromaBuffer || this.rms < this.gate) return null;
    this.chromaAnalyser.getFloatTimeDomainData(this.chromaBuffer);
    return chroma(this.chromaBuffer, /** @type {number} */ (this.sampleRate));
  }

  /** Rough input latency in seconds, if the browser reports it. */
  get inputLatency() {
    const s = /** @type {MediaTrackSettings & { latency?: number }} */ (this.stream?.getAudioTracks()[0]?.getSettings() ?? {});
    return typeof s.latency === 'number' ? s.latency : 0.02;
  }

  stop() {
    this.source?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.analyser = null;
    this.chromaAnalyser = null;
    this.source = null;
  }
}
