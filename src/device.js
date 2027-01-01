// Settings that belong to this device (phone, iPad, laptop, TV browser), not to the family:
// every device has its own speaker delay, microphone and room. Kept in localStorage.

const KEY = 'music-lessons.device';

/**
 * @typedef {object} SoundCheck Results of the grown-ups' sound check on this device.
 * @property {number} at When it ran (ms since epoch).
 * @property {number | null} roundTripMs Measured delay from the speaker to the microphone, if the test tones were heard.
 * @property {Record<string, number>} leak Share of time (0–1) the mic heard the guide melody instead of silence, per guide level.
 * @property {boolean} headphones Whether the headphones setting was on during the check.
 */

/**
 * @typedef {object} DeviceSettings
 * @property {number} [syncOffsetMs] Extra delay added to latency compensation on this device.
 * @property {number} [gate] Mic level (RMS) below which it counts as silence, from the mic check.
 * @property {number} [micCheckedAt] When the kids' mic check last passed here.
 * @property {number} [guide] Index of the guide level picked last time.
 * @property {SoundCheck} [soundCheck]
 * @property {string} [voiceInput] Microphone for singing (a device id; unset = the system's default microphone).
 * @property {string} [instrumentInput] Input for guitars, e.g. a USB guitar interface (unset = same as singing).
 * @property {number} [instrumentGate] Instrument input level below which it counts as silence, from the play check.
 * @property {number} [instrumentCheckedAt] When the play check last passed here.
 * @property {number} [pianoBase] MIDI note the piano keyboard's leftmost key sends (its octave buttons change it).
 * @property {number} [pianoCheckedAt] When the keyboard check last passed here.
 */

/** @returns {DeviceSettings} */
export function deviceSettings() {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
}

/** @param {Partial<DeviceSettings>} patch */
export function updateDeviceSettings(patch) {
  const next = { ...deviceSettings(), ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode: settings last for this visit only */ }
  return next;
}

/**
 * Singing and playing at once needs the voice and the guitar on two different inputs (e.g. a headset mic and a
 * USB guitar interface): one microphone hearing both can't tell them apart.
 * @param {DeviceSettings} [dev]
 */
export function hasTwoInputs(dev = deviceSettings()) {
  return !!(dev.voiceInput && dev.instrumentInput && dev.voiceInput !== dev.instrumentInput);
}

/**
 * Settings for opening the instrument input. A guitar plugged into an interface is a clean signal with no speaker
 * in it, so echo cancellation (which can eat guitar notes) is off; through the room mic it works like singing.
 * @param {DeviceSettings} dev @param {boolean} headphones
 */
export function instrumentInputOptions(dev, headphones) {
  const direct = !!dev.instrumentInput && dev.instrumentInput !== dev.voiceInput;
  return { deviceId: dev.instrumentInput ?? dev.voiceInput, echoCancellation: direct ? false : !headphones };
}
