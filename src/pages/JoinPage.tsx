import { useEffect, useState } from 'react';
import { navigate } from '../App';
import { ColorModeToggle } from '../components/ColorModeToggle';
import { Loading } from '../components/Loading';
import { Unavailable } from '../components/Unavailable';
import { useParticipant } from '../data/reviewer';
import { joinSession, lookupJoinToken, RETENTION_DAYS, type JoinInfo } from '../data/store';
import { looksLikeToken } from '../data/tokens';

/** #/join/<token>: the QR code's target. Shows the session and privacy notice, then joins. */
export function JoinPage({ token }: { token?: string }) {
    const uid = useParticipant();
    const [info, setInfo] = useState<JoinInfo | null | undefined>(undefined);
    const [joining, setJoining] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const valid = looksLikeToken(token);

    useEffect(() => {
        if (!valid || !uid || uid === 'error') return;
        let cancelled = false;
        lookupJoinToken(token!).then((i) => !cancelled && setInfo(i));
        return () => {
            cancelled = true;
        };
    }, [token, valid, uid]);

    if (!valid) return <Unavailable title="This invitation link isn't valid">Scan the QR code your instructor is showing, or ask for the link again.</Unavailable>;
    if (uid === 'error') {
        return (
            <Unavailable title="Couldn't connect">
                Check your internet connection and reload this page. If you use private browsing, try a normal window.
            </Unavailable>
        );
    }
    if (!uid || info === undefined) return <Loading label="Opening invitation" />;
    if (info === null) {
        return (
            <Unavailable title="This invitation is no longer valid">
                The QR code may have been replaced. Scan the one your instructor is showing now.
            </Unavailable>
        );
    }

    const start = async () => {
        setJoining(true);
        setError(null);
        try {
            await joinSession(uid, token!, info);
            // Drop the token from this tab's history once it has been used.
            navigate(`/review/${info.sessionId}`, { replace: true });
        } catch (e) {
            const code = (e as { code?: string }).code;
            setError(
                code === 'permission-denied'
                    ? "This session isn't accepting reviews right now. Ask your instructor when collection opens."
                    : "Couldn't join. Check your connection and try again."
            );
            setJoining(false);
        }
    };

    return (
        <main className="page">
            <div className="spread">
                <p className="brand">
                    <span className="brand__star" aria-hidden="true">
                        ★
                    </span>
                    Presentation Review
                </p>
                <ColorModeToggle />
            </div>
            <div className="card stack">
                <h1>{info.title}</h1>
                {info.description && <p style={{ whiteSpace: 'pre-wrap' }}>{info.description}</p>}
                <p>Give a classmate constructive feedback on a presentation you watched. It takes about two minutes.</p>
                <button className="btn btn-block" onClick={start} disabled={joining}>
                    {joining ? 'Starting…' : 'Start review'}
                </button>
                {error && (
                    <p className="notice notice--danger" role="alert">
                        {error}
                    </p>
                )}
            </div>
            <PrivacyNotice />
        </main>
    );
}

export function PrivacyNotice() {
    return (
        <section className="card stack small" aria-labelledby="privacy-heading" style={{ gap: 8 }}>
            <h2 id="privacy-heading" style={{ fontSize: '1.05rem' }}>
                About your privacy
            </h2>
            <ul style={{ margin: 0, paddingLeft: '1.2em', display: 'grid', gap: 6 }}>
                <li>
                    We save your scores and comment with a random ID for this browser. We don&apos;t ask for or store your name,
                    email or student ID.
                </li>
                <li>Your instructor can read every review but not who wrote it.</li>
                <li>
                    Presenters see averages and comments only after your instructor publishes them, and only with at least three
                    reviews. Small classes can still make reviews guessable.
                </li>
                <li>
                    <strong>Your written comment may reveal who you are.</strong> Be respectful and leave out personal information.
                </li>
                <li>
                    You can review each presenter once on this browser. Reviews are final. Everything is deleted {RETENTION_DAYS} days
                    after the session is created.
                </li>
            </ul>
        </section>
    );
}
