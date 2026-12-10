// Firestore and Storage security rules. Run with `npm test` from the project root (inside the emulators).
import { after, before, beforeEach, describe, it } from 'node:test';
import { readFileSync } from 'node:fs';
import { assertFails, assertSucceeds, initializeTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs } from 'firebase/firestore';
import { ref, uploadBytes, getBytes } from 'firebase/storage';

let env;
before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-music-lessons',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') },
    storage: { rules: readFileSync(new URL('../storage.rules', import.meta.url), 'utf8') },
  });
});
after(() => env.cleanup());
beforeEach(async () => {
  await env.clearFirestore();
  await env.clearStorage();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'families/alice'), { pinHash: 'x' });
    await setDoc(doc(db, 'families/alice/kids/k1'), { name: 'Ava', allowedSongIds: [] });
    await setDoc(doc(db, 'families/alice/kids/k1/sessions/s1'), { score: 0.5 });
    await setDoc(doc(db, 'families/alice/songs/song1'), { title: 'Song' });
    await uploadBytes(ref(ctx.storage(), 'families/alice/files/a.kar'), new Uint8Array([1, 2, 3]));
  });
});
const alice = () => env.authenticatedContext('alice');
const mallory = () => env.authenticatedContext('mallory');

describe('firestore.rules', () => {
  it('a parent can read and write everything in their own family', async () => {
    const db = alice().firestore();
    await assertSucceeds(getDoc(doc(db, 'families/alice')));
    await assertSucceeds(setDoc(doc(db, 'families/alice/kids/k2'), { name: 'Ben' }));
    await assertSucceeds(getDocs(collection(db, 'families/alice/kids/k1/sessions')));
    await assertSucceeds(deleteDoc(doc(db, 'families/alice/songs/song1')));
  });
  it('other users see nothing and change nothing', async () => {
    const db = mallory().firestore();
    await assertFails(getDoc(doc(db, 'families/alice')));
    await assertFails(getDoc(doc(db, 'families/alice/kids/k1')));
    await assertFails(getDocs(collection(db, 'families/alice/kids/k1/sessions')));
    await assertFails(setDoc(doc(db, 'families/alice/songs/x'), { title: 'Bad' }));
  });
  it('signed-out visitors see nothing', async () => {
    const db = env.unauthenticatedContext().firestore();
    await assertFails(getDoc(doc(db, 'families/alice/kids/k1')));
  });
  it('nothing outside families is readable', async () => {
    await assertFails(getDoc(doc(alice().firestore(), 'other/x')));
  });
});

describe('storage.rules', () => {
  it('a parent can upload and read their song files', async () => {
    const s = alice().storage();
    await assertSucceeds(uploadBytes(ref(s, 'families/alice/files/b.mp3'), new Uint8Array([1])));
    await assertSucceeds(getBytes(ref(s, 'families/alice/files/a.kar')));
  });
  it('other users cannot read or write them', async () => {
    const s = mallory().storage();
    await assertFails(getBytes(ref(s, 'families/alice/files/a.kar')));
    await assertFails(uploadBytes(ref(s, 'families/alice/files/c.mp3'), new Uint8Array([1])));
  });
  it('files elsewhere are refused', async () => {
    await assertFails(uploadBytes(ref(alice().storage(), 'public/x.mp3'), new Uint8Array([1])));
  });
});
