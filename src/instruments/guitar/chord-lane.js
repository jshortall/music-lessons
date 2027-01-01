import { prettyChord } from './fretboard.js';

/** @typedef {import('../../types').Chord} Chord */

const PAST = 1.6;

/** Every beat from the first chord to the end of the last (song seconds). @param {Chord[]} chords @param {number} beat seconds per beat */
export function beatTimes(chords, beat) {
  if (!chords.length || !(beat > 0.15)) return [];
  const first = chords[0].t, last = chords[chords.length - 1];
  const end = last.t + last.dur;
  /** @type {number[]} */ const out = [];
  for (let k = 0; first + k * beat < end - 0.05; k++) out.push(first + k * beat);
  return out;
}
const AHEAD = 4.4;

/**
 * Chords scrolling by as big blocks, with a tick on every beat to strum on.
 * Used on its own (chords only) or as a strip above the singing lane (strum and sing).
 */
export class ChordLane {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {Chord[]} chords
   * @param {{ beat?: number, compact?: boolean, strum?: boolean, emoji?: string }} [opts] beat: seconds per beat, for strum ticks. strum: big ticks that light up when strummed in time.
   */
  constructor(canvas, chords, opts = {}) {
    this.canvas = canvas;
    this.ctx = /** @type {CanvasRenderingContext2D} */ (canvas.getContext('2d'));
    this.chords = chords;
    this.opts = opts;
    this.credit = new Float32Array(chords.length);
    /** Strum lesson: which beats were strummed in time (same order as beatTimes). @type {Uint8Array | null} */
    this.hits = null;
    this.w = 0; this.h = 0;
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

  /**
   * @param {number} t Song time.
   * @param {number} currentIndex Chord playing now (-1 before the first).
   * @param {{ name: string | null, right: boolean } | null} heard The chord the guitar is playing, if one is recognised.
   */
  draw(t, currentIndex, heard) {
    const { ctx, w, h } = this;
    if (!w || !h) return;
    ctx.clearRect(0, 0, w, h);
    const compact = !!this.opts.compact;
    const bandH = compact ? Math.min(h - 16, 64) : Math.min(h * 0.42, 120);
    const top = compact ? (h - bandH) / 2 : h * 0.12;

    // Strum ticks on every beat.
    const beat = this.opts.beat;
    if (beat && beat > 0.15) {
      const beats = beatTimes(this.chords, beat);
      const strum = !!this.opts.strum;
      for (let k = 0; k < beats.length; k++) {
        const bt = beats[k];
        if (bt < t - PAST - 0.2) continue;
        if (bt > t + AHEAD + 0.2) break;
        const x = this.x(bt, t);
        if (strum) {
          // Big beat dots: green when strummed in time, grey when missed.
          const hit = this.hits?.[k];
          ctx.fillStyle = hit ? '#4ADE80' : bt < t - 0.2 ? 'rgba(255,255,255,0.2)' : '#FBBF24';
          ctx.beginPath(); ctx.arc(x, top + bandH + 24, hit ? 13 : 10, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#1E1240';
          ctx.font = '900 13px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String((k % 4) + 1), x, top + bandH + 25);
          ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.35)';
          ctx.fillRect(x - 1, top + bandH + 6, 2, compact ? 6 : 12);
        }
      }
    }

    const t0 = t - PAST - 0.5, t1 = t + AHEAD + 0.5;
    for (let i = 0; i < this.chords.length; i++) {
      const c = this.chords[i];
      if (c.t + c.dur < t0) continue;
      if (c.t > t1) break;
      const x0 = this.x(c.t, t), x1 = this.x(c.t + c.dur, t);
      const past = c.t + c.dur < t;
      const active = i === currentIndex;
      ctx.beginPath();
      ctx.roundRect(x0 + 2, top, Math.max(8, x1 - x0 - 4), bandH, 16);
      ctx.fillStyle = past ? (this.credit[i] > 0.5 ? '#22C55E' : this.credit[i] > 0.15 ? '#84CC16' : 'rgba(255,255,255,0.18)')
        : active ? (heard?.right ? '#4ADE80' : '#A78BFA') : '#7C5CF0';
      ctx.fill();
      if (active) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.stroke(); }
      // The name stays readable at the left of the block, even when the block started off screen.
      const size = Math.round(bandH * 0.55);
      ctx.font = `900 ${size}px system-ui, sans-serif`;
      ctx.fillStyle = past ? 'rgba(0,0,0,0.45)' : '#fff';
      ctx.textBaseline = 'middle';
      const label = prettyChord(c.name);
      const tx = Math.max(x0 + 14, Math.min(this.nowX + 8, x1 - ctx.measureText(label).width - 14));
      if (x1 - x0 > ctx.measureText(label).width + 20) ctx.fillText(label, tx, top + bandH / 2 + 2);
      ctx.textBaseline = 'alphabetic';
    }

    const nx = this.nowX;
    ctx.strokeStyle = 'rgba(255,255,255,0.5)';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.moveTo(nx, 0); ctx.lineTo(nx, h); ctx.stroke();
    ctx.setLineDash([]);

    // What the guitar is playing, under the band.
    if (heard?.name && !compact) {
      const size = 26;
      const label = `${this.opts.emoji ?? '🎸'} ${prettyChord(heard.name)}`;
      ctx.font = `900 ${size}px system-ui, sans-serif`;
      const tw = ctx.measureText(label).width;
      const by = top + bandH + 26;
      ctx.fillStyle = heard.right ? '#16A34A' : 'rgba(150,100,0,0.9)';
      ctx.beginPath(); ctx.roundRect(nx - tw / 2 - 12, by, tw + 24, size * 1.45, 10); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(label, nx, by + size * 0.75);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
  }
}
