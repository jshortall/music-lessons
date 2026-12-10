import { LitElement, css, html, nothing } from 'lit';
import { store, StoreController } from '../store';
import { shared } from '../styles';
import { readKar, karToSong } from '../instruments/singing/import/kar.js';
import { parseUltrastar } from '../instruments/singing/import/ultrastar.js';
import { songLines, pitchRange, noteName } from '../instruments/singing/song-model.js';
import { Player, audioContext } from '../instruments/singing/player.js';
import { songToMidi } from '../instruments/singing/to-midi.js';

/** @typedef {import('../types').Song} Song */
/** @typedef {import('../instruments/singing/import/kar').KarFile} KarFile */

/**
 * @typedef {object} Draft
 * @property {'kar' | 'ultrastar'} type
 * @property {string} title
 * @property {string} artist
 * @property {string} emoji
 * @property {number} octave -1, 0 or +1
 * @property {KarFile} [kar]
 * @property {number} [channel]
 * @property {Omit<Song, 'id'>} [chart] Parsed UltraStar song.
 * @property {string | null} [audioFileName] File name the chart expects.
 * @property {File | null} [audio] The MP3 the parent picked.
 * @property {string | null} [vocalsFileName] Singer-only file the chart names (#VOCALS).
 * @property {File | null} [vocals] The singer-only file, played as the guide.
 * @property {Blob} [file] The MIDI/text file, if it still needs uploading.
 * @property {string} [fileName]
 * @property {string} [storagePath] Where it already is (files fetched by search).
 * @property {string[]} kidIds
 */

const EMOJIS = ['🎵', '🎤', '🎸', '🎹', '🌈', '🦄', '🚀', '🌟', '❤️', '🐉', '👑', '❄️', '🌊', '🎄', '🐠', '🦁'];
const AUDIO_RE = /\.(mp3|ogg|m4a|aac|wav|opus)$/i;

/** Import karaoke MIDI or UltraStar files, preview them and choose which kids get them. */
export class SongImport extends LitElement {
  static properties = {
    draft: { state: true },
    error: { state: true },
    busy: { state: true },
    dragging: { state: true },
    playing: { state: true },
    saved: { state: true },
  };

  static styles = [shared, css`
    section.card { padding: 20px; display: grid; gap: 14px; }
    .drop {
      border: 3px dashed var(--card-border); border-radius: 18px; padding: 28px 16px; text-align: center;
      display: grid; gap: 10px; justify-items: center; transition: background 0.15s, border-color 0.15s;
    }
    .drop.over { border-color: var(--primary); background: var(--primary-soft); }
    .field { display: grid; gap: 6px; }
    .two { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 12px; }
    .picker { display: flex; flex-wrap: wrap; gap: 4px; }
    .picker button { min-width: 44px; padding: 4px; font-size: 1.4rem; }
    .picker button.sel { border-color: var(--primary); background: var(--primary-soft); }
    .lines { background: var(--bg); border-radius: 12px; padding: 12px 14px; font-size: 0.95rem; max-height: 220px; overflow: auto; }
    .lines div { padding: 2px 0; }
    .lines .t { color: var(--text-subdued); font-variant-numeric: tabular-nums; margin-right: 8px; }
    .hint { font-size: 0.9rem; }
    .ok { color: var(--on); font-weight: 700; }
    input[type=file] { display: none; }
  `];

  sc = new StoreController(this);

  constructor() {
    super();
    /** @type {Draft | null} */ this.draft = null;
    this.error = '';
    this.busy = false;
    this.dragging = false;
    this.playing = false;
    this.saved = '';
    /** @type {Player | null} */ this.player = null;
  }

  disconnectedCallback() { super.disconnectedCallback(); this.stopPreview(); }

  /** @param {File[]} files */
  async addFiles(files) {
    this.error = '';
    this.saved = '';
    const audios = files.filter((f) => AUDIO_RE.test(f.name));
    const chart = files.find((f) => !AUDIO_RE.test(f.name));
    /** Matches dropped audio files to the chart: the #VOCALS file becomes the guide, anything else the music. */
    const attach = () => {
      const d = this.draft;
      if (!d || d.type !== 'ultrastar' || !audios.length) return;
      const same = (/** @type {File} */ f, /** @type {string | null | undefined} */ n) => !!n && f.name.toLowerCase() === n.toLowerCase();
      const vocals = audios.find((f) => same(f, d.vocalsFileName)) ?? d.vocals ?? null;
      const audio = audios.find((f) => f !== vocals && same(f, d.audioFileName)) ?? audios.find((f) => f !== vocals) ?? d.audio ?? null;
      this.draft = { ...d, audio, vocals };
    };
    try {
      if (chart) {
        await this.load({ bytes: await chart.arrayBuffer(), fileName: chart.name, file: chart });
        attach();
      } else if (audios.length && this.draft?.type === 'ultrastar') {
        attach();
      } else if (audios.length) {
        this.error = 'An MP3 needs an UltraStar .txt file with the notes and lyrics. Drop both together.';
      }
    } catch (e) {
      this.error = /** @type {Error} */ (e).message;
    }
  }

  /**
   * Opens a song file for preview. Also called by the search panel with a file it fetched.
   * @param {{ bytes: ArrayBuffer, fileName: string, file?: Blob, storagePath?: string }} src
   */
  async load({ bytes, fileName, file, storagePath }) {
    this.stopPreview();
    this.error = '';
    this.saved = '';
    const kidIds = store.kids.map((k) => k.id);
    const base = { emoji: '🎵', octave: 0, kidIds, file, fileName, storagePath };
    if (/\.(kar|midi?)$/i.test(fileName)) {
      const kar = readKar(bytes, fileName);
      if (!kar.lyrics.length) throw new Error('This MIDI file has no lyrics, so there\'s nothing to sing. Look for a karaoke (.kar) version.');
      if (!kar.candidates.length) throw new Error('This MIDI file has no notes.');
      this.draft = { ...base, type: 'kar', title: kar.title, artist: '', kar, channel: kar.candidates[0].channel };
    } else {
      const { song, audioFile, vocalsFile } = parseUltrastar(bytes);
      this.draft = { ...base, type: 'ultrastar', title: song.title, artist: song.artist ?? '', chart: song, audioFileName: audioFile, audio: null, vocalsFileName: vocalsFile, vocals: null };
    }
    this.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  /** The song as it will be saved (without files). @returns {Omit<Song, 'id'> | null} */
  buildSong() {
    const d = this.draft;
    if (!d) return null;
    try {
      const shift = d.octave * 12;
      const base = d.type === 'kar' ? karToSong(/** @type {KarFile} */ (d.kar), d.channel ?? 0) : /** @type {Omit<Song, 'id'>} */ (d.chart);
      return {
        ...base,
        title: d.title.trim() || base.title,
        ...(d.artist.trim() ? { artist: d.artist.trim() } : {}),
        emoji: d.emoji,
        notes: shift ? base.notes.map((n) => ({ ...n, midi: n.midi + shift })) : base.notes,
      };
    } catch (e) {
      this.error = /** @type {Error} */ (e).message;
      return null;
    }
  }

  async preview() {
    if (this.playing) { this.stopPreview(); return; }
    const d = this.draft, song = this.buildSong();
    if (!d || !song) return;
    audioContext();
    this.playing = true;
    try {
      const player = new Player();
      this.player = player;
      player.addEventListener('ended', () => this.stopPreview());
      if (d.type === 'kar') {
        const bytes = d.file ? await d.file.arrayBuffer() : await store.fileBytes(/** @type {string} */ (d.storagePath));
        await player.load({ midi: bytes, melodyChannel: d.channel ?? null, guideVolume: 1 });
      } else if (d.audio) {
        await player.load({ audioUrl: URL.createObjectURL(d.audio) });
      } else {
        await player.load({ midi: songToMidi(/** @type {Song} */ ({ ...song, id: 'preview' })), melodyChannel: 0 });
      }
      if (this.player === player) player.play();
    } catch (e) {
      this.error = /** @type {Error} */ (e).message;
      this.stopPreview();
    }
  }

  stopPreview() {
    this.player?.destroy();
    this.player = null;
    this.playing = false;
  }

  async save() {
    const d = this.draft, song = this.buildSong();
    if (!d || !song) return;
    this.busy = true;
    this.error = '';
    try {
      this.stopPreview();
      let filePath = d.storagePath;
      if (d.type === 'kar') {
        if (!filePath && d.file) filePath = await store.uploadFile(d.file, d.fileName ?? 'song.kar');
        song.midiPath = filePath;
      } else {
        if (d.audio) song.audioPath = await store.uploadFile(d.audio, d.audio.name);
        if (d.audio && d.vocals) song.vocalsPath = await store.uploadFile(d.vocals, d.vocals.name);
        if (!d.audio) song.duration = Math.max(song.duration, (song.notes.at(-1)?.t ?? 0) + 2);
      }
      await store.addSong(song, d.kidIds);
      this.saved = `Added "${song.title}".`;
      this.draft = null;
    } catch (e) {
      this.error = /** @type {Error} */ (e).message;
    } finally {
      this.busy = false;
    }
  }

  /** @param {DragEvent} e */
  onDrop(e) {
    e.preventDefault();
    this.dragging = false;
    void this.addFiles([...(e.dataTransfer?.files ?? [])]);
  }

  render() {
    return html`
      <section class="card">
        <h3>Add from files</h3>
        <div class="drop ${this.dragging ? 'over' : ''}"
          @dragover=${(/** @type {DragEvent} */ e) => { e.preventDefault(); this.dragging = true; }}
          @dragleave=${() => { this.dragging = false; }}
          @drop=${this.onDrop}>
          <div style="font-size:2.4rem">📂</div>
          <div><strong>Drop files here</strong> or
            <button @click=${() => /** @type {HTMLInputElement} */ (this.renderRoot.querySelector('#file')).click()}>Choose files</button></div>
          <div class="muted hint">Karaoke MIDI (.kar, or .mid with lyrics), or an UltraStar .txt together with its MP3.</div>
          <input id="file" type="file" multiple accept=".kar,.mid,.midi,.txt,.mp3,.ogg,.m4a,audio/*"
            @change=${(/** @type {Event} */ e) => { const input = /** @type {HTMLInputElement} */ (e.target); void this.addFiles([...(input.files ?? [])]); input.value = ''; }}>
        </div>
        ${this.error ? html`<div class="error">${this.error}</div>` : nothing}
        ${this.saved ? html`<div class="ok">${this.saved} Find it in the Songs tab.</div>` : nothing}
      </section>
      ${this.draft ? this.renderDraft(this.draft) : nothing}`;
  }

  /** @param {Draft} d */
  renderDraft(d) {
    const song = this.buildSong();
    /** @param {Partial<Draft>} patch */
    const set = (patch) => { this.draft = { ...d, ...patch }; };
    const lines = song ? songLines(/** @type {Song} */ ({ ...song, id: '' })) : [];
    const range = song ? pitchRange(song.notes) : null;
    return html`
      <section class="card">
        <h3>Check the song</h3>
        <div class="two">
          <div class="field"><label for="title">Title</label>
            <input id="title" .value=${d.title} @input=${(/** @type {Event} */ e) => set({ title: /** @type {HTMLInputElement} */ (e.target).value })}></div>
          <div class="field"><label for="artist">Artist</label>
            <input id="artist" .value=${d.artist} @input=${(/** @type {Event} */ e) => set({ artist: /** @type {HTMLInputElement} */ (e.target).value })}></div>
        </div>
        <div class="field"><label>Picture</label>
          <div class="picker">${EMOJIS.map((em) => html`<button class=${em === d.emoji ? 'sel' : ''} @click=${() => set({ emoji: em })}>${em}</button>`)}</div>
        </div>
        ${d.type === 'kar' && d.kar ? html`
          <div class="field"><label for="track">Melody track</label>
            <select id="track" @change=${(/** @type {Event} */ e) => set({ channel: Number(/** @type {HTMLSelectElement} */ (e.target).value) })}>
              ${d.kar.candidates.map((c) => html`<option value=${c.channel} ?selected=${c.channel === d.channel}>
                Channel ${c.channel + 1}: ${Math.round(c.match * 100)}% of words line up · ${c.noteCount} notes</option>`)}
            </select>
            <div class="muted hint">The best match is picked for you. If the notes look wrong, try another channel.</div>
          </div>` : nothing}
        ${d.type === 'ultrastar' ? html`
          <div class="field"><label>Music</label>
            ${d.audio ? html`<div class="row"><span>🎧 ${d.audio.name}</span><button class="bare" @click=${() => set({ audio: null })}>Remove</button></div>`
              : html`<div class="muted hint">Add the song's audio file${d.audioFileName ? html` (<strong>${d.audioFileName}</strong>)` : ''} from your own music so kids sing over the real recording. Without it, a piano plays the melody.</div>`}
            <div><button @click=${() => /** @type {HTMLInputElement} */ (this.renderRoot.querySelector('#audio')).click()}>${d.audio ? 'Change audio' : 'Choose audio file'}</button>
              <input id="audio" type="file" accept="audio/*,.mp3,.ogg,.m4a" @change=${(/** @type {Event} */ e) => { const f = /** @type {HTMLInputElement} */ (e.target).files?.[0]; if (f) set({ audio: f }); }}></div>
          </div>
          ${d.vocalsFileName || d.vocals ? html`
          <div class="field"><label>Singer (guide)</label>
            ${d.vocals ? html`<div class="row"><span>🎤 ${d.vocals.name}</span><button class="bare" @click=${() => set({ vocals: null })}>Remove</button></div>`
              : html`<div class="muted hint">This chart comes with the singer on their own (<strong>${d.vocalsFileName}</strong>). Add it and the Guide button turns the singer up, down or off.</div>`}
            <div><button @click=${() => /** @type {HTMLInputElement} */ (this.renderRoot.querySelector('#vocals')).click()}>${d.vocals ? 'Change' : 'Choose singer file'}</button>
              <input id="vocals" type="file" accept="audio/*,.mp3,.ogg,.m4a" @change=${(/** @type {Event} */ e) => { const f = /** @type {HTMLInputElement} */ (e.target).files?.[0]; if (f) set({ vocals: f }); }}></div>
          </div>` : nothing}` : nothing}
        ${range ? html`
          <div class="field"><label>Notes: ${noteName(range.lo)} to ${noteName(range.hi)}</label>
            <div class="row">
              ${[-1, 0, 1].map((o) => html`<label class="row" style="gap:6px"><input type="radio" name="oct" .checked=${d.octave === o} @change=${() => set({ octave: o })}>
                ${o < 0 ? 'Octave down' : o > 0 ? 'Octave up' : 'As written'}</label>`)}
            </div>
            <div class="muted hint">Scoring already ignores octaves; this only moves where the bars are drawn so they match your kids' voices.</div>
          </div>` : nothing}
        <div class="field"><label>Lyrics (${lines.length} lines, ${song?.notes.length ?? 0} notes)</label>
          <div class="lines">${lines.slice(0, 40).map((l) => html`<div><span class="t">${fmt(l.start)}</span>${l.text}</div>`)}
            ${lines.length > 40 ? html`<div class="muted">…</div>` : nothing}</div>
          <div class="muted hint">Read these through before giving the song to the kids.</div>
        </div>
        <div class="field"><label>Who can sing it</label>
          <div class="row">${store.kids.map((k) => html`<label class="row" style="gap:6px"><input type="checkbox" .checked=${d.kidIds.includes(k.id)}
            @change=${(/** @type {Event} */ e) => set({ kidIds: /** @type {HTMLInputElement} */ (e.target).checked ? [...d.kidIds, k.id] : d.kidIds.filter((x) => x !== k.id) })}>${k.avatar} ${k.name}</label>`)}
          </div>
        </div>
        <div class="row">
          <button @click=${this.preview}>${this.playing ? '■ Stop' : '▶ Listen'}</button>
          <span class="grow"></span>
          <button @click=${() => { this.stopPreview(); this.draft = null; }}>Cancel</button>
          <button class="primary" ?disabled=${this.busy || !song} @click=${this.save}>${this.busy ? 'Saving…' : 'Add song'}</button>
        </div>
      </section>`;
  }
}
customElements.define('song-import', SongImport);

/** @param {number} s */
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
