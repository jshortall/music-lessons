import { pitchLabel } from '../singing/song-model.js';
import { ALL_KEYS, MIDDLE_C, WHITE_COUNT, fingerKeys, keyRect, onKeyboard } from './keyboard.js';

/** @typedef {import('../../types').Note} Note */
/** @typedef {import('../singing/song-model').NoteNames} NoteNames */

/** Seconds of song visible above the keys. */
const AHEAD = 3.6;
/** A key lights up this long before it's due. */
const CUE = 0.9;

/**
 * Notes falling onto a picture of the 25-key keyboard: each note lands on its key when it's time to press it,
 * with the finger to use. Keys light up: gold = press this one, blue = the app is playing it (listen), green/orange = pressed.
 */
export class PianoLane {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Note[]} notes
   * @param {{ names?: NoteNames, little?: boolean, hand?: 'left' | 'right' }} [opts]
   */
  constructor(canvas, notes, opts = {}) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    this.notes = notes;
    this.opts = opts;
    this.credit = new Float32Array(notes.length);
    /** Keys held down now: right, wrong, or neither (not judged). @type {Map<number, 'on' | 'wrong' | 'none'>} */
    this.pressed = new Map();
    /** With "wait for me": the note to play next (it stays lit until played). */
    this.waitIndex = -1;
    /** @type {number[]} */ this.keys = [];
    /** @type {number[]} */ this.fingers = [];
    this.w = 0; this.h = 0;
    this.updateFingers();
  }

  /** Works out keys and fingers again (after the song moves key). */
  updateFingers() {
    this.keys = this.notes.map((n) => onKeyboard(n.midi));
    this.fingers = fingerKeys(this.keys, this.opts.hand);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = this.canvas.getBoundingClientRect();
    this.w = width; this.h = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** The note to light the key for: the one being waited for, or the next one due that isn't played yet. @param {number} t */
  target(t) {
    if (this.waitIndex >= 0) return this.waitIndex;
    return this.notes.findIndex((n, i) => !n.listen && !n.freestyle && !this.credit[i] && n.t + n.dur * 0.5 > t && n.t < t + CUE);
  }

  /** @param {number} t Song time. @param {unknown} _heard Unused (keys are in `pressed`). @param {number} currentIndex Note playing now (-1 between notes). */
  draw(t, _heard, currentIndex) {
    const { ctx, w, h } = this;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    // Room on the left for the key-change buttons.
    const left = 72, unit = Math.min((w - left - 12) / WHITE_COUNT, 78);
    const x0 = left + (w - left - 12 - unit * WHITE_COUNT) / 2;
    const keyH = Math.min(h * 0.38, unit * 3.4, 200), top = h - keyH - 6;
    const perSec = top / AHEAD;
    const names = this.opts.names ?? 'letters';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

    // Faint columns: one line at each C, so the two octaves are easy to tell apart.
    ctx.fillStyle = 'rgba(255,255,255,0.1)';
    for (const k of [0, 7, 14]) ctx.fillRect(x0 + k * unit, 0, 1, top);

    const target = this.target(t);
    /** @type {number} */ let listening = -1;
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, w, top); ctx.clip();
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t > t + AHEAD) break;
      if (n.listen && i === currentIndex) listening = this.keys[i];
      if (n.t + n.dur < t) continue;
      const r = keyRect(this.keys[i]);
      const bw = Math.max(r.black ? unit * 0.62 : unit * 0.84, 14);
      const cx = x0 + (r.x + r.w / 2) * unit;
      const bottom = top - (n.t - t) * perSec, bh = Math.max(16, n.dur * perSec - 3);
      ctx.beginPath(); ctx.roundRect(cx - bw / 2, bottom - bh, bw, bh, Math.min(10, bw / 3));
      if (n.listen || n.freestyle) {
        ctx.fillStyle = 'rgba(56,189,248,0.25)'; ctx.fill();
        ctx.setLineDash([5, 4]); ctx.strokeStyle = '#38BDF8'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
      } else {
        ctx.fillStyle = this.credit[i] > 0.5 ? '#22C55E' : this.credit[i] ? '#84CC16' : n.golden ? '#E8B526' : r.black ? '#4F35B5' : '#7C5CF0';
        ctx.fill();
        if (i === target) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
      }
      // Name at the bottom of the bar (it arrives first); kept in view while a long note is playing.
      const size = Math.min(bw * 0.5, 22), by = Math.min(bottom, top) - size * 0.8;
      ctx.fillStyle = n.golden && !this.credit[i] ? '#3B2A00' : '#fff';
      ctx.font = `900 ${Math.round(size)}px system-ui, sans-serif`;
      const label = n.listen ? '🎧' : pitchLabel(n.midi, names);
      if (label && by > bottom - bh + size * 0.3) ctx.fillText(label, cx, by, bw - 2);
    }
    ctx.restore();

    // The keyboard.
    for (const k of ALL_KEYS) {
      const r = keyRect(k), x = x0 + r.x * unit, kw = r.w * unit, kh = r.black ? keyH * 0.6 : keyH;
      const press = this.pressed.get(k), cue = target >= 0 && this.keys[target] === k;
      ctx.beginPath(); ctx.roundRect(x + 1, top, kw - 2, kh, [0, 0, 6, 6]);
      ctx.fillStyle = press === 'on' ? '#4ADE80' : press === 'wrong' ? '#FB923C' : press ? '#C4B5FD' : cue ? '#FBBF24' : k === listening ? '#38BDF8' : r.black ? '#1A1430' : '#F8F7FF';
      ctx.fill();
      ctx.strokeStyle = 'rgba(20,14,50,0.8)'; ctx.lineWidth = 1; ctx.stroke();
      if (!r.black && names !== 'off') {
        ctx.fillStyle = 'rgba(30,18,64,0.7)';
        ctx.font = `800 ${Math.round(Math.min(unit * 0.36, 18))}px system-ui, sans-serif`;
        ctx.fillText(pitchLabel(k, names), x + kw / 2, top + keyH - 14, kw - 2);
      }
      if (k === MIDDLE_C) {
        ctx.fillStyle = '#7C5CF0';
        ctx.beginPath(); ctx.arc(x + kw / 2, top + keyH - 34, Math.min(5, unit * 0.14), 0, Math.PI * 2); ctx.fill();
      }
      if (cue && !press) {
        const fr = Math.min(unit * 0.3, 17), cy = top + kh * (r.black ? 0.7 : 0.66) - fr * 0.4;
        ctx.fillStyle = '#1E1240'; ctx.beginPath(); ctx.arc(x + kw / 2, cy, fr, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(fr * 1.3)}px system-ui, sans-serif`;
        ctx.fillText(String(this.fingers[target]), x + kw / 2, cy + 1);
      }
    }
    ctx.fillStyle = '#FBBF24'; ctx.fillRect(x0, top - 3, unit * WHITE_COUNT, 3);
    ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
  }
}
