import { pitchLabel } from '../singing/song-model.js';
import { fingerMelody, fingerForFret } from './fretboard.js';

/** @typedef {import('../../types').Note} Note */
/** @typedef {import('./fretboard').Guitar} Guitar */
/** @typedef {import('./fretboard').Fingering} Fingering */
/** @typedef {import('../singing/song-model').NoteNames} NoteNames */
/** @typedef {{ midi: number, verdict: 'on' | 'close' | 'high' | 'low' | 'none' }} Heard */

const PAST = 1.6;
const AHEAD = 4.4;

/**
 * Melody notes on guitar strings, like tab: one line per string (highest string at the top),
 * each note sitting on its string with its fret number and note name.
 */
export class TabLane {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Note[]} notes Already in the instrument's octave.
   * @param {Guitar} guitar
   * @param {{ names?: NoteNames, little?: boolean }} [opts]
   */
  constructor(canvas, notes, guitar, opts = {}) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    this.notes = notes;
    this.guitar = guitar;
    this.opts = opts;
    /** @type {(Fingering | null)[]} */ this.fingers = [];
    this.credit = new Float32Array(notes.length);
    this.w = 0; this.h = 0;
    this.updateFingers();
  }

  /** Works out strings and frets again (after the song moves key). */
  updateFingers() {
    this.fingers = fingerMelody(this.notes.map((n) => n.midi), this.guitar.strings);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = this.canvas.getBoundingClientRect();
    this.w = width; this.h = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  get pxPerSec() { return this.w / (PAST + AHEAD); }
  get nowX() { return this.w * (PAST / (PAST + AHEAD)); }
  /** @param {number} at @param {number} t */
  x(at, t) { return this.nowX + (at - t) * this.pxPerSec; }

  /** Vertical position of a string (0 = lowest string, drawn at the bottom). @param {number} s */
  y(s) {
    const n = this.guitar.strings.length;
    const top = 56, bottom = this.h - 30;
    return n === 1 ? (top + bottom) / 2 : top + ((n - 1 - s) / (n - 1)) * (bottom - top);
  }

  /**
   * @param {number} t Song time.
   * @param {Heard | null} heard The note the guitar is playing now, judged against the current note.
   * @param {number} currentIndex Note being played (-1 between notes).
   */
  draw(t, heard, currentIndex) {
    const { ctx, w, h } = this;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    const strings = this.guitar.strings;
    const gap = strings.length > 1 ? Math.abs(this.y(0) - this.y(1)) : 80;
    const barH = Math.max(22, Math.min(gap * 0.78, 52));
    const names = this.opts.names ?? 'letters';

    // Strings, thicker for the low ones, with their names on the right edge.
    strings.forEach((_, s) => {
      const y = this.y(s);
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1 + (strings.length - s) * 0.35;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
      ctx.fillText(this.guitar.stringNames[s], w - 8, y - 12);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    });

    const t0 = t - PAST - 0.5, t1 = t + AHEAD + 0.5;
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t + n.dur < t0) continue;
      if (n.t > t1) break;
      const f = this.fingers[i];
      const x0 = this.x(n.t, t), x1 = this.x(n.t + n.dur, t);
      const width = Math.max(barH, x1 - x0 - 3);
      // A note the guitar can't reach sits on the nearest string, as a dashed outline.
      const s = f ? f.string : n.midi < strings[0] ? 0 : strings.length - 1;
      const y = this.y(s);
      const past = n.t + n.dur < t;
      const active = i === currentIndex;
      const fill = n.listen || n.freestyle || !f ? null
        : past ? (this.credit[i] > 0.5 ? '#22C55E' : this.credit[i] > 0.15 ? '#84CC16' : 'rgba(255,255,255,0.22)')
          : active ? (heard?.verdict === 'on' ? '#4ADE80' : '#A78BFA') : n.golden ? '#E8B526' : '#7C5CF0';
      ctx.beginPath();
      ctx.roundRect(x0, y - barH / 2, width, barH, barH / 2.4);
      if (fill) { ctx.fillStyle = fill; ctx.fill(); }
      else { ctx.setLineDash([5, 4]); ctx.strokeStyle = 'rgba(255,255,255,0.55)'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]); }
      if (active) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
      // Fret number, big; note name beside it.
      ctx.textBaseline = 'middle';
      ctx.fillStyle = past ? 'rgba(0,0,0,0.5)' : n.golden && !active ? '#4A3200' : '#fff';
      const fretText = n.listen ? '🎧' : f ? String(f.fret) : '?';
      ctx.font = `900 ${Math.round(barH * 0.62)}px system-ui, sans-serif`;
      const fx = x0 + barH * 0.32;
      ctx.fillText(fretText, fx, y + 1);
      // Which finger to use (first position), as a small circle at the end of the bar.
      const finger = f && !n.listen ? fingerForFret(f.fret) : 0;
      if (finger && width > barH * 1.6) {
        const cx = x0 + width - barH * 0.36, cr = barH * 0.26;
        ctx.beginPath(); ctx.arc(cx, y, cr, 0, Math.PI * 2);
        ctx.fillStyle = past ? 'rgba(0,0,0,0.25)' : '#FBBF24'; ctx.fill();
        ctx.fillStyle = past ? 'rgba(0,0,0,0.5)' : '#3B2A00';
        ctx.font = `900 ${Math.round(cr * 1.3)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(String(finger), cx, y + 1);
        ctx.textAlign = 'start';
        ctx.fillStyle = past ? 'rgba(0,0,0,0.5)' : n.golden && !active ? '#4A3200' : '#fff';
      }
      const label = pitchLabel(n.midi, names);
      if (label && !n.listen) {
        const fw = ctx.measureText(fretText).width;
        ctx.font = `700 ${Math.round(barH * 0.38)}px system-ui, sans-serif`;
        const lw = ctx.measureText(label).width;
        if (width > fw + lw + barH * (finger ? 1.3 : 0.6)) ctx.fillText(label, fx + fw + 6, y + 2);
        else { ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.fillText(label, x0, y - barH / 2 - 9); }
      }
      ctx.textBaseline = 'alphabetic';
    }

    // The "now" line.
    const nx = this.nowX;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(nx, 0); ctx.lineTo(nx, h); ctx.stroke();
    ctx.setLineDash([]);

    // The note being played, in a badge at the top of the now line (green when it's the right one).
    if (heard) {
      const size = this.opts.little ? 30 : 24;
      const label = pitchLabel(heard.midi, names === 'off' ? 'letters' : names);
      ctx.font = `900 ${size}px system-ui, sans-serif`;
      const tw = ctx.measureText(label).width;
      const bw = tw + 22, bx = nx - bw / 2, by = 2;
      ctx.fillStyle = heard.verdict === 'on' ? '#16A34A' : heard.verdict === 'close' ? '#65A30D' : heard.verdict === 'none' ? 'rgba(30,30,50,0.8)' : 'rgba(150,100,0,0.9)';
      ctx.beginPath(); ctx.roundRect(bx, by, bw, size * 1.35, 10); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
      ctx.fillText(label, nx, by + size * 0.7);
      if (heard.verdict === 'high' || heard.verdict === 'low') {
        ctx.fillStyle = '#FBBF24';
        ctx.fillText(heard.verdict === 'low' ? '▲' : '▼', nx + bw / 2 + 16, by + size * 0.7);
      }
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
  }
}
