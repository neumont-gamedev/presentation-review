import { useCallback, useEffect, useState } from 'react';
import { getReviews } from '../../data/store';
import type { Presenter, Publication, Review, Session } from '../../types';
import { errorMessage } from './shared';

/**
 * Loads a session's reviews on request (no realtime: DESIGN.md §13), remembering the session's
 * resultsRevision at load time so publishing can detect changes made since.
 */
export function useSessionReviews(session: Session | null | undefined) {
    const [state, setState] = useState<{ reviews: Review[]; revision: number; loadedAt: number } | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const sessionId = session?.id;
    const revision = session?.resultsRevision;

    const refresh = useCallback(async () => {
        if (!sessionId || revision === undefined) return;
        setLoading(true);
        setError(null);
        try {
            const reviews = await getReviews(sessionId);
            setState({ reviews, revision, loadedAt: Date.now() });
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setLoading(false);
        }
    }, [sessionId, revision]);

    // Load once, and again after our own moderation bumps the revision.
    useEffect(() => {
        if (sessionId && revision !== undefined && (!state || state.revision !== revision)) refresh();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionId, revision]);

    return { ...state, loading, error, refresh };
}

export type PublicationStatus =
    | { kind: 'none' }
    | { kind: 'revoked'; pub: Publication }
    | { kind: 'expired'; pub: Publication }
    | { kind: 'changed'; pub: Publication }
    | { kind: 'current'; pub: Publication };

/** Whether a presenter's published feedback is live and up to date. */
export function publicationStatus(
    pub: Publication | undefined,
    session: Session,
    presenter: Presenter,
    reviews: Review[] | undefined,
    now = Date.now()
): PublicationStatus {
    if (!pub) return { kind: 'none' };
    if (!pub.linkHash) return { kind: 'revoked', pub };
    if (pub.expiresAt < now) return { kind: 'expired', pub };
    const count = reviews?.filter((r) => r.presenterId === presenter.id).length;
    const changed =
        pub.sourceRevision !== session.resultsRevision ||
        (count !== undefined && count !== pub.sourceReviewCount) ||
        presenter.displayName !== pub.snapshot.presenterName ||
        (presenter.projectTitle ?? null) !== pub.snapshot.projectTitle;
    return changed ? { kind: 'changed', pub } : { kind: 'current', pub };
}

export function PublicationPill({ status }: { status: PublicationStatus }) {
    switch (status.kind) {
        case 'none':
            return <span className="pill">Not published</span>;
        case 'revoked':
            return <span className="pill pill--closed">Link revoked</span>;
        case 'expired':
            return <span className="pill pill--closed">Link expired</span>;
        case 'changed':
            return <span className="pill pill--draft">Changes since publication</span>;
        case 'current':
            return <span className="pill pill--open">Published</span>;
    }
}
