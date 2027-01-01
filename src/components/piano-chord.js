import { LitElement, css, html, svg, nothing } from 'lit';
import { prettyChord } from '../instruments/guitar/fretboard.js';
import { ALL_KEYS, WHITE_COUNT, chordKeys, keyRect } from '../instruments/piano/keyboard.js';

/** Which keys to press for a chord, on a picture of the 25 keys, with right-hand finger numbers. */
export class PianoChord extends LitElement {
  static properties = { name: {}, size: { type: Number } };

  static styles = css`
    :host { display: inline-grid; justify-items: center; gap: 4px; color: inherit; }
    .name { font-weight: 900; line-height: 1; }
    svg { display: block; }
  `;

  constructor() {
    super();
    this.name = '';
    /** Width in px. */
    this.size = 240;
  }

  render() {
    if (!this.name) return nothing;
    const { keys, fingers } = chordKeys(this.name);
    const h = 62;
    return html`
      <div class="name" style="font-size:${Math.round(this.size * 0.12)}px">${prettyChord(this.name)}</div>
      <svg width=${this.size} viewBox="0 0 ${WHITE_COUNT * 16} ${h}" role="img" aria-label="${prettyChord(this.name)} chord keys">
        ${ALL_KEYS.map((k) => {
          const r = keyRect(k), i = keys.indexOf(k), kh = r.black ? h * 0.6 : h;
          const x = r.x * 16, w = r.w * 16, cy = r.black ? kh - 8 : h - 10;
          return svg`<rect x=${x + 0.5} y="0" width=${w - 1} height=${kh} rx="2" fill=${i >= 0 ? '#FBBF24' : r.black ? '#1A1430' : '#fff'} stroke="#4B4470" stroke-width="0.8" />
            ${i >= 0 ? svg`<text x=${x + w / 2} y=${cy + 4} text-anchor="middle" font-size="12" font-weight="900" fill="#3B2A00">${fingers[i]}</text>` : nothing}`;
        })}
      </svg>`;
  }
}
customElements.define('piano-chord', PianoChord);
