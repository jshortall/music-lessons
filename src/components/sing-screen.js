import { LitElement, css, html, nothing } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { store } from '../store';
import { shared } from '../styles';
import { routeTo, go } from '../router';
import { Player, audioContext, unlockAudio } from '../instruments/singing/player.js';
import { Microphone, DEFAULT_GATE, FRAME } from '../instruments/singing/pitch.js';
import { Scorer, LEVELS, starsFor, lineRating, effortOf, unscored } from '../instruments/singing/scoring.js';
import { safeGuideIndex } from '../instruments/singing/calibrate.js';
import { deviceSettings, updateDeviceSettings } from '../device.js';
import { Lane } from '../instruments/singing/lane.js';
import { songToMidi } from '../instruments/singing/to-midi.js';
import { personalize, songLines, noteName, shiftLabel, pitchLabel } from '../instruments/singing/song-model.js';

/** @typedef {import('../types').Kid} Kid */
/** @typedef {import('../types').Song} Song */
/** @typedef {import('../instruments/singing/lane').TrailPoint} TrailPoint */
/** @typedef {'ready' | 'check' | 'loading' | 'singing' | 'paused' | 'done' | 'error'} Phase */
/** @typedef {{ step: 'quiet' | 'sing' | 'done' | 'none', level: number, note: string, progress: number, hint: string }} MicCheck */

/** Song speeds the 🐢/🐇 buttons step through. */
const SPEEDS = [0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25];

/** Notes at least this long (s) get the "hold it steady" meter. */
const HOLD_SECONDS = 1.5;

/** Lowest and highest key shift, in semitones. */
const SHIFT_MIN = -24, SHIFT_MAX = 12;

const GUIDE_LEVELS = [
  { label: 'Guide: loud', gain: 1 },
  { label: 'Guide: soft', gain: 0.35 },
  { label: 'Guide: off', gain: 0 },
];

/** Sing a song: scrolling notes, the kid's pitch line, lyrics, then a score. */
export class SingScreen extends LitElement {
  static properties = {
    kid: { attribute: false },
    song: { attribute: false },
    phase: { state: true },
    error: { state: true },
    lineIndex: { state: true },
    noteIndex: { state: true },
    toast: { state: true },
    guide: { state: true },
    progress: { state: true },
    shift: { state: true },
    check: { state: true },
    speed: { state: true },
  };

  static styles = [shared, css`
    :host {
      flex: 1; display: flex; flex-direction: column; min-height: 100vh; min-height: 100dvh;
      background: radial-gradient(120% 90% at 50% 0%, #2B2160 0%, var(--bg-deep) 70%); color: #fff;
    }
    .topbar { color: #fff; }
    .topbar button { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.15); color: #fff; }
    .topbar button:hover { background: rgba(255,255,255,0.2); }
    @media (max-width: 700px) {
      .topbar { gap: 6px; flex-wrap: wrap; padding-top: 8px; padding-bottom: 8px; }
      .topbar .title { flex-basis: calc(100% - 64px); text-align: left; }
      .topbar button { padding: 6px 10px; min-height: 40px; font-size: 0.9rem; }
    }
    .title { flex: 1; text-align: center; font-weight: 800; font-size: 1.15rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .progress { height: 5px; background: rgba(255,255,255,0.1); }
    .progress div { height: 100%; background: var(--primary); width: 0; }
    .stage { flex: 1; position: relative; min-height: 220px; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
    .toast {
      position: absolute; top: 14px; left: 50%; transform: translateX(-50%);
      font-size: 1.6rem; font-weight: 900; color: var(--gold); text-shadow: 0 2px 10px rgba(0,0,0,0.4);
      animation: pop 0.9s ease both; pointer-events: none;
    }
    @keyframes pop { 0% { opacity: 0; transform: translate(-50%, 10px) scale(0.8); } 20% { opacity: 1; transform: translate(-50%, 0) scale(1.1); } 80% { opacity: 1; } 100% { opacity: 0; } }
    .lyrics { padding: 14px 16px calc(18px + env(safe-area-inset-bottom)); text-align: center; min-height: 120px; }
    .line { font-size: clamp(1.5rem, 4.2vw, 2.6rem); font-weight: 800; line-height: 1.3; }
    .line .sung { color: var(--gold); }
    .line .now { color: #fff; text-decoration: underline; text-decoration-color: var(--gold); text-decoration-thickness: 4px; text-underline-offset: 6px; }
    .line .todo { color: rgba(255,255,255,0.85); }
    .next { font-size: clamp(1rem, 2.6vw, 1.5rem); color: rgba(255,255,255,0.45); margin-top: 6px; font-weight: 700; }
    :host([tv]) .line { font-size: clamp(2.2rem, 5.5vw, 4.5rem); }
    :host([tv]) .next { font-size: clamp(1.4rem, 3vw, 2.4rem); }
    :host([little]) .line { font-size: clamp(1.8rem, 5vw, 3rem); }
    .overlay {
      position: absolute; inset: 0; display: grid; place-items: center; padding: 20px;
      background: rgba(20, 14, 50, 0.6); backdrop-filter: blur(4px);
    }
    .panel { background: #fff; color: var(--text); border-radius: 28px; padding: 32px 28px; max-width: 460px; width: 100%; text-align: center; display: grid; gap: 16px; justify-items: center; box-shadow: var(--shadow); }
    .panel h2 { font-size: 1.7rem; }
    .big-emoji { font-size: 4rem; line-height: 1; }
    .stars { font-size: 2.6rem; letter-spacing: 4px; }
    .stars span { display: inline-block; animation: star 0.4s ease both; }
    .stars .dim { opacity: 0.2; filter: grayscale(1); }
    @keyframes star { from { transform: scale(0) rotate(-40deg); } to { transform: scale(1); } }
    .score { font-size: 1.2rem; font-weight: 800; color: var(--text-light); }
    .tip { font-size: 0.95rem; }
    .meter { width: 100%; height: 10px; border-radius: 6px; background: var(--primary-soft); overflow: hidden; }
    .meter div { height: 100%; background: var(--on); transition: width 0.1s; }
    .key {
      position: absolute; left: 8px; top: 50%; transform: translateY(-50%);
      display: flex; flex-direction: column; align-items: center; gap: 6px; z-index: 1;
    }
    .key button {
      min-width: 44px; min-height: 40px; padding: 4px 8px; border-radius: 12px; font-weight: 900;
      background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.2); color: #fff;
    }
    .key button.fine { min-height: 32px; font-size: 0.95rem; opacity: 0.85; }
    .key .label { font-size: 0.75rem; font-weight: 800; color: rgba(255,255,255,0.75); text-align: center; max-width: 64px; }
    .mic { position: absolute; right: 12px; top: 10px; display: flex; align-items: center; gap: 6px; font-size: 0.9rem; opacity: 0.8; pointer-events: none; }
    .mic .bar, .steady .bar, .check-meter { height: 8px; border-radius: 4px; background: rgba(255,255,255,0.15); overflow: hidden; }
    .mic .bar { width: 60px; }
    .mic .bar div, .steady .bar div, .check-meter div { height: 100%; width: 0; background: var(--on, #4ADE80); border-radius: 4px; }
    .steady { position: absolute; left: 50%; bottom: 10px; transform: translateX(-50%); display: none; align-items: center; gap: 8px; font-weight: 800; color: rgba(255,255,255,0.85); pointer-events: none; }
    .steady .bar { width: 140px; height: 10px; }
    .steady .bar div { background: #38BDF8; }
    .check-meter { width: 100%; height: 18px; border-radius: 9px; background: var(--primary-soft); }
    .check-meter div { border-radius: 9px; transition: width 0.08s; }
    .check-note { font-size: 1.6rem; font-weight: 900; min-height: 2rem; }
    .effort { font-weight: 800; color: var(--primary); }
    .line.listen { color: rgba(255,255,255,0.6); font-style: italic; }
    .speed { display: inline-flex; align-items: center; gap: 2px; }
    .speed span { min-width: 3.2em; text-align: center; font-weight: 800; font-variant-numeric: tabular-nums; }
    .note-name { position: absolute; right: 14px; bottom: 10px; font-weight: 800; color: rgba(255,255,255,0.6); font-size: 1.1rem; }
  `];

  constructor() {
    super();
    /** @type {Kid} */ this.kid = /** @type {any} */ (null);
    /** @type {Song} */ this.song = /** @type {any} */ (null);
    /** @type {Phase} */ this.phase = 'ready';
    this.error = '';
    this.lineIndex = 0;
    this.noteIndex = -1;
    /** @type {{ text: string, key: number } | null} */ this.toast = null;
    this.guide = 0;
    this.progress = 0;
    /** Semitones the kid has moved the song for their voice (saved on their profile). */
    this.shift = 0;
    this.speed = 1;
    /** @type {MicCheck | null} */ this.check = null;
    /** Run the mic check even if this device already passed it (the "Mic check" button). */
    this.forceCheck = false;
    /** @type {((ok: boolean) => void) | null} */ this.checkDone = null;
    /** Extra timing offset for this device, read when a song starts. */
    this.deviceOffsetMs = 0;
    /** Steadiness of the note being held (sum and count of samples), for the hold meter and praise. */
    this.steady = { index: -1, sum: 0, n: 0 };
    /** @type {ReturnType<typeof setTimeout> | undefined} */ this.saveTimer = undefined;
    /** @type {number[]} */ this._baseMidi = [];
    this._shiftFor = '';
    /** @type {string | undefined} */ this._nameFor = undefined;
    /** @type {Player | null} */ this.player = null;
    /** @type {Microphone | null} */ this.mic = null;
    /** @type {Scorer | null} */ this.scorer = null;
    /** @type {Lane | null} */ this.lane = null;
    /** @type {TrailPoint[]} */ this.trail = [];
    /** @type {TrailPoint | null} */ this.current = null;
    this.raf = 0;
    this.scoredLines = 0;
    /** @type {{ score: number, stars: number, effort: number } | null} */ this.result = null;
    /** @type {WakeLockSentinel | null} */ this.wakeLock = null;
    this.micLevel = 0;
    /** @type {Song | undefined} */ this._playSong = undefined;
    /** @type {import('../instruments/singing/song-model').Line[] | undefined} */ this._lines = undefined;
    this.onResize = () => { this.lane?.resize(); this.lane?.draw(this.songTime(), this.trail, this.current, this.noteIndex); };
  }

  /** @type {Song} The song with the kid's name filled in and moved to their key (its own copy of the notes). */
  get playSong() {
    if (!this._playSong) {
      const song = personalize(this.song, this.kid.name);
      this._baseMidi = song.notes.map((n) => n.midi);
      const s = this.effectiveShift(song);
      this._playSong = { ...song, notes: song.notes.map((n) => ({ ...n, midi: n.midi + s })) };
    }
    return this._playSong;
  }

  /** An MP3 can't change key, so its notes only move by whole octaves. @param {Song} [song] */
  effectiveShift(song = this.song) {
    return song.audioPath ? 12 * Math.round(this.shift / 12) : this.shift;
  }

  /** Moves the song up or down and saves it on the kid's profile. @param {number} value */
  setShift(value) {
    const v = Math.max(SHIFT_MIN, Math.min(SHIFT_MAX, value));
    if (v === this.shift) return;
    this.shift = v;
    const s = this.effectiveShift();
    this.playSong.notes.forEach((n, i) => { n.midi = this._baseMidi[i] + s; });
    this.player?.setKeyShift(s);
    this.lane?.updateRange();
    this.lane?.draw(this.songTime(), this.trail, this.current, this.noteIndex);
    clearTimeout(this.saveTimer);
    const kidId = this.kid.id;
    this.saveTimer = setTimeout(() => {
      store.updateKid(kidId, { transpose: v }).catch((e) => console.warn('Could not save the key', e));
    }, 700);
  }

  /** Steps the song speed (−1 slower, +1 faster); remembered for this kid and song. @param {number} dir */
  stepSpeed(dir) {
    const i = SPEEDS.indexOf(this.speed);
    const v = SPEEDS[Math.max(0, Math.min(SPEEDS.length - 1, (i < 0 ? SPEEDS.indexOf(1) : i) + dir))];
    if (v === this.speed) return;
    this.speed = v;
    this.player?.setSpeed(v);
    clearTimeout(this.speedTimer);
    const kidId = this.kid.id, songId = this.song.id;
    const speeds = { ...(this.kid.speeds ?? {}) };
    if (v === 1) delete speeds[songId]; else speeds[songId] = v;
    this.speedTimer = setTimeout(() => {
      store.updateKid(kidId, { speeds }).catch((e) => console.warn('Could not save the speed', e));
    }, 700);
  }

  /** @type {ReturnType<typeof setTimeout> | undefined} */ speedTimer;

  /** @returns {import('../instruments/singing/song-model.js').NoteNames} */
  get noteNames() { return this.kid?.noteNames ?? 'letters'; }

  /** ABC → Do Re Mi → off, saved on the kid's profile. */
  cycleNoteNames() {
    const order = /** @type {const} */ (['letters', 'solfege', 'off']);
    const next = order[(order.indexOf(this.noteNames) + 1) % order.length];
    this.kid = { ...this.kid, noteNames: next };
    if (this.lane) { this.lane.opts.names = next; this.lane.draw(this.songTime(), this.trail, this.current, this.noteIndex); }
    store.updateKid(this.kid.id, { noteNames: next }).catch((e) => console.warn('Could not save note names', e));
  }

  onKey = (/** @type {KeyboardEvent} */ e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (this.phase === 'done' || this.phase === 'error') return;
    if (e.key === '[' || e.key === ']') { e.preventDefault(); this.stepSpeed(e.key === ']' ? 1 : -1); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? 1 : -1;
    // Arrows move an octave; with Shift, a half step (not for MP3s, which can only move by octaves).
    this.setShift(this.shift + dir * (e.shiftKey && !this.song.audioPath ? 1 : 12));
  };

  connectedCallback() {
    super.connectedCallback();
    window.addEventListener('keydown', this.onKey);
  }

  get lines() {
    this._lines ??= songLines(this.playSong);
    return this._lines;
  }

  willUpdate(/** @type {Map<string, unknown>} */ changed) {
    // The kid object is replaced on every profile save (the key is saved while singing),
    // so only start over when the song, the kid or their name actually changes.
    const who = `${this.song?.id}|${this.kid?.id}`;
    if (who !== this._shiftFor) {
      this._shiftFor = who;
      this.shift = Math.max(SHIFT_MIN, Math.min(SHIFT_MAX, this.kid?.transpose ?? 0));
      this.speed = SPEEDS.includes(this.kid?.speeds?.[this.song?.id] ?? 1) ? (this.kid?.speeds?.[this.song.id] ?? 1) : 1;
      // Guide: off for echo exercises; otherwise this device's last choice (soft at first),
      // but never louder than the sound check found safe (the mic would score the speaker).
      const dev = deviceSettings();
      this.guide = this.song?.guide === 'off' ? 2 : Math.max(dev.guide ?? 1, safeGuideIndex(dev.soundCheck));
      this._playSong = undefined;
      this._lines = undefined;
    }
    if (this.kid?.name !== this._nameFor) {
      this._nameFor = this.kid?.name;
      this._playSong = undefined;
      this._lines = undefined;
    }
    this.toggleAttribute('little', this.kid?.ageBand === 'little');
  }

  firstUpdated() {
    const canvas = /** @type {HTMLCanvasElement} */ (this.renderRoot.querySelector('canvas'));
    this.lane = new Lane(canvas, this.playSong.notes, {
      little: this.kid.ageBand === 'little',
      showNames: this.kid.ageBand === 'older',
      character: this.kid.avatar,
      names: this.noteNames,
    });
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(canvas);
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    window.removeEventListener('keydown', this.onKey);
    this.ro?.disconnect();
    this.teardown();
  }

  teardown() {
    cancelAnimationFrame(this.raf);
    this.player?.destroy();
    this.player = null;
    this.mic?.stop();
    this.mic = null;
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  /** Time in the song that the kid's voice right now belongs to (corrected for audio delays). */
  songTime() {
    if (!this.player) return 0;
    // Speaker delay + mic delay + half the analysis window (the pitch belongs to the middle of the frame) + this device's adjustment.
    const half = this.mic?.sampleRate ? FRAME / 2 / this.mic.sampleRate : 0;
    const offset = this.player.outputLatency + (this.mic?.inputLatency ?? 0) + half + this.deviceOffsetMs / 1000;
    // The delays are real seconds; the player's clock is in song seconds, which pass slower when slowed down.
    return this.player.time - offset * this.player.speed;
  }

  async start() {
    this.phase = 'loading';
    this.error = '';
    try {
      unlockAudio(); // inside the tap, before any await: phones only allow sound that starts from a tap
      const ctx = audioContext();
      const song = this.playSong;
      const player = new Player();
      player.addEventListener('ended', () => this.finish());
      const dev = deviceSettings();
      this.deviceOffsetMs = dev.syncOffsetMs ?? store.family.syncOffsetMs ?? 0;
      const mic = new Microphone();
      await mic.start(ctx, { headphones: !!store.family.headphones, gate: dev.gate ?? DEFAULT_GATE });
      this.mic = mic;
      if (this.forceCheck || !dev.micCheckedAt) {
        this.forceCheck = false;
        const ok = await this.runMicCheck(mic);
        if (!ok) { this.teardown(); this.phase = 'ready'; return; }
        this.phase = 'loading';
      }
      if (song.audioPath) {
        const [audioUrl, vocalsUrl] = await Promise.all([store.fileUrl(song.audioPath), song.vocalsPath ? store.fileUrl(song.vocalsPath) : undefined]);
        await player.load({ audioUrl, vocalsUrl, guideVolume: GUIDE_LEVELS[this.guide].gain, speed: this.speed });
      } else if (song.midiPath) {
        const bytes = await store.fileBytes(song.midiPath);
        await player.load({ midi: bytes, melodyChannel: song.melodyChannel ?? null, guideVolume: GUIDE_LEVELS[this.guide].gain, keyShift: this.effectiveShift(), speed: this.speed });
      } else {
        // Built from the unshifted notes: the synth moves it to the kid's key, so it can change mid-song.
        await player.load({ midi: songToMidi(this.song), melodyChannel: 0, guideVolume: GUIDE_LEVELS[this.guide].gain, keyShift: this.effectiveShift(), speed: this.speed });
      }
      this.player = player;
      this.scorer = new Scorer(song.notes, this.kid.ageBand);
      this.steady = { index: -1, sum: 0, n: 0 };
      this.trail = [];
      this.scoredLines = 0;
      this.lineIndex = 0;
      this.result = null;
      this.wakeLock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
      player.play();
      this.phase = 'singing';
      this.loop();
    } catch (e) {
      this.teardown();
      const err = /** @type {Error} */ (e);
      this.error = err.name === 'NotAllowedError'
        ? 'The microphone is blocked. Allow microphone access for this site in the browser settings, then try again.'
        : err.name === 'NotFoundError' ? 'No microphone found.' : err.message;
      this.phase = 'error';
    }
  }

  loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const player = this.player, mic = this.mic, scorer = this.scorer, lane = this.lane;
    if (!player || !mic || !scorer || !lane) return;
    const t = this.songTime();
    const sung = mic.read();
    this.micLevel = mic.level;
    if (this.phase !== 'singing') return;

    const j = scorer.add(t, sung);
    if (sung == null) this.current = null;
    else this.current = j ? { t, midi: j.folded, verdict: j.verdict, diff: j.diff } : { t, midi: lane.foldIntoView(sung), verdict: 'none' };
    this.updateMeters(t);
    if (this.current) this.trail.push(this.current);
    while (this.trail.length && this.trail[0].t < t - 2) this.trail.shift();
    const idx = scorer.indexAt(t);
    if (idx >= 0) lane.credit[idx] = scorer.noteCredit(idx);
    lane.draw(t, this.trail, this.current, idx);

    // Update the lyrics only when something changes.
    if (idx !== this.noteIndex && idx >= 0) this.noteIndex = idx;
    const lines = this.lines;
    let li = this.lineIndex;
    while (li < lines.length - 1 && t >= lines[li].end + 0.15 && t >= lines[li + 1].start - 2.5) li++;
    if (li !== this.lineIndex) this.lineIndex = li;
    // Praise each line once it's over.
    while (this.scoredLines < lines.length && t > lines[this.scoredLines].end + 0.2) {
      const l = lines[this.scoredLines++];
      const held = this.steady.index >= l.from && this.steady.index < l.to && this.steady.n > 20 ? this.steady.sum / this.steady.n : 0;
      const text = held > 0.7 ? 'So steady! 🌊' : lineRating(scorer.score(l.from, l.to));
      if (text) this.toast = { text, key: Math.random() };
    }
    const dur = player.audio?.duration || this.playSong.duration;
    const p = Math.min(1, Math.max(0, t / dur));
    if (Math.abs(p - this.progress) > 0.004) this.progress = p;
    if (!player.audio && t > this.playSong.duration + 0.5) this.finish();
  };

  /** Mic level, and the steadiness meter while holding a long note. Updated directly (every frame), not through Lit. @param {number} t */
  updateMeters(t) {
    const root = this.renderRoot;
    const micBar = /** @type {HTMLElement | null} */ (root.querySelector('.mic .bar div'));
    if (micBar) micBar.style.width = `${Math.round(this.micLevel * 100)}%`;
    const box = /** @type {HTMLElement | null} */ (root.querySelector('.steady'));
    if (!box) return;
    const notes = this.playSong.notes;
    const i = this.scorer?.indexAt(t) ?? -1;
    const n = notes[i];
    if (!n || unscored(n) || n.dur < HOLD_SECONDS || t < n.t + 0.4) { box.style.display = 'none'; return; }
    // Spread of the voice over the last second, in cents: under ~10 cents is very steady, over ~50 is wobbly.
    const pts = this.trail.filter((p) => p.t >= Math.max(n.t + 0.3, t - 1) && p.verdict !== 'none');
    if (pts.length < 10) { box.style.display = 'none'; return; }
    const mean = pts.reduce((a, p) => a + p.midi, 0) / pts.length;
    const sd = Math.sqrt(pts.reduce((a, p) => a + (p.midi - mean) ** 2, 0) / pts.length) * 100;
    const value = Math.max(0, Math.min(1, 1 - (sd - 10) / 40));
    if (this.steady.index !== i) this.steady = { index: i, sum: 0, n: 0 };
    this.steady.sum += value; this.steady.n++;
    box.style.display = 'flex';
    const bar = /** @type {HTMLElement} */ (box.querySelector('.bar div'));
    bar.style.width = `${Math.round(value * 100)}%`;
  }

  /**
   * The kids' mic check, the first time on a device (or from the Mic check button):
   * a moment of quiet to measure the room, then a long "laaa" to make sure the voice comes through.
   * Sets how loud counts as singing on this device. Resolves true to go on, false if cancelled.
   * @param {Microphone} mic
   * @returns {Promise<boolean>}
   */
  runMicCheck(mic) {
    this.phase = 'check';
    return new Promise((resolve) => {
      this.checkDone = (ok) => { this.checkDone = null; cancelAnimationFrame(this.raf); resolve(ok); };
      /** @type {number[]} */ let quiet = [];
      /** @type {number[]} */ let voice = [];
      let stepStart = performance.now(), last = stepStart, voiced = 0;
      this.check = { step: 'quiet', level: 0, note: '', progress: 0, hint: '' };
      this.restartCheck = () => {
        quiet = []; voice = []; voiced = 0; stepStart = last = performance.now();
        mic.gate = DEFAULT_GATE;
        this.check = { step: 'quiet', level: 0, note: '', progress: 0, hint: '' };
        cancelAnimationFrame(this.raf);
        this.raf = requestAnimationFrame(tick);
      };
      const tick = () => {
        this.raf = requestAnimationFrame(tick);
        const now = performance.now(), dt = (now - last) / 1000;
        last = now;
        const check = /** @type {MicCheck} */ (this.check);
        const sung = mic.read();
        const level = Math.min(1, mic.rms / Math.max(0.02, mic.gate * 6));
        if (check.step === 'quiet') {
          quiet.push(mic.rms);
          if (now - stepStart > 1500) {
            const sorted = [...quiet].sort((a, b) => a - b);
            const noise = sorted[Math.floor(sorted.length * 0.8)] ?? 0;
            mic.gate = Math.max(0.003, Math.min(0.02, noise * 3));
            stepStart = now;
            this.check = { ...check, step: 'sing', level };
          } else this.check = { ...check, level };
        } else if (check.step === 'sing') {
          if (sung != null) { voiced += dt; voice.push(mic.rms); }
          const progress = Math.min(1, voiced / 0.8);
          if (progress >= 1) {
            const loud = [...voice].sort((a, b) => a - b)[voice.length >> 1] ?? 0;
            // Never require more than about a third of the kid's own singing level.
            mic.gate = Math.max(0.003, Math.min(mic.gate, loud * 0.35));
            updateDeviceSettings({ gate: mic.gate, micCheckedAt: Date.now() });
            const hint = loud < mic.gate * 4 ? 'Next time, sing a little louder or come closer.' : '';
            cancelAnimationFrame(this.raf);
            this.check = { step: 'done', level, note: check.note, progress: 1, hint };
            return;
          }
          if (now - stepStart > 12000) {
            cancelAnimationFrame(this.raf);
            this.check = { ...check, step: 'none', level: 0 };
            return;
          }
          this.check = { ...check, level, progress, note: sung != null ? noteName(Math.round(sung)) : check.note };
        }
      };
      this.raf = requestAnimationFrame(tick);
    });
  }

  /** @type {(() => void) | null} */ restartCheck = null;

  togglePause() {
    if (!this.player) return;
    if (this.phase === 'singing') { this.player.pause(); this.phase = 'paused'; }
    else if (this.phase === 'paused') { this.player.play(); this.phase = 'singing'; }
  }

  async finish() {
    if (this.phase === 'done' || !this.scorer) return;
    const score = this.scorer.score();
    const stars = starsFor(score);
    const effort = effortOf(this.scorer);
    this.result = { score, stars, effort };
    this.phase = 'done';
    this.teardown();
    try {
      await store.recordSession(this.kid.id, { songId: this.song.id, songTitle: this.song.title, score, stars, effort, speed: this.speed });
    } catch (e) { console.warn('Could not save the result', e); }
  }

  again() {
    this.teardown();
    this.lane?.credit.fill(0);
    this.trail = [];
    this.current = null;
    this.noteIndex = -1;
    this.progress = 0;
    void this.start();
  }

  cycleGuide() {
    this.guide = (this.guide + 1) % GUIDE_LEVELS.length;
    this.player?.setGuideVolume(GUIDE_LEVELS[this.guide].gain);
    if (this.song.guide !== 'off') updateDeviceSettings({ guide: this.guide });
  }

  toggleTv() {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void this.requestFullscreen?.().catch(() => {});
    this.toggleAttribute('tv', !document.fullscreenElement);
  }

  exit() {
    this.teardown();
    go(routeTo('kid', this.kid.id));
  }

  render() {
    const song = this.playSong;
    const hasGuide = !song.audioPath || !!song.vocalsPath;
    return html`
      <div class="topbar">
        <button @click=${this.exit} aria-label="Back">←</button>
        <div class="title">${song.emoji ?? '🎵'} ${song.title}</div>
        ${hasGuide ? html`<button @click=${this.cycleGuide}
          title=${this.guide < safeGuideIndex(deviceSettings().soundCheck) ? "The sound check found this device's mic hears the speaker at this level, so the guide can score points by itself." : ''}
          >${GUIDE_LEVELS[this.guide].label}${this.guide < safeGuideIndex(deviceSettings().soundCheck) ? ' ⚠' : ''}</button>` : nothing}
        <button @click=${this.cycleNoteNames} title="Note names on the bars and your voice">${{ letters: '🎵 ABC', solfege: '🎵 Do Re Mi', off: '🎵 Off' }[this.noteNames]}</button>
        <span class="speed" title="Song speed ([ and ] keys)">
          <button @click=${() => this.stepSpeed(-1)} ?disabled=${this.speed <= SPEEDS[0]} aria-label="Slower">🐢</button>
          <span>${Math.round(this.speed * 100)}%</span>
          <button @click=${() => this.stepSpeed(1)} ?disabled=${this.speed >= SPEEDS[SPEEDS.length - 1]} aria-label="Faster">🐇</button>
        </span>
        ${document.fullscreenEnabled ? html`<button @click=${this.toggleTv} title="Big screen">⛶</button>` : nothing}
        ${this.phase === 'singing' || this.phase === 'paused'
          ? html`<button @click=${this.togglePause}>${this.phase === 'paused' ? '▶' : '❚❚'}</button>` : nothing}
      </div>
      <div class="progress"><div style="width:${this.progress * 100}%"></div></div>
      <div class="stage">
        <canvas></canvas>
        ${this.renderKey()}
        ${this.phase === 'singing' || this.phase === 'paused' ? html`<div class="mic" aria-hidden="true">🎤<div class="bar"><div></div></div></div>` : nothing}
        <div class="steady" aria-hidden="true">🌊 Steady<div class="bar"><div></div></div></div>
        ${this.toast ? keyed(this.toast.key, html`<div class="toast">${this.toast.text}</div>`) : nothing}
        ${this.kid.ageBand === 'older' && this.current && this.phase === 'singing'
          ? html`<div class="note-name">${this.noteNames === 'off' ? noteName(Math.round(this.current.midi)) : `${pitchLabel(this.current.midi, this.noteNames)}${noteName(Math.round(this.current.midi)).replace(/^[^\d-]+/, '')}`}${this.centsLabel()}</div>` : nothing}
        ${this.renderOverlay()}
      </div>
      ${this.renderLyrics()}`;
  }

  /** For older kids: how far off the note they are, in cents (100 cents = a half step). */
  centsLabel() {
    const d = this.current?.diff;
    if (d == null || Math.abs(d) > 1.5) return '';
    const c = Math.round(d * 100);
    return Math.abs(c) <= 10 ? ' · spot on' : ` · ${c > 0 ? '+' : '−'}${Math.abs(c)}¢ ${c > 0 ? 'sharp' : 'flat'}`;
  }

  renderKey() {
    if (this.phase === 'done') return nothing;
    const fine = !this.song.audioPath;
    const label = shiftLabel(this.effectiveShift());
    return html`<div class="key">
      <button @click=${() => this.setShift(this.shift + 12)} title="Octave up (↑)" aria-label="Move the song up an octave">▲</button>
      ${fine ? html`<button class="fine" @click=${() => this.setShift(this.shift + 1)} title="Half step up (Shift+↑)" aria-label="Move the song up a half step">♯</button>` : nothing}
      <div class="label">${label}</div>
      ${fine ? html`<button class="fine" @click=${() => this.setShift(this.shift - 1)} title="Half step down (Shift+↓)" aria-label="Move the song down a half step">♭</button>` : nothing}
      <button @click=${() => this.setShift(this.shift - 12)} title="Octave down (↓)" aria-label="Move the song down an octave">▼</button>
    </div>`;
  }

  renderLyrics() {
    const lines = this.lines;
    const line = lines[this.lineIndex];
    if (!line) return html`<div class="lyrics"></div>`;
    const notes = this.playSong.notes;
    const t = this.player ? this.songTime() : -1;
    const parts = [];
    for (let i = line.from; i < line.to; i++) {
      const n = notes[i];
      const text = n.lyric.replace(/~/g, '');
      if (!text) continue;
      const cls = i === this.noteIndex && t < n.t + n.dur ? 'now' : n.t + n.dur <= t ? 'sung' : 'todo';
      parts.push(html`<span class=${cls}>${text}</span>`);
    }
    const next = lines[this.lineIndex + 1];
    const nextText = !next ? '' : next.listen ? '🎧 Listen…' : line.listen ? `🎤 Your turn: ${next.text}` : next.text;
    return html`
      <div class="lyrics">
        ${line.listen ? html`<div class="line listen">🎧 Listen… ${line.text}</div>` : html`<div class="line">${parts}</div>`}
        <div class="next">${nextText}</div>
      </div>`;
  }

  renderOverlay() {
    const little = this.kid.ageBand === 'little';
    switch (this.phase) {
      case 'ready':
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">${this.song.emoji ?? '🎤'}</div>
          <h2>${this.playSong.title}</h2>
          <p class="muted tip">${little
            ? 'Sing along! Make your friend fly onto the purple bars.'
            : 'Sing into the microphone. Your voice draws a line: green is on the note, light green is close, yellow means go higher ▲ or lower ▼. Listen for your starting note during the clicks.'}</p>
          ${little ? nothing : html`<p class="muted tip">Too high or too low? Move the song with ▲ ▼ (an octave) and ♯ ♭ (a little) on the left. It's remembered for you.</p>`}
          <p class="muted tip">Level: ${LEVELS[this.kid.ageBand].label}${store.family.headphones ? ' · headphones' : ''}</p>
          <button class="primary big" @click=${this.start}>🎤 Start singing</button>
          <button class="bare" @click=${() => { this.forceCheck = true; void this.start(); }}>Mic check</button>
        </div></div>`;
      case 'check': {
        const c = this.check ?? { step: 'quiet', level: 0, note: '', progress: 0, hint: '' };
        const meter = html`<div class="check-meter"><div style="width:${Math.round(c.level * 100)}%"></div></div>`;
        if (c.step === 'quiet') {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">🤫</div><h2>Shh… listening to the room</h2>
            <p class="muted tip">Stay quiet for a moment.</p>${meter}</div></div>`;
        }
        if (c.step === 'sing') {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">🎤</div><h2>Now sing a long “laaa”</h2>
            ${meter}
            <div class="check-note">${c.note}</div>
            <div class="meter"><div style="width:${Math.round(c.progress * 100)}%"></div></div>
            <button class="bare" @click=${() => this.checkDone?.(true)}>Skip</button>
          </div></div>`;
        }
        if (c.step === 'none') {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">🙉</div><h2>I can't hear you yet</h2>
            <p class="muted tip">Check the microphone isn't muted or blocked, then sing a bit louder or closer.</p>
            <button class="primary" @click=${() => this.restartCheck?.()}>Try again</button>
            <button class="bare" @click=${() => this.checkDone?.(true)}>Skip</button>
            <button class="bare" @click=${() => this.checkDone?.(false)}>Cancel</button>
          </div></div>`;
        }
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">🎉</div><h2>Great, I can hear you!</h2>
          ${c.hint ? html`<p class="muted tip">${c.hint}</p>` : nothing}
          <button class="primary big" @click=${() => this.checkDone?.(true)}>🎤 Let's sing!</button>
        </div></div>`;
      }
      case 'loading':
        return html`<div class="overlay"><div class="panel"><div class="big-emoji">🎶</div><h2>Getting ready…</h2>
          <p class="muted tip">If the browser asks, allow the microphone.</p></div></div>`;
      case 'paused':
        return html`<div class="overlay"><div class="panel">
          <h2>Paused</h2>
          <button class="primary big" @click=${this.togglePause}>▶ Keep going</button>
          <button @click=${this.again}>↺ Start over</button>
          <button class="bare" @click=${this.exit}>Pick another song</button>
        </div></div>`;
      case 'error':
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">🙉</div>
          <h2>Something went wrong</h2>
          <p class="error">${this.error}</p>
          <button class="primary" @click=${this.start}>Try again</button>
          <button class="bare" @click=${this.exit}>Back</button>
        </div></div>`;
      case 'done': {
        const r = this.result ?? { score: 0, stars: 1, effort: 0 };
        const cheers = ['Nice try!', 'Good singing!', 'Great job!', 'Wonderful!', 'Superstar!'];
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">${r.stars >= 4 ? '🏆' : r.stars >= 3 ? '🎉' : '👏'}</div>
          <h2>${cheers[r.stars - 1]}</h2>
          <div class="stars">${[1, 2, 3, 4, 5].map((i) => html`<span class=${i <= r.stars ? '' : 'dim'} style="animation-delay:${i * 0.15}s">⭐</span>`)}</div>
          <div class="effort">${r.effort >= 0.9 ? '🎤 You sang every line!' : r.effort >= 0.5 ? `🎤 You sang ${Math.round(r.effort * 100)}% of the notes` : '🎤 Try singing along with every line next time!'}</div>
          ${little ? nothing : html`<div class="score">${Math.round(r.score * 100)}% on pitch</div>`}
          <div class="row" style="justify-content:center">
            <button class="primary big" @click=${this.again}>↺ Sing again</button>
            <button class="big" @click=${this.exit}>More songs</button>
          </div>
        </div></div>`;
      }
      default:
        return nothing;
    }
  }
}
customElements.define('sing-screen', SingScreen);
