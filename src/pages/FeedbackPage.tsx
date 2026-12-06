import { useEffect, useState } from 'react';
import { FeedbackView } from '../components/FeedbackView';
import { Loading } from '../components/Loading';
import { Unavailable } from '../components/Unavailable';
import { getFeedback } from '../data/store';
import { looksLikeToken } from '../data/tokens';
import type { FeedbackSnapshot } from '../types';

/** #/feedback/<token>: a presenter's private, read-only feedback. Every failure looks the same. */
export function FeedbackPage({ token }: { token?: string }) {
    const valid = looksLikeToken(token);
    const [snapshot, setSnapshot] = useState<FeedbackSnapshot | null | undefined>(valid ? undefined : null);

    useEffect(() => {
        if (!valid) return;
        let cancelled = false;
        getFeedback(token!).then((s) => !cancelled && setSnapshot(s));
        return () => {
            cancelled = true;
        };
    }, [token, valid]);

    useEffect(() => {
        document.title = snapshot ? `Feedback – ${snapshot.presenterName}` : 'Presentation Review';
    }, [snapshot]);

    if (snapshot === undefined) return <Loading label="Loading feedback" />;
    if (snapshot === null) return <Unavailable />;

    return (
        <main className="page">
            <p className="brand">
                <span className="brand__star" aria-hidden="true">
                    ★
                </span>
                Presentation Review
            </p>
            <FeedbackView snapshot={snapshot} />
            <p className="muted small">
                This private page shows feedback your classmates gave anonymously. Anyone with this link can read it, so don&apos;t
                share it.
            </p>
        </main>
    );
}
