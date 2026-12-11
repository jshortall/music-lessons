import { LitElement, css, html } from 'lit';
import { Microphone, DEFAULT_GATE } from '../instruments/singing/pitch.js';
import { audioContext } from '../instruments/singing/player.js';
import { noteName } from '../instruments/singing/song-model.js';

/** @typedef {import('../instruments/guitar/fretboard').Guitar} Guitar */

/** Within this many cents counts as in tune. */
const IN_TUNE = 8;

/**
 * A tuner: play one string at a time; it finds the nearest string and shows how far off it is.
 * Fires `close` when done.
 */
export class GuitarTuner extends LitElement {
  static properties = {
    guitar: { attribute: false },
    input: { attribute: false },
    string: { state: true },
    cents: { state: true },
    tuned: { state: true },
    error: { state: true },
  };

  static styles = css`
    :host { display: grid; gap: 14px; justify-items: center; width: 100%; }
    h2 { margin: 0; font-size: 1.6rem; }
    .strings { display: flex; gap: 8px; }
    .s { width: 48px; height: 48px; border-radius: 14px; display: grid; place-items: center; font-weight: 900; font-size: 1.3rem;
      background: var(--primary-soft, #EEE); color: var(--text, #222); border: 3px solid transparent; }
    .s.now { border-color: var(--primary, #7C5CF0); }
    .s.done { background: #22C55E; color: #fff; }
    .dial { position: relative; width: 100%; max-width: 320px; height: 44px; border-radius: 22px; background: linear-gradient(90deg, #FBBF24, #4ADE80 42%, #4ADE80 58%, #FBBF24); }
    .needle { position: absolute; top: -6px; width: 6px; height: 56px; border-radius: 3px; background: #1F1640; transform: translateX(-3px); transition: left 0.08s; }
    .say { font-size: 1.3rem; font-weight: 900; min-height: 1.6em; }
    .hint { font-size: 0.9rem; opacity: 0.75; text-align: center; }
    .error { color: #DC2626; }
  `;

  constructor() {
    super();
    /** @type {Guitar | null} */ this.guitar = null;
    /** How to open the guitar input. @type {{ deviceId?: string, echoCancellation?: boolean, gate?: number }} */
    this.input = {};
    /** Index of the string being tuned, or -1. */
    this.string = -1;
    /** @type {number | null} */ this.cents = null;
    /** @type {boolean[]} */ this.tuned = [];
    this.error = '';
    /** @type {Microphone | null} */ this.mic = null;
    this.raf = 0;
    this.inTuneSince = 0;
  }

  async connectedCallback() {
    super.connectedCallback();
    try {
      const mic = new Microphone();
      await mic.start(audioContext(), { ...this.input, gate: Math.min(this.input.gate ?? DEFAULT_GATE, DEFAULT_GATE) });
      if (!this.isConnected) { mic.stop(); return; }
      this.mic = mic;
      this.tick();
    } catch (e) {
      const err = /** @type {Error} */ (e);
      this.error = err.name === 'NotAllowedError' ? 'The microphone is blocked for this site.' : err.message;
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    cancelAnimationFrame(this.raf);
    this.mic?.stop();
    this.mic = null;
  }

  tick = () => {
    this.raf = requestAnimationFrame(this.tick);
    const g = this.guitar, mic = this.mic;
    if (!g || !mic) return;
    const midi = mic.read();
    if (midi == null) { this.cents = null; this.inTuneSince = 0; return; }
    // The string whose open note is nearest.
    let s = 0;
    g.strings.forEach((open, i) => { if (Math.abs(midi - open) < Math.abs(midi - g.strings[s])) s = i; });
    const cents = Math.round((midi - g.strings[s]) * 100);
    if (Math.abs(cents) > 350) { this.cents = null; return; }
    if (s !== this.string) this.inTuneSince = 0;
    this.string = s;
    this.cents = cents;
    if (Math.abs(cents) <= IN_TUNE) {
      this.inTuneSince ||= performance.now();
      if (performance.now() - this.inTuneSince > 700 && !this.tuned[s]) {
        const t = [...this.tuned]; t[s] = true; this.tuned = t;
      }
    } else this.inTuneSince = 0;
  };

  render() {
    const g = this.guitar;
    if (!g) return html``;
    const c = this.cents;
    const say = c == null ? 'Play one string' : Math.abs(c) <= IN_TUNE ? '✓ In tune!' : c < 0 ? 'Too low: tighten ▲' : 'Too high: loosen ▼';
    const left = c == null ? 50 : 50 + Math.max(-50, Math.min(50, c)) * 0.9;
    return html`
      <h2>Tune your ${g.label}</h2>
      <div class="strings">${g.strings.map((open, i) => html`
        <div class="s ${i === this.string && c != null ? 'now' : ''} ${this.tuned[i] ? 'done' : ''}" title=${noteName(open)}>${g.stringNames[i]}</div>`)}</div>
      <div class="dial"><div class="needle" style="left:${left}%"></div></div>
      <div class="say">${say}</div>
      ${this.error ? html`<p class="error">${this.error}</p>` : html`<p class="hint">Pluck each string and let it ring. Turn its tuning peg slowly until the needle sits in the middle.</p>`}
      <slot></slot>`;
  }
}
customElements.define('guitar-tuner', GuitarTuner);
