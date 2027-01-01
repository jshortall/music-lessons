// The keyboard itself, over USB (Web MIDI). Made for the Akai MPK Mini Play mk3: 25 keys on channel 1, drum pads on
// channel 10 (ignored), octave buttons that move the keys' pitches, and its own speaker, so the app only listens.

import { deviceSettings, updateDeviceSettings } from '../../device.js';
import { KEY_COUNT, LOW_KEY } from './keyboard.js';

const PAD_CHANNEL = 9; // channel 10, counted from 0

/** @typedef {{ midi: number, raw: number, at: number }} Press midi: the key's place on the app's keyboard; raw: what it sent; at: ms (performance.now). */

/** Browsers without Web MIDI (Safari, and every browser on iPhones and iPads) can't hear a USB keyboard. */
export const midiSupported = () => typeof navigator !== 'undefined' && 'requestMIDIAccess' in navigator;

/** @type {Promise<MIDIAccess> | null} */
let accessPromise = null;
/** Asks for MIDI access once; the browser may show a prompt. */
function midiAccess() {
  if (!midiSupported()) return Promise.reject(new Error("This browser can't connect to a piano keyboard. Use Chrome, Edge or Firefox on a computer, or Chrome on Android."));
  accessPromise ??= navigator.requestMIDIAccess().catch((e) => {
    accessPromise = null;
    const name = /** @type {Error} */ (e)?.name;
    throw name === 'NotAllowedError' || name === 'SecurityError'
      ? new Error('The piano keyboard is blocked. Allow MIDI devices for this site in the browser settings, then try again.') : e;
  });
  return accessPromise;
}

/** The ports to listen to: the Akai if it's there, else any real keyboard (not Linux's "Midi Through"). @param {Iterable<MIDIInput>} inputs */
export function pickInputs(inputs) {
  const real = [...inputs].filter((i) => i.state === 'connected' && !/through/i.test(i.name ?? ''));
  const akai = real.filter((i) => /mpk|akai/i.test(`${i.name} ${i.manufacturer}`));
  return akai.length ? akai : real;
}

export class MidiKeyboard {
  /** @param {{ base?: number, onBase?: (base: number) => void }} [opts] base: what the leftmost key sends. */
  constructor({ base = LOW_KEY, onBase } = {}) {
    this.base = base;
    this.onBase = onBase;
    /** Keys held down, by the pitch they sent. @type {Map<number, Press>} */
    this.held = new Map();
    /** @type {Press[]} */ this.presses = [];
    /** @type {MIDIAccess | null} */ this.access = null;
    /** @type {MIDIInput[]} */ this.inputs = [];
    /** Plugged in or unplugged. @type {(() => void) | null} */ this.onchange = null;
    /** @type {((p: Press) => void) | null} */ this.onpress = null;
  }

  /** Opens the keyboard with this device's saved settings. It may not be plugged in yet: see `connected`. */
  static async open() {
    const kb = new MidiKeyboard({ base: deviceSettings().pianoBase, onBase: (pianoBase) => updateDeviceSettings({ pianoBase }) });
    kb.access = await midiAccess();
    kb.access.addEventListener('statechange', kb.refresh);
    kb.refresh();
    return kb;
  }

  get connected() { return this.inputs.length > 0; }
  get name() { return this.inputs[0]?.name ?? ''; }

  refresh = () => {
    if (!this.access) return;
    const next = pickInputs(this.access.inputs.values());
    if (next.length === this.inputs.length && next.every((x, i) => x === this.inputs[i])) return;
    for (const i of this.inputs) i.removeEventListener('midimessage', this.onMessage);
    this.inputs = next;
    for (const i of next) {
      i.addEventListener('midimessage', this.onMessage);
      void i.open().catch((e) => console.warn('Could not open the keyboard', e));
    }
    this.held.clear(); // unplugged with keys down: no "key up" will come
    this.onchange?.();
  };

  onMessage = (/** @type {MIDIMessageEvent} */ e) => { if (e.data) this.handle(e.data, e.timeStamp || performance.now()); };

  /** @param {Uint8Array | number[]} data @param {number} at */
  handle(data, at) {
    const [status, note, value] = data;
    if (status >= 0xf0 || (status & 0x0f) === PAD_CHANNEL) return;
    const kind = status & 0xf0;
    if (kind === 0x90 && value > 0) {
      // A key beyond the 25 means an octave button was pressed: move along with it.
      const before = this.base;
      while (note < this.base) this.base -= 12;
      while (note >= this.base + KEY_COUNT) this.base += 12;
      if (this.base !== before) this.onBase?.(this.base);
      const press = { midi: note - this.base + LOW_KEY, raw: note, at };
      this.held.set(note, press);
      this.presses.push(press);
      if (this.presses.length > 100) this.presses.shift();
      this.onpress?.(press);
    } else if (kind === 0x80 || kind === 0x90) this.held.delete(note);
    else if (kind === 0xb0 && (note === 120 || note === 123)) this.held.clear();
  }

  /** Sets which pitch the leftmost key sends. @param {number} raw */
  setBase(raw) {
    this.base = raw;
    this.onBase?.(raw);
  }

  /** Presses since the last call. */
  takePresses() {
    const p = this.presses;
    this.presses = [];
    return p;
  }

  /** Note names held down (pitch classes), or null when none. @returns {Set<number> | null} */
  heldTones() {
    return this.held.size ? new Set([...this.held.values()].map((p) => p.midi % 12)) : null;
  }

  /** When the newest key still held was pressed (ms), or -1. */
  get newestHeld() { return Math.max(-1, ...[...this.held.values()].map((p) => p.at)); }

  stop() {
    this.access?.removeEventListener('statechange', this.refresh);
    for (const i of this.inputs) i.removeEventListener('midimessage', this.onMessage);
    this.inputs = [];
    this.held.clear();
    this.onchange = this.onpress = null;
  }
}
