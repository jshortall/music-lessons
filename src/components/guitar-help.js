import { LitElement, css, html, svg, nothing } from 'lit';
import './chord-diagram.js';

/** @typedef {import('../instruments/guitar/fretboard').Guitar} Guitar */
/** @typedef {{ title: string, art: unknown, text: unknown, light?: boolean }} Step */ // light: the picture sits on the white panel

const PURPLE = '#7C5CF0', GREEN = '#22C55E', GOLD = '#E8B526', BG = '#1F1640';

/**
 * A short picture-by-picture tutorial: how to read the guitar tab lane, or the chord lane and finger charts.
 * Fires `close`.
 */
export class GuitarHelp extends LitElement {
  static properties = {
    guitar: { attribute: false },
    mode: {},
    sings: { type: Boolean },
    chord: {},
    step: { state: true },
  };

  static styles = css`
    :host { display: grid; gap: 14px; justify-items: center; text-align: center; width: 100%; }
    h2 { margin: 0; font-size: 1.5rem; }
    .art { width: 100%; max-width: 380px; border-radius: 16px; background: #1F1640; color: #fff; padding: 12px; box-sizing: border-box; display: grid; place-items: center; min-height: 150px; }
    .art.light { background: none; color: inherit; padding: 0; }
    svg { width: 100%; height: auto; display: block; }
    p { margin: 0; font-size: 1.02rem; line-height: 1.45; }
    .dots { display: flex; gap: 6px; }
    .dots span { width: 9px; height: 9px; border-radius: 50%; background: #DDD6FE; }
    .dots span.on { background: #7C5CF0; }
    .row { display: flex; gap: 10px; justify-content: center; flex-wrap: wrap; }
    button {
      font: inherit; font-weight: 800; font-size: 1.05rem; min-height: 48px; padding: 8px 20px; border-radius: 14px; cursor: pointer;
      border: 2px solid #E4DEFF; background: #fff; color: #2A2350;
    }
    button.primary { background: #7C5CF0; border-color: #5B3FD0; color: #fff; }
    .legend { display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; text-align: left; align-items: center; font-size: 0.98rem; }
    .legend b { font-size: 1.2rem; text-align: center; }
    .chip { display: inline-block; width: 18px; height: 18px; border-radius: 6px; vertical-align: middle; }
  `;

  constructor() {
    super();
    /** @type {Guitar | null} */ this.guitar = null;
    /** @type {'notes' | 'chords'} */ this.mode = 'notes';
    this.sings = false;
    /** A chord from the song, for the finger-chart example. */
    this.chord = 'G';
    this.step = 0;
  }

  /** Shown in the "your turn" picture. */
  get emoji() { return '🎸'; }

  close() { this.dispatchEvent(new Event('close')); }

  /** Strings as lines, thinnest at the top, with their names. @param {(y: (s: number) => number) => unknown} [extra] */
  strings(extra) {
    const g = /** @type {Guitar} */ (this.guitar);
    const n = g.strings.length, h = n === 3 ? 120 : 170;
    const y = (/** @type {number} */ s) => 18 + ((n - 1 - s) / Math.max(1, n - 1)) * (h - 36);
    return svg`<svg viewBox="0 0 360 ${h}">
      ${g.strings.map((_, s) => svg`
        <line x1="34" x2="350" y1=${y(s)} y2=${y(s)} stroke="rgba(255,255,255,0.45)" stroke-width=${1 + (n - s) * 0.5} />
        <text x="12" y=${y(s) + 5} fill="#fff" font-size="15" font-weight="800">${g.stringNames[s]}</text>`)}
      ${extra ? extra(y) : nothing}
    </svg>`;
  }

  /** A note bar like the ones in the lane. @param {number} x @param {number} y @param {string} fret @param {string} name @param {string} fill @param {boolean} [now] */
  bar(x, y, fret, name, fill, now = false) {
    return svg`
      <rect x=${x} y=${y - 15} width="78" height="30" rx="13" fill=${fill} stroke=${now ? '#fff' : 'none'} stroke-width="3" />
      <text x=${x + 11} y=${y + 8} fill="#fff" font-size="22" font-weight="900">${fret}</text>
      <text x=${x + 30} y=${y + 6} fill="#fff" font-size="14" font-weight="700">${name}</text>
      ${+fret >= 1 && +fret <= 4 ? svg`<circle cx=${x + 64} cy=${y} r="10" fill="#FBBF24" /><text x=${x + 64} y=${y + 5} text-anchor="middle" fill="#3B2A00" font-size="13" font-weight="900">${fret}</text>` : ''}`;
  }

  /** The fretting hand with its fingers numbered, as on the bars and the chord charts. */
  hand() {
    const fingers = [[1, 'pointer', 78], [2, 'middle', 148], [3, 'ring', 218], [4, 'pinkie', 288]];
    return svg`<svg viewBox="0 0 360 110">
      ${fingers.map(([n, name, x]) => svg`
        <circle cx=${x} cy="40" r="22" fill="#FBBF24" />
        <text x=${x} y="49" text-anchor="middle" fill="#3B2A00" font-size="26" font-weight="900">${n}</text>
        <text x=${x} y="90" text-anchor="middle" fill="currentColor" font-size="15" font-weight="700">${name}</text>`)}
    </svg>`;
  }

  /** The "Wait for me" step, shown for notes and chords alike. @returns {Step} */
  waitStep() {
    return {
      title: 'Wait for me',
      art: svg`<svg viewBox="0 0 360 90">
        <rect x="70" y="18" width="220" height="54" rx="16" fill="rgba(20,14,50,0.85)" stroke="#FBBF24" stroke-width="2" />
        <text x="180" y="53" text-anchor="middle" fill="#fff" font-size="20" font-weight="900">${this.emoji} Your turn!</text>
      </svg>`,
      text: html`<p>With <b>⏯ Wait: on</b> (at the top), the song stops at each ${this.mode === 'chords' ? 'chord' : 'note'} until you play it, so you can take your time. When it gets easy, turn it off and play along in time.</p>`,
    };
  }

  nowLine(x = 120, h = 170) {
    return svg`<line x1=${x} x2=${x} y1="0" y2=${h} stroke="rgba(255,255,255,0.7)" stroke-width="2" stroke-dasharray="6 6" />`;
  }

  /** @returns {Step[]} */
  notesSteps() {
    const g = /** @type {Guitar} */ (this.guitar);
    const n = g.strings.length;
    const top = g.stringNames[n - 1], bottom = g.stringNames[0];
    // Example notes: an open string and a fretted one, on real strings of this instrument.
    const s1 = n - 2, s2 = n === 3 ? 0 : 2;
    const h = n === 3 ? 120 : 170;
    return [
      {
        title: 'Each line is a string',
        art: this.strings(),
        text: html`<p>The lines are the ${n} strings of your ${g.label}. The <b>top</b> line is the thinnest string (${top}), the one nearest the floor when you hold it. The <b>bottom</b> line is the ${n === 3 ? 'G' : 'thickest'} string (${bottom}).</p>`,
      },
      {
        title: 'The number is the fret',
        art: this.strings((y) => svg`${this.bar(60, y(s1), '0', g.stringNames[s1], PURPLE)}${this.bar(200, y(s2), '3', noteOn(g, s2, 3), PURPLE)}`),
        text: html`<p>A note sits on the string to play. The big number says which fret to press: <b>3</b> means put a finger just behind the 3rd fret. <b>0</b> means play the string open, with no finger. The small letter is the note's name, and the <b style="color:#B45309">gold circle</b> says which finger to use.</p>`,
      },
      {
        title: 'Finger numbers',
        light: true,
        art: this.hand(),
        text: html`<p>Your fingers have numbers: <b>1</b> is your pointer, <b>2</b> middle, <b>3</b> ring and <b>4</b> pinkie. Near the top of the neck, use the finger with the same number as the fret: fret 2 → finger 2.</p>`,
      },
      {
        title: 'Play it at the dotted line',
        art: this.strings((y) => svg`
          ${this.nowLine(130, h)}
          ${this.bar(20, y(s1), '0', g.stringNames[s1], GREEN)}
          ${this.bar(108, y(s2), '3', noteOn(g, s2, 3), '#A78BFA', true)}
          ${this.bar(240, y(s1), '1', noteOn(g, s1, 1), GOLD)}
          <text x="352" y=${h - 4} text-anchor="end" fill="rgba(255,255,255,0.7)" font-size="13" font-weight="700">← moving</text>`),
        text: html`<div class="legend">
          <span class="chip" style="background:#A78BFA;outline:3px solid #fff"></span><span>White outline: play this one <b>now</b></span>
          <span class="chip" style="background:${PURPLE}"></span><span>Coming next</span>
          <span class="chip" style="background:${GOLD}"></span><span>Star note: counts double</span>
          <span class="chip" style="background:${GREEN}"></span><span>You got it!</span>
        </div>`,
      },
      {
        title: 'The app listens',
        art: svg`<svg viewBox="0 0 360 120">
          <rect x="70" y="10" width="64" height="40" rx="10" fill="#16A34A" /><text x="102" y="38" text-anchor="middle" fill="#fff" font-size="24" font-weight="900">C</text>
          <text x="102" y="74" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">the right note</text>
          <rect x="210" y="10" width="64" height="40" rx="10" fill="rgba(150,100,0,0.95)" /><text x="242" y="38" text-anchor="middle" fill="#fff" font-size="24" font-weight="900">B</text>
          <text x="292" y="38" fill="#FBBF24" font-size="24" font-weight="900">▲</text>
          <text x="242" y="74" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">go a bit higher</text>
        </svg>`,
        text: html`<p>At the top of the dotted line you see the note you're playing. <b>Green</b> means it's right. <b>▲</b> means go higher (one fret up, toward the body); <b>▼</b> means go lower. Too fast? Use 🐢 to slow the song down.</p>`,
      },
      this.waitStep(),
    ];
  }

  /** @returns {Step[]} */
  chordSteps() {
    const g = /** @type {Guitar} */ (this.guitar);
    const block = (/** @type {number} */ x, /** @type {string} */ name, /** @type {string} */ fill, now = false) => svg`
      <rect x=${x} y="20" width="110" height="56" rx="12" fill=${fill} stroke=${now ? '#fff' : 'none'} stroke-width="3" />
      <text x=${x + 16} y="60" fill="#fff" font-size="30" font-weight="900">${name}</text>`;
    /** @type {Step[]} */
    const steps = [
      {
        title: 'Each block is a chord',
        art: svg`<svg viewBox="0 0 360 120">
          ${block(4, 'G', GREEN)}${block(118, 'C', '#A78BFA', true)}${block(232, 'D', PURPLE)}
          ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((k) => svg`<rect x=${10 + k * 29} y="84" width="2" height="12" fill="rgba(255,255,255,0.5)" />`)}
          ${this.nowLine(150, 120)}
        </svg>`,
        text: html`<p>Chords slide toward the dotted line. When one reaches it, <b>strum</b> it, and keep strumming on the little ticks underneath (one strum per tick) until the next chord comes.</p>`,
      },
      {
        title: 'The finger chart',
        light: true,
        art: html`<div class="row" style="align-items:center">
          <chord-diagram .name=${this.chord} .guitar=${g} .size=${130}></chord-diagram>
          <div class="legend">
            <b style="color:#FBBF24">●</b><span>Put a finger here</span>
            <b>○</b><span>Play this string open</span>
            <b>✕</b><span>Don't play this string</span>
          </div>
        </div>`,
        text: html`<p>The lines going down are the strings: the thickest string on the left. The lines across are the frets, starting at the top of the neck. The number in each dot is the finger: <b>1</b> pointer, <b>2</b> middle, <b>3</b> ring, <b>4</b> pinkie. <b>○</b> means play the string open; <b>✕</b> means don't play it. The big chart is the chord now; the small one is the chord coming next.</p>`,
      },
      {
        title: 'The app listens',
        art: svg`<svg viewBox="0 0 360 120">
          ${block(20, 'C', '#4ADE80', true)}
          <rect x="160" y="30" width="96" height="40" rx="10" fill="#16A34A" /><text x="208" y="58" text-anchor="middle" fill="#fff" font-size="22" font-weight="900">🎸 C</text>
          <text x="208" y="96" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">the chord it hears</text>
        </svg>`,
        text: html`<p>When it hears the right chord, the block turns <b>green</b>. Under the blocks you can see which chord it hears. Played chords stay green afterward, so you can see how you did. Too fast? Use 🐢 to slow the song down.</p>`,
      },
    ];
    if (!this.sings) steps.push(this.waitStep());
    if (this.sings) {
      steps.push({
        title: 'Sing along too',
        art: svg`<svg viewBox="0 0 360 120">
          <rect x="40" y="40" width="120" height="22" rx="11" fill=${PURPLE} /><rect x="180" y="20" width="120" height="22" rx="11" fill=${PURPLE} />
          <path d="M 20 80 Q 70 55 110 52 T 200 32" stroke="#4ADE80" stroke-width="6" fill="none" stroke-linecap="round" />
        </svg>`,
        text: html`<p>The chords are in the strip at the top. Below them, the bars are the tune to sing: your voice draws a line, green when you're on the note. Both your playing and your singing get points.</p>`,
      });
    }
    return steps;
  }

  render() {
    return this.guitar ? this.renderSteps() : nothing;
  }

  renderSteps() {
    const steps = this.mode === 'chords' ? this.chordSteps() : this.notesSteps();
    const i = Math.min(this.step, steps.length - 1);
    const s = steps[i];
    return html`
      <h2>${s.title}</h2>
      <div class="art ${s.light ? 'light' : ''}">${s.art}</div>
      ${s.text}
      <div class="dots">${steps.map((_, k) => html`<span class=${k === i ? 'on' : ''}></span>`)}</div>
      <div class="row">
        ${i > 0 ? html`<button @click=${() => { this.step = i - 1; }}>← Back</button>` : nothing}
        ${i < steps.length - 1
          ? html`<button class="primary" @click=${() => { this.step = i + 1; }}>Next →</button>`
          : html`<button class="primary" @click=${this.close}>Got it!</button>`}
      </div>
      ${i < steps.length - 1 ? html`<button style="border:none;background:none;min-height:0;font-size:0.9rem" @click=${this.close}>Close</button>` : nothing}`;
  }
}
customElements.define('guitar-help', GuitarHelp);

const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
/** Note name at a fret on a string. @param {Guitar} g @param {number} s @param {number} fret */
const noteOn = (g, s, fret) => NAMES[(g.strings[s] + fret) % 12];
