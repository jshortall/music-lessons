// Hash routes, so the browser's back button works on phones and tablets.

/**
 * @typedef {{ name: 'home' } | { name: 'kid', kidId: string } | { name: 'sing', kidId: string, songId: string, play?: string } | { name: 'parent', tab?: string }} Route
 * @returns {Route}
 */
export function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/').map(decodeURIComponent);
  if (parts[0] === 'parent') return { name: 'parent', tab: parts[1] || undefined };
  if (parts[0] === 'kid' && parts[1]) {
    if (parts[2] === 'sing' && parts[3]) return { name: 'sing', kidId: parts[1], songId: parts[3], play: parts[4] || undefined };
    return { name: 'kid', kidId: parts[1] };
  }
  return { name: 'home' };
}

/** @param {string} hash */
export function go(hash) {
  if (location.hash !== hash) location.hash = hash;
}

/** Builds a route hash, encoding ids (built-in song ids contain ":"). @param {...string} parts */
export const routeTo = (...parts) => `#/${parts.map(encodeURIComponent).join('/')}`;
