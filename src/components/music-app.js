import { LitElement, css, html } from 'lit';
import { onAuthStateChanged } from 'firebase/auth';
import { auth, logOut, signIn, signInTestUser, usingEmulators } from '../firebase';
import { store, StoreController } from '../store';
import { shared } from '../styles';
import { go, parseRoute } from '../router';
import { defaultPlay, parsePlay, playKey, playOptions } from '../instruments/play.js';
import { hasTwoInputs } from '../device.js';
import './kid-picker.js';
import './song-list.js';

/** @typedef {import('firebase/auth').User} User */

/**
 * Routes (in the URL hash, so the browser's back button works on phones and tablets):
 *   #/                         kid picker
 *   #/kid/<kidId>              that kid's songs
 *   #/kid/<kidId>/sing/<song>[/<play>]  singing or playing (play: "voice", "guitar", "loog-chords", "guitar-chords-sing"…)
 *   #/parent[/<tab>]           parent area (PIN locked)
 */
export class MusicApp extends LitElement {
  static properties = {
    user: { state: true },
    authReady: { state: true },
    route: { state: true },
    error: { state: true },
  };

  static styles = [shared, css`
    :host { min-height: 100vh; min-height: 100dvh; display: flex; flex-direction: column; }
    .center { flex: 1; display: grid; place-items: center; padding: 24px; text-align: center; }
    .welcome { max-width: 460px; padding: 40px 32px; display: grid; gap: 18px; justify-items: center; }
    .logo { font-size: 4rem; }
    h1 { font-size: 2rem; }
    .spinner { font-size: 3rem; animation: bob 1s ease-in-out infinite alternate; }
    @keyframes bob { to { transform: translateY(-10px); } }
    footer { text-align: center; padding: 16px; }
  `];

  sc = new StoreController(this);

  constructor() {
    super();
    /** @type {User | null} */ this.user = null;
    this.authReady = false;
    this.route = parseRoute();
    /** @type {string} */ this.error = '';
    onAuthStateChanged(auth, (user) => {
      this.user = user;
      this.authReady = true;
      if (user) store.start(user.uid); else store.stop();
    });
    window.addEventListener('hashchange', () => { this.route = parseRoute(); });
  }

  async signIn() {
    this.error = '';
    try { await signIn(); } catch (e) { this.error = /** @type {Error} */ (e).message; }
  }

  render() {
    if (!this.authReady) return this.spinner();
    if (!this.user) return this.renderSignIn();
    if (!store.ready) return this.spinner();
    const r = this.route;
    if (r.name === 'parent') {
      if (!customElements.get('parent-area')) { void import('./parent-area.js').then(() => this.requestUpdate()); return this.spinner(); }
      return html`<parent-area .tab=${r.tab ?? 'kids'} @sign-out=${() => logOut()}></parent-area>`;
    }
    if (r.name === 'kid' || r.name === 'sing') {
      const kid = store.kid(r.kidId);
      if (!kid) { go('#/'); return html``; }
      if (r.name === 'sing') {
        const song = store.song(r.songId);
        // Lessons are open to everyone who plays their instrument; songs need a grown-up's tick.
        if (!song || !(song.lesson || kid.allowedSongIds.includes(song.id))) { go(`#/kid/${encodeURIComponent(kid.id)}`); return html``; }
        if (!customElements.get('sing-screen')) { void import('./sing-screen.js').then(() => this.requestUpdate()); return this.spinner(); }
        // Only ways this kid may play this song; anything else (an old link, a setting turned off) falls back.
        const device = { twoInputs: hasTwoInputs() };
        const asked = parsePlay(r.play);
        const play = asked && playOptions(kid, song, device).some((p) => playKey(p) === playKey(asked)) ? asked : defaultPlay(kid, song, device);
        if (!play) { go(`#/kid/${encodeURIComponent(kid.id)}`); return html``; }
        return html`<sing-screen .kid=${kid} .song=${song} .play=${play}></sing-screen>`;
      }
      return html`<song-list .kid=${kid}></song-list>`;
    }
    return html`<kid-picker></kid-picker>`;
  }

  spinner() {
    return html`<div class="center"><div class="spinner">🎵</div></div>`;
  }

  renderSignIn() {
    return html`
      <div class="center">
        <div class="card welcome">
          <div class="logo">🎤</div>
          <h1>Music Lessons</h1>
          <p class="muted">Sing along and watch your voice hit the notes. A grown-up signs in once on this device.</p>
          <button class="primary big" @click=${this.signIn}>Sign in with Google</button>
          ${usingEmulators ? html`<button @click=${() => signInTestUser()}>Use the test parent (emulator)</button>` : ''}
          ${this.error ? html`<p class="error">${this.error}</p>` : ''}
        </div>
      </div>`;
  }
}
customElements.define('music-app', MusicApp);

