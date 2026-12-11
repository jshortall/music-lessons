import { LitElement, css, html, svg, nothing } from 'lit';
import { fingersFor, prettyChord, shapeFor } from '../instruments/guitar/fretboard.js';

/** @typedef {import('../instruments/guitar/fretboard').Guitar} Guitar */

/** Where to put the fingers for a chord: strings up and down, frets across, dots for fingers. */
export class ChordDiagram extends LitElement {
  static properties = { name: {}, guitar: { attribute: false }, size: { type: Number } };

  static styles = css`
    :host { display: inline-grid; justify-items: center; gap: 2px; color: inherit; }
    .name { font-weight: 900; font-size: calc(var(--size) * 0.28px); line-height: 1; }
    svg { display: block; }
    .none { font-size: 0.8rem; opacity: 0.7; max-width: 8em; text-align: center; }
  `;

  constructor() {
    super();
    this.name = '';
    /** @type {Guitar | null} */ this.guitar = null;
    this.size = 120;
  }

  render() {
    if (!this.guitar || !this.name) return nothing;
    const shape = shapeFor(this.name, this.guitar);
    const fingers = fingersFor(this.name, this.guitar);
    const n = this.guitar.strings.length;
    const frets = 4;
    const w = this.size * (n === 3 ? 0.62 : 0.9), h = this.size;
    const left = 12, right = w - 12, topY = 22, bottom = h - 6;
    const sx = (/** @type {number} */ s) => left + (s / (n - 1)) * (right - left);
    const fy = (/** @type {number} */ f) => topY + (f / frets) * (bottom - topY);
    const r = Math.min((right - left) / (n - 1), (bottom - topY) / frets) * 0.36;
    return html`
      <div class="name" style="--size:${this.size}">${prettyChord(this.name)}</div>
      ${shape ? html`<svg width=${w} height=${h} viewBox="0 0 ${w} ${h}" aria-label="${prettyChord(this.name)} chord">
        ${svg`<line x1=${left} x2=${right} y1=${topY} y2=${topY} stroke="currentColor" stroke-width="4" />`}
        ${[1, 2, 3, 4].map((f) => svg`<line x1=${left} x2=${right} y1=${fy(f)} y2=${fy(f)} stroke="currentColor" stroke-opacity="0.5" stroke-width="1.5" />`)}
        ${shape.map((_, s) => svg`<line x1=${sx(s)} x2=${sx(s)} y1=${topY} y2=${bottom} stroke="currentColor" stroke-opacity="0.8" stroke-width=${1 + (n - s) * 0.25} />`)}
        ${shape.map((fret, s) => fret < 0
          ? svg`<text x=${sx(s)} y=${topY - 7} text-anchor="middle" font-size="13" font-weight="800" fill="currentColor" opacity="0.7">✕</text>`
          : fret === 0
            ? svg`<circle cx=${sx(s)} cy=${topY - 11} r="5" fill="none" stroke="currentColor" stroke-width="2" />`
            : svg`<circle cx=${sx(s)} cy=${fy(fret - 0.5)} r=${r} fill="#FBBF24" />
              ${fingers?.[s] ? svg`<text x=${sx(s)} y=${fy(fret - 0.5) + r * 0.42} text-anchor="middle" font-size=${Math.round(r * 1.25)} font-weight="900" fill="#3B2A00">${fingers[s]}</text>` : nothing}`)}
      </svg>` : html`<div class="none">No easy shape: try ♯ ♭ to change key</div>`}`;
  }
}
customElements.define('chord-diagram', ChordDiagram);
