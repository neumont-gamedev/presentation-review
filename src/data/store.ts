// All Firestore access. Screens use these functions and the hooks in live.ts, never the
// Firebase SDK directly. Layout and rules: see CLAUDE.md "Data model" and firestore.rules.
import {
    arrayRemove,
    arrayUnion,
    collection,
    deleteDoc,
    deleteField,
    doc,
    getCountFromServer,
    getDoc,
    getDocs,
    increment,
    onSnapshot,
    query,
    runTransaction,
    serverTimestamp,
    setDoc,
    Timestamp,
    updateDoc,
    where,
    writeBatch,
    type DocumentData,
    type DocumentReference,
    type Unsubscribe,
} from 'firebase/firestore';
import { db } from '../firebase';
import { buildSnapshot } from '../results/snapshot';
import {
    cleanCriterion,
    criterionProblem,
    isBankKey,
    rubricProblem,
    rubricRuleFields,
    sessionRubric,
    STANDARD,
    templateProblem,
    type BankQuestion,
    type Criterion,
    type MyTemplate,
    type Rubric,
    type RubricTemplate,
} from './rubric';
import type { ClassInfo, FeedbackSnapshot, Moderation, Presenter, Publication, Review, Session, SessionState, Student } from '../types';
import { randomToken, sha256Hex } from './tokens';
import { normalizeProjectUrl, type ReviewInput } from './validation';

export const RETENTION_DAYS = 180;
const DAY = 24 * 60 * 60 * 1000;

// 'estimate' fills in a pending server timestamp locally instead of null.
const ESTIMATE = { serverTimestamps: 'estimate' } as const;

/** Server timestamps as ms; plain numbers pass through. */
function millis(value: unknown): number | undefined {
    if (value instanceof Timestamp) return value.toMillis();
    return typeof value === 'number' ? value : undefined;
}

/** Converts every Timestamp field (one level deep) to ms. */
function withMillis<T>(id: string, data: DocumentData): T {
    const out: Record<string, unknown> = { id };
    for (const [k, v] of Object.entries(data)) out[k] = v instanceof Timestamp ? v.toMillis() : v;
    return out as T;
}

/** Deletes every doc in a collection, in batches. */
async function deleteCollection(path: string[]): Promise<void> {
    const snap = await getDocs(collection(db, path[0], ...path.slice(1)));
    for (let i = 0; i < snap.docs.length; i += 400) {
        const batch = writeBatch(db);
        snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref));
        await batch.commit();
    }
}

// ---------- Classes and rosters ----------

export function watchClasses(ownerUid: string, onChange: (classes: ClassInfo[]) => void): Unsubscribe {
    return onSnapshot(query(collection(db, 'classes'), where('ownerUid', '==', ownerUid)), (snap) =>
        onChange(
            snap.docs.map((d) => withMillis<ClassInfo>(d.id, d.data(ESTIMATE))).sort((a, b) => a.name.localeCompare(b.name))
        )
    );
}

export function watchClass(classId: string, onChange: (cls: ClassInfo | null) => void): Unsubscribe {
    return onSnapshot(
        doc(db, 'classes', classId),
        (snap) => onChange(snap.exists() ? withMillis<ClassInfo>(snap.id, snap.data(ESTIMATE)) : null),
        () => onChange(null)
    );
}

export async function createClass(ownerUid: string, name: string): Promise<string> {
    const ref = doc(collection(db, 'classes'));
    await setDoc(ref, { ownerUid, name: name.trim(), createdAt: serverTimestamp() });
    return ref.id;
}

export async function renameClass(classId: string, name: string): Promise<void> {
    await updateDoc(doc(db, 'classes', classId), { name: name.trim() });
}

export function watchStudents(classId: string, onChange: (students: Student[]) => void): Unsubscribe {
    return onSnapshot(collection(db, 'classes', classId, 'students'), (snap) =>
        onChange(
            snap.docs
                .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }))
                .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName))
        )
    );
}

export async function getStudents(classId: string): Promise<Student[]> {
    const snap = await getDocs(collection(db, 'classes', classId, 'students'));
    return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<Student, 'id'>) }))
        .sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
}

export interface ImportStudent {
    id: string;
    firstName: string;
    lastName: string;
    /** Storage path of an already-uploaded photo (see photos.ts). */
    photoPath?: string | null;
}

/**
 * Adds or updates students. Existing students keep their photo unless a new one is given, and
 * keep names the instructor edited (nameEdited) instead of taking the portal's.
 */
export async function saveStudents(classId: string, students: ImportStudent[]): Promise<void> {
    const snap = await getDocs(collection(db, 'classes', classId, 'students'));
    const existing = new Map(snap.docs.map((d) => [d.id, d.data() as Omit<Student, 'id'>]));
    for (let i = 0; i < students.length; i += 400) {
        const batch = writeBatch(db);
        for (const s of students.slice(i, i + 400)) {
            const current = existing.get(s.id);
            const record: Record<string, unknown> = current?.nameEdited ? {} : { firstName: s.firstName, lastName: s.lastName };
            if (s.photoPath) record.photoPath = s.photoPath;
            const target = doc(db, 'classes', classId, 'students', s.id);
            if (current) {
                if (Object.keys(record).length > 0) batch.set(target, record, { merge: true });
            } else {
                batch.set(target, { photoPath: null, firstName: s.firstName, lastName: s.lastName, ...record });
            }
        }
        await batch.commit();
    }
}

export const fullName = (s: Pick<Student, 'firstName' | 'lastName'>) => `${s.firstName} ${s.lastName}`.trim();

/**
 * Renames a roster student. The edit survives re-imports. Presenters in this class's sessions
 * whose name still matches the old roster name follow along (names customized per session are
 * left alone); published feedback changes only when republished. Returns how many presenters were renamed.
 */
export async function renameStudent(
    ownerUid: string,
    classId: string,
    student: Student,
    names: { firstName: string; lastName: string }
): Promise<number> {
    const firstName = names.firstName.trim();
    const lastName = names.lastName.trim();
    const oldName = fullName(student);
    const newName = fullName({ firstName, lastName });
    await updateDoc(doc(db, 'classes', classId, 'students', student.id), { firstName, lastName, nameEdited: true });
    if (newName === oldName) return 0;

    let renamed = 0;
    for (const sessionId of await sessionIdsForClass(ownerUid, classId)) {
        const matches = await getDocs(
            query(collection(db, 'sessions', sessionId, 'presenters'), where('studentId', '==', student.id))
        );
        for (const p of matches.docs) {
            const data = p.data() as Omit<Presenter, 'id'>;
            if (data.displayName !== oldName) continue;
            await updatePresenter(sessionId, p.id, { displayName: newName, projectTitle: data.projectTitle ?? '' });
            renamed++;
        }
    }
    return renamed;
}

/** Goes back to the portal's name on the next import. */
export async function clearNameEdited(classId: string, studentId: string): Promise<void> {
    await updateDoc(doc(db, 'classes', classId, 'students', studentId), { nameEdited: deleteField() });
}

export async function removeStudentRecord(classId: string, studentId: string): Promise<void> {
    await deleteDoc(doc(db, 'classes', classId, 'students', studentId));
}

/** Storage paths of the photos the class's students currently use. */
export async function photoPathsInUse(classId: string): Promise<Set<string>> {
    const snap = await getDocs(collection(db, 'classes', classId, 'students'));
    return new Set(snap.docs.map((d) => d.data().photoPath as string | null).filter((p): p is string => !!p));
}

export async function sessionIdsForClass(ownerUid: string, classId: string): Promise<string[]> {
    const snap = await getDocs(query(collection(db, 'sessions'), where('ownerUid', '==', ownerUid), where('classId', '==', classId)));
    return snap.docs.map((d) => d.id);
}

/** Deletes the class's sessions, roster and class doc (photos: see photos.ts). */
export async function deleteClassRecords(ownerUid: string, classId: string): Promise<void> {
    for (const id of await sessionIdsForClass(ownerUid, classId)) await deleteSession(id);
    await deleteCollection(['classes', classId, 'students']);
    await deleteDoc(doc(db, 'classes', classId));
}

// ---------- Review templates and question bank (instructor-owned) ----------

export function watchMyTemplates(ownerUid: string, onChange: (templates: MyTemplate[]) => void): Unsubscribe {
    return onSnapshot(query(collection(db, 'templates'), where('ownerUid', '==', ownerUid)), (snap) =>
        onChange(
            snap.docs
                .map((d) => ({ ...withMillis<MyTemplate & { id: string }>(d.id, d.data(ESTIMATE)), templateId: d.id }))
                .map(({ id: _id, ...t }) => t as MyTemplate)
                .sort((a, b) => a.name.localeCompare(b.name))
        )
    );
}

/** Creates (no templateId) or replaces one of the instructor's templates. Returns its id. */
export async function saveTemplate(
    ownerUid: string,
    t: Pick<RubricTemplate, 'name' | 'summary' | 'criteria' | 'minNumeric'> & { templateId?: string }
): Promise<string> {
    const problem = templateProblem(t);
    if (problem) throw new Error(problem);
    const ref = t.templateId ? doc(db, 'templates', t.templateId) : doc(collection(db, 'templates'));
    const data = {
        ownerUid,
        name: t.name.trim(),
        summary: t.summary.trim(),
        criteria: t.criteria.map(cleanCriterion),
        minNumeric: t.minNumeric,
        updatedAt: serverTimestamp(),
    };
    if (t.templateId) await updateDoc(ref, data);
    else await setDoc(ref, { ...data, createdAt: serverTimestamp() });
    return ref.id;
}

/** Sessions that used it keep their own copy of its questions. */
export async function deleteTemplate(templateId: string): Promise<void> {
    await deleteDoc(doc(db, 'templates', templateId));
}

export function watchMyQuestions(ownerUid: string, onChange: (questions: BankQuestion[]) => void): Unsubscribe {
    return onSnapshot(query(collection(db, 'questions'), where('ownerUid', '==', ownerUid)), (snap) =>
        onChange(
            snap.docs
                .map((d) => {
                    const data = d.data();
                    return {
                        key: d.id,
                        ownerUid: data.ownerUid,
                        label: data.label,
                        description: data.description ?? '',
                        allowNotObserved: data.allowNotObserved !== false,
                        ...(data.type === 'yesno' ? { type: 'yesno' as const } : {}),
                        ...(typeof data.lowLabel === 'string' ? { lowLabel: data.lowLabel } : {}),
                        ...(typeof data.highLabel === 'string' ? { highLabel: data.highLabel } : {}),
                        ...(typeof data.basedOn === 'string' ? { basedOn: data.basedOn } : {}),
                    } as BankQuestion;
                })
                .sort((a, b) => a.label.localeCompare(b.label))
        )
    );
}

/** Adds or updates a question in the instructor's bank (keyed by the question's key). */
export async function saveQuestion(ownerUid: string, q: Criterion & { basedOn?: string }): Promise<void> {
    if (!isBankKey(q.key)) throw new Error('Bank questions need a key from newQuestionKey().');
    const problem = criterionProblem(q);
    if (problem) throw new Error(problem);
    const c = cleanCriterion(q);
    await setDoc(doc(db, 'questions', c.key), {
        ownerUid,
        label: c.label,
        description: c.description,
        allowNotObserved: c.allowNotObserved,
        type: c.type ?? 'scale',
        ...(c.lowLabel ? { lowLabel: c.lowLabel, highLabel: c.highLabel } : {}),
        ...(q.basedOn ? { basedOn: q.basedOn } : {}),
        updatedAt: serverTimestamp(),
    });
}

/** Templates and sessions that use it keep their own copy. */
export async function deleteQuestion(key: string): Promise<void> {
    await deleteDoc(doc(db, 'questions', key));
}

// ---------- Sessions ----------

function toSession(id: string, data: DocumentData): Session {
    return withMillis<Session>(id, data);
}

export function watchSessions(ownerUid: string, onChange: (sessions: Session[]) => void): Unsubscribe {
    return onSnapshot(query(collection(db, 'sessions'), where('ownerUid', '==', ownerUid)), (snap) =>
        onChange(snap.docs.map((d) => toSession(d.id, d.data(ESTIMATE))).sort((a, b) => b.createdAt - a.createdAt))
    );
}

export async function getSession(sessionId: string): Promise<Session | null> {
    const snap = await getDoc(doc(db, 'sessions', sessionId));
    return snap.exists() ? toSession(snap.id, snap.data()) : null;
}

/** Follows a session. Reports null when it's missing or this user can't read it (e.g. a stale invitation). */
export function watchSession(sessionId: string, onChange: (session: Session | null) => void): Unsubscribe {
    return onSnapshot(
        doc(db, 'sessions', sessionId),
        (snap) => onChange(snap.exists() ? toSession(snap.id, snap.data(ESTIMATE)) : null),
        () => onChange(null)
    );
}

export interface NewPresenter {
    studentId: string;
    displayName: string;
    projectTitle?: string;
    photoUrl: string | null;
}

/** Creates a draft session with its join link and presenters. Returns its id. */
export async function createSession(
    ownerUid: string,
    classId: string,
    details: { title: string; description: string },
    presenters: NewPresenter[],
    rubricInput: Rubric = STANDARD
): Promise<string> {
    const rubric = { ...rubricInput, criteria: rubricInput.criteria.map(cleanCriterion) };
    const problem = rubricProblem(rubric);
    if (problem) throw new Error(problem);
    const ref = doc(collection(db, 'sessions'));
    const token = randomToken();
    const title = details.title.trim();
    const description = details.description.trim();
    const batch = writeBatch(db);
    batch.set(ref, {
        ownerUid,
        classId,
        title,
        description,
        state: 'draft',
        joinGeneration: 0,
        resultsRevision: 0,
        presenterStudentIds: [],
        rubric,
        ...rubricRuleFields(rubric),
        createdAt: serverTimestamp(),
        deleteAfter: Timestamp.fromMillis(Date.now() + RETENTION_DAYS * DAY),
    });
    batch.set(doc(db, 'sessions', ref.id, 'private', 'join'), { token });
    batch.set(doc(db, 'joinTokens', token), { sessionId: ref.id, generation: 0, title, description });
    await batch.commit();
    await addPresenters(ref.id, presenters, 0);
    return ref.id;
}

/** Updates title/description here and on the join link's lookup doc. */
export async function updateSessionDetails(session: Session, details: { title: string; description: string }): Promise<void> {
    const token = await getJoinToken(session.id);
    const title = details.title.trim();
    const description = details.description.trim();
    const batch = writeBatch(db);
    batch.update(doc(db, 'sessions', session.id), { title, description });
    if (token) batch.update(doc(db, 'joinTokens', token), { title, description });
    await batch.commit();
}

export async function setSessionImage(sessionId: string, sessionImageUrl: string): Promise<void> {
    await updateDoc(doc(db, 'sessions', sessionId), { sessionImageUrl });
}

export async function clearSessionImage(sessionId: string): Promise<void> {
    await updateDoc(doc(db, 'sessions', sessionId), { sessionImageUrl: deleteField() });
}

/**
 * Changes a session's questions. Only while it has no reviews (the console checks, see
 * SessionPage): reviews are validated against, and summarized by, the questions they were given.
 */
export async function setSessionRubric(sessionId: string, rubricInput: Rubric): Promise<void> {
    const rubric = { ...rubricInput, criteria: rubricInput.criteria.map(cleanCriterion) };
    const problem = rubricProblem(rubric);
    if (problem) throw new Error(problem);
    if ((await countReviews(sessionId)) > 0) throw new Error('This session already has reviews, so its questions can’t change.');
    await updateDoc(doc(db, 'sessions', sessionId), { rubric, ...rubricRuleFields(rubric) });
}

export async function setSessionState(sessionId: string, state: SessionState): Promise<void> {
    const changes: Record<string, unknown> = { state };
    if (state === 'open') changes.openedAt = serverTimestamp();
    if (state === 'closed') changes.closedAt = serverTimestamp();
    await updateDoc(doc(db, 'sessions', sessionId), changes);
}

export async function getJoinToken(sessionId: string): Promise<string | null> {
    const snap = await getDoc(doc(db, 'sessions', sessionId, 'private', 'join'));
    return snap.exists() ? (snap.data().token as string) : null;
}

/** Replaces the join link: the old QR stops working and existing grants lapse. Reviews stay. */
export async function rotateJoinLink(session: Session): Promise<string> {
    const oldToken = await getJoinToken(session.id);
    const token = randomToken();
    const generation = session.joinGeneration + 1;
    const batch = writeBatch(db);
    if (oldToken) batch.delete(doc(db, 'joinTokens', oldToken));
    batch.set(doc(db, 'joinTokens', token), {
        sessionId: session.id,
        generation,
        title: session.title,
        description: session.description ?? '',
    });
    batch.set(doc(db, 'sessions', session.id, 'private', 'join'), { token });
    batch.update(doc(db, 'sessions', session.id), { joinGeneration: increment(1) });
    await batch.commit();
    return token;
}

/** Deletes a session's records and makes its links stop working (with its images: photos.ts deleteSessionAndImages). */
export async function deleteSession(sessionId: string): Promise<void> {
    // Links first, while the session (which the rules check ownership against) still exists.
    const token = await getJoinToken(sessionId);
    if (token) await deleteDoc(doc(db, 'joinTokens', token)).catch(() => {});
    const pubs = await getDocs(collection(db, 'sessions', sessionId, 'publications'));
    for (const p of pubs.docs) {
        const hash = p.data().linkHash as string | null;
        if (hash) await deleteDoc(doc(db, 'feedback', hash)).catch(() => {});
    }
    for (const sub of ['reviews', 'presenters', 'grants', 'publications', 'private']) {
        await deleteCollection(['sessions', sessionId, sub]);
    }
    await deleteDoc(doc(db, 'sessions', sessionId));
}

export async function countReviews(sessionId: string): Promise<number> {
    return (await getCountFromServer(collection(db, 'sessions', sessionId, 'reviews'))).data().count;
}

export async function countPresenters(sessionId: string): Promise<number> {
    return (await getCountFromServer(collection(db, 'sessions', sessionId, 'presenters'))).data().count;
}

// ---------- Presenters ----------

const byOrder = (a: Presenter, b: Presenter) => a.sortOrder - b.sortOrder;

export const toPresenter = (id: string, data: DocumentData) => withMillis<Presenter>(id, data);

export function watchPresenters(sessionId: string, onChange: (presenters: Presenter[]) => void): Unsubscribe {
    return onSnapshot(collection(db, 'sessions', sessionId, 'presenters'), (snap) =>
        onChange(snap.docs.map((d) => toPresenter(d.id, d.data(ESTIMATE))).sort(byOrder))
    );
}

export async function getPresenters(sessionId: string): Promise<Presenter[]> {
    const snap = await getDocs(collection(db, 'sessions', sessionId, 'presenters'));
    return snap.docs.map((d) => toPresenter(d.id, d.data())).sort(byOrder);
}

export async function addPresenters(sessionId: string, presenters: NewPresenter[], startOrder: number): Promise<void> {
    for (let i = 0; i < presenters.length; i += 400) {
        const batch = writeBatch(db);
        presenters.slice(i, i + 400).forEach((p, j) => {
            batch.set(doc(collection(db, 'sessions', sessionId, 'presenters')), {
                studentId: p.studentId,
                displayName: p.displayName.trim(),
                ...(p.projectTitle?.trim() ? { projectTitle: p.projectTitle.trim() } : {}),
                sortOrder: startOrder + i + j,
                active: true,
                photoUrl: p.photoUrl,
            });
        });
        const ids = presenters.slice(i, i + 400).map((p) => p.studentId);
        if (ids.length > 0) batch.update(doc(db, 'sessions', sessionId), { presenterStudentIds: arrayUnion(...ids) });
        await batch.commit();
    }
}

/**
 * Renames count as a results change, so a published snapshot shows "Changes since publication".
 * The instructor's edit overrides the student's, so it clears the "edited by student" marker.
 */
export async function updatePresenter(
    sessionId: string,
    presenterId: string,
    changes: { displayName: string; projectTitle: string; description?: string; projectUrl?: string }
): Promise<void> {
    const batch = writeBatch(db);
    batch.update(doc(db, 'sessions', sessionId, 'presenters', presenterId), {
        displayName: changes.displayName.trim(),
        projectTitle: changes.projectTitle.trim() || deleteField(),
        ...(changes.description !== undefined ? { description: changes.description.trim() || deleteField() } : {}),
        ...(changes.projectUrl !== undefined ? { projectUrl: normalizeProjectUrl(changes.projectUrl) || deleteField() } : {}),
        studentEditedAt: deleteField(),
    });
    batch.update(doc(db, 'sessions', sessionId), { resultsRevision: increment(1) });
    await batch.commit();
}

export async function setPresenterActive(sessionId: string, presenterId: string, active: boolean): Promise<void> {
    await updateDoc(doc(db, 'sessions', sessionId, 'presenters', presenterId), { active });
}

export async function setPresenterPhoto(sessionId: string, presenterId: string, photoUrl: string | null): Promise<void> {
    await updateDoc(doc(db, 'sessions', sessionId, 'presenters', presenterId), { photoUrl });
}

/** Instructor removes a student's project image (photos.ts deletes the file). */
export async function clearPresenterImage(sessionId: string, presenterId: string): Promise<void> {
    await updateDoc(doc(db, 'sessions', sessionId, 'presenters', presenterId), {
        imageUrl: deleteField(),
        studentEditedAt: deleteField(),
    });
}

export async function clearPresenterPresentationImage(sessionId: string, presenterId: string): Promise<void> {
    await updateDoc(doc(db, 'sessions', sessionId, 'presenters', presenterId), {
        presentationImageUrl: deleteField(),
        studentEditedAt: deleteField(),
    });
}

export async function setPresenterPresentationImage(
    sessionId: string,
    presenterId: string,
    presentationImageUrl: string
): Promise<void> {
    await updateDoc(doc(db, 'sessions', sessionId, 'presenters', presenterId), {
        presentationImageUrl,
        studentEditedAt: deleteField(),
    });
}

export async function reorderPresenters(sessionId: string, ids: string[]): Promise<void> {
    const batch = writeBatch(db);
    ids.forEach((id, i) => batch.update(doc(db, 'sessions', sessionId, 'presenters', id), { sortOrder: i }));
    await batch.commit();
}

/** Only for presenters without reviews; the console checks first (deactivate otherwise). */
export async function deletePresenter(sessionId: string, presenter: Pick<Presenter, 'id' | 'studentId'>): Promise<void> {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'sessions', sessionId, 'presenters', presenter.id));
    batch.update(doc(db, 'sessions', sessionId), { presenterStudentIds: arrayRemove(presenter.studentId) });
    await batch.commit();
}

/** Sessions created before students could edit their info lack presenterStudentIds; fill it in. */
export async function backfillPresenterStudentIds(sessions: Session[]): Promise<number> {
    const missing = sessions.filter((s) => !Array.isArray(s.presenterStudentIds));
    for (const s of missing) {
        const ids = [...new Set((await getPresenters(s.id)).map((p) => p.studentId))];
        await updateDoc(doc(db, 'sessions', s.id), { presenterStudentIds: ids });
    }
    return missing.length;
}

export async function presenterReviewCount(sessionId: string, presenterId: string): Promise<number> {
    const q = query(collection(db, 'sessions', sessionId, 'reviews'), where('presenterId', '==', presenterId));
    return (await getCountFromServer(q)).data().count;
}

// ---------- Reviews (instructor) ----------

function toReview(id: string, data: DocumentData): Review {
    const r = withMillis<Review>(id, data);
    if (r.moderation) r.moderation = { ...r.moderation, updatedAt: millis(r.moderation.updatedAt) ?? 0 };
    return r;
}

export async function getReviews(sessionId: string): Promise<Review[]> {
    const snap = await getDocs(collection(db, 'sessions', sessionId, 'reviews'));
    return snap.docs.map((d) => toReview(d.id, d.data(ESTIMATE))).sort((a, b) => a.createdAt - b.createdAt);
}

/** Hide/exclude/restore. Bumps the session's resultsRevision in the same batch (required by the rules). */
export async function moderateReview(
    sessionId: string,
    reviewId: string,
    uid: string,
    m: Pick<Moderation, 'commentHidden' | 'excluded' | 'reason'>
): Promise<void> {
    const batch = writeBatch(db);
    batch.update(doc(db, 'sessions', sessionId, 'reviews', reviewId), {
        moderation: {
            commentHidden: m.commentHidden,
            excluded: m.excluded,
            reason: m.reason.trim(),
            updatedBy: uid,
            updatedAt: serverTimestamp(),
        },
    });
    batch.update(doc(db, 'sessions', sessionId), { resultsRevision: increment(1) });
    await batch.commit();
}

// ---------- Publication ----------

export function watchPublications(sessionId: string, onChange: (pubs: Publication[]) => void): Unsubscribe {
    return onSnapshot(collection(db, 'sessions', sessionId, 'publications'), (snap) =>
        onChange(
            snap.docs.map((d) => {
                const p = withMillis<Publication & { id: string }>(d.id, d.data(ESTIMATE));
                return { ...p, presenterId: d.id };
            })
        )
    );
}

export const EXPIRY_CHOICES = [7, 30, 90] as const;

export class StaleResultsError extends Error {
    constructor() {
        super('Results changed while publishing. Refresh and try again.');
    }
}

/**
 * Publishes (or republishes) a presenter's snapshot. Republishing replaces the snapshot at the
 * current link; a new link is made only when there is none. Returns the raw link token when a
 * new link was made (it's shown once and never stored).
 */
export async function publishFeedback(args: {
    session: Session;
    presenter: Presenter;
    reviews: Review[];
    /** The session's resultsRevision when the reviews were read. */
    revision: number;
    expiryDays: number;
}): Promise<string | null> {
    const { session, presenter, reviews, revision, expiryDays } = args;
    const pubRef = doc(db, 'sessions', session.id, 'publications', presenter.id);
    const publishedAt = Date.now();
    const snapshot = buildSnapshot({
        sessionTitle: session.title,
        presenterName: presenter.displayName,
        projectTitle: presenter.projectTitle,
        reviews,
        criteria: sessionRubric(session).criteria,
        publishedAt,
    });
    const newToken = randomToken();
    const newHash = await sha256Hex(newToken);

    return runTransaction(db, async (tx) => {
        const current = await tx.get(doc(db, 'sessions', session.id));
        if (!current.exists() || current.data().resultsRevision !== revision) throw new StaleResultsError();
        const existing = await tx.get(pubRef);
        const old = existing.exists() ? (existing.data() as DocumentData) : null;
        const keepLink = !!old?.linkHash;
        const hash: string = keepLink ? old!.linkHash : newHash;
        const expiresAt = keepLink ? old!.expiresAt : Timestamp.fromMillis(publishedAt + expiryDays * DAY);

        tx.set(doc(db, 'feedback', hash), { sessionId: session.id, snapshot, expiresAt });
        tx.set(pubRef, {
            presenterId: presenter.id,
            linkHash: hash,
            expiryDays: keepLink ? old!.expiryDays : expiryDays,
            expiresAt,
            publishedAt: Timestamp.fromMillis(publishedAt),
            sourceRevision: revision,
            sourceReviewCount: reviews.filter((r) => r.presenterId === presenter.id).length,
            snapshot,
        });
        return keepLink ? null : newToken;
    });
}

/** Makes a new link for the published snapshot; the old link stops working. Resets expiry. */
export async function rotateFeedbackLink(sessionId: string, pub: Publication, expiryDays: number): Promise<string> {
    const token = randomToken();
    const hash = await sha256Hex(token);
    const expiresAt = Timestamp.fromMillis(Date.now() + expiryDays * DAY);
    const batch = writeBatch(db);
    if (pub.linkHash) batch.delete(doc(db, 'feedback', pub.linkHash));
    batch.set(doc(db, 'feedback', hash), { sessionId, snapshot: pub.snapshot, expiresAt });
    batch.update(doc(db, 'sessions', sessionId, 'publications', pub.presenterId), {
        linkHash: hash,
        expiryDays,
        expiresAt,
        revokedAt: deleteField(),
    });
    await batch.commit();
    return token;
}

export async function revokeFeedbackLink(sessionId: string, pub: Publication): Promise<void> {
    const batch = writeBatch(db);
    if (pub.linkHash) batch.delete(doc(db, 'feedback', pub.linkHash));
    batch.update(doc(db, 'sessions', sessionId, 'publications', pub.presenterId), {
        linkHash: null,
        revokedAt: serverTimestamp(),
    });
    await batch.commit();
}

/** A presenter's published feedback, or null for any unknown, malformed, expired or revoked link. */
export async function getFeedback(token: string): Promise<FeedbackSnapshot | null> {
    try {
        const snap = await getDoc(doc(db, 'feedback', await sha256Hex(token)));
        return snap.exists() ? (snap.data().snapshot as FeedbackSnapshot) : null;
    } catch {
        return null;
    }
}

// ---------- Reviewers ----------

export interface JoinInfo {
    sessionId: string;
    generation: number;
    title: string;
    description: string;
}

/** What a join link points to, or null when it's unknown or rotated away. */
export async function lookupJoinToken(token: string): Promise<JoinInfo | null> {
    try {
        const snap = await getDoc(doc(db, 'joinTokens', token));
        return snap.exists() ? (snap.data() as JoinInfo) : null;
    } catch {
        return null;
    }
}

/** Creates or renews this browser's grant. Fails (permission-denied) when the session isn't open. */
export async function joinSession(uid: string, token: string, info: JoinInfo): Promise<void> {
    await setDoc(doc(db, 'sessions', info.sessionId, 'grants', uid), {
        token,
        joinGeneration: info.generation,
        joinedAt: serverTimestamp(),
    });
}

/** Active presenters, for reviewers. Reports null when the grant no longer works. */
export function watchActivePresenters(sessionId: string, onChange: (presenters: Presenter[] | null) => void): Unsubscribe {
    return onSnapshot(
        query(collection(db, 'sessions', sessionId, 'presenters'), where('active', '==', true)),
        (snap) => onChange(snap.docs.map((d) => toPresenter(d.id, d.data())).sort(byOrder)),
        () => onChange(null)
    );
}

/** Ids of presenters this browser has reviewed in the session. */
export function watchMyReviewedPresenters(sessionId: string, uid: string, onChange: (ids: Set<string>) => void): Unsubscribe {
    return onSnapshot(
        query(collection(db, 'sessions', sessionId, 'reviews'), where('participantUid', '==', uid)),
        (snap) => onChange(new Set(snap.docs.map((d) => d.data().presenterId as string))),
        () => onChange(new Set())
    );
}

export type SubmitResult = { status: 'saved' } | { status: 'already-submitted' };

const reviewRef = (sessionId: string, presenterId: string, uid: string): DocumentReference =>
    doc(db, 'sessions', sessionId, 'reviews', `${presenterId}_${uid}`);

/**
 * Saves a review. Retry-safe: if this browser already has a review for the presenter with the
 * same idempotency key, that's the original submission and counts as saved. Any other existing
 * review means "Already submitted". Other failures are thrown.
 */
export async function submitReview(sessionId: string, uid: string, input: ReviewInput, idempotencyKey: string): Promise<SubmitResult> {
    const ref = reviewRef(sessionId, input.presenterId, uid);
    // Receipt lookup first, so a retry after close or rotation still finds the original.
    const existing = await getDoc(ref).catch(() => null);
    if (existing?.exists()) {
        return existing.data().idempotencyKey === idempotencyKey ? { status: 'saved' } : { status: 'already-submitted' };
    }
    try {
        await setDoc(ref, {
            presenterId: input.presenterId,
            participantUid: uid,
            overall: input.overall,
            scores: input.scores,
            answers: input.answers ?? {},
            texts: input.texts ?? {},
            feedback: input.feedback,
            idempotencyKey,
            createdAt: serverTimestamp(),
        });
        return { status: 'saved' };
    } catch (e) {
        // A concurrent duplicate (double tap on two tabs) lands here as permission-denied.
        const again = await getDoc(ref).catch(() => null);
        if (again?.exists()) {
            return again.data().idempotencyKey === idempotencyKey ? { status: 'saved' } : { status: 'already-submitted' };
        }
        throw e;
    }
}
