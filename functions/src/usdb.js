// Talks to usdb.animux.de, the UltraStar song database. It has no API, so this reads its web pages
// with the parent's own USDB account, the same way the open-source usdb_syncer app does.
// If the site changes its pages, only this file needs fixing.

const BASE = 'https://usdb.animux.de/';
const UA = 'music-lessons-family-app/1.0';
const NOT_LOGGED_IN = 'You are not logged in';
const LOGIN_INVALID = 'Login or Password invalid';

/** @typedef {{ id: string, title: string, artist: string, detail: string }} UsdbHit */

/** Session cookie, reused between calls while the function instance stays warm. */
let cookie = '';

/**
 * @param {string} user
 * @param {string} pass
 */
async function login(user, pass) {
  const res = await fetch(BASE, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA },
    body: new URLSearchParams({ user, pass, login: 'Login' }),
    redirect: 'manual',
  });
  const set = res.headers.getSetCookie().map((c) => c.split(';')[0]).filter(Boolean);
  const text = await res.text();
  if (text.includes(LOGIN_INVALID)) throw new Error('USDB rejected the username or password.');
  if (!set.length) throw new Error('USDB login did not return a session.');
  cookie = set.join('; ');
}

/**
 * POSTs a form to a USDB page, logging in first if needed.
 * @param {Record<string, string>} params Query string, e.g. { link: 'list' }.
 * @param {Record<string, string>} form
 * @param {{ user: string, pass: string }} auth
 */
async function post(params, form, auth) {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!cookie) await login(auth.user, auth.pass);
    const res = await fetch(`${BASE}index.php?${new URLSearchParams(params)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'User-Agent': UA, Cookie: cookie },
      body: new URLSearchParams(form),
    });
    if (!res.ok) throw new Error(`USDB returned ${res.status}`);
    const html = await res.text();
    if (html.includes(NOT_LOGGED_IN)) { cookie = ''; continue; }
    return html;
  }
  throw new Error('Could not log in to USDB.');
}

const ROW = new RegExp(
  '<tr class="list_tr\\d"\\s+data-songid="(\\d+)"[^>]*>[\\s\\S]*?' +
  '<td[^>]*>\\s*<img[^>]*></td>\\s*' +
  '<td[^>]*>([\\s\\S]*?)</td>\\s*' +        // artist
  '<td[^>]*><a [^>]*>([\\s\\S]*?)</td>\\s*' + // title (sometimes without </a>)
  '<td[^>]*>[\\s\\S]*?</td>\\s*' +           // genre
  '<td[^>]*>[\\s\\S]*?</td>\\s*' +           // year
  '<td[^>]*>[\\s\\S]*?</td>\\s*' +           // edition
  '<td[^>]*>([\\s\\S]*?)</td>\\s*' +         // golden notes
  '<td[^>]*>([\\s\\S]*?)</td>\\s*' +         // language
  '<td[^>]*>[\\s\\S]*?</td>\\s*' +           // creator
  '<td[^>]*>([\\s\\S]*?)</td>\\s*' +         // rating (star images)
  '<td[^>]*>([\\s\\S]*?)</td>',              // views
  'g',
);

/**
 * Reads the rows of a USDB song list page.
 * @param {string} html
 * @returns {UsdbHit[]}
 */
export function parseSongList(html) {
  /** @type {UsdbHit[]} */
  const hits = [];
  for (const m of html.matchAll(ROW)) {
    const stars = (m[6].match(/\/star\.png/g) ?? []).length + 0.5 * (m[6].match(/half_star\.png/g) ?? []).length;
    const language = text(m[5]);
    const views = text(m[7]);
    hits.push({
      id: m[1],
      artist: text(m[2]),
      title: text(m[3]),
      detail: [language, stars ? `${'★'.repeat(Math.round(stars))}` : '', views ? `${views} views` : '', /yes|ja|oui/i.test(text(m[4])) ? 'golden notes' : '']
        .filter(Boolean).join(' · '),
    });
  }
  return hits;
}

/**
 * Searches by title and by artist and merges the results, best rated first.
 * @param {string} query
 * @param {{ user: string, pass: string }} auth
 */
export async function searchUsdb(query, auth) {
  const base = { order: 'rating', ud: 'desc', limit: '25', details: '1', start: '0' };
  const [byTitle, byArtist] = await Promise.all([
    post({ link: 'list' }, { ...base, title: query }, auth),
    post({ link: 'list' }, { ...base, interpret: query }, auth),
  ]);
  /** @type {Map<string, UsdbHit>} */
  const seen = new Map();
  for (const hit of [...parseSongList(byTitle), ...parseSongList(byArtist)]) if (!seen.has(hit.id)) seen.set(hit.id, hit);
  return [...seen.values()].slice(0, 40);
}

/**
 * Downloads one song's UltraStar text.
 * @param {string} id
 * @param {{ user: string, pass: string }} auth
 */
export async function fetchUsdbTxt(id, auth) {
  if (!/^\d{1,7}$/.test(id)) throw new Error('Bad song id');
  const html = await post({ link: 'gettxt', id }, { wd: '1' }, auth);
  const m = /<textarea[^>]*>([\s\S]*?)<\/textarea>/i.exec(html);
  if (!m) throw new Error('USDB page had no song text (it may have changed).');
  return decodeEntities(m[1]);
}

/** @param {string} html */
function text(html) {
  return decodeEntities(html.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

/** @param {string} s */
export function decodeEntities(s) {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#039;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
}
