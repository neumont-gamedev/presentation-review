// Reviewers sign in anonymously: the uid is this browser's participant id (DESIGN.md §7B).
// Clearing site data makes a new participant, as the spec expects. Never attach an identity.
import { useEffect, useState } from 'react';
import { onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { auth } from '../firebase';

/** The uid to review as. Reuses whoever is signed in (e.g. an instructor testing on their laptop). */
export async function ensureParticipant(): Promise<string> {
    await auth.authStateReady();
    if (auth.currentUser) return auth.currentUser.uid;
    return (await signInAnonymously(auth)).user.uid;
}

/** The current participant uid, signing in anonymously if needed. null while loading; 'error' if sign-in failed. */
export function useParticipant(): string | null | 'error' {
    const [uid, setUid] = useState<string | null | 'error'>(null);
    useEffect(() => {
        let cancelled = false;
        ensureParticipant().then(
            (id) => !cancelled && setUid(id),
            () => !cancelled && setUid('error')
        );
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            if (!cancelled && user) setUid(user.uid);
        });
        return () => {
            cancelled = true;
            unsubscribe();
        };
    }, []);
    return uid;
}
