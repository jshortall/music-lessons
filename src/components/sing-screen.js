import { LitElement, css, html, nothing, svg } from 'lit';
import { keyed } from 'lit/directives/keyed.js';
import { store } from '../store';
import { shared } from '../styles';
import { routeTo, go } from '../router';
import { Player, audioContext, unlockAudio } from '../instruments/singing/player.js';
import { Microphone, DEFAULT_GATE, FRAME } from '../instruments/singing/pitch.js';
import { Scorer, LEVELS, starsFor, lineRating, effortOf, unscored, judge } from '../instruments/singing/scoring.js';
import { safeGuideIndex } from '../instruments/singing/calibrate.js';
import { deviceSettings, updateDeviceSettings, instrumentInputOptions } from '../device.js';
import { Lane } from '../instruments/singing/lane.js';
import { songToMidi } from '../instruments/singing/to-midi.js';
import { personalize, songLines, noteName, shiftLabel, pitchLabel, noteAt } from '../instruments/singing/song-model.js';
import { GUITARS, bestOctave, easiestShift, playableChords, prettyChord } from '../instruments/guitar/fretboard.js';
import { GUITAR_EAR, GUITAR_LEVELS, ChordScorer, judgeChord, OnsetDetector, StrumScorer } from '../instruments/guitar/scoring.js';
import { Waiter } from '../instruments/guitar/wait.js';
import { lessonsFor } from '../instruments/lessons.js';
import { ChordLane, beatTimes } from '../instruments/guitar/chord-lane.js';
import { stickerById } from '../stickers.js';
import { TabLane } from '../instruments/guitar/tab-lane.js';

import { bestKeyboardOctave, easiestChordShift, easiestMelodyShift, nameKeys, sameKeyName } from '../instruments/piano/keyboard.js';
import { MidiKeyboard } from '../instruments/piano/midi.js';
import { KeyScorer, judgeKeys } from '../instruments/piano/scoring.js';
import { PianoLane } from '../instruments/piano/piano-lane.js';
import { INSTRUMENTS, bestKey, playKey, playLabel } from '../instruments/play.js';
import './chord-diagram.js';
import './guitar-tuner.js';
import './guitar-help.js';
import './piano-chord.js';
import './piano-help.js';

/** @typedef {import('../types').Kid} Kid */
/** @typedef {import('../types').Song} Song */
/** @typedef {import('../instruments/singing/lane').TrailPoint} TrailPoint */
/** @typedef {import('../types').Chord} Chord */
/** @typedef {import('../instruments/play').Play} Play */
/** @typedef {'ready' | 'tune' | 'check' | 'keys' | 'practice' | 'loading' | 'singing' | 'paused' | 'done' | 'error'} Phase */
/** @typedef {{ names: string[], heard: string | null, other: string | null, done: string[] }} Practice */
/** @typedef {{ step: 'quiet' | 'sing' | 'done' | 'none', level: number, note: string, progress: number, hint: string, kind: 'voice' | 'instrument' }} MicCheck */
/**
 * @typedef {object} Result
 * @property {number} score
 * @property {number} stars
 * @property {number} effort
 * @property {number} [instScore] Guitar part, when singing too.
 * @property {number} [singScore]
 * @property {Array<{ index: number, text: string }>} [tricky] Lines that went worst, to practise.
 * @property {string[]} [stickers] New stickers.
 * @property {number} [streak] Days in a row.
 * @property {boolean} [practiceOnly] Every line was looped: nothing to score.
 */
/** Connecting the piano: plug it in, then (once per device) find the leftmost key. @typedef {{ step: 'plug' | 'low' | 'done', hint: string }} KeysCheck */
/** @typedef {{ index: number, clean: number, passes: number, target: number }} Loop */

/** @type {import('../instruments/guitar/scoring').ChordEar<Set<number>>} */
const PIANO_EAR = { judge: judgeKeys, name: nameKeys };

/** A USB-C plug on its cable (there's no emoji for one). */
const USB_C = html`<svg width="150" height="76" viewBox="0 0 150 76" role="img" aria-label="USB-C plug">${svg`
  <path d="M0 38 H46" stroke="#4B4470" stroke-width="9" />
  <rect x="34" y="31" width="18" height="14" rx="3" fill="#37305A" />
  <rect x="48" y="18" width="52" height="40" rx="10" fill="#4B4470" />
  <rect x="100" y="25" width="36" height="26" rx="8" fill="#C9CDD8" stroke="#8A90A3" stroke-width="2" />
  <rect x="129" y="31" width="5" height="14" rx="2.5" fill="#37305A" />
  <path d="M104 31 H124" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity="0.8" />`}</svg>`;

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
    keysCheck: { state: true },
    speed: { state: true },
    play: { attribute: false },
    chordIndex: { state: true },
    help: { state: true },
    practice: { state: true },
    waitOn: { state: true },
    result: { state: true },
    waitPrompt: { state: true },
    loopLine: { state: true },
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
    .strip { position: relative; height: 96px; border-bottom: 1px solid rgba(255,255,255,0.12); }
    .strip canvas { position: absolute; inset: 0; }
    .diagrams { position: absolute; right: 16px; bottom: 12px; display: flex; align-items: flex-end; gap: 18px; pointer-events: none; color: #fff; }
    .diagrams .next { opacity: 0.55; }
    .diagrams .label { font-size: 0.75rem; font-weight: 800; opacity: 0.7; text-align: center; }
    :host([strip]) .diagrams { top: 56px; bottom: auto; right: 12px; }
    :host([piano]) .help-btn { bottom: auto; top: 12px; }
    .mic + .mic { top: 30px; }
    .panel guitar-tuner { --primary: #7C5CF0; }
    .help-btn {
      position: absolute; left: 12px; bottom: 12px; z-index: 1; width: 44px; height: 44px; min-height: 0; padding: 0; border-radius: 50%;
      font-size: 1.3rem; font-weight: 900; background: rgba(255,255,255,0.12); border: 1px solid rgba(255,255,255,0.25); color: #fff;
    }
    .overlay.top { z-index: 5; }
    .panel.wide { max-width: 760px; }
    .chord-grid { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }
    .chord-card { position: relative; padding: 10px 12px 6px; border-radius: 18px; border: 3px solid var(--card-border, #E4DEFF); transition: transform 0.1s, background 0.1s; }
    .chord-card.on { border-color: #16A34A; background: #DCFCE7; transform: scale(1.06); }
    .chord-card .tick { position: absolute; top: 4px; right: 8px; color: #16A34A; font-weight: 900; font-size: 1.2rem; }
    .heard { font-weight: 800; min-height: 1.5em; }
    .topbar button.on { background: rgba(74,222,128,0.25); border-color: #4ADE80; }
    .wait-prompt {
      position: absolute; top: 48%; left: 50%; transform: translate(-50%, -50%); z-index: 2; pointer-events: none;
      background: rgba(20,14,50,0.85); border: 2px solid #FBBF24; border-radius: 18px; padding: 10px 22px;
      font-size: clamp(1.3rem, 3vw, 2rem); font-weight: 900; color: #fff; animation: breathe 1.6s ease-in-out infinite;
    }
    .wait-prompt.high { top: 20%; } /* piano notes: clear of the bars about to land */
    @keyframes breathe { 50% { transform: translate(-50%, -50%) scale(1.05); } }
    .loop-bar {
      position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 2; display: flex; align-items: center; gap: 10px;
      background: rgba(56,189,248,0.2); border: 1px solid #38BDF8; border-radius: 14px; padding: 6px 8px 6px 14px; font-weight: 800; white-space: nowrap; max-width: 92%;
    }
    .loop-bar span { overflow: hidden; text-overflow: ellipsis; }
    .loop-bar button { min-height: 34px; padding: 4px 12px; font-size: 0.9rem; background: rgba(255,255,255,0.15); color: #fff; border-color: rgba(255,255,255,0.3); }
    .lyrics .line.tappable { cursor: pointer; }
    .lyrics .loop-hint { font-size: 0.85rem; color: rgba(255,255,255,0.4); margin-top: 4px; }
    .tricky { display: grid; gap: 6px; width: 100%; text-align: left; }
    .tricky .row { justify-content: space-between; flex-wrap: nowrap; gap: 8px; }
    .tricky .row span { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .sticker-new { display: flex; align-items: center; gap: 10px; font-weight: 800; background: #FEF3C7; border-radius: 14px; padding: 8px 14px; }
    .sticker-new .big { font-size: 2rem; animation: star 0.5s ease both 0.6s; }
    .streak { font-weight: 800; color: #EA580C; }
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
    /** @type {Result | null} */ this.result = null;
    /** @type {WakeLockSentinel | null} */ this.wakeLock = null;
    this.micLevel = 0;
    /** @type {Play} */ this.play = { instrument: 'voice', chords: false, sing: false };
    /** Guitar input (the voice uses `mic`). @type {Microphone | null} */ this.instMic = null;
    /** The piano keyboard, while a piano song is open. @type {MidiKeyboard | null} */ this.keys = null;
    /** @type {KeysCheck | null} */ this.keysCheck = null;
    /** @type {((ok: boolean) => void) | null} */ this.keysDone = null;
    /** When the last chord was played with "wait for me" (ms): the next one needs its keys pressed again. */
    this.chordHitAt = 0;
    /** Melody on a guitar or the piano. @type {Scorer | KeyScorer | null} */ this.noteScorer = null;
    /** @type {ChordScorer | null} */ this.chordScorer = null;
    /** Melody notes: guitar tab, or falling notes for the piano. @type {TabLane | PianoLane | null} */ this.tabLane = null;
    /** @type {ChordLane | null} */ this.chordLane = null;
    /** The song's chords in the key it's played in. @type {Chord[]} */ this.chords = [];
    /** Octave the melody moves by to sit on the instrument (worked out once per song). */
    this.instOctave = 0;
    /** The note or chord the guitar is playing right now. @type {{ midi: number, verdict: TrailPoint['verdict'] } | null} */
    this.heardNote = null;
    /** @type {{ name: string | null, right: boolean } | null} */ this.heardChord = null;
    this.chordIndex = -1;
    this.instLevel = 0;
    this._lanesFor = '';
    /** The how-to-read-this tutorial is open. */
    this.help = false;
    /** Unpause when the tutorial closes (it paused the song). */
    this.resumeAfterHelp = false;
    /** @type {Practice | null} */ this.practice = null;
    /** @type {((go: boolean) => void) | null} */ this.practiceDone = null;
    /** "Play again" goes straight to the song, without the chord practice. */
    this.skipPractice = false;
    /** "Wait for me" is on (guitar only). */
    this.waitOn = false;
    /** @type {Waiter | null} */ this.waiter = null;
    /** What to play while the song waits ("3 on the B string"). @type {string | null} */ this.waitPrompt = null;
    /** Strum lesson: strums found, and which beats they landed on. @type {StrumScorer | null} */ this.strumScorer = null;
    /** @type {OnsetDetector | null} */ this.onsets = null;
    /** The lyric line being looped for practice. @type {Loop | null} */ this.loopLine = null;
    /** Lines that were looped (their scores don't count). @type {Set<number>} */ this.loopedLines = new Set();
    /** Line to loop as soon as the song starts (from "Practise it" on the results). @type {number | null} */ this.pendingLoop = null;
    /** When this play started (ms), for practice time. */
    this.startedAt = 0;
    /** @type {Song | undefined} */ this._playSong = undefined;
    /** @type {import('../instruments/singing/song-model').Line[] | undefined} */ this._lines = undefined;
    this.onResize = () => {
      for (const l of [this.lane, this.tabLane, this.chordLane]) l?.resize();
      this.redraw();
    };
  }

  /** @returns {import('../instruments/guitar/fretboard').Guitar | null} */
  get guitar() { const i = this.play.instrument; return i === 'guitar' || i === 'loog' ? GUITARS[i] : null; }

  get piano() { return this.play.instrument === 'piano'; }

  /** The instrument being played, or null when singing. */
  get instrument() { return this.play.instrument === 'voice' ? null : INSTRUMENTS[this.play.instrument]; }

  /** Semitones to move the sound by. A piano melody is also heard in the octave its keys are in. */
  get soundShift() {
    const octave = this.piano && !this.song.midiPath && !this.song.audioPath ? this.instOctave : 0;
    return this.effectiveShift() + octave;
  }

  /** What's on screen and scored: the voice, melody notes on an instrument, or chords. @returns {'voice' | 'notes' | 'chords'} */
  get mode() { return !this.instrument ? 'voice' : this.play.chords ? 'chords' : 'notes'; }

  /** The kid is singing (on its own, or while strumming). */
  get sings() { return this.mode === 'voice' || (this.mode === 'chords' && this.play.sing); }

  /** Strum lesson: scored on strumming in time, not on the chord. */
  get strumming() { return this.song.lesson?.mode === 'strum'; }

  /** "Wait for me" can be used: an instrument's notes or chords (not strumming in time, and never singing). */
  get waitAllowed() { return !!this.instrument && !this.strumming && !this.sings; }

  /** Where the key change is saved: the kid's voice key, or this song on this instrument. */
  get keyName() { return `${this.song.id}|${this.play.instrument}`; }

  /** Draws whatever lanes are showing, without new sound (after a resize or a key change). */
  redraw() {
    const t = this.songTime(this.mic ?? this.instMic);
    this.lane?.draw(t, this.trail, this.current, this.noteIndex);
    this.tabLane?.draw(t, this.heardNote, this.noteIndex);
    this.chordLane?.draw(t, this.chordIndex, this.heardChord);
  }

  /** @type {Song} The song with the kid's name filled in and moved to their key (its own copy of the notes). */
  get playSong() {
    if (!this._playSong) {
      const song = personalize(this.song, this.kid.name);
      this._baseMidi = song.notes.map((n) => n.midi);
      const s = this.effectiveShift(song) + this.instOctave;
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
    if (this.piano && this.mode === 'notes') this.instOctave = bestKeyboardOctave(this.melodyPitches(s));
    this.playSong.notes.forEach((n, i) => { n.midi = this._baseMidi[i] + s + this.instOctave; });
    this.player?.setKeyShift(this.soundShift);
    this.lane?.updateRange();
    this.tabLane?.updateFingers();
    this.updateChords();
    this.redraw();
    clearTimeout(this.saveTimer);
    const kidId = this.kid.id, keyName = this.keyName, voice = this.mode === 'voice';
    this.saveTimer = setTimeout(() => {
      (voice ? store.updateKid(kidId, { transpose: v }) : store.setKidKey(kidId, keyName, v))
        .catch((e) => console.warn('Could not save the key', e));
    }, 700);
  }

  /** The melody's pitches, moved by some semitones. @param {number} [by] */
  melodyPitches(by = 0) {
    return this.song.notes.filter((n) => !n.freestyle).map((n) => n.midi + by);
  }

  /** Chord names in the current key (the same objects, so scorers and lanes see the change). */
  updateChords() {
    if (this.mode !== 'chords') return;
    const named = playableChords(this.song.chords ?? [], this.effectiveShift(), this.kid.ageBand);
    if (this.chords.length !== named.length) this.chords = named;
    else named.forEach((c, i) => { this.chords[i].name = c.name; });
    this.requestUpdate();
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
    if (this.lane) this.lane.opts.names = next;
    if (this.tabLane) this.tabLane.opts.names = next;
    this.redraw();
    store.updateKid(this.kid.id, { noteNames: next }).catch((e) => console.warn('Could not save note names', e));
  }

  onKey = (/** @type {KeyboardEvent} */ e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (this.phase === 'done' || this.phase === 'error') return;
    if (e.key === '[' || e.key === ']') { e.preventDefault(); this.stepSpeed(e.key === ']' ? 1 : -1); return; }
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    if (this.song.lesson) return;
    e.preventDefault();
    const dir = e.key === 'ArrowUp' ? 1 : -1;
    // Arrows move an octave; with Shift, a half step (not for MP3s, which can only move by octaves).
    if (this.piano && (!e.shiftKey || this.song.audioPath)) return; // the piano always picks the octave that fits its keys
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
    const who = `${this.song?.id}|${this.kid?.id}|${playKey(this.play)}`;
    if (who !== this._shiftFor) {
      this._shiftFor = who;
      const g = this.guitar;
      // Singing: the kid's voice key. Guitar: this song's key on this instrument; for chords, at first the key with the easiest chords.
      // Lessons are written where the guitar plays them, so they're never moved.
      const lesson = !!this.song.lesson;
      const chordNames = (this.song.chords ?? []).map((c) => c.name);
      const easiest = this.piano ? (this.song.audioPath || lesson ? 0 : this.play.chords ? easiestChordShift(chordNames) : easiestMelodyShift(this.melodyPitches()))
        : this.play.chords && !this.song.audioPath && !lesson ? easiestShift(chordNames, g ?? GUITARS.guitar) : 0;
      const saved = this.instrument ? (this.kid?.keys?.[this.keyName] ?? easiest) : this.kid?.transpose ?? 0;
      this.shift = Math.max(SHIFT_MIN, Math.min(SHIFT_MAX, saved));
      this.waitOn = this.waitAllowed && (this.kid?.waitMode ?? this.kid?.ageBand === 'little');
      // Melody notes go to the octave that sits best on the guitar's strings or the piano's keys.
      const pitches = this.mode === 'notes' && !lesson ? this.melodyPitches(this.effectiveShift()) : [];
      this.instOctave = !pitches.length ? 0 : g ? bestOctave(pitches, g.strings) : this.piano ? bestKeyboardOctave(pitches) : 0;
      this.chords = this.mode === 'chords' ? playableChords(this.song.chords ?? [], this.effectiveShift(), this.kid.ageBand) : [];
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
    this.toggleAttribute('piano', this.piano);
    this.toggleAttribute('strip', this.mode === 'chords' && this.sings);
  }

  updated() {
    if (this._lanesFor !== this._shiftFor) this.setupLanes();
  }

  /** Makes the lanes for this song and way of playing: voice lane, guitar tab, chords, or chords above the voice lane. */
  setupLanes() {
    this._lanesFor = this._shiftFor;
    this.ro?.disconnect();
    this.lane = this.tabLane = this.chordLane = null;
    const main = /** @type {HTMLCanvasElement} */ (this.renderRoot.querySelector('.stage canvas'));
    const strip = /** @type {HTMLCanvasElement | null} */ (this.renderRoot.querySelector('.strip canvas'));
    const notes = this.playSong.notes;
    const g = this.guitar;
    const beat = this.song.bpm ? 60 / this.song.bpm : undefined;
    if (this.sings) {
      this.lane = new Lane(main, notes, {
        little: this.kid.ageBand === 'little',
        showNames: this.kid.ageBand === 'older',
        character: this.kid.avatar,
        names: this.noteNames,
      });
    }
    if (this.mode === 'notes' && g) this.tabLane = new TabLane(main, notes, g, { names: this.noteNames, little: this.kid.ageBand === 'little' });
    if (this.mode === 'notes' && this.piano) this.tabLane = new PianoLane(main, notes, { names: this.noteNames, little: this.kid.ageBand === 'little', hand: this.song.lesson?.hand });
    if (this.mode === 'chords') {
      const canvas = this.sings ? strip : main;
      if (canvas) this.chordLane = new ChordLane(canvas, this.chords, { beat, compact: this.sings, strum: this.strumming, emoji: this.instrument?.emoji });
    }
    this.ro = new ResizeObserver(this.onResize);
    this.ro.observe(main);
    if (strip) this.ro.observe(strip);
  }

  /** @type {ResizeObserver | undefined} */ ro;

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
    this.instMic?.stop();
    this.instMic = null;
    this.keys?.stop();
    this.keys = null;
    void this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
  }

  /**
   * Time in the song that the sound coming in on an input right now belongs to (corrected for audio delays).
   * @param {Microphone | null} [mic] Default: the singing mic.
   */
  songTime(mic = this.mic) {
    if (!this.player) return 0;
    // The piano sends its presses straight to the app: only the speaker's own delay matters, not the mic timing of this device.
    if (this.keys) return this.player.time - this.player.outputLatency * this.player.speed;
    // Speaker delay + mic delay + half the analysis window (the pitch belongs to the middle of the frame) + this device's adjustment.
    const half = mic?.sampleRate ? FRAME / 2 / mic.sampleRate : 0;
    const offset = this.player.outputLatency + (mic?.inputLatency ?? 0) + half + this.deviceOffsetMs / 1000;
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
      const headphones = !!store.family.headphones;
      if (this.piano) {
        this.keys = await MidiKeyboard.open();
        const force = this.forceCheck;
        this.forceCheck = false;
        if (!await this.connectKeys(this.keys, force)) { this.teardown(); this.phase = 'ready'; return; }
        this.phase = 'loading';
      }
      if (this.guitar) {
        const inst = new Microphone();
        await inst.start(ctx, { ...instrumentInputOptions(dev, headphones), gate: dev.instrumentGate ?? DEFAULT_GATE, chords: this.mode === 'chords' });
        this.instMic = inst;
      }
      if (this.sings) {
        const mic = new Microphone();
        await mic.start(ctx, { headphones, gate: dev.gate ?? DEFAULT_GATE, deviceId: dev.voiceInput });
        this.mic = mic;
      }
      const force = this.forceCheck;
      this.forceCheck = false;
      if (this.instMic && (force || !dev.instrumentCheckedAt)) {
        if (!await this.runMicCheck(this.instMic, 'instrument')) { this.teardown(); this.phase = 'ready'; return; }
        this.phase = 'loading';
      }
      if (this.mic && (force || !dev.micCheckedAt)) {
        if (!await this.runMicCheck(this.mic, 'voice')) { this.teardown(); this.phase = 'ready'; return; }
        this.phase = 'loading';
      }
      const skip = this.skipPractice;
      this.skipPractice = false;
      if (this.mode === 'chords' && (this.instMic || this.keys) && !skip) {
        if (!await this.runPractice()) { this.teardown(); this.phase = 'ready'; return; }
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
      const band = this.kid.ageBand;
      this.scorer = this.sings ? new Scorer(song.notes, band) : null;
      this.noteScorer = this.mode !== 'notes' ? null : this.piano ? new KeyScorer(song.notes, band)
        : new Scorer(song.notes, band, { level: GUITAR_LEVELS[band], pluck: true });
      this.chordScorer = this.mode === 'chords' ? new ChordScorer(this.chords, band, this.piano ? PIANO_EAR : GUITAR_EAR) : null;
      const beat = this.song.bpm ? 60 / this.song.bpm : 0;
      this.strumScorer = this.strumming && beat ? new StrumScorer(beatTimes(this.chords, beat), band) : null;
      this.onsets = this.strumScorer && this.instMic ? new OnsetDetector(this.instMic.gate) : null;
      if (this.chordLane) this.chordLane.hits = this.strumScorer?.hit ?? null;
      this.waiter = !this.waitOn ? null
        : this.mode === 'notes' ? new Waiter(song.notes.map((n) => ({ t: n.t, dur: n.dur, skip: unscored(n) })), this.piano ? { hold: 0 } : {})
          : this.mode === 'chords' ? new Waiter(this.chords.map((c) => ({ t: c.t, dur: c.dur }))) : null;
      this.waitPrompt = null;
      this.loopLine = null;
      this.loopedLines = new Set();
      this.startedAt = performance.now();
      this.heardNote = null;
      this.heardChord = null;
      this.steady = { index: -1, sum: 0, n: 0 };
      this.trail = [];
      this.scoredLines = 0;
      this.lineIndex = 0;
      this.result = null;
      this.chordHitAt = 0;
      this.keys?.takePresses();
      if (this.keys) this.keys.onchange = () => this.keysChanged();
      this.wakeLock = await navigator.wakeLock?.request('screen').catch(() => null) ?? null;
      player.play();
      this.phase = 'singing';
      if (this.pendingLoop != null) { const i = this.pendingLoop; this.pendingLoop = null; this.startLoop(i); }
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
    const player = this.player;
    if (!player || (!this.mic && !this.instMic && !this.keys)) return;
    const sung = this.mic?.read() ?? null;
    const played = this.instMic?.read() ?? null;
    this.micLevel = this.mic?.level ?? 0;
    this.instLevel = this.instMic?.level ?? 0;
    if (this.phase !== 'singing') { this.keys?.takePresses(); return; } // keys pressed while paused don't count
    // The song clock, for the lyrics and the end: by the guitar when there is one, else the voice.
    const t = this.songTime(this.instMic ?? this.mic);

    if (this.mic && this.scorer && this.lane) {
      const tv = this.songTime(this.mic);
      const scorer = this.scorer, lane = this.lane;
      const j = scorer.add(tv, sung);
      if (sung == null) this.current = null;
      else this.current = j ? { t: tv, midi: j.folded, verdict: j.verdict, diff: j.diff } : { t: tv, midi: lane.foldIntoView(sung), verdict: 'none' };
      if (this.current) this.trail.push(this.current);
      while (this.trail.length && this.trail[0].t < tv - 2) this.trail.shift();
      const vi = scorer.indexAt(tv);
      if (vi >= 0) lane.credit[vi] = scorer.noteCredit(vi);
      lane.draw(tv, this.trail, this.current, vi);
    }
    const chroma = this.mode === 'chords' && !this.strumming ? this.instMic?.readChroma() ?? null : null;
    if (this.waiter && this.instMic) this.updateWait(t, played, chroma);
    if (this.keys) this.updateKeys(t, this.keys);
    if (this.instMic && this.noteScorer instanceof Scorer && this.tabLane instanceof TabLane) {
      const ns = this.noteScorer;
      const j = ns.add(t, played);
      this.heardNote = played == null ? null : j ? { midi: played, verdict: j.verdict } : { midi: played, verdict: 'none' };
      // For the note badge at the bottom (older kids): what the guitar plays, with how far off it is.
      this.current = played == null ? null : j ? { t, midi: j.folded, verdict: j.verdict, diff: j.diff } : { t, midi: played, verdict: 'none' };
      const ni = ns.indexAt(t);
      if (ni >= 0 && !this.waiter) this.tabLane.credit[ni] = ns.noteCredit(ni);
      this.tabLane.draw(t, this.heardNote, this.waiter?.waiting ? this.waiter.index : ni);
    }
    if (this.instMic && this.strumScorer && this.onsets && this.chordLane) {
      // Strum lesson: every strum near a tick lights it up.
      if (this.onsets.add(t, this.instMic.rms)) this.strumScorer.strum(t);
      const ci = this.chordScorer?.indexAt(t) ?? -1;
      this.chords.forEach((c, i) => { if (c.t + c.dur <= t + 0.2 && this.chordLane) this.chordLane.credit[i] = /** @type {StrumScorer} */ (this.strumScorer).score(c.t - 0.2, c.t + c.dur - 0.2); });
      if (ci !== this.chordIndex) this.chordIndex = ci;
      this.chordLane.draw(t, ci, null);
    } else if (this.instMic && this.chordScorer && this.chordLane) {
      const cs = this.chordScorer;
      const r = cs.add(t, chroma);
      this.heardChord = r.heard || r.credit > 0 ? { name: r.heard, right: r.credit >= 0.5 } : null;
      if (r.index >= 0 && !this.waiter) this.chordLane.credit[r.index] = cs.chordCredit(r.index);
      if (r.index !== this.chordIndex) this.chordIndex = r.index;
      this.chordLane.draw(t, r.index, this.heardChord);
    }
    this.updateMeters(this.songTime(this.mic ?? this.instMic));
    const idx = this.scorer ? this.scorer.indexAt(this.songTime(this.mic)) : noteAt(this.playSong.notes, t);

    // Update the lyrics only when something changes.
    if (idx !== this.noteIndex && idx >= 0) this.noteIndex = idx;
    const lines = this.lines;
    // Practising a line: when it's over, go back to its start (faster after a clean pass).
    if (this.loopLine && t > lines[this.loopLine.index].end + 0.3) { this.loopAgain(); return; }
    let li = this.lineIndex;
    while (li < lines.length - 1 && t >= lines[li].end + 0.15 && t >= lines[li + 1].start - 2.5) li++;
    if (this.loopLine) li = this.loopLine.index;
    if (li !== this.lineIndex) this.lineIndex = li;
    // Praise each line once it's over.
    while (this.scoredLines < lines.length && t > lines[this.scoredLines].end + 0.2) {
      const l = lines[this.scoredLines++];
      const held = this.steady.index >= l.from && this.steady.index < l.to && this.steady.n > 20 ? this.steady.sum / this.steady.n : 0;
      const text = held > 0.7 ? 'So steady! 🌊' : lineRating(this.lineScore(l));
      if (text) this.toast = { text, key: Math.random() };
    }
    const dur = player.audio?.duration || this.playSong.duration;
    const p = Math.min(1, Math.max(0, t / dur));
    if (Math.abs(p - this.progress) > 0.004) this.progress = p;
    if (!player.audio && t > this.playSong.duration + 0.5) this.finish();
  };

  /**
   * One frame of the piano: presses since the last frame are scored at the moment they happened; chords look at the keys held down.
   * @param {number} t @param {MidiKeyboard} kb
   */
  updateKeys(t, kb) {
    const now = performance.now(), speed = this.player?.speed ?? 1;
    const presses = kb.takePresses();
    const lane = this.tabLane, ns = this.noteScorer, w = this.waiter;
    const notes = this.playSong.notes;
    if (lane instanceof PianoLane && ns instanceof KeyScorer) {
      for (const p of presses) {
        // While the song stands still (waiting), so does its clock.
        const at = w?.waiting ? t : t - Math.min(0.5, Math.max(0, (now - p.at) / 1000)) * speed;
        let hit;
        if (w) {
          const before = w.index;
          const n = notes[noteAt(notes, t)];
          const played = this.stepWait(t, (i) => sameKeyName(p.midi, notes[i].midi));
          const due = before < notes.length && (w.waiting || notes[before].t < t + 0.4) && !(n && unscored(n));
          hit = played >= 0 ? played : due ? -1 : -2;
        } else {
          hit = ns.press(at, p.midi);
          if (hit >= 0) lane.credit[hit] = ns.noteCredit(hit);
        }
        lane.pressed.set(p.midi, hit >= 0 ? 'on' : hit === -1 ? 'wrong' : 'none');
      }
      if (w && !presses.length) this.stepWait(t, () => false);
      const down = new Set([...kb.held.values()].map((p) => p.midi));
      // A quick tap can be over within one frame; show it for that frame at least.
      for (const k of lane.pressed.keys()) if (!down.has(k) && !presses.some((p) => p.midi === k)) lane.pressed.delete(k);
      lane.waitIndex = w && !w.done && (w.waiting || notes[w.index].t < t + 0.9) ? w.index : -1;
      lane.draw(t, null, noteAt(notes, t));
    }
    const cs = this.chordScorer;
    if (cs && this.chordLane) {
      const held = kb.heldTones();
      if (w) {
        const hit = this.stepWait(t, (i) => !!held && kb.newestHeld > this.chordHitAt && judgeKeys(held, this.chords[i].name, this.kid.ageBand).credit >= 0.5);
        if (hit >= 0) this.chordHitAt = now;
      }
      const r = cs.add(t, held);
      this.heardChord = r.heard || r.credit > 0 ? { name: r.heard, right: r.credit >= 0.5 } : null;
      if (r.index >= 0 && !w) this.chordLane.credit[r.index] = cs.chordCredit(r.index);
      if (r.index !== this.chordIndex) this.chordIndex = r.index;
      this.chordLane.draw(t, r.index, this.heardChord);
    }
  }

  /** The keyboard was plugged in or unplugged during a song: stop until it's back. */
  keysChanged() {
    if (!this.keys?.connected && this.phase === 'singing') this.togglePause();
    this.requestUpdate();
  }

  /** How well a lyric line went, for the praise after it. @param {import('../instruments/singing/song-model').Line} l */
  lineScore(l) {
    /** @type {number[]} */ const parts = [];
    const inLine = (/** @type {Chord} */ c) => c.t >= l.start - 0.3 && c.t < l.end;
    if (this.scorer) parts.push(this.scorer.score(l.from, l.to));
    if (this.waiter && this.mode === 'notes') parts.push(this.waiter.score((i) => i >= l.from && i < l.to));
    else if (this.noteScorer) parts.push(this.noteScorer.score(l.from, l.to));
    // Chords that start during the line; a line with no new chord isn't judged on chords.
    if (this.strumScorer) parts.push(this.strumScorer.score(l.start - 0.3, l.end));
    else if (this.waiter && this.mode === 'chords') { if (this.chords.some(inLine)) parts.push(this.waiter.score((i) => inLine(this.chords[i]))); }
    else if (this.chordScorer && this.chords.some(inLine)) parts.push(this.chordScorer.score(l.start - 0.3, l.end));
    return parts.length ? parts.reduce((a, b) => a + b, 0) / parts.length : 0;
  }

  /**
   * "Wait for me": stops the song at a note or chord nobody has played yet, and starts it again once it's played.
   * @param {number} t @param {number | null} played @param {Float64Array | null} chroma
   */
  updateWait(t, played, chroma) {
    const band = this.kid.ageBand;
    const notes = this.playSong.notes;
    const isRight = this.mode === 'notes'
      ? (/** @type {number} */ i) => played != null && judge(played, notes[i].midi, GUITAR_LEVELS[band]).verdict === 'on'
      : (/** @type {number} */ i) => !!chroma && judgeChord(chroma, this.chords[i].name, band).credit >= 0.5;
    this.stepWait(t, isRight);
  }

  /**
   * One step of "wait for me": stops or restarts the song. Returns the note or chord just played, or -1.
   * @param {number} t @param {(i: number) => boolean} isRight
   */
  stepWait(t, isRight) {
    const w = /** @type {Waiter} */ (this.waiter), player = /** @type {Player} */ (this.player);
    const r = w.update(t, performance.now() / 1000, isRight);
    if (r.hit >= 0) {
      const lane = this.mode === 'notes' ? this.tabLane : this.chordLane;
      if (lane) lane.credit[r.hit] = w.credit[r.hit];
    }
    if (r.pause) {
      player.pause();
      this.waitPrompt = this.promptFor(w.index);
    }
    if (r.resume) {
      this.waitPrompt = null;
      if (this.phase === 'singing') player.play();
    }
    return r.hit;
  }

  /** What to play now, in words: "3 on the B string", "Open G string", "Strum G". @param {number} i */
  promptFor(i) {
    if (this.mode === 'chords') return `${this.piano ? '🎹 Play' : '🎸 Strum'} ${prettyChord(this.chords[i]?.name ?? '')}`;
    if (this.tabLane instanceof PianoLane) {
      const finger = this.tabLane.fingers[i];
      return `🎹 Press ${pitchLabel(this.playSong.notes[i]?.midi ?? 60, this.noteNames === 'off' ? 'letters' : this.noteNames)} · ${finger === 1 ? 'thumb' : `finger ${finger}`}`;
    }
    const f = this.tabLane?.fingers[i], g = this.guitar;
    if (!f || !g) return '🎸 Your turn';
    const string = g.stringNames[f.string].toUpperCase();
    return f.fret === 0 ? `🎸 Open ${string} string` : `🎸 Fret ${f.fret} on the ${string} string`;
  }

  /** Toggles "wait for me" (from the next start), saved on the kid's profile. */
  toggleWait() {
    this.waitOn = !this.waitOn;
    store.updateKid(this.kid.id, { waitMode: this.waitOn }).catch((e) => console.warn('Could not save wait mode', e));
  }

  // --- Practising one line ---

  /** Starts looping a lyric line: back to its start each time, a bit slower at first. @param {number} index */
  startLoop(index) {
    const line = this.lines[index];
    if (!line || line.listen || !this.player) return;
    const target = this.kid.speeds?.[this.song.id] ?? 1;
    this.loopLine = { index, clean: 0, passes: 0, target };
    this.loopedLines.add(index);
    this.setLoopSpeed(Math.min(this.speed, 0.6));
    this.rewindTo(index);
  }

  /** The looped line just ended: count it, maybe speed up, and go again. */
  loopAgain() {
    const loop = /** @type {Loop} */ (this.loopLine);
    const score = this.lineScore(this.lines[loop.index]);
    const clean = score >= 0.8 ? loop.clean + 1 : 0;
    if (clean && this.speed < loop.target) {
      const next = SPEEDS.find((v) => v > this.speed + 1e-9) ?? loop.target;
      this.setLoopSpeed(Math.min(next, loop.target));
    }
    this.toast = { text: clean ? (clean >= 3 ? 'Nailed it! 🎯' : 'Clean! ✨') : lineRating(score) || 'Again!', key: Math.random() };
    this.loopLine = { ...loop, clean, passes: loop.passes + 1 };
    this.rewindTo(loop.index);
  }

  /** Back to just before a line, with that line's notes and chords not yet played. @param {number} index */
  rewindTo(index) {
    const line = this.lines[index], player = this.player;
    if (!line || !player) return;
    const lead = this.song.bpm ? 60 / this.song.bpm : 1;
    const t0 = line.start - 0.3, t1 = line.end + 0.3;
    for (const sc of [this.scorer, this.noteScorer]) {
      if (!sc) continue;
      if (sc instanceof KeyScorer) { sc.reset(line.from, line.to); continue; }
      for (let i = line.from; i < line.to; i++) { sc.hit[i] = 0; sc.seen[i] = 0; sc.voiced[i] = 0; }
    }
    for (const lane of [this.lane, this.tabLane]) lane?.credit.fill(0, line.from, line.to);
    this.chords.forEach((c, i) => {
      if (c.t + c.dur < t0 || c.t > t1) return;
      if (this.chordScorer) { this.chordScorer.hit[i] = 0; this.chordScorer.played[i] = 0; }
      if (this.chordLane) this.chordLane.credit[i] = 0;
    });
    this.strumScorer?.beats.forEach((b, i) => { if (b >= t0 && b < t1) /** @type {StrumScorer} */ (this.strumScorer).hit[i] = 0; });
    if (this.waiter) {
      const w = this.waiter;
      const first = this.mode === 'notes' ? line.from : this.chords.findIndex((c) => c.t + c.dur > t0);
      for (let i = Math.max(0, first); i < w.items.length && w.items[i].t < t1; i++) w.credit[i] = 0;
      w.index = w.nextFrom(Math.max(0, first));
      w.waiting = false; w.held = 0;
      this.waitPrompt = null;
    }
    this.trail = [];
    this.scoredLines = index;
    this.lineIndex = index;
    player.seek(line.start - lead);
    if (this.phase === 'singing') player.play();
  }

  /** Loop speed: changes the song speed without saving it. @param {number} v */
  setLoopSpeed(v) {
    this.speed = v;
    this.player?.setSpeed(v);
  }

  /** Stops looping and carries on with the song from where it is. */
  stopLoop() {
    if (!this.loopLine) return;
    this.loopLine = null;
    this.setLoopSpeed(SPEEDS.includes(this.kid.speeds?.[this.song.id] ?? 1) ? (this.kid.speeds?.[this.song.id] ?? 1) : 1);
  }

  /** Tapping the lyric line while playing: loop it (or stop looping). */
  tapLine() {
    if (this.phase !== 'singing' && this.phase !== 'paused') return;
    if (this.loopLine) this.stopLoop();
    else this.startLoop(this.lineIndex);
  }

  /** From the results: start again, looping a tricky line. @param {number} index */
  practiceLine(index) {
    this.pendingLoop = index;
    this.again();
  }

  /** Mic levels, and the steadiness meter while holding a long note. Updated directly (every frame), not through Lit. @param {number} t */
  updateMeters(t) {
    const root = this.renderRoot;
    const micBar = /** @type {HTMLElement | null} */ (root.querySelector('.mic.voice .bar div'));
    if (micBar) micBar.style.width = `${Math.round(this.micLevel * 100)}%`;
    const instBar = /** @type {HTMLElement | null} */ (root.querySelector('.mic.inst .bar div'));
    if (instBar) instBar.style.width = `${Math.round(this.instLevel * 100)}%`;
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
   * The guitar gets the same check on its own input ("play a string"), saved separately.
   * @param {Microphone} mic
   * @param {'voice' | 'instrument'} [kind]
   * @returns {Promise<boolean>}
   */
  runMicCheck(mic, kind = 'voice') {
    // A guitar through an interface (or an unplugged electric) can be much quieter than a voice.
    const minGate = kind === 'instrument' ? 0.0015 : 0.003;
    const needVoiced = kind === 'instrument' ? 0.5 : 0.8;
    this.phase = 'check';
    return new Promise((resolve) => {
      this.checkDone = (ok) => { this.checkDone = null; cancelAnimationFrame(this.raf); resolve(ok); };
      /** @type {number[]} */ let quiet = [];
      /** @type {number[]} */ let voice = [];
      let stepStart = performance.now(), last = stepStart, voiced = 0;
      this.check = { step: 'quiet', level: 0, note: '', progress: 0, hint: '', kind };
      this.restartCheck = () => {
        quiet = []; voice = []; voiced = 0; stepStart = last = performance.now();
        mic.gate = DEFAULT_GATE;
        this.check = { step: 'quiet', level: 0, note: '', progress: 0, hint: '', kind };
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
            mic.gate = Math.max(minGate, Math.min(0.02, noise * 3));
            stepStart = now;
            this.check = { ...check, step: 'sing', level };
          } else this.check = { ...check, level };
        } else if (check.step === 'sing') {
          if (sung != null) { voiced += dt; voice.push(mic.rms); }
          const progress = Math.min(1, voiced / needVoiced);
          if (progress >= 1) {
            const loud = [...voice].sort((a, b) => a - b)[voice.length >> 1] ?? 0;
            // Never require more than about a third of the kid's own singing level.
            mic.gate = Math.max(minGate, Math.min(mic.gate, loud * 0.35));
            updateDeviceSettings(kind === 'instrument'
              ? { instrumentGate: mic.gate, instrumentCheckedAt: Date.now() }
              : { gate: mic.gate, micCheckedAt: Date.now() });
            const hint = loud >= mic.gate * 4 ? '' : kind === 'instrument'
              ? 'The guitar is quiet: play a bit harder, move it closer to the mic, or turn up the interface.'
              : 'Next time, sing a little louder or come closer.';
            cancelAnimationFrame(this.raf);
            this.check = { step: 'done', level, note: check.note, progress: 1, hint, kind };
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

  /**
   * Before a chords song: finger charts for every chord in it, lighting up the one being played,
   * with a tick once each has rung out clearly. Resolves true to start the song, false to go back.
   * @returns {Promise<boolean>}
   */
  runPractice() {
    const mic = this.instMic, keys = this.keys;
    /** @type {import('../instruments/guitar/scoring').ChordEar<any>} */ const ear = keys ? PIANO_EAR : GUITAR_EAR;
    this.phase = 'practice';
    const names = [...new Set(this.chords.map((c) => c.name))];
    const band = this.kid.ageBand;
    /** Seconds each chord has rung out right. @type {Record<string, number>} */
    const held = {};
    this.practice = { names, heard: null, other: null, done: [] };
    return new Promise((resolve) => {
      this.practiceDone = (go) => { this.practiceDone = null; cancelAnimationFrame(this.raf); resolve(go); };
      let last = performance.now();
      const tick = () => {
        this.raf = requestAnimationFrame(tick);
        const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        mic?.read();
        const c = keys ? keys.heldTones() : mic?.readChroma() ?? null;
        const p = /** @type {Practice} */ (this.practice);
        let heard = null, best = 0;
        if (c) {
          for (const name of names) {
            const { credit } = ear.judge(c, name, band);
            if (credit > best) { best = credit; heard = name; }
          }
          if (best < 0.5) heard = null;
        }
        const other = c && !heard ? ear.name(c) : null;
        let done = p.done;
        if (heard) {
          held[heard] = (held[heard] ?? 0) + dt;
          if (held[heard] > 0.4 && !done.includes(heard)) done = [...done, heard];
        }
        if (heard !== p.heard || other !== p.other || done !== p.done) this.practice = { names, heard, other, done };
      };
      this.raf = requestAnimationFrame(tick);
    });
  }

  /**
   * Waits for the piano to be plugged in and, the first time on a device, asks for the leftmost key, so the picture
   * on screen lines up with the real keys. Resolves true to go on, false if cancelled.
   * @param {MidiKeyboard} kb @param {boolean} force
   * @returns {Promise<boolean>}
   */
  connectKeys(kb, force) {
    const needLow = force || !deviceSettings().pianoCheckedAt;
    if (kb.connected && !needLow) return Promise.resolve(true);
    this.phase = 'keys';
    return new Promise((resolve) => {
      this.keysDone = (ok) => { this.keysDone = null; kb.onchange = kb.onpress = null; resolve(ok); };
      const next = () => {
        if (kb.connected && !needLow) { this.keysDone?.(true); return; }
        this.keysCheck = { step: kb.connected ? 'low' : 'plug', hint: '' };
      };
      kb.onchange = next;
      kb.onpress = (p) => {
        if (this.keysCheck?.step !== 'low') return;
        if (p.raw % 12) { this.keysCheck = { step: 'low', hint: "Almost! That's not the very first key. Try the white key at the far left." }; return; }
        kb.setBase(p.raw);
        updateDeviceSettings({ pianoCheckedAt: Date.now() });
        this.keysCheck = { step: 'done', hint: '' };
      };
      next();
    });
  }

  /** Opens the how-to-read-this tutorial, pausing the song if it's playing. */
  openHelp() {
    this.resumeAfterHelp = this.phase === 'singing';
    if (this.resumeAfterHelp) this.togglePause();
    this.help = true;
  }

  closeHelp() {
    this.help = false;
    if (this.resumeAfterHelp && this.phase === 'paused') this.togglePause();
    this.resumeAfterHelp = false;
  }

  /** Opens the tuner (from a tap, so the audio can start). */
  openTuner() {
    unlockAudio();
    this.phase = 'tune';
  }

  togglePause() {
    if (!this.player) return;
    if (this.phase === 'singing') { this.player.pause(); this.phase = 'paused'; }
    else if (this.phase === 'paused') {
      if (this.keys && !this.keys.connected) return;
      if (!this.waiter?.waiting) this.player.play();
      this.phase = 'singing';
    }
  }

  async finish() {
    if (this.phase === 'done' || (!this.scorer && !this.noteScorer && !this.chordScorer)) return;
    const lines = this.lines.map((l, index) => ({ l, index })).filter(({ l }) => !l.listen);
    // Lines that were looped are practice; the rest of the song is scored as usual.
    const scoredLines = lines.filter(({ index }) => !this.loopedLines.has(index));
    const looped = this.loopedLines.size > 0;
    const avg = (/** @type {number[]} */ xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    // The instrument's score, or the voice's when singing alone. Strumming and singing: both count equally.
    const instWhole = this.strumScorer ? { score: this.strumScorer.score(), effort: this.strumScorer.effort() }
      : this.waiter ? { score: this.waiter.score(), effort: this.waiter.effort() }
        : this.noteScorer ? { score: this.noteScorer.score(), effort: this.noteScorer instanceof KeyScorer ? this.noteScorer.effort() : effortOf(this.noteScorer) }
          : this.chordScorer ? { score: this.chordScorer.score(), effort: this.chordScorer.effort() } : null;
    const voice = this.scorer ? { score: this.scorer.score(), effort: effortOf(this.scorer) } : null;
    const inst = instWhole;
    const main = inst ?? /** @type {{ score: number, effort: number }} */ (voice);
    const both = inst && voice;
    const score = looped ? avg(scoredLines.map(({ l }) => this.lineScore(l))) : both ? (inst.score + voice.score) / 2 : main.score;
    const stars = starsFor(score);
    // The two worst lines (if they went badly), to practise.
    const tricky = lines.map(({ l, index }) => ({ index, text: l.text, s: this.lineScore(l) }))
      .filter((x) => x.s < 0.5).sort((a, b) => a.s - b.s).slice(0, 2).sort((a, b) => a.index - b.index)
      .map(({ index, text }) => ({ index, text }));
    /** @type {Result} */
    const result = {
      score, stars, effort: main.effort, tricky, practiceOnly: looped && !scoredLines.length,
      ...(both ? { instScore: inst.score, singScore: voice.score } : {}),
    };
    const missed = this.missedNow();
    const seconds = Math.round((performance.now() - this.startedAt) / 1000);
    const wait = !!this.waiter;
    this.result = result;
    this.loopLine = null;
    this.phase = 'done';
    this.teardown();
    if (result.practiceOnly) return;
    try {
      const play = playKey(this.play);
      const earned = await store.recordSession(this.kid.id, {
        songId: this.song.id, songTitle: this.song.title, score, stars, effort: main.effort, speed: this.speed, seconds,
        ...(play === 'voice' ? {} : { play }), ...(both ? { singScore: voice.score } : {}), ...(wait ? { wait } : {}),
        ...(Object.keys(missed).length ? { missed } : {}),
      }, bestKey(this.song.id, this.play, wait), {
        chords: this.mode === 'chords' && !this.strumming,
        lessons: lessonsFor(this.play.instrument),
      });
      if (this.result === result) this.result = { ...result, ...earned };
    } catch (e) { console.warn('Could not save the result', e); }
  }

  /** Notes ("F♯") and chords ("G7") that were missed, with how many times. */
  missedNow() {
    /** @type {Record<string, number>} */ const out = {};
    const add = (/** @type {string} */ k) => { out[k] = (out[k] ?? 0) + 1; };
    const notes = this.playSong.notes;
    const noteCredit = this.waiter && this.mode === 'notes' ? (/** @type {number} */ i) => /** @type {Waiter} */ (this.waiter).credit[i]
      : this.noteScorer ? (/** @type {number} */ i) => /** @type {Scorer | KeyScorer} */ (this.noteScorer).noteCredit(i)
        : this.scorer ? (/** @type {number} */ i) => /** @type {Scorer} */ (this.scorer).noteCredit(i) : null;
    if (noteCredit) notes.forEach((n, i) => { if (!unscored(n) && n.dur > 0 && noteCredit(i) < 0.3) add(pitchLabel(n.midi, 'letters')); });
    if (this.mode === 'chords' && !this.strumming) {
      this.chords.forEach((c, i) => {
        const credit = this.waiter ? this.waiter.credit[i] : this.chordScorer?.chordCredit(i) ?? 1;
        if (credit < 0.3) add(c.name);
      });
    }
    return out;
  }

  again() {
    this.teardown();
    this.skipPractice = true;
    for (const l of [this.lane, this.tabLane, this.chordLane]) l?.credit.fill(0);
    this.chordIndex = -1;
    this.trail = [];
    this.current = null;
    this.noteIndex = -1;
    this.progress = 0;
    this.loopLine = null;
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
        <div class="title">${song.emoji ?? '🎵'} ${song.title}${this.instrument ? html` <span class="muted">· ${playLabel(this.play)}</span>` : nothing}</div>
        ${hasGuide ? html`<button @click=${this.cycleGuide}
          title=${this.guide < safeGuideIndex(deviceSettings().soundCheck) ? "The sound check found this device's mic hears the speaker at this level, so the guide can score points by itself." : ''}
          >${GUIDE_LEVELS[this.guide].label}${this.guide < safeGuideIndex(deviceSettings().soundCheck) ? ' ⚠' : ''}</button>` : nothing}
        <button @click=${this.cycleNoteNames} title="Note names on the bars and your voice">${{ letters: '🎵 ABC', solfege: '🎵 Do Re Mi', off: '🎵 Off' }[this.noteNames]}</button>
        <span class="speed" title="Song speed ([ and ] keys)">
          <button @click=${() => this.stepSpeed(-1)} ?disabled=${this.speed <= SPEEDS[0]} aria-label="Slower">🐢</button>
          <span>${Math.round(this.speed * 100)}%</span>
          <button @click=${() => this.stepSpeed(1)} ?disabled=${this.speed >= SPEEDS[SPEEDS.length - 1]} aria-label="Faster">🐇</button>
        </span>
        ${this.waitAllowed ? html`<button class=${this.waitOn ? 'on' : ''} @click=${this.toggleWait}
          title="Wait for me: the song stops at each ${this.mode === 'chords' ? 'chord' : 'note'} until you play it${this.phase === 'singing' || this.phase === 'paused' ? ' (from the next start)' : ''}"
          >⏯ ${this.waitOn ? 'Wait: on' : 'Wait: off'}</button>` : nothing}
        ${document.fullscreenEnabled ? html`<button @click=${this.toggleTv} title="Big screen">⛶</button>` : nothing}
        ${this.phase === 'singing' || this.phase === 'paused'
          ? html`<button @click=${this.togglePause}>${this.phase === 'paused' ? '▶' : '❚❚'}</button>` : nothing}
      </div>
      <div class="progress"><div style="width:${this.progress * 100}%"></div></div>
      ${this.mode === 'chords' && this.sings ? html`<div class="strip"><canvas></canvas></div>` : nothing}
      <div class="stage">
        <canvas></canvas>
        ${this.renderKey()}
        ${this.phase === 'singing' || this.phase === 'paused' ? html`
          ${this.piano ? html`<div class="mic">🎹 ${this.keys?.connected ? '✓' : 'not connected'}</div>` : nothing}
          ${this.guitar ? html`<div class="mic inst" aria-hidden="true">🎸<div class="bar"><div></div></div></div>` : nothing}
          ${this.sings ? html`<div class="mic voice" aria-hidden="true">🎤<div class="bar"><div></div></div></div>` : nothing}` : nothing}
        ${this.renderDiagrams()}
        <div class="steady" aria-hidden="true">🌊 Steady<div class="bar"><div></div></div></div>
        ${this.toast ? keyed(this.toast.key, html`<div class="toast">${this.toast.text}</div>`) : nothing}
        ${this.waitPrompt && this.phase === 'singing' ? html`<div class="wait-prompt ${this.piano && this.mode === 'notes' ? 'high' : ''}">${this.waitPrompt}</div>` : nothing}
        ${this.loopLine && (this.phase === 'singing' || this.phase === 'paused') ? html`<div class="loop-bar">
          <span>🔁 ${Math.round(this.speed * 100)}%${this.loopLine.clean ? ` · ${this.loopLine.clean} clean` : ''}</span>
          <button @click=${this.stopLoop}>Stop practising</button>
        </div>` : nothing}
        ${this.kid.ageBand === 'older' && this.current && this.phase === 'singing'
          ? html`<div class="note-name">${this.noteNames === 'off' ? noteName(Math.round(this.current.midi)) : `${pitchLabel(this.current.midi, this.noteNames)}${noteName(Math.round(this.current.midi)).replace(/^[^\d-]+/, '')}`}${this.centsLabel()}</div>` : nothing}
        ${this.instrument && this.phase !== 'done' ? html`<button class="help-btn" title="How does this work?" aria-label="How does this work?" @click=${this.openHelp}>?</button>` : nothing}
        ${this.renderOverlay()}
        ${this.help && this.piano ? html`<div class="overlay top"><div class="panel">
          <piano-help .mode=${this.mode === 'chords' ? 'chords' : 'notes'} .chord=${this.chords[0]?.name ?? 'C'} @close=${this.closeHelp}></piano-help>
        </div></div>` : nothing}
        ${this.help && this.guitar ? html`<div class="overlay top"><div class="panel">
          <guitar-help .guitar=${this.guitar} .mode=${this.mode === 'chords' ? 'chords' : 'notes'} .sings=${this.sings}
            .chord=${this.chords[0]?.name ?? 'G'} @close=${this.closeHelp}></guitar-help>
        </div></div>` : nothing}
      </div>
      ${this.renderLyrics()}`;
  }

  /** Finger charts for the chord now and the next one. */
  renderDiagrams() {
    if (this.mode !== 'chords' || this.phase === 'done') return nothing;
    const i = Math.max(0, this.chordIndex);
    const now = this.chords[i], next = this.chords.slice(i + 1).find((c) => c.name !== now?.name);
    const size = this.sings ? 92 : 132;
    if (this.piano) {
      return html`<div class="diagrams" aria-hidden="true">
        ${now ? html`<div><piano-chord .name=${now.name} .size=${Math.min(300, window.innerWidth * 0.48)}></piano-chord><div class="label">${this.chordIndex < 0 ? 'First' : 'Now'}</div></div>` : nothing}
        ${next ? html`<div class="next"><piano-chord .name=${next.name} .size=${Math.min(180, window.innerWidth * 0.3)}></piano-chord><div class="label">Next</div></div>` : nothing}
      </div>`;
    }
    return html`<div class="diagrams" aria-hidden="true">
      ${now ? html`<div><chord-diagram .name=${now.name} .guitar=${this.guitar} .size=${size}></chord-diagram><div class="label">${this.chordIndex < 0 ? 'First' : 'Now'}</div></div>` : nothing}
      ${next ? html`<div class="next"><chord-diagram .name=${next.name} .guitar=${this.guitar} .size=${Math.round(size * 0.75)}></chord-diagram><div class="label">Next</div></div>` : nothing}
    </div>`;
  }

  /** For older kids: how far off the note they are, in cents (100 cents = a half step). */
  centsLabel() {
    const d = this.current?.diff;
    if (d == null || Math.abs(d) > 1.5) return '';
    const c = Math.round(d * 100);
    return Math.abs(c) <= 10 ? ' · spot on' : ` · ${c > 0 ? '+' : '−'}${Math.abs(c)}¢ ${c > 0 ? 'sharp' : 'flat'}`;
  }

  renderKey() {
    // Lessons are written where the guitar plays them: no key changes.
    if (this.phase === 'done' || this.song.lesson) return nothing;
    const fine = !this.song.audioPath;
    if (this.piano && !fine) return nothing;
    const label = shiftLabel(this.effectiveShift());
    return html`<div class="key">
      ${this.piano ? nothing : html`<button @click=${() => this.setShift(this.shift + 12)} title="Octave up (↑)" aria-label="Move the song up an octave">▲</button>`}
      ${fine ? html`<button class="fine" @click=${() => this.setShift(this.shift + 1)} title="Half step up (Shift+↑)" aria-label="Move the song up a half step">♯</button>` : nothing}
      <div class="label">${label}</div>
      ${fine ? html`<button class="fine" @click=${() => this.setShift(this.shift - 1)} title="Half step down (Shift+↓)" aria-label="Move the song down a half step">♭</button>` : nothing}
      ${this.piano ? nothing : html`<button @click=${() => this.setShift(this.shift - 12)} title="Octave down (↓)" aria-label="Move the song down an octave">▼</button>`}
    </div>`;
  }

  renderLyrics() {
    const lines = this.lines;
    const line = lines[this.lineIndex];
    if (!line) return html`<div class="lyrics"></div>`;
    const notes = this.playSong.notes;
    const t = this.player ? this.songTime(this.mic ?? this.instMic) : -1;
    const parts = [];
    for (let i = line.from; i < line.to; i++) {
      const n = notes[i];
      const text = n.lyric.replace(/~/g, '');
      if (!text) continue;
      const cls = i === this.noteIndex && t < n.t + n.dur ? 'now' : n.t + n.dur <= t ? 'sung' : 'todo';
      parts.push(html`<span class=${cls}>${text}</span>`);
    }
    const next = lines[this.lineIndex + 1];
    const nextText = !next ? '' : next.listen ? '🎧 Listen…' : line.listen ? `${this.instrument?.emoji ?? '🎤'} Your turn: ${next.text}` : next.text;
    return html`
      <div class="lyrics">
        ${line.listen ? html`<div class="line listen">🎧 Listen… ${line.text}</div>`
          : html`<div class="line tappable" title="Tap to practise this line" @click=${() => this.tapLine()}>${parts}</div>`}
        <div class="next">${nextText}</div>
        ${this.phase === 'singing' && !this.loopLine && !line.listen && this.kid.ageBand !== 'little' && !this.song.lesson ? html`<div class="loop-hint">Tap the words to practise this line 🔁</div>` : nothing}
      </div>`;
  }

  renderOverlay() {
    const little = this.kid.ageBand === 'little';
    switch (this.phase) {
      case 'ready': {
        const g = this.guitar, inst = this.instrument;
        const tips = {
          voice: little
            ? 'Sing along! Make your friend fly onto the purple bars.'
            : 'Sing into the microphone. Your voice draws a line: green is on the note, light green is close, yellow means go higher ▲ or lower ▼. Listen for your starting note during the clicks.',
          notes: this.piano
            ? 'Bars fall onto the keys. Press each key when its bar lands: it lights up gold, with the finger to use. Green means you got it.'
            : `Each line is a string of your ${g?.label}; the number says which fret to press (0 = open string). Play each note when it reaches the dotted line. The bar turns green when it's right.`,
          chords: this.piano
            ? 'Press all the keys of each chord together when it reaches the dotted line, and hold them until the next one. The picture shows which keys.'
            : `Strum each chord when it reaches the dotted line, on the ticks. The finger chart shows where to put your fingers. ${this.play.sing ? 'Sing along too: your voice is scored as well.' : ''}`,
        };
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">${this.song.emoji ?? '🎤'}</div>
          <h2>${this.playSong.title}</h2>
          ${inst ? html`<p class="tip"><strong>${playLabel(this.play)}</strong></p>` : nothing}
          <p class="muted tip">${tips[this.mode]}</p>
          ${little || inst ? nothing : html`<p class="muted tip">Too high or too low? Move the song with ▲ ▼ (an octave) and ♯ ♭ (a little) on the left. It's remembered for you.</p>`}
          ${inst && !this.song.audioPath && !this.song.lesson ? html`<p class="muted tip">♯ ♭ on the left change the key${this.mode === 'chords' ? ' (and the chords)' : ''}.</p>` : nothing}
          <p class="muted tip">Level: ${LEVELS[this.kid.ageBand].label}${store.family.headphones ? ' · headphones' : ''}</p>
          <button class="primary big" @click=${this.start}>${inst ? `${inst.emoji} Start playing` : '🎤 Start singing'}</button>
          ${g ? html`<button @click=${this.openTuner}>🎸 Tune my ${g.label}</button>` : nothing}
          ${inst ? html`<button @click=${this.openHelp}>❓ How do I read this?</button>` : nothing}
          <button class="bare" @click=${() => { this.forceCheck = true; void this.start(); }}>${this.piano ? 'Keyboard check' : g ? 'Sound check' : 'Mic check'}</button>
        </div></div>`;
      }
      case 'tune': {
        const dev = deviceSettings();
        return html`<div class="overlay"><div class="panel">
          <guitar-tuner .guitar=${this.guitar} .input=${{ ...instrumentInputOptions(dev, !!store.family.headphones), gate: dev.instrumentGate }}>
            <button class="primary big" @click=${() => { this.phase = 'ready'; }}>Done</button>
          </guitar-tuner>
        </div></div>`;
      }
      case 'check': {
        const c = this.check ?? { step: 'quiet', level: 0, note: '', progress: 0, hint: '', kind: 'voice' };
        const inst = c.kind === 'instrument';
        const meter = html`<div class="check-meter"><div style="width:${Math.round(c.level * 100)}%"></div></div>`;
        if (c.step === 'quiet') {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">🤫</div><h2>Shh… listening to the room</h2>
            <p class="muted tip">${inst ? 'Hold the strings still for a moment.' : 'Stay quiet for a moment.'}</p>${meter}</div></div>`;
        }
        if (c.step === 'sing') {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">${inst ? '🎸' : '🎤'}</div><h2>${inst ? 'Now play a string and let it ring' : 'Now sing a long “laaa”'}</h2>
            ${meter}
            <div class="check-note">${c.note}</div>
            <div class="meter"><div style="width:${Math.round(c.progress * 100)}%"></div></div>
            <button class="bare" @click=${() => this.checkDone?.(true)}>Skip</button>
          </div></div>`;
        }
        if (c.step === 'none') {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">🙉</div><h2>${inst ? "I can't hear the guitar yet" : "I can't hear you yet"}</h2>
            <p class="muted tip">${inst
              ? 'Check the guitar is plugged in and the interface volume is up (or play closer to the mic). A grown-up can pick the guitar input in Settings → Inputs.'
              : "Check the microphone isn't muted or blocked, then sing a bit louder or closer."}</p>
            <button class="primary" @click=${() => this.restartCheck?.()}>Try again</button>
            <button class="bare" @click=${() => this.checkDone?.(true)}>Skip</button>
            <button class="bare" @click=${() => this.checkDone?.(false)}>Cancel</button>
          </div></div>`;
        }
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">🎉</div><h2>${inst ? 'Great, I can hear your guitar!' : 'Great, I can hear you!'}</h2>
          ${c.hint ? html`<p class="muted tip">${c.hint}</p>` : nothing}
          <button class="primary big" @click=${() => this.checkDone?.(true)}>${inst ? "🎸 Let's go!" : "🎤 Let's sing!"}</button>
        </div></div>`;
      }
      case 'keys': {
        const k = this.keysCheck;
        if (!k) return nothing;
        if (k.step === 'plug') {
          return html`<div class="overlay"><div class="panel">
            ${USB_C}<h2>Plug in the keyboard</h2>
            <p class="muted tip">Connect it to this device with its USB-C cable and slide the power switch on the back to <b>USB</b>. This goes on by itself when the keyboard is found.</p>
            <p class="muted tip">No sound from the keys? Press its <b>Internal Sounds</b> button and turn up the volume.</p>
            <button class="bare" @click=${() => this.keysDone?.(false)}>Cancel</button>
          </div></div>`;
        }
        if (k.step === 'low') {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">👈🎹</div><h2>Press the very first key</h2>
            <p class="muted tip">The white key at the far left. This lines up the keys on the screen with yours.</p>
            <div class="heard">${k.hint}</div>
            <button class="bare" @click=${() => this.keysDone?.(true)}>Skip</button>
            <button class="bare" @click=${() => this.keysDone?.(false)}>Cancel</button>
          </div></div>`;
        }
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">🎉</div><h2>Your keyboard is ready!</h2>
          <button class="primary big" @click=${() => this.keysDone?.(true)}>🎹 Let's go!</button>
        </div></div>`;
      }
      case 'practice': {
        const p = this.practice;
        if (!p) return nothing;
        const emoji = this.instrument?.emoji;
        const all = p.done.length === p.names.length;
        return html`<div class="overlay"><div class="panel wide">
          <h2>Practice the chords</h2>
          <p class="muted tip">This song uses ${p.names.length === 1 ? 'one chord' : `${p.names.length} chords`}. ${this.piano ? 'Press the gold keys together and hold them: it lights up green when they\'re right.' : 'Strum each one and let it ring: it lights up green when it sounds right.'}</p>
          <div class="chord-grid">${p.names.map((name) => html`
            <div class="chord-card ${p.heard === name ? 'on' : ''}">
              ${p.done.includes(name) ? html`<span class="tick">✓</span>` : nothing}
              ${this.piano ? html`<piano-chord .name=${name} .size=${200}></piano-chord>`
                : html`<chord-diagram .name=${name} .guitar=${this.guitar} .size=${little ? 130 : 110}></chord-diagram>`}
            </div>`)}</div>
          <div class="heard">${p.heard ? html`${emoji} That's ${p.heard}!` : p.other ? html`<span class="muted">That sounds like ${p.other}</span>` : ''}</div>
          <button class="primary big" @click=${() => this.practiceDone?.(true)}>${all ? '🎉' : emoji} Start the song</button>
          <button class="bare" @click=${() => this.practiceDone?.(false)}>Back</button>
        </div></div>`;
      }
      case 'loading':
        return html`<div class="overlay"><div class="panel"><div class="big-emoji">🎶</div><h2>Getting ready…</h2>
          <p class="muted tip">If the browser asks, allow ${this.piano ? 'MIDI devices (that\'s the keyboard)' : 'the microphone'}.</p></div></div>`;
      case 'paused':
        return html`<div class="overlay"><div class="panel">
          ${this.keys && !this.keys.connected ? USB_C : nothing}
          <h2>${this.keys && !this.keys.connected ? 'The keyboard is unplugged' : 'Paused'}</h2>
          ${this.keys && !this.keys.connected ? html`<p class="muted tip">Plug it back in to keep going.</p>` : nothing}
          <button class="primary big" ?disabled=${!!this.keys && !this.keys.connected} @click=${this.togglePause}>▶ Keep going</button>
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
        const cheers = ['Nice try!', this.instrument ? 'Good playing!' : 'Good singing!', 'Great job!', 'Wonderful!', 'Superstar!'];
        const pct = (/** @type {number} */ v) => `${Math.round(v * 100)}%`;
        if (r.practiceOnly) {
          return html`<div class="overlay"><div class="panel">
            <div class="big-emoji">🔁</div>
            <h2>Good practice!</h2>
            <div class="effort">Now try the whole song.</div>
            <div class="row" style="justify-content:center">
              <button class="primary big" @click=${this.again}>▶ Whole song</button>
              <button class="big" @click=${this.exit}>More songs</button>
            </div>
          </div></div>`;
        }
        const icon = this.instrument?.emoji ?? '🎤', played = this.piano ? 'played' : 'strummed', playing = this.piano ? 'playing' : 'strumming';
        const effort = this.strumming
          ? (r.score >= 0.8 ? '🥁 Right on the beat!' : r.score >= 0.4 ? `🥁 ${pct(r.score)} of beats in time` : '🥁 Strum when the dot reaches the line!')
          : this.mode === 'voice'
          ? (r.effort >= 0.9 ? '🎤 You sang every line!' : r.effort >= 0.5 ? `🎤 You sang ${pct(r.effort)} of the notes` : '🎤 Try singing along with every line next time!')
          : this.mode === 'notes'
            ? (r.effort >= 0.9 ? `${icon} You played every note!` : r.effort >= 0.5 ? `${icon} You played ${pct(r.effort)} of the notes` : `${icon} Try playing along with every note next time!`)
            : (r.effort >= 0.9 ? `${icon} You ${played} every chord!` : r.effort >= 0.5 ? `${icon} You ${played} ${pct(r.effort)} of the chords` : `${icon} Try ${playing} every chord next time!`);
        const detail = this.mode === 'voice' ? `${pct(r.score)} on pitch`
          : this.mode === 'notes' ? `${pct(r.score)} right notes`
            : r.singScore != null ? `Chords ${pct(r.instScore ?? 0)} · singing ${pct(r.singScore)} on pitch` : `${pct(r.score)} right chords`;
        return html`<div class="overlay"><div class="panel">
          <div class="big-emoji">${r.stars >= 4 ? '🏆' : r.stars >= 3 ? '🎉' : '👏'}</div>
          <h2>${cheers[r.stars - 1]}</h2>
          <div class="stars">${[1, 2, 3, 4, 5].map((i) => html`<span class=${i <= r.stars ? '' : 'dim'} style="animation-delay:${i * 0.15}s">⭐</span>`)}</div>
          <div class="effort">${effort}</div>
          ${little || this.strumming ? nothing : html`<div class="score">${detail}${this.waiter ? ' · ⏯ waited' : ''}</div>`}
          ${(r.stickers ?? []).map((id) => {
            const st = stickerById(id);
            return st ? html`<div class="sticker-new"><span class="big">${st.emoji}</span><span>New sticker: ${st.name}!</span></div>` : nothing;
          })}
          ${(r.streak ?? 0) >= 2 ? html`<div class="streak">🔥 ${r.streak} days in a row!</div>` : nothing}
          ${r.tricky?.length && !this.song.lesson?.mode.startsWith('strum') ? html`<div class="tricky">
            <div class="muted">Tricky spots:</div>
            ${r.tricky.map((x) => html`<div class="row"><span>“${x.text || '…'}”</span>
              <button @click=${() => this.practiceLine(x.index)}>🔁 Practise it</button></div>`)}
          </div>` : nothing}
          ${this.song.lesson && r.stars < 3 ? html`<div class="muted">Get 3 ⭐ to open the next lesson.</div>` : nothing}
          <div class="row" style="justify-content:center">
            <button class="primary big" @click=${this.again}>${this.instrument ? '↺ Play again' : '↺ Sing again'}</button>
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
