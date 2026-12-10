import recorderCode from './recorder-worklet.js?raw';
import { audioContext, Player } from './player.js';
import { Microphone, DEFAULT_GATE } from './pitch.js';
import { songToMidi } from './to-midi.js';
import { foldOctave } from './scoring.js';
import { noteAt } from './song-model.js';

/** @typedef {import('../../types').Song} Song */
/** @typedef {import('../../device').SoundCheck} SoundCheck */

const BEEP_HZ = 1000;
const BEEP_LEN = 0.06;
/** Uneven gaps, so the pattern can only line up with its echo at one delay. */
const BEEP_TIMES = [0, 0.45, 1.05, 1.45, 2.15, 2.6];
const MAX_DELAY = 0.8;
const HOP = 128;
/** @type {string | undefined} */ let recorderUrl;

/** Guide levels tested for leaking into the mic, with the gain the sing screen uses for each. */
export const LEAK_LEVELS = /** @type {const} */ ({ loud: 1, soft: 0.35 });
/** More than this share of the time hearing the guide means it can score points on its own. */
export const LEAK_LIMIT = 0.15;

/**
 * Records the raw mic signal while `during` runs. Returns the samples and the AudioContext frame of the first one.
 * @param {AudioContext} ctx @param {MediaStream} stream @param {() => Promise<void>} during
 */
async function record(ctx, stream, during) {
  // From a Blob URL: Safari won't load worklets from the data: URLs Vite makes for small files.
  recorderUrl ??= URL.createObjectURL(new Blob([recorderCode], { type: 'text/javascript' }));
  await ctx.audioWorklet.addModule(recorderUrl);
  const source = ctx.createMediaStreamSource(stream);
  const node = new AudioWorkletNode(ctx, 'ml-recorder');
  const sink = ctx.createGain();
  sink.gain.value = 0;
  /** @type {Float32Array[]} */ const chunks = [];
  let startFrame = -1;
  node.port.onmessage = (e) => {
    if (startFrame < 0) startFrame = e.data.frame;
    chunks.push(e.data.data);
  };
  source.connect(node).connect(sink).connect(ctx.destination);
  try {
    await during();
  } finally {
    source.disconnect(); node.disconnect(); sink.disconnect();
    node.port.onmessage = null;
  }
  const out = new Float32Array(chunks.reduce((n, c) => n + c.length, 0));
  let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return { samples: out, startFrame };
}

/** Level of one frequency in blocks of HOP samples (Goertzel). @param {Float32Array} x @param {number} sr */
function envelope(x, sr) {
  const n = Math.floor(x.length / HOP), out = new Float32Array(n);
  const c = 2 * Math.cos((2 * Math.PI * BEEP_HZ) / sr);
  for (let h = 0; h < n; h++) {
    let s1 = 0, s2 = 0;
    for (let i = h * HOP; i < (h + 1) * HOP; i++) { const s0 = x[i] + c * s1 - s2; s2 = s1; s1 = s0; }
    out[h] = Math.sqrt(Math.max(0, s1 * s1 + s2 * s2 - c * s1 * s2)) / HOP;
  }
  return out;
}

/**
 * Finds the delay at which the recorded beeps line up with the ones played.
 * Exported for tests. Returns seconds, or null if the beeps weren't clearly heard.
 * @param {Float32Array} samples @param {number} startFrame @param {number[]} beepFrames @param {number} sr
 */
export function findDelay(samples, startFrame, beepFrames, sr) {
  const env = envelope(samples, sr);
  const beepHops = Math.max(1, Math.round((BEEP_LEN * sr) / HOP));
  const maxLag = Math.round((MAX_DELAY * sr) / HOP);
  const scores = [];
  for (let lag = 0; lag <= maxLag; lag++) {
    let sum = 0;
    for (const f of beepFrames) {
      const h = Math.round((f - startFrame) / HOP) + lag;
      for (let j = 0; j < beepHops; j++) sum += env[h + j] ?? 0;
    }
    scores.push(sum);
  }
  let best = 0;
  for (let i = 1; i < scores.length; i++) if (scores[i] > scores[best]) best = i;
  const sorted = [...scores].sort((a, b) => a - b);
  const medianScore = sorted[sorted.length >> 1] || 1e-12;
  const floor = [...env].sort((a, b) => a - b)[env.length >> 1] || 1e-12;
  const perHop = scores[best] / (beepFrames.length * beepHops);
  if (scores[best] < 3 * medianScore || perHop < 6 * floor) return null;
  return (best * HOP) / sr;
}

/** Plays the beeps and measures the delay with the given mic settings. @param {AudioContext} ctx @param {boolean} echoCancellation */
async function measureDelay(ctx, echoCancellation) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation, noiseSuppression: false, autoGainControl: false, channelCount: 1 },
  });
  try {
    /** @type {number[]} */ const beepFrames = [];
    const { samples, startFrame } = await record(ctx, stream, async () => {
      const t0 = ctx.currentTime + 0.4;
      for (const dt of BEEP_TIMES) {
        const osc = ctx.createOscillator(), gain = ctx.createGain();
        osc.frequency.value = BEEP_HZ;
        gain.gain.setValueAtTime(0, t0 + dt);
        gain.gain.linearRampToValueAtTime(0.5, t0 + dt + 0.005);
        gain.gain.setValueAtTime(0.5, t0 + dt + BEEP_LEN - 0.005);
        gain.gain.linearRampToValueAtTime(0, t0 + dt + BEEP_LEN);
        osc.connect(gain).connect(ctx.destination);
        osc.start(t0 + dt);
        osc.stop(t0 + dt + BEEP_LEN + 0.01);
        beepFrames.push(Math.round((t0 + dt) * ctx.sampleRate));
      }
      await new Promise((r) => setTimeout(r, (0.4 + BEEP_TIMES[BEEP_TIMES.length - 1] + MAX_DELAY + 0.3) * 1000));
    });
    const delay = startFrame < 0 ? null : findDelay(samples, startFrame, beepFrames, ctx.sampleRate);
    const track = stream.getAudioTracks()[0];
    const settings = /** @type {MediaTrackSettings & { latency?: number }} */ (track?.getSettings() ?? {});
    return { delay, inputLatency: typeof settings.latency === 'number' ? settings.latency : 0.02 };
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

/** A short melody in the kids' range for the leak test. @returns {Song} */
function testMelody() {
  const pitches = [60, 64, 67, 64, 62, 65, 69, 67];
  const notes = pitches.map((midi, i) => ({ t: 0.3 + i * 0.4, dur: 0.38, midi, lyric: 'la ' }));
  return { id: 'soundcheck', title: 'Sound check', source: 'builtin', notes, lineStarts: [0], duration: 0.3 + pitches.length * 0.4 + 0.3 };
}

/**
 * Plays the guide melody at one level with nobody singing, and returns the share of the time
 * the mic (set up exactly as for singing) hears that melody.
 * @param {AudioContext} ctx @param {{ headphones: boolean, gate: number }} micOpts @param {number} gain @param {number} delay
 */
async function measureLeak(ctx, micOpts, gain, delay) {
  const song = testMelody();
  const mic = new Microphone();
  await mic.start(ctx, micOpts);
  const player = new Player();
  try {
    await player.load({ midi: songToMidi(song), melodyChannel: 0, guideVolume: gain });
    let heard = 0, total = 0;
    await new Promise((resolve) => {
      player.addEventListener('ended', resolve, { once: true });
      player.play();
      const timer = setInterval(() => {
        const sung = mic.read();
        const t = player.time - delay;
        const i = noteAt(song.notes, t);
        if (i >= 0) {
          total++;
          if (sung != null && Math.abs(foldOctave(sung, song.notes[i].midi) - song.notes[i].midi) <= 1) heard++;
        }
        if (player.time > song.duration + 0.2) { clearInterval(timer); resolve(undefined); }
      }, 16);
    });
    return total ? heard / total : 0;
  } finally {
    player.destroy();
    mic.stop();
  }
}

/**
 * The grown-ups' sound check for this device. Must start from a tap (call unlockAudio first).
 * 1. Beeps through the speaker, recorded by the mic: the real speaker-to-mic delay.
 * 2. The guide melody at each level with nobody singing: does the mic pick it up (free points)?
 * @param {{ headphones: boolean, gate?: number, onStep?: (text: string) => void }} opts
 * @returns {Promise<SoundCheck & { inputLatency: number }>}
 */
export async function soundCheck({ headphones, gate = DEFAULT_GATE, onStep = () => {} }) {
  const ctx = audioContext();
  if (ctx.state !== 'running') await ctx.resume();
  onStep('Playing test beeps…');
  // With echo cancellation the beeps may be removed before we hear them; then measure without it.
  let m = await measureDelay(ctx, !headphones);
  if (m.delay == null && !headphones) m = await measureDelay(ctx, false);
  const roundTripMs = m.delay == null ? null : Math.round(m.delay * 1000);
  /** @type {Record<string, number>} */ const leak = {};
  for (const [name, gain] of Object.entries(LEAK_LEVELS)) {
    onStep(`Playing the guide melody (${name})… stay quiet`);
    leak[name] = await measureLeak(ctx, { headphones, gate }, gain, m.delay ?? 0.15);
  }
  return { at: Date.now(), roundTripMs, leak, headphones, inputLatency: m.inputLatency };
}

/**
 * The extra timing offset that makes the app's own latency estimate match the measured delay.
 * @param {number} roundTripMs @param {number} inputLatency seconds
 */
export function offsetFromRoundTrip(roundTripMs, inputLatency) {
  const ctx = audioContext();
  const estimated = ((ctx.outputLatency || 0) + ctx.baseLatency + inputLatency) * 1000;
  return Math.round(Math.max(-300, Math.min(600, roundTripMs - estimated)) / 5) * 5;
}

/** Loudest guide level (index into the sing screen's levels: 0 loud, 1 soft, 2 off) that didn't leak. @param {SoundCheck | undefined} check */
export function safeGuideIndex(check) {
  if (!check) return 0;
  if ((check.leak.loud ?? 1) <= LEAK_LIMIT) return 0;
  if ((check.leak.soft ?? 1) <= LEAK_LIMIT) return 1;
  return 2;
}
