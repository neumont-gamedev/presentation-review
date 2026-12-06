import { useEffect, useState } from 'react';
import { navigate } from '../../App';
import { Loading } from '../../components/Loading';
import { usingEmulator } from '../../firebase';
import { useClasses } from '../../data/live';
import { createDemoSession } from '../../data/demo';
import { countPresenters, countReviews } from '../../data/store';
import type { Session } from '../../types';
import type { Me } from './InstructorApp';
import { DeleteSessionControl } from './DeleteSessionControl';
import { errorMessage, formatDay, StateBadge } from './shared';

/** #/instructor: this instructor's sessions. */
export function InstructorHome({ me, sessions }: { me: Me; sessions: Session[] | undefined }) {
    const classes = useClasses(me.uid);
    const className = (id: string) => classes?.find((c) => c.id === id)?.name ?? '';
    const [demoBusy, setDemoBusy] = useState(false);
    const [demoError, setDemoError] = useState<string | null>(null);

    const addDemoSession = async () => {
        setDemoBusy(true);
        setDemoError(null);
        try {
            const sessionId = await createDemoSession(me.uid);
            navigate(`/instructor/session/${sessionId}/join`);
        } catch (error) {
            setDemoError(errorMessage(error));
            setDemoBusy(false);
        }
    };

    return (
        <>
            <div className="spread">
                <h1 className="console__title">Sessions</h1>
                <a className="btn" href="#/instructor/new">
                    New session
                </a>
            </div>
            {import.meta.env.DEV && usingEmulator && (
                <section className="card stack">
                    <h2>Try a sample session</h2>
                    <p className="muted">
                        Create an open session with four fictional presenters. This data stays in your local emulator. Open its link
                        in another browser profile to try submitting reviews.
                    </p>
                    <div>
                        <button className="btn btn-small" onClick={addDemoSession} disabled={demoBusy}>
                            {demoBusy ? 'Creating sample session…' : 'Create sample session'}
                        </button>
                    </div>
                    {demoError && (
                        <p className="console__error" role="alert">
                            {demoError}
                        </p>
                    )}
                </section>
            )}
            {sessions === undefined ? (
                <Loading />
            ) : sessions.length === 0 ? (
                <div className="card stack">
                    <h2>No sessions yet</h2>
                    <p className="muted">
                        A session collects reviews for one round of presentations. First{' '}
                        <a href="#/instructor/classes">import a class roster</a>, then create a session for it.
                    </p>
                </div>
            ) : (
                <ul className="list">
                    {sessions.map((s) => (
                        <SessionRow key={s.id} session={s} className={className(s.classId)} />
                    ))}
                </ul>
            )}
        </>
    );
}

function SessionRow({ session, className }: { session: Session; className: string }) {
    const [counts, setCounts] = useState<{ presenters: number; reviews: number } | null>(null);

    useEffect(() => {
        let cancelled = false;
        Promise.all([countPresenters(session.id), countReviews(session.id)])
            .then(([presenters, reviews]) => !cancelled && setCounts({ presenters, reviews }))
            .catch(() => {});
        return () => {
            cancelled = true;
        };
        // Refresh counts when the session changes (e.g. opened, closed, moderated).
    }, [session.id, session.state, session.resultsRevision]);

    return (
        <li className="card list__item">
            <div className="stack" style={{ gap: 4, flex: '1 1 260px', minWidth: 0 }}>
                <div className="row">
                    <a className="list__title" href={`#/instructor/session/${session.id}`}>
                        {session.title}
                    </a>
                    <StateBadge state={session.state} />
                </div>
                <p className="muted small">
                    {className && `${className} · `}Created {formatDay(session.createdAt)}
                    {counts && ` · ${counts.presenters} presenters · ${counts.reviews} reviews`}
                </p>
            </div>
            <div className="row">
                <a className="btn btn-ghost btn-small" href={`#/instructor/session/${session.id}`}>
                    Edit
                </a>
                <a className="btn btn-ghost btn-small" href={`#/instructor/session/${session.id}/results`}>
                    Results
                </a>
                <a className="btn btn-ghost btn-small" href={`#/instructor/session/${session.id}/join`}>
                    QR code
                </a>
                <DeleteSessionControl session={session} compact />
            </div>
        </li>
    );
}
