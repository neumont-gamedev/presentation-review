// Instructor sign-in with Google. Reviewers use anonymous sign-in instead (reviewer.ts).
import { useEffect, useState } from 'react';
import {
    browserPopupRedirectResolver,
    GoogleAuthProvider,
    onAuthStateChanged,
    signInWithCredential,
    signInWithPopup,
    signOut as firebaseSignOut,
    type User,
} from 'firebase/auth';
import { collection, deleteDoc, doc, getDoc, onSnapshot, setDoc, type Unsubscribe } from 'firebase/firestore';
import { auth, db, usingEmulator } from '../firebase';

/** Always allowed in, and the only ones who can manage the instructors list. Keep in sync with firestore.rules. */
export const OWNER_EMAILS = ['rmaple@neumont.edu'];

export async function signIn(): Promise<void> {
    const provider = new GoogleAuthProvider();
    // Suggests Neumont accounts in Google's account picker; access is decided by the rules.
    provider.setCustomParameters({ hd: 'neumont.edu', prompt: 'select_account' });
    await signInWithPopup(auth, provider, browserPopupRedirectResolver);
}

export const signOut = () => firebaseSignOut(auth);

// Dev + emulator only (stripped from production builds): lets browser tests sign in as an
// instructor without Google's popup. The Auth emulator accepts unsigned id tokens.
if (import.meta.env.DEV && usingEmulator && typeof window !== 'undefined') {
    (window as unknown as { __devSignIn: (email: string) => Promise<void> }).__devSignIn = async (email: string) => {
        const credential = GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true }));
        await signInWithCredential(auth, credential);
    };
}

export const isOwner = (email: string | null | undefined) => !!email && OWNER_EMAILS.includes(email.toLowerCase());

export type InstructorState =
    | { status: 'loading' }
    | { status: 'signed-out' }
    | { status: 'not-allowed'; user: User }
    | { status: 'allowed'; user: User; owner: boolean };

/** Who is signed in, and whether they are an instructor (the owner, or on the instructors list). */
export function useInstructor(): InstructorState {
    const [state, setState] = useState<InstructorState>({ status: 'loading' });

    useEffect(() => {
        let unsubscribeDoc: Unsubscribe | undefined;
        const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
            unsubscribeDoc?.();
            unsubscribeDoc = undefined;
            // A reviewer's anonymous sign-in on this browser doesn't count.
            if (!user || user.isAnonymous) return setState({ status: 'signed-out' });

            const email = user.email?.toLowerCase() ?? '';
            if (!user.emailVerified || !email) return setState({ status: 'not-allowed', user });
            if (isOwner(email)) return setState({ status: 'allowed', user, owner: true });

            setState({ status: 'loading' });
            // Follow the instructors list live, so removing someone takes effect right away.
            unsubscribeDoc = onSnapshot(
                doc(db, 'instructors', email),
                (snap) => setState(snap.exists() ? { status: 'allowed', user, owner: false } : { status: 'not-allowed', user }),
                () => setState({ status: 'not-allowed', user })
            );
        });
        return () => {
            unsubscribeAuth();
            unsubscribeDoc?.();
        };
    }, []);

    return state;
}

// ---------- Instructors list (owner only) ----------

export interface InstructorEntry {
    email: string;
    addedAt: number;
}

export function watchInstructors(onChange: (list: InstructorEntry[]) => void): Unsubscribe {
    return onSnapshot(collection(db, 'instructors'), (snap) =>
        onChange(
            snap.docs
                .map((d) => ({ email: d.id, addedAt: (d.data().addedAt as number) ?? 0 }))
                .sort((a, b) => a.email.localeCompare(b.email))
        )
    );
}

export async function addInstructor(email: string): Promise<void> {
    const id = email.trim().toLowerCase();
    const existing = await getDoc(doc(db, 'instructors', id));
    if (!existing.exists()) await setDoc(doc(db, 'instructors', id), { addedAt: Date.now() });
}

export async function removeInstructor(email: string): Promise<void> {
    await deleteDoc(doc(db, 'instructors', email));
}
