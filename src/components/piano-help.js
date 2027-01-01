import { html, svg } from 'lit';
import { GuitarHelp } from './guitar-help.js';
import { ALL_KEYS, keyRect } from '../instruments/piano/keyboard.js';
import './piano-chord.js';

/** @typedef {import('./guitar-help').Step} Step */

/** The same kind of tutorial, for the piano: falling notes, finger numbers, and chords. Fires `close`. */
export class PianoHelp extends GuitarHelp {
  get emoji() { return '🎹'; }

  /** The keyboard, with some keys coloured and numbered. @param {Record<number, [string, string]>} marks @param {unknown} [above] */
  keys(marks, above) {
    return svg`<svg viewBox="0 0 360 150">
      ${above ?? ''}
      ${ALL_KEYS.map((k) => {
        const r = keyRect(k), m = marks[k], h = r.black ? 42 : 70;
        return svg`<rect x=${r.x * 24 + 0.5} y="76" width=${r.w * 24 - 1} height=${h} rx="3" fill=${m?.[0] ?? (r.black ? '#0F0A24' : '#fff')} stroke="#4B4470" />
          ${m ? svg`<text x=${(r.x + r.w / 2) * 24} y=${76 + h - 10} text-anchor="middle" font-size="16" font-weight="900" fill="#3B2A00">${m[1]}</text>` : ''}`;
      })}</svg>`;
  }

  /** @returns {Step[]} */
  notesSteps() {
    const gold = '#FBBF24';
    return [
      {
        title: 'These are your keys',
        art: this.keys({ 48: [gold, 'C'], 60: [gold, 'C'], 72: [gold, 'C'] }),
        text: html`<p>The picture is your keyboard. Every <b>C</b> is just left of a group of <b>two</b> black keys. The one in the middle, with the purple dot, is where your right thumb starts.</p>`,
      },
      {
        title: 'Five fingers, five keys',
        art: this.keys({ 60: [gold, '1'], 62: [gold, '2'], 64: [gold, '3'], 65: [gold, '4'], 67: [gold, '5'] }),
        text: html`<p>Your fingers have numbers: the thumb is <b>1</b> and the pinkie is <b>5</b>. Put your right hand on C D E F G, one finger on each key. On your left hand the thumb is 1 too.</p>`,
      },
      {
        title: 'Press when the bar lands',
        art: this.keys({ 64: [gold, '3'] }, svg`
          <rect x="217" y="36" width="22" height="38" rx="6" fill="#7C5CF0" stroke="#fff" stroke-width="2" />
          <rect x="193" y="4" width="22" height="30" rx="6" fill="#7C5CF0" /><text x="260" y="40" font-size="20" fill="#fff">↓</text>`),
        text: html`<p>Bars fall onto the keys. When a bar touches its key, press it. The key turns <b>gold</b> just before, with the finger to use. A long bar is a long note. Press again for each new bar, even on the same key.</p>`,
      },
      {
        title: 'Right or not?',
        art: this.keys({ 60: ['#4ADE80', '✓'], 65: ['#FB923C', '✗'], 69: ['#38BDF8', '🎧'] }),
        text: html`<p><b>Green</b>: that's the right key! <b>Orange</b>: a different key. <b>Blue</b>: the app is playing, so listen and watch. Too fast? Use 🐢 to slow the song down.</p>`,
      },
      this.waitStep(),
    ];
  }

  /** @returns {Step[]} */
  chordSteps() {
    return [
      {
        title: 'A chord is keys together',
        light: true,
        art: html`<piano-chord .name=${this.chord} .size=${320}></piano-chord>`,
        text: html`<p>Press all the gold keys at the same time. The numbers are the fingers of your right hand. You can play it higher or lower on the keyboard, or with your left hand: it still counts.</p>`,
      },
      {
        title: 'Hold it at the dotted line',
        art: svg`<svg viewBox="0 0 360 110">
          <rect x="130" y="24" width="120" height="56" rx="12" fill="#4ADE80" stroke="#fff" stroke-width="3" /><text x="148" y="64" fill="#fff" font-size="30" font-weight="900">C</text>
          <rect x="256" y="24" width="100" height="56" rx="12" fill="#7C5CF0" /><text x="272" y="64" fill="#fff" font-size="30" font-weight="900">G</text>
          ${this.nowLine(140, 110)}</svg>`,
        text: html`<p>Chords slide toward the dotted line. When one gets there, press it and <b>hold</b> it until the next one comes. The block turns <b>green</b> when all the keys are right.</p>`,
      },
      this.waitStep(),
    ];
  }

  render() { return this.renderSteps(); }
}
customElements.define('piano-help', PianoHelp);
