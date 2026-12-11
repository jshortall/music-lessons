import { Sequencer, WorkletSynthesizer } from 'spessasynth_lib';
import processorUrl from 'spessasynth_lib/dist/spessasynth_processor.min.js?url';
import { preloadSoundfont } from './soundfont.js';

/** @type {AudioContext | null} */
let sharedCtx = null;
/** One AudioContext for the whole app. Must first be called from a tap or click. */
export function audioContext() {
  sharedCtx ??= new AudioContext({ latencyHint: 'interactive' });
  return sharedCtx;
}

/** A short silent WAV, for unlocking playback on iPhones and iPads. */
function silentWavUrl() {
  const rate = 8000, n = 800, buf = new ArrayBuffer(44 + n), v = new DataView(buf);
  const str = (/** @type {number} */ o, /** @type {string} */ t) => { for (let i = 0; i < t.length; i++) v.setUint8(o + i, t.charCodeAt(i)); };
  str(0, 'RIFF'); v.setUint32(4, 36 + n, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true);
  str(36, 'data'); v.setUint32(40, n, true);
  for (let i = 0; i < n; i++) v.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

let unlocked = false;
/**
 * Call synchronously from the tap that starts a song, before anything is awaited.
 * Phones only allow sound that starts from a tap. On iPhones and iPads, Web Audio is also muted by
 * the ring/silent switch unless the page is in a "playback" or "play-and-record" audio session;
 * playing a media element (even silence) or setting navigator.audioSession gets it out of that.
 */
export function unlockAudio() {
  const ctx = audioContext();
  if (ctx.state !== 'running') void ctx.resume();
  const session = /** @type {{ audioSession?: { type: string } }} */ (/** @type {unknown} */ (navigator)).audioSession;
  if (session) { try { session.type = 'play-and-record'; } catch { /* older Safari */ } }
  if (unlocked) return;
  unlocked = true;
  const a = new Audio(silentWavUrl());
  a.setAttribute('playsinline', '');
  void a.play().catch(() => { unlocked = false; });
}

/** @type {Promise<{ synth: WorkletSynthesizer, seq: Sequencer }> | null} */
let synthPromise = null;
/** Opens an audio file and waits until it can play through. @param {string} url */
async function openAudio(url) {
  const audio = new Audio();
  audio.crossOrigin = 'anonymous';
  audio.preload = 'auto';
  audio.src = url;
  await new Promise((resolve, reject) => {
    audio.addEventListener('canplaythrough', resolve, { once: true });
    audio.addEventListener('error', () => reject(new Error("Couldn't load the song's audio file.")), { once: true });
    audio.load();
  });
  return audio;
}

/** The synth and its sequencer are created once and reused for every song. */
async function getSynth() {
  synthPromise ??= (async () => {
    const ctx = audioContext();
    await ctx.audioWorklet.addModule(processorUrl);
    const synth = new WorkletSynthesizer(ctx);
    await synth.soundBankManager.addSoundBank(await preloadSoundfont(), 'main');
    await synth.isReady;
    synth.connect(ctx.destination);
    const seq = new Sequencer(synth, { skipToFirstNoteOn: false });
    seq.loopCount = 0;
    return { synth, seq };
  })().catch((e) => { synthPromise = null; throw e; });
  return synthPromise;
}

/**
 * Plays a song's backing track: a MIDI file through the synth, or an MP3.
 * `time` is the playback position in seconds, the clock everything else follows.
 */
export class Player extends EventTarget {
  /** @type {Sequencer | null} */ seq = null;
  /** @type {HTMLAudioElement | null} */ audio = null;
  /** The singer on their own, for songs split into music + vocals: the guide control sets its volume. @type {HTMLAudioElement | null} */
  vocals = null;
  /** @type {GainNode | null} */ vocalsGain = null;
  /** Both files play through the AudioContext (needed to set the vocals' volume on iPhones). */
  throughContext = false;
  /** @type {ReturnType<typeof setInterval> | undefined} */ syncTimer;
  /** @type {WorkletSynthesizer | null} */ synth = null;
  /** @type {number | null} */ melodyChannel = null;
  ended = false;

  /**
   * @param {{ midi?: ArrayBuffer, audioUrl?: string, vocalsUrl?: string, melodyChannel?: number | null, guideVolume?: number, keyShift?: number, speed?: number }} src
   */
  async load({ midi, audioUrl, vocalsUrl, melodyChannel = null, guideVolume = 1, keyShift = 0, speed = 1 }) {
    this.speed = speed;
    const ctx = audioContext();
    if (ctx.state !== 'running') await ctx.resume();
    if (audioUrl) {
      const [audio, vocals] = await Promise.all([openAudio(audioUrl), vocalsUrl ? openAudio(vocalsUrl) : null]);
      audio.addEventListener('ended', () => this.finish());
      this.audio = audio;
      if (vocals) {
        this.vocals = vocals;
        this.throughContext = true;
        ctx.createMediaElementSource(audio).connect(ctx.destination);
        this.vocalsGain = ctx.createGain();
        ctx.createMediaElementSource(vocals).connect(this.vocalsGain).connect(ctx.destination);
        this.setGuideVolume(guideVolume);
      }
      this.setSpeed(speed);
      return;
    }
    if (!midi) throw new Error('Nothing to play');
    const { synth, seq } = await getSynth();
    this.synth = synth;
    seq.pause();
    const ready = new Promise((resolve) => seq.eventHandler.addEvent('songChange', 'player-load', resolve));
    seq.eventHandler.addEvent('songEnded', 'player-end', () => this.finish());
    seq.loadNewSongList([{ binary: midi }]);
    await ready;
    seq.pause();
    seq.currentTime = 0;
    this.seq = seq;
    this.melodyChannel = melodyChannel;
    this.setGuideVolume(guideVolume);
    this.setKeyShift(keyShift);
    this.setSpeed(speed);
  }

  /** Moves a MIDI backing track up or down by semitones, live (drums stay put). MP3s can't be shifted. @param {number} semitones */
  setKeyShift(semitones) {
    this.synth?.setSystemParameter('keyShift', semitones);
  }

  /** Volume of the melody line in a MIDI backing track (0 = backing only). @param {number} v */
  setGuideVolume(v) {
    if (this.vocalsGain) this.vocalsGain.gain.value = v;
    if (this.synth && this.melodyChannel != null) {
      this.synth.midiChannels[this.melodyChannel]?.setSystemParameter('gain', v);
    }
  }

  /** Song speed (1 = normal). Audio files keep their pitch; the synth just plays the notes slower or faster. @param {number} rate */
  setSpeed(rate) {
    this.speed = rate;
    for (const el of [this.audio, this.vocals]) if (el) { el.preservesPitch = true; el.playbackRate = rate; }
    if (this.seq) this.seq.playbackRate = rate;
  }

  /** @type {number} */ speed = 1;

  play() {
    this.ended = false;
    if (this.audio) {
      if (this.vocals) {
        this.vocals.currentTime = this.audio.currentTime;
        void this.vocals.play();
        // Two media elements drift apart slowly; nudge the vocals back when they do.
        clearInterval(this.syncTimer);
        this.syncTimer = setInterval(() => {
          const a = this.audio, v = this.vocals;
          if (a && v && !a.paused && Math.abs(v.currentTime - a.currentTime) > 0.05) v.currentTime = a.currentTime;
        }, 500);
      }
      void this.audio.play();
    }
    else this.seq?.play();
  }

  pause() {
    this.audio?.pause();
    this.vocals?.pause();
    clearInterval(this.syncTimer);
    this.seq?.pause();
    this.synth?.stopAll(true);
  }

  /** Jumps to a time in the song (seconds), playing or paused. @param {number} t */
  seek(t) {
    const to = Math.max(0, t);
    if (this.audio) {
      this.audio.currentTime = to;
      if (this.vocals) this.vocals.currentTime = to;
    } else if (this.seq) {
      this.synth?.stopAll(true);
      this.seq.currentTime = to;
    }
  }

  get paused() {
    return this.audio ? this.audio.paused : this.seq ? this.seq.paused : true;
  }

  /** Playback position in seconds. */
  get time() {
    if (this.audio) return this.audio.currentTime;
    return this.seq ? this.seq.currentHighResolutionTime : 0;
  }

  /** Seconds between the clock and the sound coming out of the speakers. */
  get outputLatency() {
    const ctx = audioContext();
    // An <audio> element's clock is already close to what's heard; the synth adds the AudioContext's delay.
    return this.audio && !this.throughContext ? 0.03 : (ctx.outputLatency || 0) + ctx.baseLatency;
  }

  finish() {
    if (this.ended) return;
    this.ended = true;
    this.dispatchEvent(new Event('ended'));
  }

  destroy() {
    this.pause();
    for (const el of [this.audio, this.vocals]) if (el) { el.removeAttribute('src'); el.load(); }
    this.audio = null;
    this.vocals = null;
    this.vocalsGain?.disconnect();
    this.vocalsGain = null;
    if (this.seq) {
      this.seq.eventHandler.removeEvent('songEnded', 'player-end');
      this.seq.eventHandler.removeEvent('songChange', 'player-load');
      this.seq.playbackRate = 1;
    }
    this.setGuideVolume(1);
    this.setKeyShift(0);
    this.seq = null;
  }
}
