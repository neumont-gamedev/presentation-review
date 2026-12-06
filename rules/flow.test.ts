// End-to-end flow through the app's own data layer (src/data/store.ts) against the emulators:
// instructor setup → reviewers join and submit → moderation → publish → presenter reads →
// rotate/revoke → delete. Needs `npm run emulators`; runs with `npm run test:rules`.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GoogleAuthProvider, signInAnonymously, signInWithCredential, signOut } from 'firebase/auth';
import { setLogLevel } from 'firebase/firestore';
import { auth } from '../src/firebase';
import * as store from '../src/data/store';
import * as photos from '../src/data/photos';
import * as student from '../src/data/student';
import { newQuestionKey, STANDARD, templateById, toRubric, type MyTemplate } from '../src/data/rubric';
import type { ReviewInput } from '../src/data/validation';
import type { Publication, Session } from '../src/types';

setLogLevel('silent');

const instructor = async () => {
    await signOut(auth);
    // The Auth emulator accepts unsigned Google id tokens.
    const cred = GoogleAuthProvider.credential(
        JSON.stringify({ sub: 'flow-owner', email: 'rmaple@neumont.edu', email_verified: true })
    );
    return (await signInWithCredential(auth, cred)).user.uid;
};
const reviewer = async () => {
    await signOut(auth);
    return (await signInAnonymously(auth)).user.uid;
};
const once = <T,>(subscribe: (cb: (v: T) => void) => () => void) =>
    new Promise<T>((resolve) => {
        const unsub = subscribe((v) => {
            resolve(v);
            setTimeout(unsub, 0);
        });
    });

const review = (presenterId: string, overall: number, feedback = 'Clear demo; slow down a little.'): ReviewInput => ({
    presenterId,
    overall,
    feedback,
    scores: { clarity: overall, materials: overall, project: overall, delivery: overall, understanding: overall, timing: null },
});

let ownerUid = '';
let classId = '';
let sessionId = '';
let joinToken = '';
let annId = '';
let boId = '';
const reviewerUids: string[] = [];

beforeAll(async () => {
    ownerUid = await instructor();
    classId = await store.createClass(ownerUid, 'Flow test class');
    await store.saveStudents(classId, [
        { id: 'alee', firstName: 'Ann', lastName: 'Lee' },
        { id: 'bkim', firstName: 'Bo', lastName: 'Kim' },
    ]);
    sessionId = await store.createSession(ownerUid, classId, { title: 'Demo day', description: 'Week 6' }, [
        { studentId: 'alee', displayName: 'Ann Lee', photoUrl: null },
        { studentId: 'bkim', displayName: 'Bo Kim', photoUrl: null },
    ]);
    const presenters = await store.getPresenters(sessionId);
    annId = presenters.find((p) => p.studentId === 'alee')!.id;
    boId = presenters.find((p) => p.studentId === 'bkim')!.id;
    joinToken = (await store.getJoinToken(sessionId))!;
});

afterAll(async () => {
    await instructor();
    await store.deleteClassRecords(ownerUid, classId).catch(() => {});
    await signOut(auth);
});

describe('session flow', () => {
    it("reviewers can't join a draft session", async () => {
        const uid = await reviewer();
        const info = await store.lookupJoinToken(joinToken);
        expect(info).toMatchObject({ sessionId, title: 'Demo day', generation: 0 });
        await expect(store.joinSession(uid, joinToken, info!)).rejects.toMatchObject({ code: 'permission-denied' });
    });

    it('three reviewers join an open session and submit; retries are idempotent', async () => {
        await instructor();
        await store.setSessionState(sessionId, 'open');

        for (const overall of [5, 4, 3]) {
            const uid = await reviewer();
            reviewerUids.push(uid);
            const info = (await store.lookupJoinToken(joinToken))!;
            await store.joinSession(uid, joinToken, info);
            const presenters = await once<unknown>((cb) => store.watchActivePresenters(sessionId, cb));
            expect(presenters).toHaveLength(2);
            const key = `key-${overall}-${'x'.repeat(20)}`;
            expect(await store.submitReview(sessionId, uid, review(annId, overall), key)).toEqual({ status: 'saved' });
            // Same key again (double tap / timeout retry) → original receipt, no new write.
            expect(await store.submitReview(sessionId, uid, review(annId, overall), key)).toEqual({ status: 'saved' });
            // New key, same presenter → already submitted.
            expect(await store.submitReview(sessionId, uid, review(annId, overall), `other-${'y'.repeat(20)}`)).toEqual({
                status: 'already-submitted',
            });
            const mine = await once<Set<string>>((cb) => store.watchMyReviewedPresenters(sessionId, uid, cb));
            expect([...mine]).toEqual([annId]);
        }
    });

    it('instructor sees all reviews and the fixture means', async () => {
        await instructor();
        const reviews = await store.getReviews(sessionId);
        expect(reviews).toHaveLength(3);
        expect(reviews.every((r) => r.presenterId === annId)).toBe(true);
    });

    it('a student edits their own info without touching the anonymous reviewer identity', async () => {
        const reviewerUid = await reviewer();
        await signOut(student.studentAuth);
        const cred = GoogleAuthProvider.credential(
            JSON.stringify({ sub: 'flow-alee', email: 'alee@student.neumont.edu', email_verified: true })
        );
        await signInWithCredential(student.studentAuth, cred);
        // Separate app: the reviewer's anonymous sign-in on the main app is untouched.
        expect(auth.currentUser).toMatchObject({ uid: reviewerUid, isAnonymous: true });

        const mine = (await student.getMyPresentations('alee')).filter((m) => m.session.id === sessionId);
        expect(mine).toHaveLength(1);
        expect(mine[0]).toMatchObject({ session: { title: 'Demo day', state: 'open' }, presenter: { id: annId, displayName: 'Ann Lee' } });
        // Bo's sessions aren't visible to Ann.
        await expect(student.getMyPresentations('bkim')).rejects.toMatchObject({ code: 'permission-denied' });

        await student.saveMyInfo(sessionId, annId, {
            displayName: 'Annie L',
            projectTitle: ' Robot arm ',
            description: 'Sorts LEGO.',
            projectUrl: 'github.com/alee/robot-arm',
        });
        // Project image: upload, replace (the old file is deleted), then back to the portal photo.
        const jpeg = new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0])], { type: 'image/jpeg' });
        const first = await student.uploadMyImageBlob(sessionId, { id: annId }, jpeg);
        expect(first).toContain(`/o/sessions%2F${sessionId}%2Fpresenters%2F${annId}%2F`);
        const second = await student.uploadMyImageBlob(sessionId, { id: annId, imageUrl: first }, jpeg);
        expect(second).not.toBe(first);
        expect((await fetch(first)).ok).toBe(false); // deleted (the emulator answers 403 or 404)
        expect((await fetch(second)).status).toBe(200);
        await expect(student.saveMyInfo(sessionId, boId, { displayName: 'Hacked', projectTitle: '', description: '', projectUrl: '' })).rejects.toMatchObject({
            code: 'permission-denied',
        });

        await instructor();
        let ann = (await store.getPresenters(sessionId)).find((p) => p.id === annId)!;
        expect(ann).toMatchObject({
            displayName: 'Annie L',
            projectTitle: 'Robot arm',
            description: 'Sorts LEGO.',
            projectUrl: 'https://github.com/alee/robot-arm',
        });
        expect(ann.studentEditedAt).toBeTypeOf('number');
        expect(ann.imageUrl).toBe(second);
        // The instructor can take the image down.
        await photos.removeProjectImage(sessionId, ann);
        expect((await store.getPresenters(sessionId)).find((p) => p.id === annId)!.imageUrl).toBeUndefined();
        expect((await fetch(second)).ok).toBe(false);
        // The instructor's edit overrides and clears the marker.
        await store.updatePresenter(sessionId, annId, { displayName: 'Ann Lee', projectTitle: '', description: '', projectUrl: '' });
        ann = (await store.getPresenters(sessionId)).find((p) => p.id === annId)!;
        expect(ann.studentEditedAt).toBeUndefined();
        expect(ann.description).toBeUndefined();
        expect(ann.projectUrl).toBeUndefined();

        // Locked once collection closes.
        await store.setSessionState(sessionId, 'closed');
        await expect(student.saveMyInfo(sessionId, annId, { displayName: 'Late', projectTitle: '', description: '', projectUrl: '' })).rejects.toMatchObject({
            code: 'permission-denied',
        });
        await store.setSessionState(sessionId, 'open');
        await signOut(student.studentAuth);
    });

    it('session lists its presenters for #/me, kept in sync on add and delete', async () => {
        await instructor();
        const read = async () => (await once<Session | null>((cb) => store.watchSession(sessionId, cb)))!.presenterStudentIds;
        expect((await read())?.sort()).toEqual(['alee', 'bkim']);
        await store.addPresenters(sessionId, [{ studentId: 'zz', displayName: 'Zed', photoUrl: null }], 5);
        expect(await read()).toContain('zz');
        const zed = (await store.getPresenters(sessionId)).find((p) => p.studentId === 'zz')!;
        await store.deletePresenter(sessionId, zed);
        expect(await read()).not.toContain('zz');
    });

    it('a Capstone session collects and publishes its own questions; they lock once reviewed', async () => {
        await instructor();
        const capstone = toRubric(templateById('capstone')!);
        const capId = await store.createSession(ownerUid, classId, { title: 'Capstone day', description: '' }, [
            { studentId: 'alee', displayName: 'Ann Lee', photoUrl: null },
        ], toRubric(templateById('standard')!));
        // Changeable before any reviews.
        await store.setSessionRubric(capId, capstone);
        const session = (await once<Session | null>((cb) => store.watchSession(capId, cb)))!;
        expect(session.rubric!.name).toBe('Capstone');
        expect(session).toMatchObject({ requiredKeys: ['capstone'], minNumeric: 5 });
        await store.setSessionState(capId, 'open');
        const ann = (await store.getPresenters(capId))[0];
        const token = (await store.getJoinToken(capId))!;

        const uids: string[] = [];
        for (const overall of [5, 4, 3]) {
            const uid = await reviewer();
            uids.push(uid);
            await store.joinSession(uid, token, (await store.lookupJoinToken(token))!);
            // The standard six alone are refused for this session.
            if (overall === 5) {
                await expect(store.submitReview(capId, uid, review(ann.id, overall), `std-${'s'.repeat(20)}`)).rejects.toMatchObject({
                    code: 'permission-denied',
                });
            }
            const input = { ...review(ann.id, overall), scores: { ...review(ann.id, overall).scores, capstone: overall } };
            expect(await store.submitReview(capId, uid, input, `cap-${overall}-${'c'.repeat(20)}`)).toEqual({ status: 'saved' });
        }

        await instructor();
        await expect(store.setSessionRubric(capId, toRubric(templateById('standard')!))).rejects.toThrow(/already has reviews/);
        const reviews = await store.getReviews(capId);
        const fresh = (await once<Session | null>((cb) => store.watchSession(capId, cb)))!;
        const link = await store.publishFeedback({ session: fresh, presenter: ann, reviews, revision: fresh.resultsRevision, expiryDays: 7 });
        await signOut(auth);
        const snap = (await store.getFeedback(link!))!;
        expect(snap.criteria.find((c) => c.key === 'capstone')).toMatchObject({ label: 'Meets Capstone expectations', mean: 4 });
        await instructor();
        await store.deleteSession(capId);
    });

    it('an own template with a new bank question drives a session; deleting it leaves the session intact', async () => {
        await instructor();
        const key = newQuestionKey();
        const extra = { key, label: 'Used version control well', description: 'Small, clear commits', allowNotObserved: false };
        await store.saveQuestion(ownerUid, extra);
        await expect(store.saveQuestion(ownerUid, { ...extra, key: 'clarity' })).rejects.toThrow(/newQuestionKey/);
        const bank = await once<unknown[]>((cb) => store.watchMyQuestions(ownerUid, cb));
        expect(bank).toContainEqual({ ...extra, ownerUid });

        const templateId = await store.saveTemplate(ownerUid, {
            name: '  Git demo  ',
            summary: 'Clarity plus version control',
            criteria: [STANDARD.criteria[0], extra],
            minNumeric: 1,
        });
        await expect(store.saveTemplate(ownerUid, { name: '', summary: '', criteria: [], minNumeric: 1 })).rejects.toThrow(/name/);
        const mine = await once<MyTemplate[]>((cb) => store.watchMyTemplates(ownerUid, cb));
        const t = mine.find((x) => x.templateId === templateId)!;
        expect(t).toMatchObject({ name: 'Git demo', minNumeric: 1 });

        const sid = await store.createSession(ownerUid, classId, { title: 'Git day', description: '' }, [
            { studentId: 'bkim', displayName: 'Bo Kim', photoUrl: null },
        ], toRubric(t));
        await store.deleteTemplate(templateId);
        await store.deleteQuestion(key);
        await store.setSessionState(sid, 'open');
        const bo = (await store.getPresenters(sid))[0];
        const token = (await store.getJoinToken(sid))!;

        const uid = await reviewer();
        await store.joinSession(uid, token, (await store.lookupJoinToken(token))!);
        const session = (await once<Session | null>((cb) => store.watchSession(sid, cb)))!;
        expect(session.rubric!.criteria.map((c) => c.key)).toEqual(['clarity', key]);
        const base = { presenterId: bo.id, overall: 4, feedback: 'Nice clean history of commits.' };
        await expect(store.submitReview(sid, uid, { ...base, scores: { clarity: 4, [key]: null } }, `git-a-${'g'.repeat(20)}`)).rejects.toMatchObject({
            code: 'permission-denied',
        });
        expect(await store.submitReview(sid, uid, { ...base, scores: { clarity: null, [key]: 5 } }, `git-b-${'g'.repeat(20)}`)).toEqual({ status: 'saved' });

        await instructor();
        await store.deleteSession(sid);
    });

    it('yes/no answers are collected, summarized as % yes and published', async () => {
        await instructor();
        const demo = toRubric(templateById('software-demo')!);
        const sid = await store.createSession(ownerUid, classId, { title: 'Demo day yes/no', description: '' }, [
            { studentId: 'alee', displayName: 'Ann Lee', photoUrl: null },
        ], demo);
        await store.setSessionState(sid, 'open');
        const ann = (await store.getPresenters(sid))[0];
        const token = (await store.getJoinToken(sid))!;
        const ratings = Object.fromEntries(demo.criteria.filter((c) => c.type !== 'yesno').map((c) => [c.key, 4]));

        for (const [i, demoRan] of [true, true, false, null].entries()) {
            const uid = await reviewer();
            await store.joinSession(uid, token, (await store.lookupJoinToken(token))!);
            const input = { presenterId: ann.id, overall: 4, feedback: 'Solid demo, clear explanation.', scores: ratings, answers: { demoRan } };
            if (i === 0) {
                // Without the yes/no answer the review is refused.
                await expect(store.submitReview(sid, uid, { ...input, answers: {} }, `yn-x-${'y'.repeat(20)}`)).rejects.toMatchObject({ code: 'permission-denied' });
            }
            expect(await store.submitReview(sid, uid, input, `yn-${i}-${'y'.repeat(20)}`)).toEqual({ status: 'saved' });
        }

        await instructor();
        const reviews = await store.getReviews(sid);
        expect(reviews.map((r) => r.answers?.demoRan).sort()).toEqual([false, null, true, true].sort());
        const session = (await once<Session | null>((cb) => store.watchSession(sid, cb)))!;
        const link = await store.publishFeedback({ session, presenter: ann, reviews, revision: session.resultsRevision, expiryDays: 7 });
        await signOut(auth);
        const snap = (await store.getFeedback(link!))!;
        expect(snap.yesNo).toEqual([
            expect.objectContaining({ key: 'demoRan', label: 'Did the demo run without crashing?', yes: 2, no: 1, notObservedCount: 1, suppressed: false }),
        ]);
        expect(snap.yesNo![0].percentYes).toBeCloseTo(66.67, 1);
        expect(snap.criteria.map((c) => c.key)).not.toContain('demoRan');
        await instructor();
        await store.deleteSession(sid);
    });

    it('renaming a roster student renames matching presenters, survives re-import, keeps reviews', async () => {
        await instructor();
        // Bo's name was customized in the session, so it must not follow the roster.
        await store.updatePresenter(sessionId, boId, { displayName: 'Bobby K', projectTitle: '' });
        const students = await store.getStudents(classId);
        const ann = students.find((s) => s.id === 'alee')!;
        const bo = students.find((s) => s.id === 'bkim')!;

        expect(await store.renameStudent(ownerUid, classId, ann, { firstName: 'Annie', lastName: 'Lee' })).toBe(1);
        expect(await store.renameStudent(ownerUid, classId, bo, { firstName: 'Bo', lastName: 'Kimura' })).toBe(0);
        const presenters = await store.getPresenters(sessionId);
        expect(presenters.find((p) => p.id === annId)!.displayName).toBe('Annie Lee');
        expect(presenters.find((p) => p.id === boId)!.displayName).toBe('Bobby K');

        // Re-import with the portal's names: edited names stay.
        await store.saveStudents(classId, [
            { id: 'alee', firstName: 'Ann', lastName: 'Lee' },
            { id: 'bkim', firstName: 'Bo', lastName: 'Kim' },
        ]);
        const after = await store.getStudents(classId);
        expect(after.find((s) => s.id === 'alee')).toMatchObject({ firstName: 'Annie', nameEdited: true });
        expect(after.find((s) => s.id === 'bkim')).toMatchObject({ lastName: 'Kimura' });

        // "Use portal name" → the next import restores it.
        await store.clearNameEdited(classId, 'bkim');
        await store.saveStudents(classId, [{ id: 'bkim', firstName: 'Bo', lastName: 'Kim' }]);
        expect((await store.getStudents(classId)).find((s) => s.id === 'bkim')!.lastName).toBe('Kim');

        // Reviews are tied to the presenter id, not the name.
        expect((await store.getReviews(sessionId)).filter((r) => r.presenterId === annId)).toHaveLength(3);

        // Put names back for the publish test below.
        await store.updatePresenter(sessionId, annId, { displayName: 'Ann Lee', projectTitle: '' });
        await store.updatePresenter(sessionId, boId, { displayName: 'Bo Kim', projectTitle: '' });
    });

    it('publishes a sanitized snapshot readable by link; republish keeps the link', async () => {
        await instructor();
        const session = await once<Session | null>((cb) => store.watchSession(sessionId, cb));
        const presenter = (await store.getPresenters(sessionId)).find((p) => p.id === annId)!;
        const reviews = await store.getReviews(sessionId);
        const token = await store.publishFeedback({ session: session!, presenter, reviews, revision: session!.resultsRevision, expiryDays: 30 });
        expect(token).toBeTruthy();

        await signOut(auth);
        const snap = await store.getFeedback(token!);
        expect(snap).toMatchObject({ presenterName: 'Ann Lee', includedCount: 3, overall: { mean: 4 } });
        expect(snap!.comments).toHaveLength(3);
        const timing = snap!.criteria.find((c) => c.key === 'timing')!;
        expect(timing.suppressed).toBe(true); // all Not observed
        expect(JSON.stringify(snap)).not.toMatch(/participantUid|idempotencyKey|presenterId/);

        await instructor();
        const again = await store.publishFeedback({ session: session!, presenter, reviews, revision: session!.resultsRevision, expiryDays: 30 });
        expect(again).toBeNull(); // same link
        expect(await store.getFeedback(token!)).not.toBeNull();
    });

    it('moderation bumps the revision; publishing stale results is refused', async () => {
        await instructor();
        const before = (await once<Session | null>((cb) => store.watchSession(sessionId, cb)))!;
        const reviews = await store.getReviews(sessionId);
        await store.moderateReview(sessionId, reviews[0].id, ownerUid, { commentHidden: true, excluded: false, reason: 'Off topic' });
        const after = (await once<Session | null>((cb) => store.watchSession(sessionId, cb)))!;
        expect(after.resultsRevision).toBe(before.resultsRevision + 1);

        const presenter = (await store.getPresenters(sessionId)).find((p) => p.id === annId)!;
        await expect(
            store.publishFeedback({ session: after, presenter, reviews, revision: before.resultsRevision, expiryDays: 30 })
        ).rejects.toBeInstanceOf(store.StaleResultsError);
    });

    it('rotating the feedback link kills the old one; revoking kills the new one', async () => {
        await instructor();
        const annPub = async () =>
            (await once<Publication[]>((cb) => store.watchPublications(sessionId, cb))).find((p) => p.presenterId === annId)!;
        const before = await annPub();
        expect(before.linkHash).toBeTruthy();
        const newToken = await store.rotateFeedbackLink(sessionId, before, 7);
        const after = await annPub();
        expect(after.linkHash).not.toBe(before.linkHash);
        expect(after.expiryDays).toBe(7);
        await signOut(auth);
        expect(await store.getFeedback(newToken)).not.toBeNull();

        await instructor();
        await store.revokeFeedbackLink(sessionId, await annPub());
        expect((await annPub()).linkHash).toBeNull();
        await signOut(auth);
        expect(await store.getFeedback(newToken)).toBeNull();
    });

    it('rotating the join link locks out old grants but keeps reviews', async () => {
        await instructor();
        const session = (await once<Session | null>((cb) => store.watchSession(sessionId, cb)))!;
        const newJoin = await store.rotateJoinLink(session);
        expect(await store.lookupJoinToken(joinToken)).toBeNull();
        expect((await store.getReviews(sessionId)).length).toBe(3);

        const uid = await reviewer();
        // A brand-new reviewer with the old token can't join; with the new one they can.
        expect(await store.lookupJoinToken(joinToken)).toBeNull();
        const info = (await store.lookupJoinToken(newJoin))!;
        expect(info.generation).toBe(1);
        await store.joinSession(uid, newJoin, info);
        expect(await store.submitReview(sessionId, uid, review(boId, 4), 'k'.repeat(32))).toEqual({ status: 'saved' });
    });

    it('closing collection rejects new submissions', async () => {
        await instructor();
        await store.setSessionState(sessionId, 'closed');
        const uid = await reviewer();
        await expect(store.submitReview(sessionId, uid, review(boId, 3), 'z'.repeat(32))).rejects.toBeTruthy();
    });

    it('deleting a class removes its roster, photos, sessions, reviews and links', async () => {
        await instructor();
        const otherClass = await store.createClass(ownerUid, 'Class to delete');
        // A real photo upload, so we can check Storage is cleaned up too.
        await photos.importStudents(otherClass, [
            { id: 'zed', firstName: 'Zed', lastName: 'Ng', photo: new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: 'image/jpeg' }) },
        ]);
        const [student] = await store.getStudents(otherClass);
        expect(student.photoPath).toBeTruthy();
        const url = await photos.photoUrl(student.photoPath);
        const otherSession = await store.createSession(ownerUid, otherClass, { title: 'Doomed', description: '' }, [
            { studentId: 'zed', displayName: 'Zed Ng', photoUrl: url },
        ]);
        const token = (await store.getJoinToken(otherSession))!;
        await store.setSessionState(otherSession, 'open');
        const uid = await reviewer();
        await store.joinSession(uid, token, (await store.lookupJoinToken(token))!);
        const [zed] = (await once<{ id: string }[] | null>((cb) => store.watchActivePresenters(otherSession, cb))) ?? [];
        await store.submitReview(otherSession, uid, review(zed!.id, 4), 'd'.repeat(32));

        await instructor();
        await photos.deleteClass(ownerUid, otherClass);
        expect(await once<unknown>((cb) => store.watchClass(otherClass, cb))).toBeNull();
        expect(await store.sessionIdsForClass(ownerUid, otherClass)).toEqual([]);
        expect(await once<unknown>((cb) => store.watchSession(otherSession, cb))).toBeNull();
        expect(await store.lookupJoinToken(token)).toBeNull();
        expect(await photos.photoUrl(student.photoPath)).toBeNull();
        // The first class is untouched.
        expect((await store.getStudents(classId)).length).toBe(2);
    });

    it('deleting the session removes everything and its links', async () => {
        await instructor();
        const newJoin = (await store.getJoinToken(sessionId))!;
        await store.deleteSession(sessionId);
        expect(await store.lookupJoinToken(newJoin)).toBeNull();
        expect(await once<Session | null>((cb) => store.watchSession(sessionId, cb))).toBeNull();
    });
});
