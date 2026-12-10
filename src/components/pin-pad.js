import { LitElement, css, html } from 'lit';
import { shared } from '../styles';

/**
 * A 4-digit PIN keypad. Fires `pin` with `detail` = the entered digits.
 */
export class PinPad extends LitElement {
  static properties = {
    heading: {},
    error: {},
    value: { state: true },
  };

  static styles = [shared, css`
    :host { display: grid; gap: 18px; justify-items: center; }
    .dots { display: flex; gap: 14px; }
    .dot { width: 18px; height: 18px; border-radius: 50%; border: 3px solid var(--primary); }
    .dot.on { background: var(--primary); }
    .keys { display: grid; grid-template-columns: repeat(3, 72px); gap: 12px; }
    .keys button { height: 64px; font-size: 1.5rem; border-radius: 18px; }
    .shake { animation: shake 0.35s; }
    @keyframes shake { 25% { transform: translateX(-8px); } 75% { transform: translateX(8px); } }
  `];

  constructor() {
    super();
    this.heading = 'Enter PIN';
    this.error = '';
    this.value = '';
    this.onKey = (/** @type {KeyboardEvent} */ e) => {
      if (/^\d$/.test(e.key)) this.press(e.key);
      else if (e.key === 'Backspace') this.value = this.value.slice(0, -1);
    };
  }

  connectedCallback() { super.connectedCallback(); window.addEventListener('keydown', this.onKey); }
  disconnectedCallback() { super.disconnectedCallback(); window.removeEventListener('keydown', this.onKey); }

  updated(/** @type {Map<string, unknown>} */ changed) {
    if (changed.has('error') && this.error) {
      this.value = '';
      const dots = this.renderRoot.querySelector('.dots');
      dots?.classList.remove('shake');
      void (/** @type {HTMLElement} */ (dots))?.offsetWidth;
      dots?.classList.add('shake');
    }
  }

  /** @param {string} d */
  press(d) {
    if (this.value.length >= 4) return;
    this.value += d;
    if (this.value.length === 4) {
      const pin = this.value;
      setTimeout(() => { this.value = ''; this.dispatchEvent(new CustomEvent('pin', { detail: pin })); }, 120);
    }
  }

  render() {
    return html`
      <h2>${this.heading}</h2>
      <div class="dots">${[0, 1, 2, 3].map((i) => html`<div class="dot ${i < this.value.length ? 'on' : ''}"></div>`)}</div>
      ${this.error ? html`<div class="error">${this.error}</div>` : ''}
      <div class="keys">
        ${['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => html`<button @click=${() => this.press(d)}>${d}</button>`)}
        <span></span>
        <button @click=${() => this.press('0')}>0</button>
        <button class="bare" @click=${() => { this.value = this.value.slice(0, -1); }} aria-label="Delete">⌫</button>
      </div>`;
  }
}
customElements.define('pin-pad', PinPad);
