import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';
import { setGlobalOptions } from 'firebase-functions/v2';
import { searchUsdb, fetchUsdbTxt } from './usdb.js';

setGlobalOptions({ region: 'us-central1', maxInstances: 2 });

// The parent's own usdb.animux.de account. Set with:
//   firebase functions:secrets:set USDB_USER
//   firebase functions:secrets:set USDB_PASSWORD
// For the emulator, put USDB_USER=... and USDB_PASSWORD=... in functions/.secret.local
const USDB_USER = defineSecret('USDB_USER');
const USDB_PASSWORD = defineSecret('USDB_PASSWORD');

/** @param {import('firebase-functions/v2/https').CallableRequest} req */
function requireUser(req) {
  if (!req.auth) throw new HttpsError('unauthenticated', 'Sign in first.');
}

function usdbAuth() {
  const user = USDB_USER.value(), pass = USDB_PASSWORD.value();
  // The secrets are created holding "unset" so the functions can deploy before there's an account.
  return user && pass && user !== 'unset' && pass !== 'unset' ? { user, pass } : null;
}

/** @param {unknown} e */
function fail(e) {
  console.error(e);
  throw new HttpsError('unavailable', e instanceof Error ? e.message : 'The song site did not answer.');
}

export const searchUltrastar = onCall({ secrets: [USDB_USER, USDB_PASSWORD], timeoutSeconds: 30 }, async (req) => {
  requireUser(req);
  const query = String(req.data?.query ?? '').trim().slice(0, 80);
  const auth = usdbAuth();
  if (!auth) return { hits: [], configured: false };
  if (query.length < 2) return { hits: [], configured: true };
  try {
    return { hits: await searchUsdb(query, auth), configured: true };
  } catch (e) { return fail(e); }
});

export const fetchUltrastar = onCall({ secrets: [USDB_USER, USDB_PASSWORD], timeoutSeconds: 30 }, async (req) => {
  requireUser(req);
  const auth = usdbAuth();
  if (!auth) throw new HttpsError('failed-precondition', 'USDB account not set up.');
  try {
    const text = await fetchUsdbTxt(String(req.data?.id ?? ''), auth);
    return { text, fileName: `usdb-${req.data.id}.txt` };
  } catch (e) { return fail(e); }
});
