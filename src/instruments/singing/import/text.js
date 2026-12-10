/**
 * Decodes text from an old file: UTF-8 if it's valid, otherwise Windows-1252 (most old karaoke files).
 * @param {Uint8Array | ArrayBuffer} bytes
 */
export function decodeText(bytes) {
  const u8 = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(u8).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(u8);
  }
}
