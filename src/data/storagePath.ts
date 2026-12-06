// Pure helpers for image paths in Storage (no Firebase SDK, so unit-testable).

/** Folder for one presenter's project images. Matches storage.rules and firestore.rules. */
export const presenterImageFolder = (sessionId: string, presenterId: string) => `sessions/${sessionId}/presenters/${presenterId}`;

/** Owner-managed presentation artwork has a separate folder so presenters cannot remove it. */
export const presenterPresentationImageFolder = (sessionId: string, presenterId: string) =>
    `${presenterImageFolder(sessionId, presenterId)}/presentation`;

/** Owner-managed image shown on the reviewer's session presenter-selection screen. */
export const sessionImageFolder = (sessionId: string) => `sessions/${sessionId}/cover`;

/**
 * The Storage object path inside a download URL, e.g.
 * "https://firebasestorage.googleapis.com/v0/b/<bucket>/o/sessions%2Fs1%2Fpresenters%2Fp1%2Fx.jpg?alt=media&token=…"
 * → "sessions/s1/presenters/p1/x.jpg". Also handles the emulator's URLs. null if it isn't one.
 */
export function storagePathFromUrl(url: string): string | null {
    const match = /\/v0\/b\/[^/]+\/o\/([^?#]+)/.exec(url);
    if (!match) return null;
    try {
        return decodeURIComponent(match[1]);
    } catch {
        return null;
    }
}
