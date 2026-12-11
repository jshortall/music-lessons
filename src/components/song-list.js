import { LitElement, css, html } from 'lit';
import { store, StoreController } from '../store';
import { shared } from '../styles';
import { routeTo, go } from '../router';
import { bestStars, defaultPlay, playKey, playLabel, playOptions } from '../instruments/play.js';
import { hasTwoInputs } from '../device.js';
import { preloadSoundfont } from '../instruments/singing/soundfont.js';
import { groupBySection } from '../sections.js';

/** @typedef {import('../types').Kid} Kid */
/** @typedef {import('../types').Song} Song */

/** The songs one kid is allowed to sing, with the stars they've earned. */
export class SongList extends LitElement {
  static properties = { kid: { attribute: false }, choosing: { state: true } };

  static styles = [shared, css`
    :host { flex: 1; display: flex; flex-direction: column; }
    .topbar { justify-content: space-between; }
    .who { display: flex; align-items: center; gap: 12px; font-size: 1.5rem; font-weight: 800; }
    .face { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; font-size: 1.9rem; }
    main { padding: 8px max(16px, env(safe-area-inset-left)) 32px; display: grid; gap: 28px; }
    h2 { font-size: 1.3rem; margin-bottom: 12px; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 16px; }
    a.song {
      text-decoration: none; color: inherit; display: grid; gap: 6px; padding: 18px 14px; text-align: center;
      transition: transform 0.12s ease;
    }
    a.song:hover, a.song:focus-visible { transform: translateY(-3px); outline: none; border-color: var(--primary); }
    a.song:active { transform: scale(0.98); }
    .emoji { font-size: 3rem; line-height: 1.1; }
    .title { font-weight: 800; font-size: 1.05rem; }
    .artist { font-size: 0.85rem; }
    .stars { font-size: 1.1rem; letter-spacing: 2px; min-height: 1.4em; }
    .stars .dim { opacity: 0.25; filter: grayscale(1); }
    .empty { padding: 32px; text-align: center; }
    :host([little]) .grid { grid-template-columns: repeat(auto-fill, minmax(200px, 1fr)); }
    :host([little]) .emoji { font-size: 4.5rem; }
    .overlay { position: fixed; inset: 0; display: grid; place-items: center; padding: 20px; background: rgba(20, 14, 50, 0.55); backdrop-filter: blur(4px); z-index: 10; }
    .chooser { padding: 28px 24px; max-width: 420px; width: 100%; display: grid; gap: 12px; text-align: center; }
    .chooser h2 { font-size: 1.5rem; }
    .chooser button.big { width: 100%; justify-content: center; }
    .chooser button.last { border-color: var(--primary); }
    .how { font-size: 0.95rem; min-height: 1.3em; }
  `];

  sc = new StoreController(this);

  constructor() {
    super();
    /** @type {Kid} */ this.kid = /** @type {any} */ (null);
    /** The song whose "how do you want to play it?" menu is open. @type {Song | null} */
    this.choosing = null;
  }

  connectedCallback() {
    super.connectedCallback();
    void preloadSoundfont().catch(() => {});
    void import('./sing-screen.js'); // warm up the singing code too
  }

  willUpdate() {
    this.toggleAttribute('little', this.kid?.ageBand === 'little');
  }

  render() {
    const kid = this.kid;
    const songs = store.allSongs.filter((s) => kid.allowedSongIds.includes(s.id));
    const sections = groupBySection(songs, store.family)
      .filter((g) => g.songs.length)
      .map((g) => /** @type {const} */ ([g.id === 'warmup' ? 'Warm up' : g.name, g.songs]));
    return html`
      <div class="topbar">
        <a href="#/"><button class="bare">← Switch</button></a>
        <div class="who"><div class="face" style="background:${kid.color}">${kid.avatar}</div>${kid.name}</div>
        <span style="width:90px"></span>
      </div>
      <main>
        ${songs.length ? '' : html`<div class="card empty"><p class="muted">No songs yet. Ask a grown-up to pick some!</p></div>`}
        ${sections.map(([title, list]) => html`<section><h2>${title}</h2><div class="grid">${list.map((s) => this.tile(s))}</div></section>`)}
      </main>
      ${this.choosing ? this.renderChooser(this.choosing) : ''}`;
  }

  get device() { return { twoInputs: hasTwoInputs() }; }

  /** Instruments, notes or chords, singing along: shown when a kid has more than one way to play a song. @param {Song} song */
  renderChooser(song) {
    const kid = this.kid;
    const options = playOptions(kid, song, this.device);
    const last = playKey(defaultPlay(kid, song, this.device));
    return html`
      <div class="overlay" @click=${(/** @type {Event} */ e) => { if (e.target === e.currentTarget) this.choosing = null; }}>
        <div class="card chooser">
          <div class="emoji">${song.emoji ?? '🎵'}</div>
          <h2>${song.title}</h2>
          <p class="muted how">How do you want to play it?</p>
          ${options.map((p) => html`<button class="big ${playKey(p) === last ? 'primary last' : ''}" @click=${() => this.open(song, playKey(p))}>${playLabel(p)}</button>`)}
          <button class="bare" @click=${() => { this.choosing = null; }}>Cancel</button>
        </div>
      </div>`;
  }

  /** @param {Song} song @param {string} play */
  open(song, play) {
    this.choosing = null;
    store.setPlay(this.kid.id, song.id, play).catch((e) => console.warn('Could not save the choice', e));
    go(routeTo('kid', this.kid.id, 'sing', song.id, play));
  }

  /** @param {Song} s */
  tile(s) {
    const best = bestStars(this.kid, s.id);
    const options = playOptions(this.kid, s, this.device);
    const one = options.length === 1 ? playKey(options[0]) : null;
    return html`
      <a class="song card" href=${routeTo('kid', this.kid.id, 'sing', s.id, ...(one ? [one] : []))}
        @click=${(/** @type {MouseEvent} */ e) => { if (!one) { e.preventDefault(); this.choosing = s; } }}>
        <div class="emoji">${s.emoji ?? '🎵'}</div>
        <div class="title">${s.title}</div>
        ${s.artist && this.kid.ageBand !== 'little' ? html`<div class="artist muted">${s.artist}</div>` : ''}
        <div class="stars" aria-label="${best} stars">
          ${best ? [1, 2, 3, 4, 5].map((i) => html`<span class=${i <= best ? '' : 'dim'}>⭐</span>`) : ''}
        </div>
      </a>`;
  }
}
customElements.define('song-list', SongList);
