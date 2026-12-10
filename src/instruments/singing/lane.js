import { noteName, pitchRange, pitchLabel } from './song-model.js';
import { foldOctave } from './scoring.js';

/** @typedef {import('../../types').Note} Note */
/** @typedef {{ t: number, midi: number, verdict: 'on' | 'close' | 'high' | 'low' | 'none', diff?: number }} TrailPoint */

const PAST = 1.6;   // seconds shown behind the "now" line
const AHEAD = 4.4;  // seconds shown ahead of it

/**
 * Draws the scrolling note lane: target notes as bars, the kid's voice as a trail.
 */
export class Lane {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Note[]} notes
   * @param {{ little?: boolean, showNames?: boolean, character?: string, names?: import('./song-model.js').NoteNames }} [opts]
   *   names: note names on each bar and next to the voice ('off' or unset hides them).
   */
  constructor(canvas, notes, opts = {}) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    this.notes = notes;
    this.opts = opts;
    this.lo = 0; this.hi = 12;
    this.updateRange();
    /** @type {Float32Array} share of each note sung on pitch so far (0–1), for coloring past notes */
    this.credit = new Float32Array(notes.length);
    this.w = 0; this.h = 0;
  }

  /** Works out the pitch range shown, from the notes (call again after moving them to another key). */
  updateRange() {
    const { lo, hi } = pitchRange(this.notes);
    const pad = this.opts.little ? 4 : 3;
    this.lo = lo - pad;
    this.hi = Math.max(hi + pad, this.lo + 12);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = this.canvas.getBoundingClientRect();
    this.w = width; this.h = height;
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** @param {number} midi */
  y(midi) {
    const top = 18, bottom = this.h - 18;
    return bottom - ((midi - this.lo) / (this.hi - this.lo)) * (bottom - top);
  }

  get pxPerSec() { return this.w / (PAST + AHEAD); }
  get nowX() { return this.w * (PAST / (PAST + AHEAD)); }

  /** @param {number} at @param {number} t */
  x(at, t) { return this.nowX + (at - t) * this.pxPerSec; }

  /**
   * Moves a sung pitch into the visible range (by octaves) when there's no note to compare with.
   * @param {number} midi
   */
  foldIntoView(midi) {
    return foldOctave(midi, (this.lo + this.hi) / 2);
  }

  /**
   * @param {number} t Current song time.
   * @param {TrailPoint[]} trail
   * @param {TrailPoint | null} current Latest pitch, or null when silent.
   * @param {number} currentIndex Index of the note being sung (-1 between notes).
   */
  draw(t, trail, current, currentIndex) {
    const { ctx, w, h } = this;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    const rowH = (h - 36) / (this.hi - this.lo);
    const barH = Math.max(10, Math.min(rowH * 0.9, 34));
    const little = !!this.opts.little;
    const names = this.opts.names ?? 'off';

    // Faint guide lines on every C (and note names for older kids).
    ctx.font = '600 11px system-ui, sans-serif';
    for (let m = Math.ceil(this.lo); m <= this.hi; m++) {
      if (m % 12 !== 0 && !(this.opts.showNames && m % 12 === 7)) continue;
      const y = this.y(m);
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      if (this.opts.showNames) {
        ctx.fillStyle = 'rgba(255,255,255,0.35)';
        ctx.fillText(noteName(m), 6, y - 3);
      }
    }

    // Target notes.
    const t0 = t - PAST - 0.5, t1 = t + AHEAD + 0.5;
    for (let i = 0; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t + n.dur < t0) continue;
      if (n.t > t1) break;
      const x0 = this.x(n.t, t), x1 = this.x(n.t + n.dur, t);
      const y = this.y(n.midi);
      const past = n.t + n.dur < t;
      const active = i === currentIndex;
      if (n.listen) {
        // A note the app plays for the kid to copy: an outline with an ear, not something to sing yet.
        ctx.strokeStyle = active ? '#fff' : 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 4]);
        roundRect(ctx, x0, y - barH / 2, Math.max(6, x1 - x0 - 2), barH, barH / 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.font = `${Math.round(barH * 0.7)}px system-ui, sans-serif`;
        ctx.textBaseline = 'middle';
        ctx.fillText('🎧', x0 + 6, y + 1);
        ctx.textBaseline = 'alphabetic';
        continue;
      }
      let fill;
      if (n.freestyle) fill = 'rgba(255,255,255,0.18)';
      else if (past) fill = this.credit[i] > 0.5 ? '#22C55E' : this.credit[i] > 0.15 ? '#84CC16' : 'rgba(255,255,255,0.22)';
      else if (n.golden) fill = active ? '#FFD966' : '#E8B526';
      else fill = active ? '#A78BFA' : '#7C5CF0';
      ctx.fillStyle = fill;
      roundRect(ctx, x0, y - barH / 2, Math.max(6, x1 - x0 - 2), barH, barH / 2);
      ctx.fill();
      if (active) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3;
        roundRect(ctx, x0, y - barH / 2, Math.max(6, x1 - x0 - 2), barH, barH / 2);
        ctx.stroke();
      }
      const label = names !== 'off' && !n.freestyle ? pitchLabel(n.midi, names) : '';
      if (label) {
        const size = Math.round(Math.max(11, Math.min(barH * 0.62, 20)));
        ctx.font = `800 ${size}px system-ui, sans-serif`;
        const tw = ctx.measureText(label).width;
        ctx.textBaseline = 'middle';
        if (x1 - x0 > tw + 12) {
          ctx.fillStyle = past ? 'rgba(0,0,0,0.45)' : n.golden ? '#5A3E00' : '#fff';
          ctx.fillText(label, x0 + Math.max(6, barH * 0.3), y + 1);
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.75)';
          ctx.fillText(label, x0, y - barH / 2 - size * 0.6);
        }
        ctx.textBaseline = 'alphabetic';
      }
    }

    // The kid's voice trail.
    ctx.lineCap = 'round';
    ctx.lineWidth = little ? 9 : 6;
    for (let i = 1; i < trail.length; i++) {
      const a = trail[i - 1], b = trail[i];
      if (b.t - a.t > 0.12 || Math.abs(b.midi - a.midi) > 3) continue;
      const xa = this.x(a.t, t), xb = this.x(b.t, t);
      if (xb < 0) continue;
      ctx.strokeStyle = colorFor(b.verdict);
      ctx.beginPath(); ctx.moveTo(xa, this.y(a.midi)); ctx.lineTo(xb, this.y(b.midi)); ctx.stroke();
    }

    // The "now" line.
    const nx = this.nowX;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(nx, 0); ctx.lineTo(nx, h); ctx.stroke();
    ctx.setLineDash([]);

    // Where the voice is right now, with a hint to go higher or lower.
    if (current) {
      const y = this.y(current.midi);
      if (little && this.opts.character) {
        ctx.font = '44px system-ui, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(this.opts.character, nx, y);
        ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
      } else {
        ctx.fillStyle = colorFor(current.verdict);
        ctx.beginPath(); ctx.arc(nx, y, little ? 16 : 11, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke();
      }
      // The note the kid is singing right now, in a badge beside the dot (green when it's the bar's note).
      const sungLabel = names !== 'off' ? pitchLabel(current.midi, names) : '';
      if (sungLabel) {
        const size = little ? 30 : 24;
        ctx.font = `900 ${size}px system-ui, sans-serif`;
        const tw = ctx.measureText(sungLabel).width;
        const bx = nx - (little ? 34 : 24) - tw - 16, by = y - size * 0.75;
        const match = current.verdict === 'on' || (current.verdict === 'close' && Math.abs(current.diff ?? 9) < 0.5);
        ctx.fillStyle = match ? '#16A34A' : current.verdict === 'none' ? 'rgba(30,30,50,0.75)' : 'rgba(120,80,0,0.85)';
        roundRect(ctx, bx, by, tw + 16, size * 1.5, 10);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.textBaseline = 'middle';
        ctx.fillText(sungLabel, bx + 8, by + size * 0.77);
        ctx.textBaseline = 'alphabetic';
      }
      const close = current.verdict === 'close' && Math.abs(current.diff ?? 0) > 0.15;
      if (current.verdict === 'high' || current.verdict === 'low' || close) {
        const up = close ? (current.diff ?? 0) < 0 : current.verdict === 'low';
        ctx.fillStyle = close ? 'rgba(190, 242, 100, 0.7)' : '#FBBF24';
        ctx.font = `800 ${little ? 34 : 26}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(up ? '▲' : '▼', nx + (little ? 46 : 34), y + (up ? -10 : 26));
        ctx.textAlign = 'start';
      }
    }
  }
}

/** @param {TrailPoint['verdict']} v */
function colorFor(v) {
  return v === 'on' ? '#4ADE80' : v === 'close' ? '#BEF264' : v === 'none' ? 'rgba(255,255,255,0.55)' : '#FBBF24';
}

/**
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} x @param {number} y @param {number} w @param {number} h @param {number} r
 */
function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}
