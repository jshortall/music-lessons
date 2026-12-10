// Kept separate from player.js so screens can start the download without loading the synth code.
export const SOUNDFONT_URL = '/soundfont/GeneralUserGS.sf3';

/** @type {Promise<ArrayBuffer> | null} */
let soundfontPromise = null;

/** Starts downloading the instrument sounds (8 MB) early, e.g. when a kid opens their song list. */
export function preloadSoundfont() {
  soundfontPromise ??= fetch(SOUNDFONT_URL).then((r) => {
    if (!r.ok) throw new Error(`Couldn't load instrument sounds (${r.status})`);
    return r.arrayBuffer();
  }).catch((e) => { soundfontPromise = null; throw e; });
  return soundfontPromise;
}
