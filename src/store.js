import {
  addDoc, arrayRemove, collection, deleteDoc, deleteField, doc, FieldPath, getDocs, limit, onSnapshot, orderBy, query,
  serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';
import { deleteObject, getBytes, getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { db, storage } from './firebase';
import { BUILTIN_BY_ID, BUILTIN_SONGS, DEFAULT_SONG_IDS } from './instruments/singing/songs/builtin.js';
import { newStickers, nextStreak } from './stickers.js';

/** @typedef {import('./types').Kid} Kid */
/** @typedef {import('./types').Song} Song */
/** @typedef {import('./types').Family} Family */
/** @typedef {import('./types').Session} Session */

/**
 * Live copies of the family's data. Fires `change` whenever anything updates.
 */
class Store extends EventTarget {
  /** @type {string | null} */ uid = null;
  /** @type {Family} */ family = {};
  /** @type {Kid[]} */ kids = [];
  /** Imported songs (built-in ones live in code). @type {Song[]} */ songs = [];
  ready = false;
  /** @type {Array<() => void>} */ unsubs = [];

  /** Every song the family has: built-in first, then imported, by title. */
  get allSongs() {
    return [...BUILTIN_SONGS, ...[...this.songs].sort((a, b) => a.title.localeCompare(b.title))];
  }

  /** @param {string} id */
  song(id) {
    return BUILTIN_BY_ID.get(id) ?? this.songs.find((s) => s.id === id);
  }

  /** @param {string} id */
  kid(id) { return this.kids.find((k) => k.id === id); }

  /** @param {...string} path */
  ref(...path) { return doc(db, 'families', /** @type {string} */ (this.uid), ...path); }
  /** @param {...string} path */
  col(...path) { return collection(db, 'families', /** @type {string} */ (this.uid), .../** @type {[string]} */ (path)); }

  /** @param {string} uid */
  start(uid) {
    this.stop();
    this.uid = uid;
    const loaded = new Set();
    /** @param {string} key */
    const done = (key) => {
      loaded.add(key);
      if (!this.ready && loaded.size === 3) this.ready = true;
      this.emit();
    };
    this.unsubs.push(
      onSnapshot(doc(db, 'families', uid), (snap) => {
        this.family = /** @type {Family} */ (snap.data() ?? {});
        done('family');
      }),
      onSnapshot(this.col('kids'), (snap) => {
        this.kids = snap.docs
          .map((d) => /** @type {Kid} */ (/** @type {unknown} */ ({ id: d.id, allowedSongIds: [], ...d.data() })))
          .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.name.localeCompare(b.name));
        done('kids');
      }),
      onSnapshot(this.col('songs'), (snap) => {
        this.songs = snap.docs.map((d) => /** @type {Song} */ ({ ...d.data(), id: d.id }));
        done('songs');
      }),
    );
  }

  stop() {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.uid = null;
    this.ready = false;
    this.family = {};
    this.kids = [];
    this.songs = [];
  }

  emit() { this.dispatchEvent(new Event('change')); }

  // --- Family settings & PIN ---

  /** @param {Partial<Family>} patch */
  updateFamily(patch) {
    return setDoc(doc(db, 'families', /** @type {string} */ (this.uid)), patch, { merge: true });
  }

  /** @param {string} pin */
  async setPin(pin) {
    const salt = crypto.randomUUID();
    await this.updateFamily({ pinSalt: salt, pinHash: await hashPin(pin, salt) });
  }

  /** @param {string} pin */
  async checkPin(pin) {
    const { pinHash, pinSalt } = this.family;
    if (!pinHash || !pinSalt) return true;
    return (await hashPin(pin, pinSalt)) === pinHash;
  }

  // --- Kids ---

  /** @param {Omit<Kid, 'id' | 'allowedSongIds'> & { allowedSongIds?: string[] }} kid */
  addKid(kid) {
    return addDoc(this.col('kids'), {
      allowedSongIds: DEFAULT_SONG_IDS, best: {}, sort: this.kids.length, ...kid,
    });
  }

  /** @param {string} id @param {Partial<Kid>} patch */
  updateKid(id, patch) {
    const { id: _ignored, ...rest } = /** @type {Kid} */ (patch);
    return updateDoc(this.ref('kids', id), rest);
  }

  /** Deletes a kid and their history. @param {string} id */
  async deleteKid(id) {
    const sessions = await getDocs(this.col('kids', id, 'sessions'));
    const batch = writeBatch(db);
    sessions.docs.forEach((d) => batch.delete(d.ref));
    batch.delete(this.ref('kids', id));
    await batch.commit();
  }

  /** @param {string} kidId @param {string} songId @param {boolean} allowed */
  setSongAllowed(kidId, songId, allowed) {
    return this.setSongsAllowed(kidId, [songId], allowed);
  }

  /** @param {string} kidId @param {string[]} songIds @param {boolean} allowed */
  setSongsAllowed(kidId, songIds, allowed) {
    const kid = this.kid(kidId);
    if (!kid) return Promise.resolve();
    const ids = new Set(kid.allowedSongIds);
    for (const id of songIds) { if (allowed) ids.add(id); else ids.delete(id); }
    return this.updateKid(kidId, { allowedSongIds: [...ids] });
  }

  // --- Songs ---

  /**
   * Saves an imported song and lets the chosen kids see it.
   * @param {Omit<Song, 'id'>} song
   * @param {string[]} kidIds
   */
  async addSong(song, kidIds) {
    const clean = JSON.parse(JSON.stringify(song)); // Firestore rejects undefined fields
    const docRef = await addDoc(this.col('songs'), { ...clean, addedAt: serverTimestamp() });
    await Promise.all(kidIds.map((k) => this.setSongAllowed(k, docRef.id, true)));
    return docRef.id;
  }

  /** @param {string} id @param {Partial<Song>} patch */
  updateSong(id, patch) {
    return updateDoc(this.ref('songs', id), JSON.parse(JSON.stringify(patch)));
  }

  /** @param {string} id */
  async deleteSong(id) {
    const song = this.songs.find((s) => s.id === id);
    await Promise.all(this.kids
      .filter((k) => k.allowedSongIds.includes(id))
      .map((k) => updateDoc(this.ref('kids', k.id), { allowedSongIds: arrayRemove(id) })));
    await deleteDoc(this.ref('songs', id));
    if (this.family.songSections?.[id]) await this.setSongSection(id, null);
    for (const path of [song?.midiPath, song?.audioPath, song?.vocalsPath]) {
      if (path && !this.songs.some((s) => s.id !== id && [s.midiPath, s.audioPath, s.vocalsPath].includes(path))) {
        await deleteObject(ref(storage, path)).catch(() => {});
      }
    }
  }

  // --- Sections ---

  /** Adds a section to the end of the song screen. @param {string} name @returns {Promise<string>} its id */
  async addSection(name) {
    const id = `custom:${crypto.randomUUID()}`;
    await this.updateFamily({ sections: [...(this.family.sections ?? []), { id, name }] });
    return id;
  }

  /** @param {string} id @param {string} name */
  renameSection(id, name) {
    return this.updateFamily({ sections: (this.family.sections ?? []).map((s) => (s.id === id ? { ...s, name } : s)) });
  }

  /** Moves a section one place up (-1) or down (+1) among the added sections. @param {string} id @param {-1 | 1} by */
  moveSection(id, by) {
    const list = [...(this.family.sections ?? [])];
    const i = list.findIndex((s) => s.id === id);
    const j = i + by;
    if (i < 0 || j < 0 || j >= list.length) return Promise.resolve();
    [list[i], list[j]] = [list[j], list[i]];
    return this.updateFamily({ sections: list });
  }

  /** Removes a section; its songs go back to their usual sections. @param {string} id */
  deleteSection(id) {
    /** @type {Record<string, any>} */
    const placements = {};
    for (const [songId, sectionId] of Object.entries(this.family.songSections ?? {})) {
      if (sectionId === id) placements[songId] = deleteField();
    }
    return setDoc(doc(db, 'families', /** @type {string} */ (this.uid)), {
      sections: (this.family.sections ?? []).filter((s) => s.id !== id),
      songSections: placements,
    }, { merge: true });
  }

  /**
   * Puts a song in a section. Passing the song's usual section (or null) clears the override.
   * @param {string} songId @param {string | null} sectionId
   */
  setSongSection(songId, sectionId) {
    return setDoc(doc(db, 'families', /** @type {string} */ (this.uid)), {
      songSections: { [songId]: sectionId ?? deleteField() },
    }, { merge: true });
  }

  // --- Files ---

  /**
   * @param {Blob} blob
   * @param {string} name Original file name (for the extension).
   */
  async uploadFile(blob, name) {
    const ext = (/\.([a-z0-9]{1,5})$/i.exec(name)?.[1] ?? 'bin').toLowerCase();
    const path = `families/${this.uid}/files/${crypto.randomUUID()}.${ext}`;
    await uploadBytes(ref(storage, path), blob, { contentType: blob.type || undefined, customMetadata: { name } });
    return path;
  }

  /** @param {string} path */
  fileBytes(path) { return getBytes(ref(storage, path)); }
  /** @param {string} path */
  fileUrl(path) { return getDownloadURL(ref(storage, path)); }

  // --- History ---

  /**
   * Saves a finished song, updates best stars and the practice streak, and hands out new stickers.
   * @param {string} kidId
   * @param {Omit<import('./types').Session, 'id' | 'at'>} result
   * @param {string} [best] Key for best stars (default: the song id, for singing).
   * @param {{ chords?: boolean, lessons?: Song[] }} [ctx] For stickers: chords were played; lessons on the instrument played.
   * @returns {Promise<{ stickers: string[], streak: number }>} New stickers and the streak now.
   */
  async recordSession(kidId, result, best = result.songId, { chords = false, lessons = [] } = {}) {
    const clean = JSON.parse(JSON.stringify(result)); // Firestore rejects undefined fields
    await addDoc(this.col('kids', kidId, 'sessions'), { ...clean, at: serverTimestamp() });
    const kid = this.kid(kidId);
    if (!kid) return { stickers: [], streak: 0 };
    const prev = kid.best?.[best] ?? 0;
    const bests = { ...(kid.best ?? {}), ...(result.stars > prev ? { [best]: result.stars } : {}) };
    const streak = nextStreak(kid.streak);
    const got = newStickers({
      kid, best: bests, streak: streak.days, stars: result.stars, chords, effort: result.effort ?? 0,
      wait: !!result.wait, bestKey: best.replace(/\|wait$/, ''), lessons,
    });
    /** @type {any[]} */ const fields = [new FieldPath('streak'), streak];
    if (result.stars > prev) fields.push(new FieldPath('best', best), result.stars);
    if (got.length) fields.push(new FieldPath('stickers'), [...(kid.stickers ?? []), ...got]);
    await updateDoc(this.ref('kids', kidId), fields[0], fields[1], ...fields.slice(2));
    return { stickers: got, streak: streak.days };
  }

  /** Remembers how a kid last played a song. @param {string} kidId @param {string} songId @param {string} play */
  setPlay(kidId, songId, play) {
    if (this.kid(kidId)?.plays?.[songId] === play) return Promise.resolve();
    return updateDoc(this.ref('kids', kidId), new FieldPath('plays', songId), play);
  }

  /** Saves a kid's key change for a song on an instrument. @param {string} kidId @param {string} key @param {number} value */
  setKidKey(kidId, key, value) {
    return updateDoc(this.ref('kids', kidId), new FieldPath('keys', key), value);
  }

  /** @param {string} kidId @param {number} [max] @returns {Promise<Session[]>} */
  async sessions(kidId, max = 50) {
    // (History loads up to a few hundred to chart weeks of practice.)
    const snap = await getDocs(query(this.col('kids', kidId, 'sessions'), orderBy('at', 'desc'), limit(max)));
    return snap.docs.map((d) => /** @type {Session} */ ({ id: d.id, ...d.data() }));
  }
}

/** @param {string} pin @param {string} salt */
async function hashPin(pin, salt) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const store = new Store();

/** Lit controller: re-renders the host whenever the store changes. */
export class StoreController {
  /** @param {import('lit').ReactiveControllerHost} host */
  constructor(host) {
    this.host = host;
    this.onChange = () => host.requestUpdate();
    host.addController(this);
  }
  hostConnected() { store.addEventListener('change', this.onChange); }
  hostDisconnected() { store.removeEventListener('change', this.onChange); }
}
