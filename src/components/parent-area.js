import { LitElement, css, html, nothing } from 'lit';
import { store, StoreController } from '../store';
import { shared, KID_AVATARS, KID_COLORS } from '../styles';
import { go } from '../router';
import { LEVELS } from '../instruments/singing/scoring.js';
import { soundCheck, offsetFromRoundTrip, safeGuideIndex, LEAK_LIMIT } from '../instruments/singing/calibrate.js';
import { unlockAudio } from '../instruments/singing/player.js';
import { deviceSettings, updateDeviceSettings } from '../device.js';
import { allSections, defaultSectionId, groupBySection, sectionOf } from '../sections.js';
import './pin-pad.js';
import './song-import.js';
import './song-search.js';

/** @typedef {import('../types').Kid} Kid */
/** @typedef {import('../types').AgeBand} AgeBand */
/** @typedef {import('../types').Session} Session */

const UNLOCK_MS = 10 * 60 * 1000;
let unlockedUntil = 0;

const TABS = [
  ['kids', 'Kids'],
  ['songs', 'Songs'],
  ['add', 'Add songs'],
  ['history', 'History'],
  ['settings', 'Settings'],
];

/** Grown-ups only: profiles, which songs each kid sees, adding songs, history and settings. */
export class ParentArea extends LitElement {
  static properties = {
    tab: {},
    unlocked: { state: true },
    pinError: { state: true },
    newPin: { state: true },
    editing: { state: true },
    history: { state: true },
    message: { state: true },
    checkStatus: { state: true },
    checking: { state: true },
    device: { state: true },
    newSection: { state: true },
  };

  static styles = [shared, css`
    :host { flex: 1; display: flex; flex-direction: column; }
    .lock { flex: 1; display: grid; place-items: center; padding: 24px; }
    .lock .card { padding: 32px; display: grid; gap: 12px; justify-items: center; }
    nav { display: flex; gap: 6px; overflow-x: auto; padding: 0 16px 8px; scrollbar-width: none; }
    nav a { text-decoration: none; }
    nav button { white-space: nowrap; }
    nav button.active { background: var(--primary); color: #fff; border-color: var(--primary-dark); }
    main { padding: 8px 16px 48px; max-width: 1000px; width: 100%; margin: 0 auto; display: grid; gap: 16px; align-content: start; }
    section.card { padding: 20px; display: grid; gap: 14px; }
    .kid-row { display: flex; align-items: center; gap: 14px; padding: 10px 0; border-bottom: 2px solid var(--card-border); }
    .kid-row:last-child { border-bottom: none; }
    .face { width: 52px; height: 52px; border-radius: 16px; display: grid; place-items: center; font-size: 1.8rem; flex: none; }
    .picker { display: flex; flex-wrap: wrap; gap: 6px; }
    .picker button { min-width: 48px; min-height: 48px; padding: 4px; font-size: 1.6rem; }
    .picker button.sel { border-color: var(--primary); background: var(--primary-soft); }
    .swatch { width: 40px; height: 40px; border-radius: 12px; border: 3px solid transparent; cursor: pointer; padding: 0; min-height: 0; }
    .swatch.sel { border-color: var(--text); }
    table { border-collapse: collapse; width: 100%; }
    th, td { padding: 10px 8px; border-bottom: 2px solid var(--card-border); text-align: left; vertical-align: middle; }
    th.kid, td.kid { text-align: center; width: 70px; }
    th { font-size: 0.9rem; color: var(--text-light); }
    tr.group th, tr.group td { background: var(--primary-soft); color: var(--primary-dark); font-size: 1rem; }
    .scroll { overflow-x: auto; }
    .tag { font-size: 0.75rem; font-weight: 700; padding: 2px 8px; border-radius: 99px; background: var(--primary-soft); color: var(--primary-dark); margin-left: 6px; }
    .field { display: grid; gap: 6px; }
    .hint { font-size: 0.9rem; }
    .ok { color: var(--on); font-weight: 700; }
    .section-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
    .section-row input { flex: 1; min-width: 160px; }
    td.where select { min-height: 36px; padding: 4px 8px; max-width: 160px; }
  `];

  sc = new StoreController(this);

  constructor() {
    super();
    this.tab = 'kids';
    this.unlocked = Date.now() < unlockedUntil;
    this.pinError = '';
    /** First digits typed when choosing a new PIN. @type {string | null} */
    this.newPin = null;
    /** @type {(Partial<Kid> & { isNew?: boolean }) | null} */
    this.editing = null;
    /** @type {Record<string, Session[]>} */
    this.history = {};
    this.message = '';
    this.checkStatus = '';
    this.checking = false;
    this.device = deviceSettings();
    /** Name typed for a new song section. */
    this.newSection = '';
  }

  get hasPin() { return !!store.family.pinHash; }

  /** @param {CustomEvent<string>} e */
  async onPin(e) {
    const pin = e.detail;
    if (!this.hasPin) {
      // Choosing a PIN: type it twice.
      if (this.newPin == null) { this.newPin = pin; this.pinError = ''; return; }
      if (pin !== this.newPin) { this.newPin = null; this.pinError = "Those didn't match. Try again."; return; }
      await store.setPin(pin);
      this.newPin = null;
      this.unlock();
      return;
    }
    if (await store.checkPin(pin)) this.unlock();
    else this.pinError = 'Wrong PIN';
  }

  unlock() {
    unlockedUntil = Date.now() + UNLOCK_MS;
    this.unlocked = true;
    this.pinError = '';
  }

  lock() {
    unlockedUntil = 0;
    go('#/');
  }

  render() {
    if (!this.unlocked) {
      const heading = this.hasPin ? 'Grown-ups: enter your PIN'
        : this.newPin == null ? 'Choose a 4-digit PIN for grown-ups' : 'Type the PIN again';
      return html`
        <div class="topbar"><a href="#/"><button class="bare">← Back</button></a></div>
        <div class="lock"><div class="card">
          <pin-pad .heading=${heading} .error=${this.pinError} @pin=${this.onPin}></pin-pad>
          ${this.hasPin ? nothing : html`<p class="muted hint">This keeps kids out of the settings on this device.</p>`}
        </div></div>`;
    }
    return html`
      <div class="topbar">
        <button class="bare" @click=${this.lock}>← Done</button>
        <h2 class="grow">Grown-ups</h2>
      </div>
      <nav>${TABS.map(([id, label]) => html`
        <a href="#/parent/${id}"><button class=${this.tab === id ? 'active' : ''}>${label}</button></a>`)}
      </nav>
      <main>${this.renderTab()}</main>`;
  }

  renderTab() {
    switch (this.tab) {
      case 'songs': return this.renderSongs();
      case 'add': return html`
        <song-search @import-file=${this.onImportFile}></song-search>
        <song-import></song-import>`;
      case 'history': return this.renderHistory();
      case 'settings': return this.renderSettings();
      default: return this.renderKids();
    }
  }

  /** A song picked in the search panel goes to the importer for preview. @param {CustomEvent<{ bytes: ArrayBuffer, fileName: string }>} e */
  async onImportFile(e) {
    const importer = /** @type {import('./song-import').SongImport} */ (this.renderRoot.querySelector('song-import'));
    try { await importer.load(e.detail); } catch (err) { importer.error = /** @type {Error} */ (err).message; }
  }

  // --- Kids ---

  renderKids() {
    return html`
      <section class="card">
        <div class="row"><h3 class="grow">Profiles</h3>
          <button class="primary" @click=${() => {
            this.editing = { isNew: true, name: '', avatar: KID_AVATARS[store.kids.length % KID_AVATARS.length], color: KID_COLORS[store.kids.length % KID_COLORS.length], ageBand: 'early' };
          }}>+ Add a kid</button>
        </div>
        ${store.kids.length ? '' : html`<p class="muted">No profiles yet.</p>`}
        ${store.kids.map((k) => html`
          <div class="kid-row">
            <div class="face" style="background:${k.color}">${k.avatar}</div>
            <div class="grow"><strong>${k.name}</strong><div class="muted hint">${LEVELS[k.ageBand].label} · ${k.allowedSongIds.length} songs</div></div>
            <button @click=${() => { this.editing = { ...k }; }}>Edit</button>
          </div>`)}
      </section>
      ${this.editing ? this.renderKidEditor(this.editing) : nothing}`;
  }

  /** @param {Partial<Kid> & { isNew?: boolean }} k */
  renderKidEditor(k) {
    /** @param {Partial<Kid>} patch */
    const set = (patch) => { this.editing = { ...k, ...patch }; };
    return html`
      <section class="card">
        <h3>${k.isNew ? 'New profile' : `Edit ${k.name}`}</h3>
        <div class="field"><label for="kname">Name</label>
          <input id="kname" .value=${k.name ?? ''} maxlength="24" @input=${(/** @type {InputEvent} */ e) => set({ name: /** @type {HTMLInputElement} */ (e.target).value })}>
        </div>
        <div class="field"><label>Picture</label>
          <div class="picker">${KID_AVATARS.map((a) => html`<button class=${a === k.avatar ? 'sel' : ''} @click=${() => set({ avatar: a })}>${a}</button>`)}</div>
        </div>
        <div class="field"><label>Color</label>
          <div class="picker">${KID_COLORS.map((c) => html`<button class="swatch ${c === k.color ? 'sel' : ''}" style="background:${c}" @click=${() => set({ color: c })} aria-label=${c}></button>`)}</div>
        </div>
        <div class="field"><label>Age (sets how strict the scoring is)</label>
          <div class="row">${/** @type {AgeBand[]} */ (['little', 'early', 'older']).map((b) => html`
            <label class="row" style="gap:6px"><input type="radio" name="band" .checked=${k.ageBand === b} @change=${() => set({ ageBand: b })}>${LEVELS[b].label}</label>`)}
          </div>
          <div class="muted hint">Under 6: very forgiving, few words. 6–9: encouraging. 10–13: stricter, shows the octave and %.</div>
        </div>
        <div class="field"><label>Note names while singing</label>
          <div class="row">${/** @type {const} */ ([['letters', 'C D E'], ['solfege', 'Do Re Mi'], ['off', 'Off']]).map(([v, label]) => html`
            <label class="row" style="gap:6px"><input type="radio" name="names" .checked=${(k.noteNames ?? 'letters') === v} @change=${() => set({ noteNames: v })}>${label}</label>`)}
          </div>
          <div class="muted hint">Shown on every note bar, and next to the voice so they can see which note they're singing. Kids can switch it with the 🎵 button.</div>
        </div>
        <div class="row">
          <button class="primary" ?disabled=${!k.name?.trim()} @click=${() => this.saveKid(k)}>Save</button>
          <button @click=${() => { this.editing = null; }}>Cancel</button>
          <span class="grow"></span>
          ${k.isNew ? nothing : html`<button class="danger" @click=${() => this.deleteKid(/** @type {Kid} */ (k))}>Delete profile</button>`}
        </div>
      </section>`;
  }

  /** @param {Partial<Kid> & { isNew?: boolean }} k */
  async saveKid(k) {
    const data = { name: (k.name ?? '').trim(), avatar: k.avatar ?? '🙂', color: k.color ?? KID_COLORS[0], ageBand: k.ageBand ?? 'early' };
    if (k.isNew) await store.addKid(data);
    else if (k.id) await store.updateKid(k.id, data);
    this.editing = null;
  }

  /** @param {Kid} k */
  async deleteKid(k) {
    if (!confirm(`Delete ${k.name}'s profile and history?`)) return;
    await store.deleteKid(k.id);
    this.editing = null;
  }

  // --- Songs ---

  renderSongs() {
    const kids = store.kids;
    const family = store.family;
    const sections = allSections(family);
    const groups = groupBySection(store.allSongs, family).filter((g) => g.songs.length || g.custom);
    return html`
      <section class="card">
        <h3>Which songs can each kid see?</h3>
        <p class="muted hint">Tick a box to let that kid sing the song. The box on each section's row ticks the whole section. Use the Section menu to move a song. Add more songs in the "Add songs" tab.</p>
        <div class="scroll"><table>
          <thead><tr><th>Song</th>${kids.map((k) => html`<th class="kid" title=${k.name}>${k.avatar}<br>${k.name}</th>`)}<th>Section</th><th></th></tr></thead>
          ${groups.map(({ name, songs: list }) => html`<tbody>
            <tr class="group"><th>${name}</th>${kids.map((k) => {
              const have = list.filter((s) => k.allowedSongIds.includes(s.id)).length;
              return html`<td class="kid">${list.length ? html`<input type="checkbox" aria-label="${k.name}: all ${name}"
                .checked=${have === list.length} .indeterminate=${have > 0 && have < list.length}
                @change=${(/** @type {Event} */ e) => store.setSongsAllowed(k.id, list.map((s) => s.id), /** @type {HTMLInputElement} */ (e.target).checked)}>` : nothing}</td>`;
            })}<td></td><td></td></tr>
            ${list.length ? nothing : html`<tr><td colspan=${kids.length + 3} class="muted hint">No songs here yet. Pick "${name}" in a song's Section menu to move it here.</td></tr>`}
            ${list.map((s) => html`
            <tr>
              <td>${s.emoji ?? '🎵'} ${s.title}
                ${s.artist ? html`<span class="muted hint"> · ${s.artist}</span>` : nothing}
                ${s.source !== 'builtin' ? html`<span class="tag">${s.source === 'kar' ? 'MIDI' : s.audioPath ? 'UltraStar + MP3' : 'UltraStar'}</span>` : nothing}
              </td>
              ${kids.map((k) => html`<td class="kid"><input type="checkbox" aria-label="${k.name}: ${s.title}"
                .checked=${k.allowedSongIds.includes(s.id)}
                @change=${(/** @type {Event} */ e) => store.setSongAllowed(k.id, s.id, /** @type {HTMLInputElement} */ (e.target).checked)}></td>`)}
              <td class="where"><select aria-label="Section for ${s.title}" @change=${(/** @type {Event} */ e) => {
                const to = /** @type {HTMLSelectElement} */ (e.target).value;
                void store.setSongSection(s.id, to === defaultSectionId(s) ? null : to);
              }}>${sections.map((sec) => html`<option value=${sec.id} ?selected=${sec.id === sectionOf(s, family)}>${sec.name}</option>`)}</select></td>
              <td>${s.source === 'builtin' ? nothing : html`<button class="bare danger" title="Delete song" @click=${() => this.deleteSong(s.id, s.title)}>🗑</button>`}</td>
            </tr>`)}
          </tbody>`)}
        </table></div>
      </section>
      ${this.renderSections()}`;
  }

  /** The grown-ups' own sections: add, rename, reorder, remove. */
  renderSections() {
    const custom = store.family.sections ?? [];
    const add = async () => {
      const name = this.newSection.trim();
      if (!name) return;
      this.newSection = '';
      await store.addSection(name);
    };
    return html`
      <section class="card">
        <h3>Sections</h3>
        <p class="muted hint">Kids see their songs grouped under these headings. Warm-ups, Songs, Christmas and Hymns are always there; add your own (like "Recital" or "Grandma's favorites") and move songs into them with the Section menu above.</p>
        ${custom.map((sec, i) => html`
          <div class="section-row">
            <input aria-label="Section name" maxlength="40" .value=${sec.name}
              @change=${(/** @type {Event} */ e) => {
                const input = /** @type {HTMLInputElement} */ (e.target);
                const name = input.value.trim();
                if (name) void store.renameSection(sec.id, name); else input.value = sec.name;
              }}>
            <button class="bare" title="Move up" ?disabled=${i === 0} @click=${() => store.moveSection(sec.id, -1)}>▲</button>
            <button class="bare" title="Move down" ?disabled=${i === custom.length - 1} @click=${() => store.moveSection(sec.id, 1)}>▼</button>
            <button class="bare danger" title="Delete section" @click=${() => this.deleteSection(sec.id, sec.name)}>🗑</button>
          </div>`)}
        <form class="section-row" @submit=${(/** @type {Event} */ e) => { e.preventDefault(); void add(); }}>
          <input placeholder="New section name" maxlength="40" .value=${this.newSection}
            @input=${(/** @type {InputEvent} */ e) => { this.newSection = /** @type {HTMLInputElement} */ (e.target).value; }}>
          <button class="primary" type="submit" ?disabled=${!this.newSection.trim()}>+ Add section</button>
        </form>
      </section>`;
  }

  /** @param {string} id @param {string} name */
  async deleteSection(id, name) {
    if (!confirm(`Delete the "${name}" section? Its songs go back to their usual sections.`)) return;
    await store.deleteSection(id);
  }

  /** @param {string} id @param {string} title */
  async deleteSong(id, title) {
    if (!confirm(`Delete "${title}"?`)) return;
    await store.deleteSong(id);
  }

  // --- History ---

  async loadHistory() {
    const entries = await Promise.all(store.kids.map(async (k) => /** @type {const} */ ([k.id, await store.sessions(k.id, 30)])));
    this.history = Object.fromEntries(entries);
  }

  renderHistory() {
    if (!this._historyLoaded) { this._historyLoaded = true; void this.loadHistory(); }
    return html`${store.kids.map((k) => {
      const sessions = this.history[k.id] ?? [];
      return html`
        <section class="card">
          <div class="row"><div class="face" style="background:${k.color}">${k.avatar}</div><h3 class="grow">${k.name}</h3>
            <span class="muted hint">${sessions.length ? `${sessions.length} recent` : 'No singing yet'}</span></div>
          ${sessions.length ? html`<div class="scroll"><table>
            <thead><tr><th>When</th><th>Song</th><th>Stars</th><th>On pitch</th></tr></thead>
            <tbody>${sessions.map((s) => html`<tr>
              <td>${s.at ? s.at.toDate().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''}</td>
              <td>${s.songTitle}</td><td>${'⭐'.repeat(s.stars)}</td><td>${Math.round(s.score * 100)}%</td>
            </tr>`)}</tbody></table></div>` : nothing}
        </section>`;
    })}`;
  }

  // --- Settings ---

  renderSettings() {
    const f = store.family;
    const dev = this.device;
    const offset = dev.syncOffsetMs ?? f.syncOffsetMs ?? 0;
    const check = dev.soundCheck;
    const pct = (/** @type {number | undefined} */ v) => `${Math.round((v ?? 0) * 100)}%`;
    const guideNames = ['loud', 'soft', 'off'];
    return html`
      <section class="card">
        <h3>Sound</h3>
        <label class="row"><input type="checkbox" .checked=${!!f.headphones}
          @change=${(/** @type {Event} */ e) => store.updateFamily({ headphones: /** @type {HTMLInputElement} */ (e.target).checked })}>
          Singing with headphones</label>
        <div class="muted hint">Off: the browser removes the music from the microphone (best with speakers, and stops the guide melody from scoring points by itself). On: a cleaner voice signal, but only use it with headphones.</div>
      </section>
      <section class="card">
        <h3>This device</h3>
        <p class="muted hint">Every phone, tablet, laptop and TV has its own speaker delay and microphone, so these settings are kept on each device.</p>
        <div class="field">
          <div class="row">
            <button class="primary" ?disabled=${this.checking} @click=${this.runSoundCheck}>${this.checking ? 'Checking…' : 'Run sound check'}</button>
            <span class="muted hint">${this.checkStatus}</span>
          </div>
          <div class="muted hint">Takes about 15 seconds with the volume at the level the kids use. Keep the room quiet: it plays beeps and a short melody and listens with the microphone.</div>
          ${check ? html`<ul class="hint">
            <li>Speaker-to-microphone delay: ${check.roundTripMs == null ? "couldn't hear the test beeps (volume up and try again)" : `${check.roundTripMs} ms (timing set from this)`}</li>
            <li>Mic hears the guide melody: loud ${pct(check.leak.loud)}, soft ${pct(check.leak.soft)}
              ${safeGuideIndex(check) > 0
                ? html` → the guide starts at <strong>${guideNames[safeGuideIndex(check)]}</strong> here, so it can't score points by itself. Headphones avoid this.`
                : ' → fine at any level.'}</li>
            <li class="muted">Checked ${new Date(check.at).toLocaleString()}${check.headphones ? ' with the headphones setting on' : ''}.</li>
          </ul>` : nothing}
        </div>
        <div class="field">
          <label for="sync">Timing adjustment: ${offset > 0 ? '+' : ''}${offset} ms</label>
          <input id="sync" type="range" min="-300" max="600" step="5" .value=${String(offset)}
            @change=${(/** @type {Event} */ e) => { this.device = updateDeviceSettings({ syncOffsetMs: Number(/** @type {HTMLInputElement} */ (e.target).value) }); }}>
          <div class="muted hint">The sound check sets this. If the voice line still arrives late (after the bars), move it right; if early, move it left. Bluetooth speakers usually need more.</div>
        </div>
        <div class="row">
          <button @click=${() => { this.device = updateDeviceSettings({ micCheckedAt: undefined }); this.checkStatus = 'The mic check will run before the next song.'; }}>Redo the kids' mic check</button>
          ${dev.micCheckedAt ? html`<span class="muted hint">Last passed ${new Date(dev.micCheckedAt).toLocaleDateString()}</span>` : nothing}
        </div>
      </section>
      <section class="card">
        <h3>PIN</h3>
        <div class="row">
          <button @click=${this.changePin}>Change PIN</button>
          ${this.message ? html`<span class="ok">${this.message}</span>` : nothing}
        </div>
      </section>
      <section class="card">
        <h3>Account</h3>
        <div class="row"><button @click=${() => this.dispatchEvent(new CustomEvent('sign-out', { bubbles: true, composed: true }))}>Sign out</button></div>
      </section>`;
  }

  async runSoundCheck() {
    unlockAudio(); // from this tap, before anything is awaited
    this.checking = true;
    this.checkStatus = '';
    try {
      const result = await soundCheck({
        headphones: !!store.family.headphones,
        gate: deviceSettings().gate,
        onStep: (text) => { this.checkStatus = text; },
      });
      const { inputLatency, ...saved } = result;
      /** @type {Partial<import('../device').DeviceSettings>} */
      const patch = { soundCheck: saved };
      if (saved.roundTripMs != null) patch.syncOffsetMs = offsetFromRoundTrip(saved.roundTripMs, inputLatency);
      // Don't keep a remembered guide level that the check found leaks into the mic.
      const dev = deviceSettings();
      if ((dev.guide ?? 1) < safeGuideIndex(saved)) patch.guide = safeGuideIndex(saved);
      this.device = updateDeviceSettings(patch);
      const leaky = (saved.leak.loud ?? 0) > LEAK_LIMIT;
      this.checkStatus = saved.roundTripMs == null ? "Done, but the beeps weren't heard." : leaky ? 'Done. See the notes below.' : 'Done. All good.';
    } catch (e) {
      const err = /** @type {Error} */ (e);
      this.checkStatus = err.name === 'NotAllowedError' ? 'The microphone is blocked for this site.' : `Sound check failed: ${err.message}`;
    } finally {
      this.checking = false;
    }
  }

  async changePin() {
    await store.updateFamily({ pinHash: '', pinSalt: '' });
    this.unlocked = false;
    unlockedUntil = 0;
  }
}
customElements.define('parent-area', ParentArea);
