import { LitElement, css, html } from 'lit';
import { store, StoreController } from '../store';
import { shared } from '../styles';
import { routeTo, go } from '../router';
import { bestStars, defaultPlay, playKey, playLabel, playOptions, lessonPaths, INSTRUMENTS } from '../instruments/play.js';
import { LESSONS } from '../instruments/guitar/lessons.js';
import { STICKERS, currentStreak } from '../stickers.js';
import { hasTwoInputs } from '../device.js';
import { preloadSoundfont } from '../instruments/singing/soundfont.js';
import { groupBySection } from '../sections.js';

/** @typedef {import('../types').Kid} Kid */
/** @typedef {import('../types').Song} Song */

/** The songs one kid is allowed to sing, with the stars they've earned. */
export class SongList extends LitElement {
  static properties = { kid: { attribute: false }, choosing: { state: true }, shelf: { state: true } };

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
    .badges { display: flex; gap: 8px; min-width: 90px; justify-content: flex-end; }
    .badges button { min-height: 44px; padding: 6px 12px; font-weight: 800; }
    .fire { display: grid; place-items: center; padding: 0 12px; border-radius: 14px; background: #FFEDD5; color: #C2410C; font-weight: 900; font-size: 1.1rem; }
    .path { display: flex; gap: 12px; overflow-x: auto; padding: 4px 2px 10px; scroll-snap-type: x proximity; }
    .lesson {
      flex: 0 0 150px; scroll-snap-align: start; text-decoration: none; color: inherit; display: grid; gap: 4px;
      padding: 14px 10px; text-align: center; position: relative;
    }
    .lesson .step { position: absolute; top: 8px; left: 10px; font-weight: 900; font-size: 0.85rem; opacity: 0.6; }
    .lesson .emoji { font-size: 2.4rem; }
    .lesson .title { font-size: 0.95rem; }
    .lesson.next { border-color: var(--primary); box-shadow: 0 0 0 3px color-mix(in srgb, var(--primary) 30%, transparent); }
    .lesson.next .step { opacity: 1; color: var(--primary); }
    .lesson.locked { opacity: 0.45; filter: grayscale(0.8); pointer-events: none; }
    .lesson .tick { color: #16A34A; font-weight: 900; }
    .lessons-head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
    .lessons-head .muted { font-size: 0.9rem; }
    .shelf { padding: 24px; max-width: 520px; width: 100%; display: grid; gap: 14px; }
    .shelf .stickers { display: grid; grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 10px; }
    .sticker { display: grid; gap: 2px; text-align: center; padding: 10px 6px; border-radius: 14px; background: rgba(0,0,0,0.04); }
    .sticker .big { font-size: 2.2rem; }
    .sticker.no .big { filter: grayscale(1); opacity: 0.3; }
    .sticker .how { font-size: 0.8rem; }
  `];

  sc = new StoreController(this);

  constructor() {
    super();
    /** @type {Kid} */ this.kid = /** @type {any} */ (null);
    /** The song whose "how do you want to play it?" menu is open. @type {Song | null} */
    this.choosing = null;
    /** The sticker shelf is open. */
    this.shelf = false;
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
    const paths = lessonPaths(kid, LESSONS);
    const streak = currentStreak(kid.streak);
    return html`
      <div class="topbar">
        <a href="#/"><button class="bare">← Switch</button></a>
        <div class="who"><div class="face" style="background:${kid.color}">${kid.avatar}</div>${kid.name}</div>
        <div class="badges">
          ${streak ? html`<span class="fire" title="Days in a row">🔥 ${streak}</span>` : ''}
          <button @click=${() => { this.shelf = true; }} title="Your stickers">🏅 ${(kid.stickers ?? []).length}</button>
        </div>
      </div>
      <main>
        ${paths.map((p) => this.renderPath(p))}
        ${songs.length ? '' : html`<div class="card empty"><p class="muted">No songs yet. Ask a grown-up to pick some!</p></div>`}
        ${sections.map(([title, list]) => html`<section><h2>${title}</h2><div class="grid">${list.map((s) => this.tile(s))}</div></section>`)}
      </main>
      ${this.choosing ? this.renderChooser(this.choosing) : ''}
      ${this.shelf ? this.renderShelf() : ''}`;
  }

  /** One instrument's lessons, in order: passed ✓, the next one highlighted, later ones locked. @param {ReturnType<typeof lessonPaths>[number]} p */
  renderPath(p) {
    const passed = p.lessons.filter((l) => l.passed).length;
    const inst = INSTRUMENTS[p.instrument];
    return html`<section>
      <div class="lessons-head">
        <h2>${inst.emoji} ${inst.label} lessons</h2>
        <span class="muted">${passed === p.lessons.length ? 'All done! 🏆' : `${passed} of ${p.lessons.length} · get 3 ⭐ to open the next`}</span>
      </div>
      <div class="path">
        ${p.lessons.map(({ song, stars, passed: ok, open }) => {
          const play = playOptions(this.kid, song, this.device)[0];
          const cls = ok ? 'done' : open ? 'next' : 'locked';
          return html`<a class="lesson card ${cls}" href=${play ? routeTo('kid', this.kid.id, 'sing', song.id, playKey(play)) : '#'}
            aria-disabled=${open ? 'false' : 'true'} tabindex=${open ? 0 : -1}>
            <span class="step">${song.lesson?.step}</span>
            <div class="emoji">${open ? song.emoji ?? '🎸' : '🔒'}</div>
            <div class="title">${song.title}</div>
            <div class="stars">${ok ? html`<span class="tick">✓</span> ${'⭐'.repeat(stars)}` : stars ? '⭐'.repeat(stars) : ''}</div>
          </a>`;
        })}
      </div>
    </section>`;
  }

  /** Every sticker: earned ones bright, the rest grey with how to get them. */
  renderShelf() {
    const have = new Set(this.kid.stickers ?? []);
    return html`
      <div class="overlay" @click=${(/** @type {Event} */ e) => { if (e.target === e.currentTarget) this.shelf = false; }}>
        <div class="card shelf">
          <h2>🏅 ${this.kid.name}'s stickers</h2>
          <div class="stickers">
            ${STICKERS.map((st) => html`<div class="sticker ${have.has(st.id) ? '' : 'no'}">
              <span class="big">${st.emoji}</span><b>${st.name}</b>
              ${have.has(st.id) ? '' : html`<span class="how muted">${st.how}</span>`}
            </div>`)}
          </div>
          <button class="big primary" @click=${() => { this.shelf = false; }}>OK</button>
        </div>
      </div>`;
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
