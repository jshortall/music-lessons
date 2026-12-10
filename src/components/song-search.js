import { LitElement, css, html, nothing } from 'lit';
import { api } from '../firebase';
import { shared } from '../styles';

/** @typedef {import('../firebase').SearchHit} SearchHit */

/**
 * Find songs to add.
 * - UltraStar: searches usdb.animux.de through a Cloud Function (with the parent's USDB account).
 * - Karaoke MIDI: there's no karaoke MIDI site that can be searched from a server (BitMidi blocks it with a bot
 *   check, and most of its files have no lyrics), so this opens a web search; drop the downloaded file below.
 * Fires `import-file` with `{ bytes, fileName }` when a song is picked.
 */
export class SongSearch extends LitElement {
  static properties = {
    source: { state: true },
    query: { state: true },
    hits: { state: true },
    busy: { state: true },
    fetching: { state: true },
    error: { state: true },
    configured: { state: true },
    searched: { state: true },
  };

  static styles = [shared, css`
    section.card { padding: 20px; display: grid; gap: 14px; }
    .tabs { display: flex; gap: 6px; }
    .tabs button.active { background: var(--primary); color: #fff; border-color: var(--primary-dark); }
    form { display: flex; gap: 8px; }
    form input { flex: 1; min-width: 0; }
    ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; max-height: 420px; overflow: auto; }
    li { display: flex; align-items: center; gap: 12px; padding: 8px 4px; border-bottom: 2px solid var(--card-border); }
    li:last-child { border-bottom: none; }
    .t { font-weight: 700; }
    .hint { font-size: 0.9rem; }
    code { background: var(--bg); padding: 1px 6px; border-radius: 6px; font-size: 0.85rem; }
    ol { margin: 0; padding-left: 20px; display: grid; gap: 6px; }
  `];

  constructor() {
    super();
    /** @type {'ultrastar' | 'midi'} */ this.source = 'ultrastar';
    this.query = '';
    /** @type {SearchHit[]} */ this.hits = [];
    this.busy = false;
    /** @type {string | null} */ this.fetching = null;
    this.error = '';
    /** @type {boolean | null} */ this.configured = null;
    this.searched = false;
  }

  /** @param {Event} e */
  async search(e) {
    e.preventDefault();
    const q = this.query.trim();
    if (q.length < 2) return;
    if (this.source === 'midi') {
      const url = `https://www.google.com/search?q=${encodeURIComponent(`${q} karaoke midi .kar download`)}`;
      window.open(url, '_blank', 'noopener');
      return;
    }
    this.busy = true;
    this.error = '';
    try {
      const res = await api.searchUltrastar({ query: q });
      this.configured = res.configured;
      this.hits = res.hits;
      this.searched = true;
    } catch (err) {
      this.error = /** @type {Error} */ (err).message;
    } finally {
      this.busy = false;
    }
  }

  /** @param {SearchHit} hit */
  async pick(hit) {
    this.fetching = hit.id;
    this.error = '';
    try {
      const { text, fileName } = await api.fetchUltrastar({ id: hit.id });
      const bytes = /** @type {ArrayBuffer} */ (new TextEncoder().encode(text).buffer);
      this.dispatchEvent(new CustomEvent('import-file', { detail: { bytes, fileName }, bubbles: true, composed: true }));
    } catch (err) {
      this.error = /** @type {Error} */ (err).message;
    } finally {
      this.fetching = null;
    }
  }

  render() {
    const us = this.source === 'ultrastar';
    return html`
      <section class="card">
        <h3>Find songs</h3>
        <div class="tabs">
          <button class=${us ? 'active' : ''} @click=${() => { this.source = 'ultrastar'; }}>UltraStar songs</button>
          <button class=${us ? '' : 'active'} @click=${() => { this.source = 'midi'; }}>Karaoke MIDI</button>
        </div>
        <p class="muted hint">${us
          ? 'Fan-made sing-along charts for pop, Disney and more, from usdb.animux.de. You add the song\'s MP3 from your own music (or a piano plays the tune).'
          : 'Opens a web search for karaoke MIDI (.kar) files in a new tab. Download one, then drop it in "Add from files" below. It plays with its own backing music.'}</p>
        <form @submit=${this.search}>
          <input type="search" placeholder=${us ? 'Song or artist, e.g. Let It Go' : 'Song name, e.g. You Are My Sunshine'}
            .value=${this.query} @input=${(/** @type {Event} */ e) => { this.query = /** @type {HTMLInputElement} */ (e.target).value; }}>
          <button class="primary" ?disabled=${this.busy || this.query.trim().length < 2}>${this.busy ? 'Searching…' : us ? 'Search' : 'Search the web ↗'}</button>
        </form>
        ${this.error ? html`<div class="error">${this.error}</div>` : nothing}
        ${us ? this.renderUltrastar() : nothing}
      </section>`;
  }

  renderUltrastar() {
    if (this.configured === false) {
      return html`
        <div class="hint">
          <p><strong>Set up UltraStar search once:</strong></p>
          <ol>
            <li>Make a free account at <a href="https://usdb.animux.de/?link=register" target="_blank" rel="noopener">usdb.animux.de</a> (the site needs one to download songs).</li>
            <li>Save the login for the app's server:<br>
              <code>firebase functions:secrets:set USDB_USER</code> and <code>firebase functions:secrets:set USDB_PASSWORD</code>,
              then deploy the functions. (Locally: put both in <code>functions/.secret.local</code>.)</li>
          </ol>
          <p class="muted">Or download .txt files from the site yourself and drop them below.</p>
        </div>`;
    }
    if (!this.searched) return nothing;
    if (!this.hits.length) return html`<p class="muted">No songs found. Try fewer words, or just the artist.</p>`;
    return html`<ul>${this.hits.map((h) => html`
      <li>
        <div class="grow"><div class="t">${h.title}</div><div class="muted hint">${h.artist}${h.detail ? ` · ${h.detail}` : ''}</div></div>
        <button ?disabled=${!!this.fetching} @click=${() => this.pick(h)}>${this.fetching === h.id ? 'Getting…' : 'Preview'}</button>
      </li>`)}</ul>`;
  }
}
customElements.define('song-search', SongSearch);
