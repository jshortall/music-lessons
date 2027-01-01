import { LitElement, css, html, nothing, svg } from 'lit';
import { store, StoreController } from '../store';
import { shared, KID_AVATARS, KID_COLORS } from '../styles';
import { go } from '../router';
import { LEVELS } from '../instruments/singing/scoring.js';
import { soundCheck, offsetFromRoundTrip, safeGuideIndex, LEAK_LIMIT } from '../instruments/singing/calibrate.js';
import { unlockAudio } from '../instruments/singing/player.js';
import { deviceSettings, updateDeviceSettings, hasTwoInputs } from '../device.js';
import { INSTRUMENTS, kidInstruments, parsePlay, playLabel, lessonPaths } from '../instruments/play.js';
import { LESSONS } from '../instruments/lessons.js';
import { MidiKeyboard } from '../instruments/piano/midi.js';
import { STICKERS, currentStreak } from '../stickers.js';
import { minutesPerWeek, oftenMissed } from '../history.js';
import { allSections, defaultSectionId, groupBySection, sectionOf } from '../sections.js';
import './pin-pad.js';
import './song-import.js';
import './song-search.js';

/** @typedef {import('../types').Kid} Kid */
/** @typedef {import('../types').AgeBand} AgeBand */
/** @typedef {import('../types').Session} Session */
/** @typedef {import('../types').InstrumentId} InstrumentId */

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
    kidNotice: { state: true },
    history: { state: true },
    message: { state: true },
    checkStatus: { state: true },
    checking: { state: true },
    device: { state: true },
    newSection: { state: true },
    inputs: { state: true },
    inputsError: { state: true },
    pianoStatus: { state: true },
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
    .progress-box { display: grid; grid-template-columns: minmax(220px, 1.2fr) 1fr; gap: 16px 24px; align-items: start; margin: 8px 0 12px; }
    @media (max-width: 640px) { .progress-box { grid-template-columns: 1fr; } }
    .weeks { width: 100%; max-width: 420px; display: block; margin-top: 4px; }
    .facts { display: grid; gap: 8px; font-size: 0.95rem; }
    .facts .tag { margin-left: 0; margin-right: 4px; font-size: 0.85rem; }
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
    /** Result of the last profile save, shown above the list. @type {{ text: string, error?: boolean } | null} */
    this.kidNotice = null;
    /** @type {Record<string, Session[]>} */
    this.history = {};
    this.message = '';
    this.checkStatus = '';
    this.checking = false;
    this.device = deviceSettings();
    /** Name typed for a new song section. */
    this.newSection = '';
    /** Audio inputs on this device, once listed. @type {MediaDeviceInfo[] | null} */
    this.inputs = null;
    this.inputsError = '';
    /** Result of "Find the keyboard". */
    this.pianoStatus = '';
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
            this.kidNotice = null;
            this.editing = { isNew: true, name: '', avatar: KID_AVATARS[store.kids.length % KID_AVATARS.length], color: KID_COLORS[store.kids.length % KID_COLORS.length], ageBand: 'early' };
          }}>+ Add a kid</button>
        </div>
        ${this.kidNotice ? html`<p class=${this.kidNotice.error ? 'error' : 'ok'} role="status">${this.kidNotice.text}</p>` : nothing}
        ${store.kids.length ? '' : html`<p class="muted">No profiles yet.</p>`}
        ${store.kids.map((k) => html`
          <div class="kid-row">
            <div class="face" style="background:${k.color}">${k.avatar}</div>
            <div class="grow"><strong>${k.name}</strong><div class="muted hint">${LEVELS[k.ageBand].label} · ${k.allowedSongIds.length} songs ·
              ${kidInstruments(k).map((i) => INSTRUMENTS[i].label).join(', ')}${k.chords && kidInstruments(k).some((i) => i !== 'voice') ? ' (with chords)' : ''}</div></div>
            <button @click=${() => { this.kidNotice = null; this.editing = { ...k }; }}>Edit</button>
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
        <div class="field"><label>Instruments</label>
          <div class="row">${/** @type {InstrumentId[]} */ (['voice', 'guitar', 'loog', 'piano']).map((id) => {
            const on = kidInstruments(/** @type {Kid} */ (k)).includes(id);
            return html`<label class="row" style="gap:6px"><input type="checkbox" .checked=${on} @change=${(/** @type {Event} */ e) => {
              const checked = /** @type {HTMLInputElement} */ (e.target).checked;
              const list = kidInstruments(/** @type {Kid} */ (k)).filter((x) => x !== id);
              set({ instruments: checked ? [...list, id] : list });
            }}>${INSTRUMENTS[id].emoji} ${INSTRUMENTS[id].label}</label>`;
          })}</div>
          ${k.instruments && !k.instruments.length ? html`<div class="error hint">Pick at least one.</div>` : nothing}
          <div class="muted hint">Singing counts as an instrument. With more than one, the kid picks how to play when they choose a song. Loog Pro is the 3-string guitar (G B E). Piano is the Akai MPK Mini Play keyboard, plugged in with USB.</div>
        </div>
        ${kidInstruments(/** @type {Kid} */ (k)).some((i) => i !== 'voice') ? html`
        <div class="field">
          <label class="row" style="gap:6px"><input type="checkbox" .checked=${!!k.chords}
            @change=${(/** @type {Event} */ e) => set({ chords: /** @type {HTMLInputElement} */ (e.target).checked })}>Chords</label>
          <div class="muted hint">Lets them choose between playing the melody notes and playing chords (on songs that have chords: the built-in kids' songs and some carols and hymns). Under 6 gets simpler chords (G instead of G7).${kidInstruments(/** @type {Kid} */ (k)).includes('voice') && kidInstruments(/** @type {Kid} */ (k)).some((i) => i === 'guitar' || i === 'loog') ? " With guitar chords, they can also sing while they strum, on a device with a separate guitar input and mic (Settings → This device)." : ''}</div>
        </div>
        <div class="field">
          <label class="row" style="gap:6px"><input type="checkbox" .checked=${k.waitMode ?? k.ageBand === 'little'}
            @change=${(/** @type {Event} */ e) => set({ waitMode: /** @type {HTMLInputElement} */ (e.target).checked })}>Wait for me</label>
          <div class="muted hint">The song stops at each note or chord until they play it. Great for beginners; they can also switch it with ⏯ while playing. Stars earned this way are kept apart from playing in time.</div>
        </div>` : nothing}
        <div class="field"><label>Note names while singing</label>
          <div class="row">${/** @type {const} */ ([['letters', 'C D E'], ['solfege', 'Do Re Mi'], ['off', 'Off']]).map(([v, label]) => html`
            <label class="row" style="gap:6px"><input type="radio" name="names" .checked=${(k.noteNames ?? 'letters') === v} @change=${() => set({ noteNames: v })}>${label}</label>`)}
          </div>
          <div class="muted hint">Shown on every note bar, and next to the voice so they can see which note they're singing. Kids can switch it with the 🎵 button.</div>
        </div>
        <div class="row">
          <button class="primary" ?disabled=${!k.name?.trim() || (!!k.instruments && !k.instruments.length)} @click=${() => this.saveKid(k)}>Save</button>
          <button @click=${() => { this.editing = null; }}>Cancel</button>
          <span class="grow"></span>
          ${k.isNew ? nothing : html`<button class="danger" @click=${() => this.deleteKid(/** @type {Kid} */ (k))}>Delete profile</button>`}
        </div>
      </section>`;
  }

  /** @param {Partial<Kid> & { isNew?: boolean }} k */
  async saveKid(k) {
    const data = {
      name: (k.name ?? '').trim(), avatar: k.avatar ?? '🙂', color: k.color ?? KID_COLORS[0], ageBand: k.ageBand ?? 'early',
      instruments: kidInstruments(/** @type {Kid} */ (k)), chords: !!k.chords, ...(k.noteNames ? { noteNames: k.noteNames } : {}),
      ...(k.waitMode != null ? { waitMode: k.waitMode } : {}),
    };
    // Don't wait for the server: with the offline cache, the write promise only settles once the
    // server confirms, which can take a long time (or never, offline). The list updates right away
    // from the local cache, so close the form now and reopen it if the write is rejected.
    const write = k.isNew ? store.addKid(data) : k.id ? store.updateKid(k.id, data) : null;
    this.editing = null;
    this.kidNotice = { text: k.isNew ? `Added ${data.name}.` : `Saved ${data.name}.` };
    try {
      await write;
    } catch (err) {
      console.error('Saving profile failed', err);
      this.editing = k;
      this.kidNotice = { text: `Couldn't save ${data.name}: ${/** @type {Error} */ (err).message}`, error: true };
    }
  }

  /** @param {Kid} k */
  async deleteKid(k) {
    if (!confirm(`Delete ${k.name}'s profile and history?`)) return;
    this.editing = null;
    this.kidNotice = { text: `Deleted ${k.name}.` };
    try {
      await store.deleteKid(k.id);
    } catch (err) {
      console.error('Deleting profile failed', err);
      this.kidNotice = { text: `Couldn't delete ${k.name}: ${/** @type {Error} */ (err).message}`, error: true };
    }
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
    // Enough plays to chart 8 weeks for a keen kid.
    const entries = await Promise.all(store.kids.map(async (k) => /** @type {const} */ ([k.id, await store.sessions(k.id, 300)])));
    this.history = Object.fromEntries(entries);
  }

  renderHistory() {
    if (!this._historyLoaded) { this._historyLoaded = true; void this.loadHistory(); }
    return html`${store.kids.map((k) => {
      const all = this.history[k.id] ?? [];
      const sessions = all.slice(0, 30);
      return html`
        <section class="card">
          <div class="row"><div class="face" style="background:${k.color}">${k.avatar}</div><h3 class="grow">${k.name}</h3>
            <span class="muted hint">${sessions.length ? `${sessions.length} recent` : 'No playing yet'}</span></div>
          ${all.length ? this.renderProgress(k, all) : nothing}
          ${sessions.length ? html`<div class="scroll"><table>
            <thead><tr><th>When</th><th>Song</th><th>How</th><th>Stars</th><th>Score</th></tr></thead>
            <tbody>${sessions.map((s) => html`<tr>
              <td>${s.at ? s.at.toDate().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : ''}</td>
              <td>${s.songTitle}</td><td>${playLabel(parsePlay(s.play) ?? { instrument: 'voice', chords: false, sing: false })}${s.wait ? html` <span title="With wait for me">⏯</span>` : nothing}</td>
              <td>${'⭐'.repeat(s.stars)}</td><td>${Math.round(s.score * 100)}%${s.singScore != null ? html` <span class="muted hint">(singing ${Math.round(s.singScore * 100)}%)</span>` : nothing}</td>
            </tr>`)}</tbody></table></div>` : nothing}
        </section>`;
    })}`;
  }

  /**
   * Practice minutes per week (last 8 weeks), streak, stickers, lessons passed and what gets missed most.
   * @param {import('../types').Kid} k @param {import('../types').Session[]} all Newest first.
   */
  renderProgress(k, all) {
    const weeks = minutesPerWeek(all.flatMap((s) => (s.at ? [{ at: s.at.toDate(), seconds: s.seconds }] : [])));
    const max = Math.max(10, ...weeks.map((w) => w.minutes));
    const W = 320, H = 110, gap = 8, bw = (W - gap * (weeks.length - 1)) / weeks.length;
    const missed = oftenMissed(all.slice(0, 30));
    const paths = lessonPaths(k, LESSONS);
    const streak = currentStreak(k.streak);
    const have = new Set(k.stickers ?? []);
    const thisWeek = weeks[weeks.length - 1].minutes;
    return html`<div class="progress-box">
      <div>
        <div class="hint muted">Minutes of practice per week · this week ${thisWeek > 0 && thisWeek < 1 ? '<1' : Math.round(thisWeek)} min</div>
        <svg viewBox="0 0 ${W} ${H + 18}" class="weeks" role="img" aria-label="Practice minutes per week for the last 8 weeks">
          ${weeks.map((w, i) => {
            const h = Math.round((w.minutes / max) * H);
            const x = i * (bw + gap);
            return svg`<g>
              <title>Week of ${w.start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}: ${Math.round(w.minutes)} min, ${w.plays} plays</title>
              <rect x=${x} y=${H - Math.max(h, w.minutes ? 3 : 1)} width=${bw} height=${Math.max(h, w.minutes ? 3 : 1)} rx="4"
                fill=${i === weeks.length - 1 ? 'var(--primary)' : 'color-mix(in srgb, var(--primary) 45%, transparent)'} />
              ${w.minutes ? svg`<text x=${x + bw / 2} y=${H - Math.max(h, 3) - 4} text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">${w.minutes < 1 ? '<1' : Math.round(w.minutes)}</text>` : ''}
              <text x=${x + bw / 2} y=${H + 14} text-anchor="middle" font-size="10" fill="currentColor" opacity="0.6">${w.start.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric' })}</text>
            </g>`;
          })}
        </svg>
      </div>
      <div class="facts">
        <div>🔥 <b>${streak}</b> ${streak === 1 ? 'day' : 'days'} in a row</div>
        <div>🏅 ${have.size ? STICKERS.filter((st) => have.has(st.id)).map((st) => html`<span title=${st.name}>${st.emoji}</span>`) : html`<span class="muted">No stickers yet</span>`}</div>
        ${paths.map((p) => html`<div>🎓 ${INSTRUMENTS[p.instrument].label} lessons: <b>${p.lessons.filter((l) => l.passed).length}</b> of ${p.lessons.length} passed</div>`)}
        ${missed.length ? html`<div>Often missed: ${missed.map(([name, n]) => html`<span class="tag" title="${n} times in the last 30 plays">${name}</span>`)}</div>` : nothing}
      </div>
    </div>`;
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
        <div class="row">
          <button @click=${() => { this.device = updateDeviceSettings({ instrumentCheckedAt: undefined }); this.checkStatus = 'The guitar check will run before the next guitar song.'; }}>Redo the guitar check</button>
          ${dev.instrumentCheckedAt ? html`<span class="muted hint">Last passed ${new Date(dev.instrumentCheckedAt).toLocaleDateString()}</span>` : nothing}
        </div>
      </section>
      ${this.renderInputs()}
      ${this.renderPiano()}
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

  /** Which input is the singing mic and which is the guitar, on this device. */
  renderInputs() {
    const dev = this.device;
    const inputs = this.inputs;
    const name = (/** @type {string | undefined} */ id) => (id ? inputs?.find((d) => d.deviceId === id)?.label || 'A chosen input' : '');
    /** @param {'voiceInput' | 'instrumentInput'} key @param {string} defaultLabel */
    const picker = (key, defaultLabel) => html`
      <select id=${key} @change=${(/** @type {Event} */ e) => {
        const v = /** @type {HTMLSelectElement} */ (e.target).value;
        // A new guitar input needs its own level check.
        this.device = updateDeviceSettings({ [key]: v || undefined, ...(key === 'instrumentInput' ? { instrumentCheckedAt: undefined } : {}) });
      }}>
        <option value="" ?selected=${!dev[key]}>${defaultLabel}</option>
        ${(inputs ?? []).map((d) => html`<option value=${d.deviceId} ?selected=${dev[key] === d.deviceId}>${d.label || 'Microphone'}</option>`)}
        ${dev[key] && !inputs?.some((d) => d.deviceId === dev[key]) ? html`<option value=${/** @type {string} */ (dev[key])} selected>${inputs ? 'Not plugged in' : 'Chosen earlier'}</option>` : nothing}
      </select>`;
    return html`
      <section class="card">
        <h3>Inputs on this device</h3>
        <p class="muted hint">Guitars can play into the microphone, or into a USB guitar interface for a cleaner signal (an unplugged electric guitar is very quiet to a mic, so it works best through the interface). To sing and play at the same time, the guitar and the voice need separate inputs, e.g. the interface for the guitar and a headset mic for the voice.</p>
        ${inputs ? nothing : html`<div class="row"><button @click=${this.listInputs}>Find inputs</button><span class="muted hint">The browser asks for the microphone first, so it can show their names.</span></div>`}
        ${this.inputsError ? html`<p class="error hint">${this.inputsError}</p>` : nothing}
        <div class="field"><label for="voiceInput">🎤 Singing</label>${picker('voiceInput', "This device's microphone")}</div>
        <div class="field"><label for="instrumentInput">🎸 Guitar</label>${picker('instrumentInput', 'Same as singing')}</div>
        <div class="muted hint">${hasTwoInputs(dev)
          ? html`<span class="ok">✓ Kids can sing and strum chords at the same time on this device.</span>`
          : dev.instrumentInput && !dev.voiceInput
            ? 'To sing and play at once, also pick the singing mic (e.g. the headset) above, so the two can never be the same input.'
            : 'Singing while playing is off on this device: it needs two different inputs.'}</div>
      </section>`;
  }

  /** The USB piano keyboard: whether this device can see it, and how to set it up. */
  renderPiano() {
    const dev = this.device;
    return html`
      <section class="card">
        <h3>🎹 Piano keyboard</h3>
        <p class="muted hint">For the Akai MPK Mini Play mk3. Connect it with USB and slide the power switch on its back to USB. Keep <b>Internal Sounds</b> on, so the keys play through its own speaker; the app only watches which keys are pressed and doesn't need the microphone. Leave the arpeggiator off. Works in Chrome, Edge and Firefox on a computer and Chrome on Android, but not on iPhones, iPads or in Safari.</p>
        <div class="row"><button @click=${this.findPiano}>Find the keyboard</button><span class="muted hint" role="status">${this.pianoStatus}</span></div>
        ${dev.pianoCheckedAt ? html`<div class="row">
          <button @click=${() => { this.device = updateDeviceSettings({ pianoCheckedAt: undefined }); this.pianoStatus = 'The keyboard check will run before the next piano song.'; }}>Redo the keyboard check</button>
          <span class="muted hint">Last passed ${new Date(dev.pianoCheckedAt).toLocaleDateString()}</span></div>` : nothing}
      </section>`;
  }

  async findPiano() {
    this.pianoStatus = 'Looking… (if the browser asks, allow MIDI devices)';
    try {
      const kb = await MidiKeyboard.open();
      this.pianoStatus = kb.connected ? `✓ Found ${kb.name}` : 'No keyboard found. Check the cable and the power switch, then try again.';
      kb.stop();
    } catch (e) { this.pianoStatus = /** @type {Error} */ (e).message; }
  }

  async listInputs() {
    this.inputsError = '';
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((t) => t.stop());
      this.inputs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput' && d.deviceId !== 'default' && d.deviceId !== 'communications');
    } catch (e) {
      const err = /** @type {Error} */ (e);
      this.inputsError = err.name === 'NotAllowedError' ? 'The microphone is blocked for this site.' : err.message;
    }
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
