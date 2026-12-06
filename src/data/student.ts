// Students editing their own presenter info (#/presenter). Uses a SEPARATE Firebase app instance with
// its own sign-in, so a student's Google account never replaces or links to the anonymous
// reviewer identity on the same browser: reviews stay anonymous. Only the lazy-loaded student
// page imports this module.
import { useEffect, useState } from 'react';
import { initializeApp } from 'firebase/app';
import {
    browserLocalPersistence,
    browserPopupRedirectResolver,
    connectAuthEmulator,
    GoogleAuthProvider,
    indexedDBLocalPersistence,
    initializeAuth,
    onAuthStateChanged,
    signInWithCredential,
    signInWithPopup,
    signOut,
    type User,
} from 'firebase/auth';
import {
    collection,
    connectFirestoreEmulator,
    deleteField,
    doc,
    getDocs,
    getFirestore,
    query,
    serverTimestamp,
    updateDoc,
    where,
} from 'firebase/firestore';
import { connectStorageEmulator, deleteObject, getDownloadURL, getStorage, ref, uploadBytes } from 'firebase/storage';
import { EMULATOR_PORTS, emulatorHost, firebaseConfig, usingEmulator } from '../firebase';
import { presenterImageFolder, storagePathFromUrl } from './storagePath';
import { checkProjectImageSize, prepareProjectImage } from './projectImage';
import type { Presenter, SessionState } from '../types';
import { toPresenter } from './store';
import { normalizeProjectUrl, studentIdFromEmail } from './validation';

export { IMAGE_MAX_SIDE, ImageFileError } from './projectImage';

const app = initializeApp(firebaseConfig, 'student');
export const studentAuth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });
const sdb = getFirestore(app);
const sstorage = getStorage(app);

if (usingEmulator) {
    connectFirestoreEmulator(sdb, emulatorHost, EMULATOR_PORTS.firestore);
    connectStorageEmulator(sstorage, emulatorHost, EMULATOR_PORTS.storage);
    connectAuthEmulator(studentAuth, `http://${emulatorHost}:${EMULATOR_PORTS.auth}`, { disableWarnings: true });
}

export async function studentSignIn(): Promise<void> {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ hd: 'student.neumont.edu', prompt: 'select_account' });
    await signInWithPopup(studentAuth, provider, browserPopupRedirectResolver);
}

export const studentSignOut = () => signOut(studentAuth);

// Dev + emulator only, like __devSignIn in auth.ts: lets browser tests sign in as a student.
if (import.meta.env.DEV && usingEmulator && typeof window !== 'undefined') {
    (window as unknown as { __devStudentSignIn: (email: string) => Promise<void> }).__devStudentSignIn = async (email: string) => {
        const credential = GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true }));
        await signInWithCredential(studentAuth, credential);
    };
}

export type StudentState =
    | { status: 'loading' }
    | { status: 'signed-out' }
    | { status: 'not-student'; user: User }
    | { status: 'student'; user: User; studentId: string };

export function useStudent(): StudentState {
    const [state, setState] = useState<StudentState>({ status: 'loading' });
    useEffect(
        () =>
            onAuthStateChanged(studentAuth, (user) => {
                if (!user || user.isAnonymous) return setState({ status: 'signed-out' });
                const id = user.emailVerified ? studentIdFromEmail(user.email) : null;
                setState(id ? { status: 'student', user, studentId: id } : { status: 'not-student', user });
            }),
        []
    );
    return state;
}

export interface MyPresentation {
    session: { id: string; title: string; description: string; state: SessionState; createdAt: number };
    presenter: Presenter;
}

/** Every session the student presents in, newest first, with their presenter record. */
export async function getMyPresentations(studentId: string): Promise<MyPresentation[]> {
    const sessions = await getDocs(query(collection(sdb, 'sessions'), where('presenterStudentIds', 'array-contains', studentId)));
    const out: MyPresentation[] = [];
    await Promise.all(
        sessions.docs.map(async (s) => {
            const data = s.data();
            const mine = await getDocs(query(collection(sdb, 'sessions', s.id, 'presenters'), where('studentId', '==', studentId)));
            for (const p of mine.docs) {
                out.push({
                    session: {
                        id: s.id,
                        title: data.title ?? '',
                        description: data.description ?? '',
                        state: data.state,
                        createdAt: data.createdAt?.toMillis?.() ?? 0,
                    },
                    presenter: toPresenter(p.id, p.data()),
                });
            }
        })
    );
    return out.sort((a, b) => b.session.createdAt - a.session.createdAt);
}

/** Saves the student's own name, project title, description and link (rules check everything). */
export async function saveMyInfo(
    sessionId: string,
    presenterId: string,
    info: { displayName: string; projectTitle: string; description: string; projectUrl: string }
): Promise<void> {
    await updateDoc(doc(sdb, 'sessions', sessionId, 'presenters', presenterId), {
        displayName: info.displayName.trim(),
        projectTitle: info.projectTitle.trim() || deleteField(),
        description: info.description.trim() || deleteField(),
        projectUrl: normalizeProjectUrl(info.projectUrl) || deleteField(),
        studentEditedAt: serverTimestamp(),
    });
}

// ---------- Project image ----------

/** Deletes a replaced image. Best effort: a leftover file only costs storage. */
async function deleteOldImage(url: string | undefined): Promise<void> {
    const path = url ? storagePathFromUrl(url) : null;
    if (path) await deleteObject(ref(sstorage, path)).catch(() => {});
}

/**
 * Resizes the chosen file on the device (which also strips location and other metadata), then
 * uploads it as the presenter's project image. Returns the new image URL.
 */
export async function uploadMyImage(sessionId: string, presenter: Pick<Presenter, 'id' | 'imageUrl'>, file: File): Promise<string> {
    const blob = await prepareProjectImage(file);
    return uploadMyImageBlob(sessionId, presenter, blob);
}

/** Uploads an already-resized JPEG (uploadMyImage; the flow tests call this directly). */
export async function uploadMyImageBlob(sessionId: string, presenter: Pick<Presenter, 'id' | 'imageUrl'>, blob: Blob): Promise<string> {
    checkProjectImageSize(blob);
    // A new name each time, so browsers never show a cached old image.
    const fileRef = ref(sstorage, `${presenterImageFolder(sessionId, presenter.id)}/${Date.now().toString(36)}.jpg`);
    await uploadBytes(fileRef, blob, { contentType: 'image/jpeg' });
    try {
        const url = await getDownloadURL(fileRef);
        await updateDoc(doc(sdb, 'sessions', sessionId, 'presenters', presenter.id), {
            imageUrl: url,
            studentEditedAt: serverTimestamp(),
        });
        await deleteOldImage(presenter.imageUrl);
        return url;
    } catch (e) {
        await deleteObject(fileRef).catch(() => {});
        throw e;
    }
}

/** Goes back to the portal photo: clears the project image and deletes the file. */
export async function revertToPortalPhoto(sessionId: string, presenter: Pick<Presenter, 'id' | 'imageUrl'>): Promise<void> {
    await updateDoc(doc(sdb, 'sessions', sessionId, 'presenters', presenter.id), {
        imageUrl: deleteField(),
        studentEditedAt: serverTimestamp(),
    });
    await deleteOldImage(presenter.imageUrl);
}
