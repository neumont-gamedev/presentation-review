// Security rules tests. Needs the emulators running (`npm run emulators`), then `npm run test:rules`.
// Uses the dev project but only touches its own randomly named docs, deleted afterwards.
import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
    assertFails,
    assertSucceeds,
    initializeTestEnvironment,
    type RulesTestEnvironment,
    type TokenOptions,
} from '@firebase/rules-unit-testing';
import {
    collection,
    deleteDoc,
    doc,
    getDoc,
    getDocs,
    query,
    serverTimestamp,
    setDoc,
    Timestamp,
    updateDoc,
    where,
    writeBatch,
    increment,
} from 'firebase/firestore';
import { deleteObject, getMetadata, ref, uploadBytes } from 'firebase/storage';

type Who = { uid: string; token: TokenOptions };

let env: RulesTestEnvironment;
const suffix = Math.random().toString(36).slice(2, 8);
const sid = `s-${suffix}`;
const otherSid = `s2-${suffix}`;
const classId = `c-${suffix}`;
const token = `tok${suffix}`.padEnd(43, 'A');
const presenterId = 'p1';
const feedbackHash = `h${suffix}`.padEnd(64, '0');

const OWNER: Who = { uid: 'owner', token: { email: 'rmaple@neumont.edu', email_verified: true } };
const OWNER_UNVERIFIED: Who = { uid: 'owner2', token: { email: 'rmaple@neumont.edu', email_verified: false } };
const COLLEAGUE: Who = { uid: 'colleague', token: { email: 'colleague@neumont.edu', email_verified: true } };
const STRANGER_STAFF: Who = { uid: 'staff', token: { email: 'someone@neumont.edu', email_verified: true } };
const STUDENT_ACCOUNT: Who = { uid: 'student', token: { email: 'kid@student.neumont.edu', email_verified: true } };
const ALEE: Who = { uid: 'alee-google', token: { email: 'alee@student.neumont.edu', email_verified: true } };
const ALEE_UNVERIFIED: Who = { uid: 'alee-unverified', token: { email: 'alee@student.neumont.edu', email_verified: false } };
const REVIEWER: Who = { uid: 'rev1', token: { firebase: { sign_in_provider: 'anonymous' } } as TokenOptions };
const REVIEWER2: Who = { uid: 'rev2', token: { firebase: { sign_in_provider: 'anonymous' } } as TokenOptions };

const as = (who: Who) => env.authenticatedContext(who.uid, who.token).firestore();
const anon = () => env.unauthenticatedContext().firestore();
type Firestore = ReturnType<typeof anon>;

const scores = (v: number | null = 4) => ({
    clarity: v,
    materials: v,
    project: v,
    delivery: v,
    understanding: v,
    timing: v,
});

const review = (uid: string, overrides: Record<string, unknown> = {}) => ({
    presenterId,
    participantUid: uid,
    overall: 4,
    scores: scores(4),
    answers: {},
    feedback: 'Clear slides and a good demo.',
    idempotencyKey: 'k'.repeat(32),
    createdAt: serverTimestamp(),
    ...overrides,
});

const reviewRef = (db: Firestore, uid: string, pid = presenterId, s = sid) => doc(db, 'sessions', s, 'reviews', `${pid}_${uid}`);
const grantRef = (db: Firestore, uid: string, s = sid) => doc(db, 'sessions', s, 'grants', uid);
const grant = (overrides: Record<string, unknown> = {}) => ({
    token,
    joinGeneration: 0,
    joinedAt: serverTimestamp(),
    ...overrides,
});

async function seed({ state = 'open', generation = 0 } = {}) {
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        const base = { ownerUid: OWNER.uid, classId, title: 'Demo day', joinGeneration: generation, resultsRevision: 0, createdAt: 0, deleteAfter: 0 };
        await setDoc(doc(db, 'sessions', sid), { ...base, state, presenterStudentIds: ['alee', 'bkim'] });
        await setDoc(doc(db, 'sessions', otherSid), { ...base, ownerUid: COLLEAGUE.uid, state: 'open', presenterStudentIds: ['x'] });
        await setDoc(doc(db, 'sessions', sid, 'private', 'join'), { token });
        await setDoc(doc(db, 'joinTokens', token), { sessionId: sid, generation, title: 'Demo day', description: '' });
        await setDoc(doc(db, 'sessions', sid, 'presenters', presenterId), { studentId: 'alee', displayName: 'Ann Lee', sortOrder: 0, active: true, photoUrl: null });
        await setDoc(doc(db, 'sessions', sid, 'presenters', 'gone'), { studentId: 'bkim', displayName: 'Bo Kim', sortOrder: 1, active: false, photoUrl: null });
        await setDoc(doc(db, 'sessions', otherSid, 'presenters', 'x1'), { studentId: 'x', displayName: 'X', sortOrder: 0, active: true, photoUrl: null });
        await setDoc(doc(db, 'classes', classId), { ownerUid: OWNER.uid, name: 'CSC', createdAt: 0 });
        await setDoc(doc(db, 'classes', classId, 'students', 'alee'), { firstName: 'Ann', lastName: 'Lee', photoPath: null });
        await setDoc(doc(db, 'instructors', 'colleague@neumont.edu'), { addedAt: 0 });
        for (const uid of [REVIEWER.uid, REVIEWER2.uid]) {
            await deleteDoc(grantRef(db, uid));
            for (const pid of [presenterId, 'gone', 'nobody', 'x1']) await deleteDoc(reviewRef(db, uid, pid));
        }
    });
}

/** Gives a reviewer a current grant (rules disabled). */
async function giveGrant(who: Who, generation = 0) {
    await env.withSecurityRulesDisabled(async (ctx) => {
        await setDoc(grantRef(ctx.firestore(), who.uid), { token, joinGeneration: generation, joinedAt: Timestamp.now() });
    });
}

beforeAll(async () => {
    env = await initializeTestEnvironment({
        projectId: 'demo-presentation-review',
        firestore: { host: '127.0.0.1', port: 8081, rules: readFileSync('firestore.rules', 'utf8') },
        storage: { host: '127.0.0.1', port: 9198, rules: readFileSync('storage.rules', 'utf8') },
    });
});

beforeEach(() => seed());

// Deletes only what these tests created. Never clearFirestore(): the tests share the dev
// emulators, which may hold the instructor's own classes.
afterAll(async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
        const db = ctx.firestore();
        for (const s of [sid, otherSid, `new-${suffix}`]) {
            for (const sub of ['private', 'presenters', 'grants', 'reviews', 'publications']) {
                const snap = await getDocs(collection(db, 'sessions', s, sub));
                for (const d of snap.docs) await deleteDoc(d.ref);
            }
            await deleteDoc(doc(db, 'sessions', s));
        }
        for (const d of (await getDocs(collection(db, 'classes', classId, 'students'))).docs) await deleteDoc(d.ref);
        await deleteDoc(doc(db, 'classes', classId));
        for (const t of [token, 'N'.repeat(43)]) await deleteDoc(doc(db, 'joinTokens', t));
        await deleteDoc(doc(db, 'feedback', feedbackHash));
        for (const email of ['colleague@neumont.edu', 'new@neumont.edu']) await deleteDoc(doc(db, 'instructors', email));
        for (const t of [`t-${suffix}`, `tc-${suffix}`]) await deleteDoc(doc(db, 'templates', t));
        await deleteDoc(doc(db, 'questions', `q${suffix.padEnd(9, '0').slice(0, 9)}`));
        await deleteObject(ref(ctx.storage(), `classes/${classId}/photos/a.jpg`)).catch(() => {});
        for (const pid of [presenterId, 'gone']) {
            for (const f of ['a.jpg', 'b.jpg', 'c.jpg']) await deleteObject(ref(ctx.storage(), `sessions/${sid}/presenters/${pid}/${f}`)).catch(() => {});
        }
    });
    await env.cleanup();
});

describe('anonymous visitors and strangers (AC-18)', () => {
    it('cannot read anything without a grant', async () => {
        for (const db of [anon(), as(REVIEWER), as(STUDENT_ACCOUNT)]) {
            await assertFails(getDoc(doc(db, 'sessions', sid)));
            await assertFails(getDoc(doc(db, 'sessions', sid, 'presenters', presenterId)));
            await assertFails(getDoc(doc(db, 'sessions', sid, 'private', 'join')));
            await assertFails(getDocs(collection(db, 'sessions', sid, 'reviews')));
            await assertFails(getDoc(doc(db, 'classes', classId)));
            await assertFails(getDocs(collection(db, 'classes', classId, 'students')));
        }
    });

    it('can look up a join token only when signed in, and never list them', async () => {
        await assertFails(getDoc(doc(anon(), 'joinTokens', token)));
        await assertSucceeds(getDoc(doc(as(REVIEWER), 'joinTokens', token)));
        await assertFails(getDocs(collection(as(REVIEWER), 'joinTokens')));
    });

    it('unverified owner email and non-listed staff are not instructors', async () => {
        await assertFails(getDoc(doc(as(OWNER_UNVERIFIED), 'sessions', sid)));
        await assertFails(setDoc(doc(as(STRANGER_STAFF), 'classes', 'mine'), { ownerUid: STRANGER_STAFF.uid, name: 'x', createdAt: 0 }));
    });
});

describe('instructor isolation (AC-18)', () => {
    it('owner can read their own session and its children', async () => {
        const db = as(OWNER);
        await assertSucceeds(getDoc(doc(db, 'sessions', sid)));
        await assertSucceeds(getDoc(doc(db, 'sessions', sid, 'private', 'join')));
        await assertSucceeds(getDocs(collection(db, 'sessions', sid, 'reviews')));
        await assertSucceeds(getDocs(query(collection(db, 'sessions'), where('ownerUid', '==', OWNER.uid))));
        await assertSucceeds(getDocs(collection(db, 'classes', classId, 'students')));
    });

    it("another instructor can't read or change the owner's records", async () => {
        const db = as(COLLEAGUE);
        await assertFails(getDoc(doc(db, 'sessions', sid)));
        await assertFails(getDoc(doc(db, 'sessions', sid, 'private', 'join')));
        await assertFails(getDocs(collection(db, 'sessions', sid, 'reviews')));
        await assertFails(getDocs(collection(db, 'sessions')));
        await assertFails(updateDoc(doc(db, 'sessions', sid), { title: 'mine now' }));
        await assertFails(getDoc(doc(db, 'classes', classId)));
        await assertFails(getDocs(collection(db, 'classes', classId, 'students')));
        await assertFails(setDoc(doc(db, 'sessions', sid, 'presenters', 'evil'), { displayName: 'x' }));
        await assertFails(deleteDoc(doc(db, 'joinTokens', token)));
    });

    it("can't take over a session or class by rewriting ownerUid", async () => {
        await assertFails(updateDoc(doc(as(OWNER), 'sessions', sid), { ownerUid: COLLEAGUE.uid }));
        await assertFails(setDoc(doc(as(COLLEAGUE), 'sessions', 'new-one'), { ownerUid: OWNER.uid, state: 'draft', joinGeneration: 0, resultsRevision: 0 }));
    });

    it("can't point a join token or feedback doc at someone else's session", async () => {
        await assertFails(setDoc(doc(as(COLLEAGUE), 'joinTokens', 'Z'.repeat(43)), { sessionId: sid, generation: 0, title: 'x', description: '' }));
        await assertFails(
            setDoc(doc(as(COLLEAGUE), 'feedback', 'f'.repeat(64)), { sessionId: sid, snapshot: {}, expiresAt: Timestamp.fromMillis(Date.now() + 1e9) })
        );
    });

    it('owner can create a session with its private join doc and token in one batch', async () => {
        const db = as(OWNER);
        const newSid = `new-${suffix}`;
        const newToken = 'N'.repeat(43);
        const batch = writeBatch(db);
        batch.set(doc(db, 'sessions', newSid), { ownerUid: OWNER.uid, classId, title: 'T', state: 'draft', joinGeneration: 0, resultsRevision: 0, createdAt: 0, deleteAfter: 0 });
        batch.set(doc(db, 'sessions', newSid, 'private', 'join'), { token: newToken });
        batch.set(doc(db, 'joinTokens', newToken), { sessionId: newSid, generation: 0, title: 'T', description: '' });
        await assertSucceeds(batch.commit());
    });

    it('only the owner manages the instructors list', async () => {
        await assertSucceeds(setDoc(doc(as(OWNER), 'instructors', 'new@neumont.edu'), { addedAt: 1 }));
        await assertFails(setDoc(doc(as(COLLEAGUE), 'instructors', 'friend@neumont.edu'), { addedAt: 1 }));
    });
});

describe('joining', () => {
    it('works with the current token while open', async () => {
        await assertSucceeds(setDoc(grantRef(as(REVIEWER), REVIEWER.uid), grant()));
        await assertSucceeds(getDoc(doc(as(REVIEWER), 'sessions', sid)));
    });

    it('fails with a wrong token, stale generation, someone else\'s uid, or extra fields', async () => {
        await assertFails(setDoc(grantRef(as(REVIEWER), REVIEWER.uid), grant({ token: 'W'.repeat(43) })));
        await assertFails(setDoc(grantRef(as(REVIEWER), REVIEWER.uid), grant({ joinGeneration: 1 })));
        await assertFails(setDoc(grantRef(as(REVIEWER), REVIEWER2.uid), grant()));
        await assertFails(setDoc(grantRef(as(REVIEWER), REVIEWER.uid), grant({ admin: true })));
        await assertFails(setDoc(grantRef(anon(), REVIEWER.uid), grant()));
    });

    it('fails while the session is draft or closed', async () => {
        for (const state of ['draft', 'closed']) {
            await seed({ state });
            await assertFails(setDoc(grantRef(as(REVIEWER), REVIEWER.uid), grant()));
        }
    });

    it("a reviewer can't read other reviewers' grants", async () => {
        await giveGrant(REVIEWER2);
        await assertFails(getDoc(grantRef(as(REVIEWER), REVIEWER2.uid)));
        await assertSucceeds(getDoc(grantRef(as(REVIEWER), REVIEWER.uid)));
    });
});

describe('reviewer reads (AC-03, AC-19)', () => {
    beforeEach(() => giveGrant(REVIEWER));

    it('sees the session and active presenters only', async () => {
        const db = as(REVIEWER);
        await assertSucceeds(getDoc(doc(db, 'sessions', sid)));
        await assertSucceeds(getDocs(query(collection(db, 'sessions', sid, 'presenters'), where('active', '==', true))));
        await assertFails(getDocs(collection(db, 'sessions', sid, 'presenters')));
        await assertFails(getDoc(doc(db, 'sessions', sid, 'presenters', 'gone')));
    });

    it("never sees other sessions, private docs, publications, others' reviews or the roster", async () => {
        const db = as(REVIEWER);
        await assertFails(getDoc(doc(db, 'sessions', otherSid)));
        await assertFails(getDoc(doc(db, 'sessions', sid, 'private', 'join')));
        await assertFails(getDocs(collection(db, 'sessions', sid, 'publications')));
        await assertFails(getDocs(collection(db, 'sessions', sid, 'reviews')));
        await assertFails(getDoc(reviewRef(db, REVIEWER2.uid)));
        await assertFails(getDocs(collection(db, 'classes', classId, 'students')));
    });

    it('can read and list only their own reviews', async () => {
        const db = as(REVIEWER);
        await assertSucceeds(setDoc(reviewRef(db, REVIEWER.uid), review(REVIEWER.uid)));
        await assertSucceeds(getDoc(reviewRef(db, REVIEWER.uid)));
        await assertSucceeds(getDoc(reviewRef(db, REVIEWER.uid, 'nobody'))); // not yet reviewed: reads as missing
        await assertSucceeds(getDocs(query(collection(db, 'sessions', sid, 'reviews'), where('participantUid', '==', REVIEWER.uid))));
        await assertFails(getDocs(query(collection(db, 'sessions', sid, 'reviews'), where('participantUid', '==', REVIEWER2.uid))));
    });

    it('a stale grant (after rotation) reads nothing', async () => {
        await seed({ generation: 1 });
        await giveGrant(REVIEWER, 0);
        await assertFails(getDoc(doc(as(REVIEWER), 'sessions', sid)));
    });
});

describe('submitting reviews', () => {
    beforeEach(() => giveGrant(REVIEWER));

    it('accepts a valid review once (AC-08, AC-09)', async () => {
        const db = as(REVIEWER);
        await assertSucceeds(setDoc(reviewRef(db, REVIEWER.uid), review(REVIEWER.uid)));
        await assertFails(setDoc(reviewRef(db, REVIEWER.uid), review(REVIEWER.uid, { overall: 5 })));
        await assertFails(updateDoc(reviewRef(db, REVIEWER.uid), { feedback: 'Changed my mind entirely.' }));
        await assertFails(deleteDoc(reviewRef(db, REVIEWER.uid)));
    });

    it('accepts Not observed within the four-numeric minimum (AC-05)', async () => {
        const s = { ...scores(3), materials: null, timing: null };
        await assertSucceeds(setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), review(REVIEWER.uid, { scores: s })));
    });

    it('rejects fewer than four numeric scores, missing or extra criteria, bad values (AC-05)', async () => {
        const db = as(REVIEWER);
        const bad = [
            { scores: { ...scores(3), materials: null, timing: null, project: null } },
            { scores: { clarity: 4, materials: 4, project: 4, delivery: 4, understanding: 4 } },
            { scores: { ...scores(4), extra: 4 } },
            { scores: { ...scores(4), clarity: 6 } },
            { scores: { ...scores(4), clarity: 0 } },
            { scores: { ...scores(4), clarity: 3.5 } },
            { scores: { ...scores(4), clarity: '4' } },
            { overall: 0 },
            { overall: 6 },
            { overall: 4.5 },
            { feedback: 'too short' },
            { feedback: 'x'.repeat(501) },
            { feedback: '  padded feedback  ' },
            { idempotencyKey: 'short' },
            { createdAt: Timestamp.fromMillis(0) },
            { participantUid: REVIEWER2.uid },
            { sneaky: true },
        ];
        for (const overrides of bad) {
            await assertFails(setDoc(reviewRef(db, REVIEWER.uid), review(REVIEWER.uid, overrides)));
        }
    });

    it('feedback length 10 and 500 pass, 9 and 501 fail (AC-06)', async () => {
        const db = as(REVIEWER);
        for (const [n, ok] of [[9, false], [501, false], [10, true]] as const) {
            const p = setDoc(reviewRef(db, REVIEWER.uid), review(REVIEWER.uid, { feedback: 'x'.repeat(n) }));
            await (ok ? assertSucceeds(p) : assertFails(p));
        }
        await giveGrant(REVIEWER2);
        await assertSucceeds(setDoc(reviewRef(as(REVIEWER2), REVIEWER2.uid), review(REVIEWER2.uid, { feedback: 'x'.repeat(500) })));
    });

    it('counts non-ASCII feedback in characters, like the client', async () => {
        // 500 emoji = 500 code points. Record what the rules do so CLAUDE.md can say it.
        const emoji = '😀'.repeat(500);
        const accented = 'é'.repeat(500);
        const db = as(REVIEWER);
        await assertSucceeds(setDoc(reviewRef(db, REVIEWER.uid), review(REVIEWER.uid, { feedback: accented })));
        await giveGrant(REVIEWER2);
        const db2 = as(REVIEWER2);
        await assertFails(setDoc(reviewRef(db2, REVIEWER2.uid), review(REVIEWER2.uid, { feedback: emoji + '😀' })));
        await assertFails(setDoc(reviewRef(db2, REVIEWER2.uid), review(REVIEWER2.uid, { feedback: '😀'.repeat(9) })));
        await assertSucceeds(setDoc(reviewRef(db2, REVIEWER2.uid), review(REVIEWER2.uid, { feedback: emoji })));
    });

    it('rejects inactive, unknown and cross-session presenters (AC-11)', async () => {
        const db = as(REVIEWER);
        await assertFails(setDoc(reviewRef(db, REVIEWER.uid, 'gone'), review(REVIEWER.uid, { presenterId: 'gone' })));
        await assertFails(setDoc(reviewRef(db, REVIEWER.uid, 'nobody'), review(REVIEWER.uid, { presenterId: 'nobody' })));
        await assertFails(setDoc(reviewRef(db, REVIEWER.uid, 'x1'), review(REVIEWER.uid, { presenterId: 'x1' })));
        // Doc id must match the body.
        await assertFails(setDoc(reviewRef(db, REVIEWER.uid, 'gone'), review(REVIEWER.uid)));
    });

    it('rejects reviews for another reviewer (AC-19)', async () => {
        await assertFails(setDoc(reviewRef(as(REVIEWER), REVIEWER2.uid), review(REVIEWER2.uid)));
        await assertFails(setDoc(reviewRef(as(REVIEWER), REVIEWER2.uid), review(REVIEWER.uid)));
    });

    it('rejects reviews without a grant, with a stale grant, or once closed (AC-10)', async () => {
        await assertFails(setDoc(reviewRef(as(REVIEWER2), REVIEWER2.uid), review(REVIEWER2.uid)));
        await seed({ generation: 1 });
        await giveGrant(REVIEWER, 0);
        await assertFails(setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), review(REVIEWER.uid)));
        await seed({ state: 'closed' });
        await giveGrant(REVIEWER, 0);
        await assertFails(setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), review(REVIEWER.uid)));
    });
});

describe('own templates and question bank', () => {
    const tpl = (owner: Who) => ({ ownerUid: owner.uid, name: 'Mine', summary: '', criteria: [], minNumeric: 1, createdAt: serverTimestamp() });
    const tplRef = (db: Firestore) => doc(db, 'templates', `t-${suffix}`);
    const qKey = `q${suffix.padEnd(9, '0').slice(0, 9)}`;
    const qRef = (db: Firestore, key = qKey) => doc(db, 'questions', key);
    const q = (owner: Who) => ({ ownerUid: owner.uid, label: 'Extra', description: '', allowNotObserved: true });

    it('an instructor creates, reads, lists, edits and deletes only their own', async () => {
        await assertSucceeds(setDoc(tplRef(as(OWNER)), tpl(OWNER)));
        await assertSucceeds(getDoc(tplRef(as(OWNER))));
        await assertSucceeds(getDocs(query(collection(as(OWNER), 'templates'), where('ownerUid', '==', OWNER.uid))));
        await assertSucceeds(updateDoc(tplRef(as(OWNER)), { name: 'Renamed' }));
        await assertSucceeds(setDoc(qRef(as(OWNER)), q(OWNER)));
        await assertSucceeds(getDocs(query(collection(as(OWNER), 'questions'), where('ownerUid', '==', OWNER.uid))));

        for (const who of [COLLEAGUE, STRANGER_STAFF, STUDENT_ACCOUNT, REVIEWER]) {
            await assertFails(getDoc(tplRef(as(who))));
            await assertFails(updateDoc(tplRef(as(who)), { name: 'Mine now' }));
            await assertFails(deleteDoc(tplRef(as(who))));
            await assertFails(getDoc(qRef(as(who))));
            await assertFails(setDoc(qRef(as(who)), q(who)));
        }
        await assertFails(getDocs(collection(as(OWNER), 'templates'))); // only their own, by query
        await assertFails(getDocs(query(collection(as(COLLEAGUE), 'templates'), where('ownerUid', '==', OWNER.uid))));
        await assertFails(updateDoc(tplRef(as(OWNER)), { ownerUid: COLLEAGUE.uid }));

        await assertSucceeds(deleteDoc(tplRef(as(OWNER))));
        await assertSucceeds(deleteDoc(qRef(as(OWNER))));
    });

    it("can't create for someone else, as a non-instructor, or with a guessable key", async () => {
        await assertFails(setDoc(tplRef(as(OWNER)), tpl(COLLEAGUE)));
        await assertFails(setDoc(tplRef(as(STUDENT_ACCOUNT)), tpl(STUDENT_ACCOUNT)));
        await assertFails(setDoc(tplRef(as(STRANGER_STAFF)), tpl(STRANGER_STAFF)));
        await assertSucceeds(setDoc(doc(as(COLLEAGUE), 'templates', `tc-${suffix}`), tpl(COLLEAGUE)));
        await assertFails(setDoc(qRef(as(OWNER), 'clarity'), q(OWNER)));
        await assertFails(setDoc(qRef(as(OWNER), 'capstone'), q(OWNER)));
    });
});

describe('per-session review questions', () => {
    // A Capstone session: the standard six plus an always-scored "capstone", at least 5 scored.
    const useRubric = (fields: Record<string, unknown>) =>
        env.withSecurityRulesDisabled(async (ctx) => {
            await updateDoc(doc(ctx.firestore(), 'sessions', sid), fields);
        });
    const capstone = { rubricKeys: ['clarity', 'materials', 'project', 'delivery', 'understanding', 'timing', 'capstone'], requiredKeys: ['capstone'], minNumeric: 5 };
    const submit = (sc: Record<string, unknown>) => setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), review(REVIEWER.uid, { scores: sc }));

    beforeEach(() => giveGrant(REVIEWER));

    it('accepts reviews with exactly the session’s questions', async () => {
        await useRubric(capstone);
        await assertSucceeds(submit({ ...scores(4), materials: null, capstone: 5 }));
    });

    it('rejects missing, unanswered-required, extra or too few scores', async () => {
        await useRubric(capstone);
        for (const bad of [
            scores(4), // no capstone
            { ...scores(4), capstone: null }, // always scored
            { ...scores(4), capstone: 6 },
            { ...scores(4), capstone: 2.5 },
            { ...scores(4), capstone: '4' },
            { ...scores(4), capstone: 4, teamwork: 4 }, // not in this session
            { ...scores(null), clarity: 4, materials: 4, project: 4, capstone: 4 }, // 4 < 5 scored
        ]) {
            await assertFails(submit(bad));
        }
    });

    it('checks every required question, not just the first', async () => {
        await useRubric({ ...capstone, requiredKeys: ['capstone', 'timing'] });
        await assertFails(submit({ ...scores(4), timing: null, capstone: 4 }));
        await assertSucceeds(submit({ ...scores(4), capstone: 4 }));
    });

    it('yes/no answers: exactly the session’s questions, true/false/null, required ones answered', async () => {
        await useRubric({ ...capstone, yesNoKeys: ['demoRan', 'onTime'], requiredYesNoKeys: ['demoRan'] });
        const send = (answers: unknown, sc: Record<string, unknown> = { ...scores(4), capstone: 4 }) =>
            setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), review(REVIEWER.uid, { scores: sc, answers }));
        for (const bad of [
            {},
            { demoRan: true }, // missing onTime
            { demoRan: null, onTime: true }, // demoRan is always answered
            { demoRan: 'yes', onTime: true },
            { demoRan: 1, onTime: true },
            { demoRan: true, onTime: true, buildShown: true }, // not in this session
            null,
        ]) {
            await assertFails(send(bad));
        }
        // Yes/no can't stand in for ratings, or vice versa.
        await assertFails(send({ demoRan: true, onTime: null }, { ...scores(4), capstone: true }));
        await assertSucceeds(send({ demoRan: false, onTime: null }));
    });

    it('reviews must include answers (empty without yes/no questions)', async () => {
        const { answers: _a, ...noAnswers } = review(REVIEWER.uid);
        await assertFails(setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), noAnswers));
        await assertFails(setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), review(REVIEWER.uid, { answers: { demoRan: true } })));
    });

    describe('short answers', () => {
        const withTexts = { ...capstone, textKeys: ['improve', 'strongest'], requiredTextKeys: ['improve'] };
        const send = (texts: unknown) =>
            setDoc(
                reviewRef(as(REVIEWER), REVIEWER.uid),
                review(REVIEWER.uid, { scores: { ...scores(4), capstone: 4 }, ...(texts === undefined ? {} : { texts }) })
            );

        it('exactly the session’s questions, trimmed 1–200 code points or null, required ones answered', async () => {
            await useRubric(withTexts);
            for (const bad of [
                undefined, // texts missing although the session has short answers
                {},
                { improve: 'Slow down' }, // missing strongest
                { improve: null, strongest: 'Demo' }, // improve is always answered
                { improve: '', strongest: null }, // empty must be null
                { improve: ' Slow down', strongest: null }, // not trimmed
                { improve: 'x'.repeat(201), strongest: null },
                { improve: 'Slow down', strongest: '😀'.repeat(201) },
                { improve: 5, strongest: null },
                { improve: 'Slow down', strongest: null, question: 'Why?' }, // not in this session
                null,
            ]) {
                await assertFails(send(bad));
            }
            await assertSucceeds(send({ improve: 'Slow down on the demo', strongest: '😀'.repeat(200) }));
        });

        it('optional ones may be left empty (null)', async () => {
            await useRubric(withTexts);
            await assertSucceeds(send({ improve: 'x', strongest: null }));
        });

        it('sessions without short answers accept reviews without texts', async () => {
            await useRubric(capstone);
            await assertFails(send({ improve: 'x' }));
            await assertSucceeds(send(undefined));
        });

        it('sessions without short answers also accept an empty texts map', async () => {
            await useRubric(capstone);
            await assertSucceeds(send({}));
        });
    });

    it('a small custom rubric works too', async () => {
        await useRubric({ rubricKeys: ['demo', 'questions'], requiredKeys: [], minNumeric: 1 });
        await assertFails(submit(scores(4)));
        await assertSucceeds(submit({ demo: 5, questions: null }));
    });
});

describe('moderation (AC-13)', () => {
    const moderation = (overrides: Record<string, unknown> = {}) => ({
        commentHidden: true,
        excluded: false,
        reason: 'Personal remark',
        updatedBy: OWNER.uid,
        updatedAt: serverTimestamp(),
        ...overrides,
    });

    beforeEach(async () => {
        await giveGrant(REVIEWER);
        await setDoc(reviewRef(as(REVIEWER), REVIEWER.uid), review(REVIEWER.uid));
    });

    const moderate = (db: Firestore, m: Record<string, unknown>, bump = true) => {
        const batch = writeBatch(db);
        batch.update(reviewRef(db, REVIEWER.uid), { moderation: m });
        if (bump) batch.update(doc(db, 'sessions', sid), { resultsRevision: increment(1) });
        return batch.commit();
    };

    it('owner can hide or exclude with a reason, bumping the revision', async () => {
        await assertSucceeds(moderate(as(OWNER), moderation()));
        await assertSucceeds(moderate(as(OWNER), moderation({ commentHidden: false, excluded: true })));
        await assertSucceeds(moderate(as(OWNER), moderation({ commentHidden: false, reason: '' }))); // restore
    });

    it('requires a reason, the revision bump, and touches nothing else', async () => {
        const db = as(OWNER);
        await assertFails(moderate(db, moderation({ reason: '  ' })));
        await assertFails(moderate(db, moderation(), false));
        await assertFails(updateDoc(reviewRef(db, REVIEWER.uid), { feedback: 'Rewritten by the instructor.' }));
        await assertFails(moderate(db, moderation({ updatedBy: 'someone' })));
    });

    it("other instructors and reviewers can't moderate", async () => {
        await assertFails(moderate(as(COLLEAGUE), moderation({ updatedBy: COLLEAGUE.uid })));
        await assertFails(moderate(as(REVIEWER), moderation({ updatedBy: REVIEWER.uid })));
    });
});

describe('published feedback (AC-15, AC-17)', () => {
    const hash = feedbackHash;
    const feedbackDoc = (db: Firestore, h = hash) => doc(db, 'feedback', h);

    it('owner publishes; anyone reads by hash while unexpired, never lists', async () => {
        await assertSucceeds(
            setDoc(feedbackDoc(as(OWNER)), { sessionId: sid, snapshot: { comments: [] }, expiresAt: Timestamp.fromMillis(Date.now() + 86400000) })
        );
        await assertSucceeds(getDoc(feedbackDoc(anon())));
        await assertFails(getDocs(collection(anon(), 'feedback')));
        await assertFails(getDocs(collection(as(OWNER), 'feedback')));
    });

    it('expired or missing snapshots are unreadable', async () => {
        await env.withSecurityRulesDisabled(async (ctx) => {
            await setDoc(feedbackDoc(ctx.firestore()), { sessionId: sid, snapshot: {}, expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
        });
        await assertFails(getDoc(feedbackDoc(anon())));
        await assertFails(getDoc(feedbackDoc(anon(), 'e'.repeat(64))));
    });

    it('reviewers and other instructors cannot write or revoke snapshots', async () => {
        await env.withSecurityRulesDisabled(async (ctx) => {
            await setDoc(feedbackDoc(ctx.firestore()), { sessionId: sid, snapshot: {}, expiresAt: Timestamp.fromMillis(Date.now() + 1e9) });
        });
        await assertFails(deleteDoc(feedbackDoc(as(COLLEAGUE))));
        await assertFails(updateDoc(feedbackDoc(as(REVIEWER)), { snapshot: { comments: ['hi'] } }));
        await assertSucceeds(deleteDoc(feedbackDoc(as(OWNER))));
    });
});

describe('storage', () => {
    const photo = (who: Who | null) => {
        const ctx = who ? env.authenticatedContext(who.uid, who.token) : env.unauthenticatedContext();
        return ref(ctx.storage(), `classes/${classId}/photos/a.jpg`);
    };
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);

    it('only staff can upload photos', async () => {
        await assertSucceeds(uploadBytes(photo(OWNER), jpeg, { contentType: 'image/jpeg' }));
        await assertFails(uploadBytes(photo(STUDENT_ACCOUNT), jpeg, { contentType: 'image/jpeg' }));
        await assertFails(uploadBytes(photo(REVIEWER), jpeg, { contentType: 'image/jpeg' }));
        await assertFails(uploadBytes(photo(null), jpeg, { contentType: 'image/jpeg' }));
        await assertFails(uploadBytes(photo(OWNER), jpeg, { contentType: 'text/html' }));
    });
});

describe('students editing their own presenter info (#/me)', () => {
    const mine = (db: Firestore) => doc(db, 'sessions', sid, 'presenters', presenterId);
    const edit = (overrides: Record<string, unknown> = {}) => ({
        displayName: 'Annie Lee',
        projectTitle: 'Robot arm',
        description: 'A 3D-printed arm that sorts LEGO by colour.',
        studentEditedAt: serverTimestamp(),
        ...overrides,
    });

    it('finds only the sessions and presenter records that are theirs', async () => {
        const db = as(ALEE);
        await assertSucceeds(getDoc(doc(db, 'sessions', sid)));
        await assertSucceeds(getDocs(query(collection(db, 'sessions'), where('presenterStudentIds', 'array-contains', 'alee'))));
        await assertSucceeds(getDocs(query(collection(db, 'sessions', sid, 'presenters'), where('studentId', '==', 'alee'))));
        await assertSucceeds(getDoc(mine(db)));
        await assertFails(getDoc(doc(db, 'sessions', otherSid)));
        await assertFails(getDocs(query(collection(db, 'sessions'), where('presenterStudentIds', 'array-contains', 'bkim'))));
        await assertFails(getDocs(collection(db, 'sessions', sid, 'presenters')));
        await assertFails(getDoc(doc(db, 'sessions', sid, 'presenters', 'gone')));
        await assertFails(getDocs(collection(db, 'sessions', sid, 'reviews')));
        await assertFails(getDoc(doc(db, 'sessions', sid, 'private', 'join')));
        await assertFails(getDoc(doc(db, 'sessions', sid, 'publications', presenterId)));
        await assertFails(getDoc(doc(db, 'classes', classId, 'students', 'alee')));
        // Not a presenter there, or not a verified student account.
        await assertFails(getDoc(doc(as(STUDENT_ACCOUNT), 'sessions', sid)));
        await assertFails(getDoc(doc(as(ALEE_UNVERIFIED), 'sessions', sid)));
        await assertFails(getDoc(mine(as(STUDENT_ACCOUNT))));
    });

    it('can edit their name, project title and description while draft or open', async () => {
        await assertSucceeds(updateDoc(mine(as(ALEE)), edit()));
        await assertSucceeds(updateDoc(mine(as(ALEE)), edit({ description: 'd'.repeat(280), projectTitle: 'p'.repeat(150), displayName: 'n'.repeat(100) })));
        await seed({ state: 'draft' });
        await assertSucceeds(updateDoc(mine(as(ALEE)), edit()));
    });

    it('is locked once collection closes', async () => {
        await seed({ state: 'closed' });
        await assertFails(updateDoc(mine(as(ALEE)), edit()));
    });

    it("can't edit someone else, other fields, or break the limits", async () => {
        const db = as(ALEE);
        await assertFails(updateDoc(doc(db, 'sessions', sid, 'presenters', 'gone'), edit()));
        await assertFails(updateDoc(mine(as(STUDENT_ACCOUNT)), edit()));
        await assertFails(updateDoc(mine(as(ALEE_UNVERIFIED)), edit()));
        await assertFails(updateDoc(mine(as(REVIEWER)), edit()));
        for (const extra of [{ active: false }, { sortOrder: 9 }, { photoUrl: 'https://x' }, { studentId: 'bkim' }]) {
            await assertFails(updateDoc(mine(db), edit(extra)));
        }
        const { studentEditedAt: _omit, ...unstamped } = edit();
        await assertFails(updateDoc(mine(db), unstamped));
        await assertFails(updateDoc(mine(db), edit({ studentEditedAt: Timestamp.fromMillis(0) })));
        await assertFails(updateDoc(mine(db), edit({ displayName: '' })));
        await assertFails(updateDoc(mine(db), edit({ displayName: ' Annie ' })));
        await assertFails(updateDoc(mine(db), edit({ displayName: 'n'.repeat(101) })));
        await assertFails(updateDoc(mine(db), edit({ projectTitle: 'p'.repeat(151) })));
        await assertFails(updateDoc(mine(db), edit({ description: 'd'.repeat(281) })));
        await assertFails(updateDoc(mine(db), edit({ description: 42 })));
        await assertFails(deleteDoc(mine(db)));
        await assertFails(setDoc(doc(db, 'sessions', sid, 'presenters', 'new'), { studentId: 'alee', displayName: 'A', sortOrder: 5, active: true, photoUrl: null }));
        await assertFails(updateDoc(doc(db, 'sessions', sid), { title: 'Mine now' }));
    });

    it('imageUrl must be a download URL in their own image folder', async () => {
        const url = (s = sid, pid = presenterId, host = 'http://127.0.0.1:9198') =>
            `${host}/v0/b/demo-presentation-review.appspot.com/o/sessions%2F${s}%2Fpresenters%2F${pid}%2Fabc123.jpg?alt=media&token=12ab-34cd`;
        await assertSucceeds(updateDoc(mine(as(ALEE)), { imageUrl: url(), studentEditedAt: serverTimestamp() }));
        await assertSucceeds(
            updateDoc(mine(as(ALEE)), { imageUrl: url(sid, presenterId, 'https://firebasestorage.googleapis.com'), studentEditedAt: serverTimestamp() })
        );
        await assertFails(updateDoc(mine(as(ALEE)), { presentationImageUrl: url(), studentEditedAt: serverTimestamp() }));
        for (const bad of [
            url(sid, 'gone'),
            url(otherSid),
            url(sid, presenterId, 'https://evil.example.com'),
            url().replace('abc123.jpg', 'abc.svg'),
            'https://evil.example.com/x.jpg',
            'javascript:alert(1)',
        ]) {
            await assertFails(updateDoc(mine(as(ALEE)), { imageUrl: bad, studentEditedAt: serverTimestamp() }));
        }
    });

    it('project link must be https, printable ASCII, at most 300 characters', async () => {
        const set = (projectUrl: unknown) => updateDoc(mine(as(ALEE)), edit({ projectUrl }));
        await assertSucceeds(set('https://github.com/alee/robot-arm'));
        await assertSucceeds(set('https://alee.itch.io/maze?x=1#top'));
        await assertSucceeds(set('https://e.com/' + 'a'.repeat(286)));
        for (const bad of [
            'http://github.com/alee',
            'javascript:alert(1)',
            'data:text/html,hi',
            'https://exa mple.com',
            'https://e.com/é',
            'https://e.com/' + 'a'.repeat(287),
            'github.com/alee',
            42,
        ]) {
            await assertFails(set(bad));
        }
    });

    it('description limit counts code points, like the client', async () => {
        await assertSucceeds(updateDoc(mine(as(ALEE)), edit({ description: '🎮'.repeat(280) })));
        await assertFails(updateDoc(mine(as(ALEE)), edit({ description: '🎮'.repeat(281) })));
    });
});

describe('session, project and presentation images in storage', () => {
    const file = (who: Who | null, name = 'a.jpg', pid = presenterId) => {
        const ctx = who ? env.authenticatedContext(who.uid, who.token) : env.unauthenticatedContext();
        return ref(ctx.storage(), `sessions/${sid}/presenters/${pid}/${name}`);
    };
    const presentationFile = (who: Who | null, name = 'a.jpg', pid = presenterId) => {
        const ctx = who ? env.authenticatedContext(who.uid, who.token) : env.unauthenticatedContext();
        return ref(ctx.storage(), `sessions/${sid}/presenters/${pid}/presentation/${name}`);
    };
    const sessionImageFile = (who: Who | null, name = 'session.jpg') => {
        const ctx = who ? env.authenticatedContext(who.uid, who.token) : env.unauthenticatedContext();
        return ref(ctx.storage(), `sessions/${sid}/cover/${name}`);
    };
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff]);
    const JPEG = { contentType: 'image/jpeg' };
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    const PNG = { contentType: 'image/png' };

    it('the presenter uploads and reads their own image while draft or open', async () => {
        await assertSucceeds(uploadBytes(file(ALEE), jpeg, JPEG));
        await assertSucceeds(getMetadata(file(ALEE)));
        await assertSucceeds(getMetadata(file(OWNER)));
        await seed({ state: 'draft' });
        await assertSucceeds(uploadBytes(file(ALEE, 'b.jpg'), jpeg, JPEG));
        await assertSucceeds(deleteObject(file(ALEE, 'b.jpg')));
    });

    it('the session owner alone can upload and remove presentation images, including after close', async () => {
        await assertFails(uploadBytes(file(OWNER, 'wrong-folder.jpg'), jpeg, JPEG));
        await assertSucceeds(uploadBytes(presentationFile(OWNER, 'owner.jpg'), jpeg, JPEG));
        await assertSucceeds(getMetadata(presentationFile(OWNER, 'owner.jpg')));
        await assertSucceeds(getMetadata(presentationFile(ALEE, 'owner.jpg')));
        await assertFails(uploadBytes(presentationFile(ALEE, 'student.jpg'), jpeg, JPEG));
        await assertFails(deleteObject(presentationFile(ALEE, 'owner.jpg')));
        await assertFails(uploadBytes(presentationFile(OWNER, 'owner.jpg'), jpeg, JPEG));
        await assertSucceeds(deleteObject(presentationFile(OWNER, 'owner.jpg')));
        await seed({ state: 'closed' });
        await assertSucceeds(uploadBytes(presentationFile(OWNER, 'closed.jpg'), jpeg, JPEG));
        await assertSucceeds(deleteObject(presentationFile(OWNER, 'closed.jpg')));
    });

    it('only the session owner can manage session images, including after close', async () => {
        await assertFails(uploadBytes(sessionImageFile(ALEE), jpeg, JPEG));
        await assertFails(uploadBytes(sessionImageFile(REVIEWER), jpeg, JPEG));
        await assertFails(uploadBytes(sessionImageFile(OWNER, 'wrong.svg'), jpeg, { contentType: 'image/svg+xml' }));
        await assertFails(uploadBytes(sessionImageFile(OWNER, 'large.jpg'), new Uint8Array(2 * 1024 * 1024), JPEG));
        await assertFails(uploadBytes(sessionImageFile(OWNER, 'wrong-type.png'), jpeg, JPEG));
        await assertSucceeds(uploadBytes(sessionImageFile(OWNER, 'logo.png'), png, PNG));
        await assertSucceeds(getMetadata(sessionImageFile(OWNER, 'logo.png')));
        await assertSucceeds(uploadBytes(sessionImageFile(OWNER), jpeg, JPEG));
        await assertSucceeds(getMetadata(sessionImageFile(OWNER)));
        await assertFails(getMetadata(sessionImageFile(ALEE)));
        await assertFails(uploadBytes(sessionImageFile(OWNER), jpeg, JPEG));
        await seed({ state: 'closed' });
        await assertSucceeds(uploadBytes(sessionImageFile(OWNER, 'closed.jpg'), jpeg, JPEG));
        await assertSucceeds(deleteObject(sessionImageFile(OWNER, 'closed.jpg')));
    });

    it('nobody else can upload, read or delete it', async () => {
        await assertSucceeds(uploadBytes(file(ALEE, 'c.jpg'), jpeg, JPEG));
        for (const who of [STUDENT_ACCOUNT, ALEE_UNVERIFIED, REVIEWER, COLLEAGUE, STRANGER_STAFF, null]) {
            await assertFails(uploadBytes(file(who, 'a.jpg'), jpeg, JPEG));
            await assertFails(getMetadata(file(who, 'c.jpg')));
            await assertFails(deleteObject(file(who, 'c.jpg')));
        }
        // Not into someone else's folder.
        await assertFails(uploadBytes(file(ALEE, 'a.jpg', 'gone'), jpeg, JPEG));
        // The owner can take it down.
        await assertSucceeds(deleteObject(file(OWNER, 'c.jpg')));
    });

    it('only new JPEGs under 2 MB, and nothing once closed', async () => {
        await assertFails(uploadBytes(file(ALEE, 'a.svg'), jpeg, { contentType: 'image/svg+xml' }));
        await assertFails(uploadBytes(file(ALEE), jpeg, { contentType: 'text/html' }));
        await assertFails(uploadBytes(file(ALEE), new Uint8Array(2 * 1024 * 1024), JPEG));
        await assertSucceeds(uploadBytes(file(ALEE, 'b.jpg'), jpeg, JPEG));
        await assertFails(uploadBytes(file(ALEE, 'b.jpg'), jpeg, JPEG)); // no overwriting
        await seed({ state: 'closed' });
        await assertFails(uploadBytes(file(ALEE, 'c.jpg'), jpeg, JPEG));
        await assertFails(deleteObject(file(ALEE, 'b.jpg')));
    });
});

it('test ids are unique per run', () => {
    expect(sid).not.toBe(otherSid);
});
