import { useEffect, useState } from 'react';
import { Loading } from '../../components/Loading';
import { addInstructor, OWNER_EMAILS, removeInstructor, watchInstructors, type InstructorEntry } from '../../data/auth';

/** Owner-only: who else may use the instructor console. */
export function InstructorsPage({ me }: { me: string }) {
    const [list, setList] = useState<InstructorEntry[] | null>(null);
    const [email, setEmail] = useState('');
    const [error, setError] = useState<string | null>(null);

    useEffect(() => watchInstructors(setList), []);

    const clean = email.trim().toLowerCase();
    const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean);

    return (
        <>
            <h1 className="console__title">Instructors</h1>
            <p className="console__muted">
                People who can sign in to this console. Each instructor sees only their own classes and sessions. They sign in with
                the Google account for the email you add here.
            </p>

            <section className="card">
                <ul className="roster">
                    {OWNER_EMAILS.map((o) => (
                        <li key={o} className="roster__row">
                            <span className="roster__name">{o}</span>
                            <span className="console__muted">Owner{o === me.toLowerCase() ? ' (you)' : ''}</span>
                        </li>
                    ))}
                    {list === null ? (
                        <Loading />
                    ) : (
                        list
                            .filter((i) => !OWNER_EMAILS.includes(i.email))
                            .map((i) => (
                                <li key={i.email} className="roster__row">
                                    <span className="roster__name">{i.email}</span>
                                    <button
                                        className="link-button link-button--danger"
                                        onClick={() => confirm(`Remove ${i.email} as an instructor?`) && removeInstructor(i.email)}
                                    >
                                        Remove
                                    </button>
                                </li>
                            ))
                    )}
                </ul>

                <form style={{ marginTop: 12, flexWrap: "nowrap" }}
                    className="row"
                    onSubmit={async (e) => {
                        e.preventDefault();
                        if (!valid) return;
                        setError(null);
                        try {
                            await addInstructor(clean);
                            setEmail('');
                        } catch {
                            setError("Couldn't add that instructor.");
                        }
                    }}
                >
                    <input
                        className="input"
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="colleague@neumont.edu"
                        aria-label="Instructor email"
                    />
                    <button className="btn btn-small" type="submit" disabled={!valid}>
                        Add instructor
                    </button>
                </form>
                {error && <p className="console__error">{error}</p>}
            </section>
        </>
    );
}
