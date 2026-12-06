import { useCallback, useEffect, useState } from 'react';
import { PresenterPicture } from '../../components/Avatar';
import { Loading } from '../../components/Loading';
import {
    getMyPresentations,
    IMAGE_MAX_SIDE,
    ImageFileError,
    revertToPortalPhoto,
    saveMyInfo,
    studentSignIn,
    studentSignOut,
    uploadMyImage,
    useStudent,
    type MyPresentation,
} from '../../data/student';
import { codePoints, LIMITS, normalizeProjectUrl, projectUrlError, textError } from '../../data/validation';
import { formatDay, StateBadge } from '../instructor/shared';
import './Student.css';

/** #/presenter: a presenter edits their own name, project title, link, description and picture per session. */
export function StudentPage() {
    const state = useStudent();

    if (state.status === 'loading') return <Loading />;

    return (
        <main className="page stack">
            <div className="spread">
                <p className="brand">
                    <span className="brand__star" aria-hidden="true">
                        ★
                    </span>
                    Presentation Review
                </p>
                {state.status !== 'signed-out' && (
                    <button className="btn btn-ghost btn-small" onClick={() => studentSignOut()}>
                        Sign out
                    </button>
                )}
            </div>
            <h1>My presentations</h1>

            {state.status === 'signed-out' && <SignIn />}
            {state.status === 'not-student' && (
                <div className="notice notice--warning" role="alert">
                    <p>
                        You&apos;re signed in as <strong>{state.user.email}</strong>. Sign in with your{' '}
                        <strong>@student.neumont.edu</strong> account instead.
                    </p>
                </div>
            )}
            {state.status === 'student' && <MyPresentations studentId={state.studentId} email={state.user.email ?? ''} />}
        </main>
    );
}

function SignIn() {
    const [error, setError] = useState<string | null>(null);
    return (
        <div className="card stack">
            <p>
                Presenting? Sign in with your Neumont student account to set the name, project title, link, short description and picture
                classmates see when they review you.
            </p>
            <p className="muted small">
                This sign-in is separate from reviewing. The reviews you write stay anonymous and are never linked to this account.
            </p>
            <div>
                <button
                    className="btn"
                    onClick={() => {
                        setError(null);
                        studentSignIn().catch((e: { code?: string }) => {
                            if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request')
                                setError('Sign-in didn’t work. Try again, and allow pop-ups for this site.');
                        });
                    }}
                >
                    Sign in with Google
                </button>
            </div>
            {error && (
                <p className="error-text" role="alert">
                    {error}
                </p>
            )}
        </div>
    );
}

function MyPresentations({ studentId, email }: { studentId: string; email: string }) {
    const [items, setItems] = useState<MyPresentation[] | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        setError(null);
        try {
            setItems(await getMyPresentations(studentId));
        } catch {
            setError('Couldn’t load your presentations. Check your connection and try again.');
        }
    }, [studentId]);

    useEffect(() => {
        load();
    }, [load]);

    return (
        <>
            <p className="muted small">Signed in as {email}</p>
            {error && (
                <div className="notice notice--danger stack" role="alert">
                    <p>{error}</p>
                    <div>
                        <button className="btn btn-small" onClick={load}>
                            Try again
                        </button>
                    </div>
                </div>
            )}
            {!items && !error && <Loading />}
            {items && items.length === 0 && (
                <div className="card">
                    <p>You aren&apos;t presenting in any sessions yet. Your instructor adds you when they set up a session.</p>
                </div>
            )}
            {items && items.length > 0 && (
                <ul className="student-list">
                    {items.map((item) => (
                        <PresentationCard key={`${item.session.id}/${item.presenter.id}`} item={item} />
                    ))}
                </ul>
            )}
        </>
    );
}

function PresentationCard({ item }: { item: MyPresentation }) {
    const { session, presenter: p } = item;
    const [saved, setSaved] = useState({
        displayName: p.displayName,
        projectTitle: p.projectTitle ?? '',
        description: p.description ?? '',
        projectUrl: p.projectUrl ?? '',
    });
    const [form, setForm] = useState(saved);
    const [status, setStatus] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [locked, setLocked] = useState(session.state === 'closed');
    const [imageUrl, setImageUrl] = useState(p.imageUrl);

    const errors = {
        displayName: textError(form.displayName, 'presenterName', 'Display name'),
        projectTitle: textError(form.projectTitle, 'projectTitle', 'Project title'),
        description: textError(form.description, 'presenterDescription', 'Description'),
        projectUrl: projectUrlError(form.projectUrl),
    };
    const invalid = Object.values(errors).some(Boolean);
    // Compare what would be stored, so "github.com/x" vs the saved "https://github.com/x" isn't a change.
    const stored = (k: keyof typeof form) => (k === 'projectUrl' ? (normalizeProjectUrl(form[k]) ?? form[k].trim()) : form[k].trim());
    const dirty = (Object.keys(form) as (keyof typeof form)[]).some((k) => stored(k) !== saved[k]);
    const id = (field: string) => `${field}-${session.id}-${p.id}`;

    const set = (field: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        setForm({ ...form, [field]: e.target.value });
        setStatus(null);
    };

    const save = async () => {
        if (invalid || !dirty || busy) return;
        setBusy(true);
        setStatus(null);
        try {
            await saveMyInfo(session.id, p.id, form);
            const clean = {
                displayName: form.displayName.trim(),
                projectTitle: form.projectTitle.trim(),
                description: form.description.trim(),
                projectUrl: normalizeProjectUrl(form.projectUrl) ?? '',
            };
            setSaved(clean);
            setForm(clean);
            setStatus({ kind: 'ok', text: 'Saved. Reviewers see the change right away.' });
        } catch (e) {
            failed(e, 'Couldn’t save. Check your connection and try again; your changes are still here.');
        } finally {
            setBusy(false);
        }
    };

    const failed = (e: unknown, fallback: string) => {
        const code = (e as { code?: string }).code;
        if (e instanceof ImageFileError) {
            setStatus({ kind: 'error', text: e.message });
        } else if (code === 'permission-denied' || code === 'storage/unauthorized') {
            setLocked(true);
            setStatus({ kind: 'error', text: 'This session’s collection has closed, so your info is locked. Ask your instructor if it needs a change.' });
        } else {
            setStatus({ kind: 'error', text: fallback });
        }
    };

    const chooseImage = async (file: File | undefined) => {
        if (!file || busy) return;
        setBusy(true);
        setStatus(null);
        try {
            setImageUrl(await uploadMyImage(session.id, { id: p.id, imageUrl }, file));
            setStatus({ kind: 'ok', text: 'Image uploaded. Reviewers see it right away.' });
        } catch (e) {
            failed(e, 'Couldn’t upload the image. Check your connection and try again.');
        } finally {
            setBusy(false);
        }
    };

    const switchToPortalPhoto = async () => {
        if (busy) return;
        setBusy(true);
        setStatus(null);
        try {
            await revertToPortalPhoto(session.id, { id: p.id, imageUrl });
            setImageUrl(undefined);
            setStatus({ kind: 'ok', text: 'Back to your portal photo.' });
        } catch (e) {
            failed(e, 'Couldn’t change the image. Check your connection and try again.');
        } finally {
            setBusy(false);
        }
    };

    return (
        <li className="card stack">
            <div className="spread">
                <div>
                    <h2 className="student-card__title">{session.title}</h2>
                    <p className="muted small">Created {formatDay(session.createdAt)}</p>
                </div>
                <StateBadge state={locked ? 'closed' : session.state} />
            </div>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
                <PresenterPicture presenter={{ ...p, displayName: saved.displayName, imageUrl }} size={imageUrl ? 96 : 64} />
                <div style={{ minWidth: 0 }}>
                    <p className="student-card__name">{saved.displayName}</p>
                    {saved.projectTitle && <p className="muted">{saved.projectTitle}</p>}
                </div>
            </div>

            {!locked && (
                <div className="field">
                    <span className="field__label">Picture</span>
                    <p className="field__hint">
                        {imageUrl
                            ? 'Reviewers see your project image instead of your portal photo.'
                            : `Reviewers see your portal photo. You can upload an image of your project instead (it’s resized to ${IMAGE_MAX_SIDE}px).`}
                    </p>
                    <div className="row">
                        <label className={`btn btn-small${busy ? ' btn--disabled' : ''}`}>
                            {imageUrl ? 'Replace image' : 'Upload project image'}
                            <input
                                type="file"
                                accept="image/*"
                                className="visually-hidden"
                                disabled={busy}
                                onChange={(e) => {
                                    chooseImage(e.target.files?.[0]);
                                    e.target.value = '';
                                }}
                            />
                        </label>
                        {imageUrl && (
                            <button className="btn btn-ghost btn-small" type="button" onClick={switchToPortalPhoto} disabled={busy}>
                                Use my portal photo
                            </button>
                        )}
                    </div>
                </div>
            )}

            {locked ? (
                <p className="muted small">Collection has closed, so this is locked. Ask your instructor if it needs a change.</p>
            ) : (
                <form
                    className="stack"
                    onSubmit={(e) => {
                        e.preventDefault();
                        save();
                    }}
                >
                    <div className="field">
                        <label className="field__label" htmlFor={id('name')}>
                            Display name
                        </label>
                        <input
                            id={id('name')}
                            className="input"
                            value={form.displayName}
                            onChange={set('displayName')}
                            aria-invalid={!!errors.displayName || undefined}
                            aria-describedby={errors.displayName ? id('name-error') : undefined}
                            autoComplete="off"
                        />
                        {errors.displayName && (
                            <p className="error-text small" id={id('name-error')}>
                                {errors.displayName}
                            </p>
                        )}
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor={id('project')}>
                            Project title (optional)
                        </label>
                        <input
                            id={id('project')}
                            className="input"
                            value={form.projectTitle}
                            onChange={set('projectTitle')}
                            aria-invalid={!!errors.projectTitle || undefined}
                            aria-describedby={errors.projectTitle ? id('project-error') : undefined}
                            autoComplete="off"
                        />
                        {errors.projectTitle && (
                            <p className="error-text small" id={id('project-error')}>
                                {errors.projectTitle}
                            </p>
                        )}
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor={id('url')}>
                            Project link (optional)
                        </label>
                        <p className="field__hint" id={id('url-hint')}>
                            GitHub, itch.io, a live demo… Paste the address; only secure (https) links work. Reviewers can open it.
                        </p>
                        <input
                            id={id('url')}
                            className="input"
                            // Not type="url": the browser would reject "github.com/…" before we can add https://.
                            inputMode="url"
                            placeholder="https://github.com/you/project"
                            value={form.projectUrl}
                            onChange={set('projectUrl')}
                            aria-invalid={!!errors.projectUrl || undefined}
                            aria-describedby={`${id('url-hint')}${errors.projectUrl ? ` ${id('url-error')}` : ''}`}
                            autoComplete="url"
                            spellCheck={false}
                        />
                        {errors.projectUrl && (
                            <p className="error-text small" id={id('url-error')}>
                                {errors.projectUrl}
                            </p>
                        )}
                    </div>
                    <div className="field">
                        <label className="field__label" htmlFor={id('description')}>
                            Short description (optional)
                        </label>
                        <p className="field__hint" id={id('description-hint')}>
                            A sentence or two about your project. Reviewers see it while they review you.
                        </p>
                        <textarea
                            id={id('description')}
                            className="textarea"
                            rows={3}
                            value={form.description}
                            onChange={set('description')}
                            aria-invalid={!!errors.description || undefined}
                            aria-describedby={`${id('description-hint')} ${id('description-count')}${errors.description ? ` ${id('description-error')}` : ''}`}
                        />
                        <p
                            id={id('description-count')}
                            className={`small ${codePoints(form.description.trim()) > LIMITS.presenterDescription.max ? 'error-text' : 'muted'}`}
                            aria-live="polite"
                        >
                            {codePoints(form.description.trim())} / {LIMITS.presenterDescription.max}
                        </p>
                        {errors.description && (
                            <p className="error-text small" id={id('description-error')}>
                                {errors.description}
                            </p>
                        )}
                    </div>
                    <div className="row">
                        <button className="btn" type="submit" disabled={!dirty || invalid || busy}>
                            {busy ? 'Saving…' : 'Save'}
                        </button>
                    </div>
                </form>
            )}
            {status && (
                <p className={status.kind === 'ok' ? 'notice notice--success' : 'notice notice--danger'} role={status.kind === 'ok' ? 'status' : 'alert'}>
                    {status.text}
                </p>
            )}
        </li>
    );
}
