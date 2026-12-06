import { useEffect, useRef, useState } from 'react';
import { Loading } from '../../components/Loading';
import { signIn, signOut, useInstructor, type InstructorState } from '../../data/auth';
import { useSessions } from '../../data/live';
import { deleteExpiredSessions } from '../../data/photos';
import { backfillPresenterStudentIds } from '../../data/store';
import { ClassesPage, ClassPage } from './ClassPages';
import { InstructorHome } from './InstructorHome';
import { InstructorsPage } from './InstructorsPage';
import { JoinScreen } from './JoinScreen';
import { NewSessionPage } from './NewSessionPage';
import { PresenterResultsPage } from './PresenterResultsPage';
import { ResultsPage } from './ResultsPage';
import { SessionPage } from './SessionPage';
import { TemplateEditorPage, TemplatesPage } from './Templates';
import './Instructor.css';

export interface Me {
    uid: string;
    email: string;
    owner: boolean;
}

export function InstructorApp({ params }: { params: string[] }) {
    const state = useInstructor();

    useEffect(() => {
        document.title = 'Instructor – Presentation Review';
    }, []);

    if (state.status === 'loading') return <Loading label="Checking sign-in" />;
    if (state.status !== 'allowed') return <SignInGate state={state} />;

    const me: Me = { uid: state.user.uid, email: state.user.email ?? '', owner: state.owner };
    return <Console me={me} params={params} />;
}

function Console({ me, params }: { me: Me; params: string[] }) {
    const [section, id, sub, subId] = params;
    const sessions = useSessions(me.uid);
    const [cleaned, setCleaned] = useState<number | null>(null);
    const cleanupRan = useRef(false);

    // Retention (CLAUDE.md Decisions): expired sessions are deleted when their owner signs in.
    useEffect(() => {
        if (!sessions || cleanupRan.current) return;
        cleanupRan.current = true;
        deleteExpiredSessions(sessions)
            .then((n) => n > 0 && setCleaned(n))
            .catch(() => {});
        // Older sessions don't list their presenters' student ids yet (needed by #/presenter).
        backfillPresenterStudentIds(sessions).catch(() => {});
    }, [sessions]);

    let page: React.ReactNode;
    if (section === 'new') page = <NewSessionPage me={me} classId={id} />;
    else if (section === 'classes') page = <ClassesPage me={me} />;
    else if (section === 'class' && id) page = <ClassPage me={me} classId={id} />;
    else if (section === 'templates' && id === 'new') page = <TemplateEditorPage me={me} copyFrom={sub} />;
    else if (section === 'templates' && id) page = <TemplateEditorPage me={me} templateId={id} />;
    else if (section === 'templates') page = <TemplatesPage me={me} />;
    else if (section === 'instructors' && me.owner) page = <InstructorsPage me={me.email} />;
    else if (section === 'session' && id && sub === 'join') page = <JoinScreen sessionId={id} />;
    else if (section === 'session' && id && sub === 'results') page = <ResultsPage sessionId={id} />;
    else if (section === 'session' && id && sub === 'presenter' && subId) page = <PresenterResultsPage me={me} sessionId={id} presenterId={subId} />;
    else if (section === 'session' && id) page = <SessionPage sessionId={id} />;
    else page = <InstructorHome me={me} sessions={sessions} />;

    const isSessions = !section || section === 'session' || section === 'new';
    return (
        <div className="console">
            <header className="console__header">
                <a className="brand" href="#/instructor" style={{ fontSize: '1.2rem' }}>
                    <span className="brand__star" aria-hidden="true">
                        ★
                    </span>
                    Presentation Review
                </a>
                <nav className="console__nav" aria-label="Console">
                    <a href="#/instructor" aria-current={isSessions ? 'page' : undefined}>
                        Sessions
                    </a>
                    <a href="#/instructor/classes" aria-current={section === 'classes' || section === 'class' ? 'page' : undefined}>
                        Classes
                    </a>
                    <a href="#/instructor/templates" aria-current={section === 'templates' ? 'page' : undefined}>
                        Questions
                    </a>
                    {me.owner && (
                        <a href="#/instructor/instructors" aria-current={section === 'instructors' ? 'page' : undefined}>
                            Instructors
                        </a>
                    )}
                    <button className="console__signout" onClick={signOut} title={`Signed in as ${me.email}`}>
                        Sign out
                    </button>
                </nav>
            </header>
            <main className="console__main">
                {cleaned !== null && (
                    <p className="notice" role="status">
                        Deleted {cleaned} {cleaned === 1 ? 'session' : 'sessions'} past the retention date, with their reviews and links.
                    </p>
                )}
                {page}
            </main>
        </div>
    );
}

function SignInGate({ state }: { state: Exclude<InstructorState, { status: 'loading' | 'allowed' }> }) {
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    if (state.status === 'not-allowed') {
        return (
            <main className="gate">
                <div className="card stack gate__box">
                    <h1>Not an instructor yet</h1>
                    <p>
                        <strong>{state.user.email}</strong> isn&apos;t on the instructor list. Ask the owner to add you, or sign in with a
                        different account.
                    </p>
                    <button className="btn" onClick={signOut}>
                        Use a different account
                    </button>
                </div>
            </main>
        );
    }

    return (
        <main className="gate">
            <div className="card stack gate__box">
                <p className="brand" style={{ justifyContent: 'center', fontSize: '1.3rem' }}>
                    <span className="brand__star" aria-hidden="true">
                        ★
                    </span>
                    Presentation Review
                </p>
                <h1>Instructor sign in</h1>
                <p className="muted">Sign in with your Neumont Google account.</p>
                <button
                    className="btn"
                    disabled={busy}
                    onClick={async () => {
                        setBusy(true);
                        setError(null);
                        try {
                            await signIn();
                        } catch (e) {
                            const code = (e as { code?: string }).code ?? '';
                            if (!/popup-closed|cancelled-popup/.test(code)) {
                                setError(
                                    code.includes('popup-blocked')
                                        ? 'Your browser blocked the sign-in window. Allow pop-ups for this site and try again.'
                                        : `Sign-in didn't work (${code || 'unknown error'}). Try again.`
                                );
                            }
                        } finally {
                            setBusy(false);
                        }
                    }}
                >
                    {busy ? 'Signing in…' : 'Sign in with Google'}
                </button>
                {error && (
                    <p className="console__error" role="alert">
                        {error}
                    </p>
                )}
            </div>
        </main>
    );
}
