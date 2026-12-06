import { useEffect, useState } from 'react';
import type { Unsubscribe } from 'firebase/firestore';
import type { BankQuestion, MyTemplate } from './rubric';
import type { ClassInfo, Presenter, Publication, Session, Student } from '../types';
import {
    watchActivePresenters,
    watchClass,
    watchClasses,
    watchMyQuestions,
    watchMyReviewedPresenters,
    watchMyTemplates,
    watchPresenters,
    watchPublications,
    watchSession,
    watchSessions,
    watchStudents,
} from './store';

/**
 * Subscribes while mounted and returns the latest value, or undefined until the first
 * snapshot arrives. `key` identifies the subscription; when it changes, the old value is
 * dropped. Pass null to not subscribe. (Same as Herd.)
 */
function useLive<T>(key: string | null, subscribe: (onChange: (value: T) => void) => Unsubscribe): T | undefined {
    const [state, setState] = useState<{ key: string | null; value: T } | undefined>();
    useEffect(() => {
        if (key === null) return;
        return subscribe((value) => setState({ key, value }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [key]);
    return state && state.key === key ? state.value : undefined;
}

export const useClasses = (ownerUid: string) => useLive<ClassInfo[]>(`classes/${ownerUid}`, (cb) => watchClasses(ownerUid, cb));

export const useMyTemplates = (ownerUid: string) =>
    useLive<MyTemplate[]>(`templates/${ownerUid}`, (cb) => watchMyTemplates(ownerUid, cb));

export const useMyQuestions = (ownerUid: string) =>
    useLive<BankQuestion[]>(`questions/${ownerUid}`, (cb) => watchMyQuestions(ownerUid, cb));

export const useClass = (classId: string | null) => useLive<ClassInfo | null>(classId, (cb) => watchClass(classId!, cb));

export const useStudents = (classId: string | null) => useLive<Student[]>(classId, (cb) => watchStudents(classId!, cb));

export const useSessions = (ownerUid: string) => useLive<Session[]>(`sessions/${ownerUid}`, (cb) => watchSessions(ownerUid, cb));

export const useSession = (sessionId: string | null) =>
    useLive<Session | null>(sessionId, (cb) => watchSession(sessionId!, cb));

export const usePresenters = (sessionId: string | null) =>
    useLive<Presenter[]>(sessionId, (cb) => watchPresenters(sessionId!, cb));

export const usePublications = (sessionId: string | null) =>
    useLive<Publication[]>(sessionId, (cb) => watchPublications(sessionId!, cb));

/** Reviewer: active presenters, or null when the grant no longer works. */
export const useActivePresenters = (sessionId: string | null, uid: string | null) =>
    useLive<Presenter[] | null>(sessionId && uid ? `${sessionId}/${uid}` : null, (cb) => watchActivePresenters(sessionId!, cb));

export const useMyReviewedPresenters = (sessionId: string | null, uid: string | null) =>
    useLive<Set<string>>(sessionId && uid ? `${sessionId}/${uid}` : null, (cb) => watchMyReviewedPresenters(sessionId!, uid!, cb));
