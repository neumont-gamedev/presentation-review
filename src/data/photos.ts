// Roster photos and session/project/presentation images in Storage, used only by the instructor
// console (phones never load the Storage SDK). Reviewers see images through session/presenter URLs.
import { connectStorageEmulator, deleteObject, getDownloadURL, getStorage, listAll, ref, uploadBytes } from 'firebase/storage';
import { emulatorHost, EMULATOR_PORTS, firebaseApp, usingEmulator } from '../firebase';
import { prepareProjectImage, prepareSessionImage } from './projectImage';
import type { Presenter, Session } from '../types';
import { presenterPresentationImageFolder, sessionImageFolder, storagePathFromUrl } from './storagePath';
import {
    clearPresenterImage,
    clearPresenterPresentationImage,
    clearSessionImage,
    deleteClassRecords,
    deletePresenter,
    deleteSession,
    getSession,
    getPresenters,
    getStudents,
    photoPathsInUse,
    removeStudentRecord,
    saveStudents,
    setSessionImage,
    sessionIdsForClass,
    setPresenterPresentationImage,
    setPresenterPhoto,
    type ImportStudent,
} from './store';

const storage = getStorage(firebaseApp);
if (usingEmulator) connectStorageEmulator(storage, emulatorHost, EMULATOR_PORTS.storage);

const photoFolder = (classId: string) => `classes/${classId}/photos`;

export type UploadStudent = ImportStudent & { photo?: Blob | null };

/** Uploads photos (reporting progress), adds or updates the students, then removes replaced photos. */
export async function importStudents(
    classId: string,
    students: UploadStudent[],
    onProgress?: (done: number, total: number) => void
): Promise<void> {
    const saved: ImportStudent[] = [];
    let done = 0;
    for (const { photo, ...s } of students) {
        let photoPath: string | undefined;
        if (photo) {
            // A new file name each time, so browsers don't show a cached old photo.
            photoPath = `${photoFolder(classId)}/${s.id}-${Date.now().toString(36)}.jpg`;
            await uploadBytes(ref(storage, photoPath), photo, { contentType: 'image/jpeg' });
        }
        saved.push({ ...s, photoPath });
        onProgress?.(++done, students.length);
    }
    await saveStudents(classId, saved);
    await deleteUnusedPhotos(classId);
}

/** A download URL for a roster photo, or null when there's none (or it's gone). */
export async function photoUrl(photoPath: string | null): Promise<string | null> {
    if (!photoPath) return null;
    try {
        return await getDownloadURL(ref(storage, photoPath));
    } catch {
        return null;
    }
}

/** Download URLs for many photos, keyed by path. */
export async function photoUrls(paths: (string | null)[]): Promise<Map<string, string>> {
    const unique = [...new Set(paths.filter((p): p is string => !!p))];
    const urls = await Promise.all(unique.map((p) => photoUrl(p)));
    return new Map(unique.flatMap((p, i) => (urls[i] ? [[p, urls[i]!] as [string, string]] : [])));
}

export async function removeStudent(classId: string, studentId: string): Promise<void> {
    await removeStudentRecord(classId, studentId);
    await deleteUnusedPhotos(classId);
}

/** Deletes the class, its sessions, roster and all of its photos. */
export async function deleteClass(ownerUid: string, classId: string): Promise<void> {
    // Files first: once the class and session docs are gone the rules no longer know who owns them.
    const listing = await listAll(ref(storage, photoFolder(classId)));
    await Promise.all(listing.items.map((item) => deleteObject(item)));
    for (const sessionId of await sessionIdsForClass(ownerUid, classId)) await deleteSessionImages(sessionId);
    await deleteClassRecords(ownerUid, classId);
}

/**
 * After a re-import, points this class's session presenters at the current photos (old photos
 * are deleted, so their download URLs stop working).
 */
export async function refreshPresenterPhotos(ownerUid: string, classId: string): Promise<void> {
    const students = await getStudents(classId);
    const urls = await photoUrls(students.map((s) => s.photoPath));
    const pathFor = new Map(students.map((s) => [s.id, s.photoPath]));
    for (const sessionId of await sessionIdsForClass(ownerUid, classId)) {
        for (const p of await getPresenters(sessionId)) {
            const path = pathFor.get(p.studentId);
            const url = path ? (urls.get(path) ?? null) : null;
            if (path !== undefined && url !== p.photoUrl) await setPresenterPhoto(sessionId, p.id, url);
        }
    }
}

/** Deletes photos in the class's folder that no student uses. Returns how many were deleted. */
export async function deleteUnusedPhotos(classId: string): Promise<number> {
    const [inUse, listing] = await Promise.all([photoPathsInUse(classId), listAll(ref(storage, photoFolder(classId)))]);
    const unused = listing.items.filter((item) => !inUse.has(item.fullPath));
    await Promise.all(unused.map((item) => deleteObject(item)));
    return unused.length;
}

// ---------- Project and presentation images ----------

async function deleteImageFile(url: string | undefined): Promise<void> {
    const path = url ? storagePathFromUrl(url) : null;
    if (path) await deleteObject(ref(storage, path)).catch(() => {});
}

/** Uploads an instructor-provided image above the presenter's details for reviewers. */
export async function uploadPresentationImage(
    sessionId: string,
    presenter: Pick<Presenter, 'id' | 'presentationImageUrl'>,
    file: File
): Promise<void> {
    const blob = await prepareProjectImage(file);
    const imageRef = ref(storage, `${presenterPresentationImageFolder(sessionId, presenter.id)}/${crypto.randomUUID()}.jpg`);
    await uploadBytes(imageRef, blob, { contentType: 'image/jpeg' });
    try {
        const url = await getDownloadURL(imageRef);
        await setPresenterPresentationImage(sessionId, presenter.id, url);
    } catch (e) {
        await deleteObject(imageRef).catch(() => {});
        throw e;
    }
    await deleteImageFile(presenter.presentationImageUrl);
}

/** Uploads the instructor-provided session logo shown above the review title. */
export async function uploadSessionImage(
    sessionId: string,
    session: Pick<Session, 'sessionImageUrl'>,
    file: File
): Promise<void> {
    const prepared = await prepareSessionImage(file);
    const imageRef = ref(storage, `${sessionImageFolder(sessionId)}/${crypto.randomUUID()}.${prepared.extension}`);
    await uploadBytes(imageRef, prepared.blob, { contentType: prepared.contentType });
    try {
        const url = await getDownloadURL(imageRef);
        await setSessionImage(sessionId, url);
    } catch (e) {
        await deleteObject(imageRef).catch(() => {});
        throw e;
    }
    await deleteImageFile(session.sessionImageUrl);
}

export async function removeSessionImage(session: Pick<Session, 'id' | 'sessionImageUrl'>): Promise<void> {
    await clearSessionImage(session.id);
    await deleteImageFile(session.sessionImageUrl);
}

/** Removes a project image; reviewers see the portal photo again. */
export async function removeProjectImage(sessionId: string, presenter: Pick<Presenter, 'id' | 'imageUrl'>): Promise<void> {
    await clearPresenterImage(sessionId, presenter.id);
    await deleteImageFile(presenter.imageUrl);
}

/** Removes the instructor-provided image; the presenter's picture remains unchanged. */
export async function removePresentationImage(
    sessionId: string,
    presenter: Pick<Presenter, 'id' | 'presentationImageUrl'>
): Promise<void> {
    await clearPresenterPresentationImage(sessionId, presenter.id);
    await deleteImageFile(presenter.presentationImageUrl);
}

/** Deletes every image in a session before its docs, which the Storage rules check. */
async function deleteSessionImages(sessionId: string): Promise<void> {
    const [session, presenters] = await Promise.all([getSession(sessionId), getPresenters(sessionId)]);
    await deleteImageFile(session?.sessionImageUrl);
    for (const p of presenters) {
        await deleteImageFile(p.imageUrl);
        await deleteImageFile(p.presentationImageUrl);
    }
}

/** Deletes a presenter (the console checks they have no reviews) and both of their images. */
export async function deletePresenterAndImage(
    sessionId: string,
    presenter: Pick<Presenter, 'id' | 'studentId' | 'imageUrl' | 'presentationImageUrl'>
): Promise<void> {
    await deleteImageFile(presenter.imageUrl);
    await deleteImageFile(presenter.presentationImageUrl);
    await deletePresenter(sessionId, presenter);
}

/** Deletes a session, its records and its images. */
export async function deleteSessionAndImages(sessionId: string): Promise<void> {
    await deleteSessionImages(sessionId);
    await deleteSession(sessionId);
}

/** Retention: deletes this instructor's sessions past their deleteAfter date. Returns how many. */
export async function deleteExpiredSessions(sessions: Session[], now = Date.now()): Promise<number> {
    const expired = sessions.filter((s) => s.deleteAfter && s.deleteAfter < now);
    for (const s of expired) await deleteSessionAndImages(s.id);
    return expired.length;
}
