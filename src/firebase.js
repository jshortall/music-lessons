import { initializeApp } from 'firebase/app';
import {
  connectAuthEmulator, getAuth, GoogleAuthProvider, signInWithCredential, signInWithPopup, signOut,
} from 'firebase/auth';
import { connectFirestoreEmulator, initializeFirestore, persistentLocalCache } from 'firebase/firestore';
import { connectFunctionsEmulator, getFunctions, httpsCallable } from 'firebase/functions';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

const env = import.meta.env;
export const usingEmulators = env.DEV && env.VITE_USE_EMULATORS !== 'false';

const app = initializeApp(usingEmulators
  ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-music-lessons', appId: 'demo', storageBucket: 'demo-music-lessons.appspot.com' }
  : {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      appId: env.VITE_FIREBASE_APP_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET,
    });

export const auth = getAuth(app);
// Cached on the device so songs and profiles open quickly (and work on a flaky connection).
export const db = initializeFirestore(app, usingEmulators ? {} : { localCache: persistentLocalCache() });
export const storage = getStorage(app);
const functions = getFunctions(app, 'us-central1');

if (usingEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
}

export function signIn() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return signInWithPopup(auth, provider);
}
export const logOut = () => signOut(auth);

/** Emulator only: sign in as a test parent (the Auth emulator accepts unsigned Google tokens). */
export function signInTestUser() {
  if (!usingEmulators) throw new Error('Only available with the emulators');
  const token = JSON.stringify({ sub: 'test-parent', email: 'parent@example.com', email_verified: true, name: 'Test Parent' });
  return signInWithCredential(auth, GoogleAuthProvider.credential(token));
}

/**
 * A typed wrapper around a callable Cloud Function.
 * @template [Req=void]
 * @template [Res=unknown]
 * @param {string} name
 * @returns {(data: Req) => Promise<Res>}
 */
function callable(name) {
  /** @type {import('firebase/functions').HttpsCallable<Req, Res>} */
  const fn = httpsCallable(functions, name, { timeout: 120_000 });
  return async (data) => (await fn(data)).data;
}

/**
 * @typedef {object} SearchHit
 * @property {string} id Source-specific id to pass to the fetch function.
 * @property {string} title
 * @property {string} [artist]
 * @property {string} [detail] Extra info, e.g. "Golden notes" or play count.
 */

export const api = {
  /** @type {(data: { query: string }) => Promise<{ hits: SearchHit[], configured: boolean }>} */
  searchUltrastar: callable('searchUltrastar'),
  /** @type {(data: { id: string }) => Promise<{ text: string, fileName: string }>} */
  fetchUltrastar: callable('fetchUltrastar'),
};
