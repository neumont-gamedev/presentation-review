import { initializeApp } from 'firebase/app';
import { browserLocalPersistence, connectAuthEmulator, indexedDBLocalPersistence, initializeAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

/**
 * Uses the real Firebase project when VITE_FIREBASE_PROJECT_ID is set (see .env.example),
 * otherwise the local emulators under the "demo-presentation-review" project, which needs no account.
 */
const env = import.meta.env;
export const usingEmulator = !env.VITE_FIREBASE_PROJECT_ID;

const projectId = env.VITE_FIREBASE_PROJECT_ID || 'demo-presentation-review';

export const firebaseConfig = {
    apiKey: env.VITE_FIREBASE_API_KEY || 'demo-key',
    authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${projectId}.firebaseapp.com`,
    projectId,
    storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${projectId}.appspot.com`,
    appId: env.VITE_FIREBASE_APP_ID || 'demo-app',
};

const app = initializeApp(firebaseConfig);

export const firebaseApp = app;
export const db = getFirestore(app);
/**
 * Instructors sign in with Google; reviewers sign in anonymously (see data/reviewer.ts).
 * initializeAuth without a popup resolver keeps Google's sign-in code out of the phone bundle;
 * the console passes browserPopupRedirectResolver itself (data/auth.ts).
 */
export const auth = initializeAuth(app, { persistence: [indexedDBLocalPersistence, browserLocalPersistence] });

// Phones on the classroom Wi-Fi open the app by the laptop's IP, so reach the emulators the
// same way rather than via "localhost".
// (Under Node, e.g. the flow tests, use IPv4: "localhost" may resolve to ::1, which the emulators don't bind.)
export const emulatorHost = typeof window !== 'undefined' ? window.location.hostname : '127.0.0.1';
export const EMULATOR_PORTS = { auth: 9098, firestore: 8081, storage: 9198 } as const;

if (usingEmulator) {
    connectFirestoreEmulator(db, emulatorHost, EMULATOR_PORTS.firestore);
    connectAuthEmulator(auth, `http://${emulatorHost}:${EMULATOR_PORTS.auth}`, { disableWarnings: true });
}
