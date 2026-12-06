import { useEffect, useState } from 'react';
import { navigate } from '../../App';
import { Avatar } from '../../components/Avatar';
import { Loading } from '../../components/Loading';
import { useClass, useClasses, useSessions, useStudents } from '../../data/live';
import { deleteClass, importStudents, photoUrls, refreshPresenterPhotos, removeStudent } from '../../data/photos';
import { clearNameEdited, countReviews, createClass, fullName, renameClass, renameStudent } from '../../data/store';
import { textError } from '../../data/validation';
import type { ClassInfo, Student } from '../../types';
import type { Me } from './InstructorApp';
import { RosterImport } from './RosterImport';
import { Crumbs, errorMessage, StateBadge } from './shared';

/** #/instructor/classes: rosters imported from My Neumont. */
export function ClassesPage({ me }: { me: Me }) {
    const classes = useClasses(me.uid);

    return (
        <>
            <h1 className="console__title">Classes</h1>
            <p className="console__muted">
                Presenters come from a class roster. In My Neumont, open the course page and press <kbd>Ctrl</kbd>+<kbd>S</kbd> →{' '}
                <strong>“Webpage, Complete”</strong>. Then choose the folder you saved it in. Photos and names stay in this app and
                are visible only to you and, during an open session, to reviewers.
            </p>

            <section className="card stack">
                <h2>Import a class</h2>
                <RosterImport
                    actionLabel="Create class"
                    onImport={async ({ roster, students }, onProgress) => {
                        // Errors are shown by RosterImport.
                        const id = await createClass(me.uid, roster.className.slice(0, 120));
                        await importStudents(id, students, onProgress);
                        navigate(`/instructor/class/${id}`);
                    }}
                />
            </section>

            {classes === undefined ? (
                <Loading />
            ) : classes.length === 0 ? (
                <p className="muted">No classes yet.</p>
            ) : (
                <ul className="list">
                    {classes.map((c) => (
                        <ClassRow key={c.id} me={me} cls={c} />
                    ))}
                </ul>
            )}
        </>
    );
}

/** #/instructor/class/<id>: one roster. */
export function ClassPage({ me, classId }: { me: Me; classId: string }) {
    const cls = useClass(classId);
    const students = useStudents(classId);
    const sessions = useSessions(me.uid)?.filter((s) => s.classId === classId);
    const [urls, setUrls] = useState<Map<string, string>>(new Map());
    const [name, setName] = useState<string | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);

    const pathsKey = students?.map((s) => s.photoPath ?? '').join('|');
    useEffect(() => {
        if (!students) return;
        let cancelled = false;
        photoUrls(students.map((s) => s.photoPath)).then((m) => !cancelled && setUrls(m));
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathsKey]);

    if (cls === undefined || students === undefined) return <Loading />;
    if (cls === null) return <p className="console__error">That class doesn&apos;t exist, or it isn&apos;t yours.</p>;

    const nameError = name !== null ? textError(name, 'className', 'Class name') : null;

    return (
        <>
            <Crumbs items={[{ href: '#/instructor/classes', label: 'Classes' }, { label: cls.name }]} />
            <div className="spread">
                <h1 className="console__title">{cls.name}</h1>
                <a className="btn" href={`#/instructor/new/${classId}`}>
                    New session
                </a>
            </div>

            <section className="card stack">
                <h2>Class name</h2>
                <form
                    className="row"
                    style={{ flexWrap: 'nowrap' }}
                    onSubmit={async (e) => {
                        e.preventDefault();
                        if (name === null || nameError) return;
                        await renameClass(classId, name);
                        setName(null);
                    }}
                >
                    <input
                        className="input"
                        aria-label="Class name"
                        value={name ?? cls.name}
                        onChange={(e) => setName(e.target.value)}
                        aria-invalid={!!nameError || undefined}
                    />
                    <button className="btn btn-small" type="submit" disabled={name === null || !!nameError}>
                        Save
                    </button>
                </form>
                {nameError && <p className="console__error">{nameError}</p>}
            </section>

            <section className="card stack">
                <div className="spread">
                    <h2>Roster ({students.length})</h2>
                </div>
                <div className="stack" style={{ gap: 6 }}>
                    <h3>Update from My Neumont</h3>
                    <p className="console__muted small">
                        Re-importing updates names and photos and adds new students. Session presenters get the new photos.
                    </p>
                    <RosterImport
                        actionLabel="Update roster"
                        onImport={async ({ students: imported }, onProgress) => {
                            // Errors are shown by RosterImport.
                            setMessage(null);
                            await importStudents(classId, imported, onProgress);
                            await refreshPresenterPhotos(me.uid, classId);
                            setMessage(`Updated ${imported.length} students.`);
                        }}
                    />
                </div>
                {message && (
                    <p className="notice notice--success" role="status">
                        {message}
                    </p>
                )}
                {error && <p className="console__error">{error}</p>}
                {students.length === 0 ? (
                    <p className="muted">No students yet.</p>
                ) : (
                    <ul className="roster">
                        {students.map((s) => (
                            <StudentRow
                                key={s.id}
                                me={me}
                                classId={classId}
                                student={s}
                                photo={s.photoPath ? (urls.get(s.photoPath) ?? null) : null}
                                onError={setError}
                                onMessage={setMessage}
                            />
                        ))}
                    </ul>
                )}
            </section>

            <section className="card stack">
                <h2>Sessions for this class</h2>
                {!sessions || sessions.length === 0 ? (
                    <p className="muted">None yet.</p>
                ) : (
                    <ul className="roster">
                        {sessions.map((s) => (
                            <li key={s.id} className="roster__row">
                                <a href={`#/instructor/session/${s.id}`}>{s.title}</a>
                                <StateBadge state={s.state} />
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="card stack" style={{ borderColor: 'var(--danger)' }} aria-labelledby="delete-class-heading">
                <h2 id="delete-class-heading">Delete class</h2>
                <DeleteClassForm me={me} cls={cls} onDeleted={() => navigate('/instructor/classes')} />
            </section>
        </>
    );
}

/**
 * Confirms and deletes a class: roster, photos, and every session for it with their reviews and
 * links. Says exactly what will be lost and needs the class name typed, since it can't be undone.
 */
function DeleteClassForm({ me, cls, onDeleted, onCancel }: { me: Me; cls: ClassInfo; onDeleted: () => void; onCancel?: () => void }) {
    const sessions = useSessions(me.uid)?.filter((s) => s.classId === cls.id);
    const [reviewCount, setReviewCount] = useState<number | null>(null);
    const [confirm, setConfirm] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const sessionKey = sessions?.map((s) => s.id).join('|');
    useEffect(() => {
        if (!sessions) return;
        let cancelled = false;
        Promise.all(sessions.map((s) => countReviews(s.id)))
            .then((counts) => !cancelled && setReviewCount(counts.reduce((a, b) => a + b, 0)))
            .catch(() => !cancelled && setReviewCount(null));
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [sessionKey]);

    const n = sessions?.length ?? 0;
    const inputId = `delete-class-${cls.id}`;

    return (
        <form
            className="stack"
            style={{ gap: 10 }}
            onSubmit={async (e) => {
                e.preventDefault();
                if (confirm.trim() !== cls.name.trim()) return;
                setBusy(true);
                setError(null);
                try {
                    await deleteClass(me.uid, cls.id);
                    onDeleted();
                } catch (err) {
                    setError(errorMessage(err));
                    setBusy(false);
                }
            }}
        >
            <p className="console__muted">
                Deletes the roster and photos
                {n > 0 ? (
                    <>
                        , and{' '}
                        <strong>
                            {n} {n === 1 ? 'session' : 'sessions'}
                            {reviewCount !== null && ` with ${reviewCount} ${reviewCount === 1 ? 'review' : 'reviews'}`}
                        </strong>
                        . Their QR codes and presenter feedback links stop working
                    </>
                ) : (
                    '. It has no sessions'
                )}
                . This can&apos;t be undone.
            </p>
            <div className="field">
                <label htmlFor={inputId} className="small">
                    Type <strong>{cls.name}</strong> to confirm
                </label>
                <input id={inputId} className="input" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoComplete="off" />
            </div>
            <div className="row">
                <button className="btn btn-danger btn-small" type="submit" disabled={confirm.trim() !== cls.name.trim() || busy}>
                    {busy ? 'Deleting…' : 'Delete class'}
                </button>
                {onCancel && (
                    <button className="btn btn-ghost btn-small" type="button" onClick={onCancel} disabled={busy}>
                        Cancel
                    </button>
                )}
            </div>
            {error && (
                <p className="console__error" role="alert">
                    {error}
                </p>
            )}
        </form>
    );
}

/** A class in the Classes list, with an inline delete. */
function ClassRow({ me, cls }: { me: Me; cls: ClassInfo }) {
    const [deleting, setDeleting] = useState(false);
    return (
        <li className="card list__item" style={deleting ? { borderColor: 'var(--danger)' } : undefined}>
            <a className="list__title" href={`#/instructor/class/${cls.id}`}>
                {cls.name}
            </a>
            <div className="row">
                <a className="btn btn-ghost btn-small" href={`#/instructor/new/${cls.id}`}>
                    New session
                </a>
                {!deleting && (
                    <button className="btn btn-danger btn-ghost btn-small" onClick={() => setDeleting(true)} aria-label={`Delete ${cls.name}`}>
                        Delete
                    </button>
                )}
            </div>
            {deleting && (
                <div style={{ flexBasis: '100%' }}>
                    <DeleteClassForm me={me} cls={cls} onDeleted={() => setDeleting(false)} onCancel={() => setDeleting(false)} />
                </div>
            )}
        </li>
    );
}

/** One roster row: name (editable), photo, remove. */
function StudentRow({
    me,
    classId,
    student: s,
    photo,
    onError,
    onMessage,
}: {
    me: Me;
    classId: string;
    student: Student;
    photo: string | null;
    onError: (message: string | null) => void;
    onMessage: (message: string | null) => void;
}) {
    const [editing, setEditing] = useState(false);
    const [first, setFirst] = useState(s.firstName);
    const [last, setLast] = useState(s.lastName);
    const [busy, setBusy] = useState(false);
    const name = fullName(s);
    const firstError = textError(first, 'firstName', 'First name');
    const lastError = textError(last, 'lastName', 'Last name');

    const startEdit = () => {
        setFirst(s.firstName);
        setLast(s.lastName);
        setEditing(true);
    };

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (firstError || lastError) return;
        setBusy(true);
        onError(null);
        onMessage(null);
        try {
            const renamed = await renameStudent(me.uid, classId, s, { firstName: first, lastName: last });
            setEditing(false);
            const newName = fullName({ firstName: first.trim(), lastName: last.trim() });
            onMessage(
                renamed > 0
                    ? `Renamed ${name} to ${newName}, including ${renamed} ${renamed === 1 ? 'session' : 'sessions'}. Reviews stay with them. Republish any published feedback to show the new name.`
                    : `Saved ${newName}. Re-importing from My Neumont will keep this name.`
            );
        } catch (err) {
            onError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    if (editing) {
        return (
            <li className="roster__row">
                <form className="stack" style={{ gap: 8, width: '100%' }} onSubmit={save}>
                    <div className="row" style={{ alignItems: 'flex-start' }}>
                        <div className="field" style={{ flex: '1 1 160px' }}>
                            <label className="small" htmlFor={`first-${s.id}`}>
                                First name
                            </label>
                            <input
                                id={`first-${s.id}`}
                                className="input"
                                value={first}
                                onChange={(e) => setFirst(e.target.value)}
                                aria-invalid={!!firstError || undefined}
                                autoFocus
                            />
                            {firstError && <p className="console__error small">{firstError}</p>}
                        </div>
                        <div className="field" style={{ flex: '1 1 160px' }}>
                            <label className="small" htmlFor={`last-${s.id}`}>
                                Last name
                            </label>
                            <input
                                id={`last-${s.id}`}
                                className="input"
                                value={last}
                                onChange={(e) => setLast(e.target.value)}
                                aria-invalid={!!lastError || undefined}
                            />
                            {lastError && <p className="console__error small">{lastError}</p>}
                        </div>
                    </div>
                    <div className="row">
                        <button className="btn btn-small" type="submit" disabled={busy || !!firstError || !!lastError}>
                            {busy ? 'Saving…' : 'Save name'}
                        </button>
                        <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(false)} disabled={busy}>
                            Cancel
                        </button>
                    </div>
                </form>
            </li>
        );
    }

    return (
        <li className="roster__row">
            <span className="row" style={{ flexWrap: 'nowrap', minWidth: 0 }}>
                <Avatar id={s.id} name={name} photo={photo} size={36} />
                <span className="roster__name">{name}</span>
                {s.nameEdited && (
                    <span className="pill" title="You edited this name. Re-imports keep it.">
                        Edited
                    </span>
                )}
            </span>
            <span className="row" style={{ flexWrap: 'nowrap' }}>
                <button className="link-button" onClick={startEdit} aria-label={`Edit name of ${name}`}>
                    Edit
                </button>
                {s.nameEdited && (
                    <button
                        className="link-button"
                        title="Use the name from My Neumont again on the next import"
                        onClick={() => clearNameEdited(classId, s.id).catch((e) => onError(errorMessage(e)))}
                    >
                        Use portal name
                    </button>
                )}
                <button
                    className="link-button link-button--danger"
                    onClick={() =>
                        window.confirm(`Remove ${name} from the roster? Existing sessions keep them as a presenter, with their reviews.`) &&
                        removeStudent(classId, s.id).catch((e) => onError(errorMessage(e)))
                    }
                >
                    Remove
                </button>
            </span>
        </li>
    );
}
