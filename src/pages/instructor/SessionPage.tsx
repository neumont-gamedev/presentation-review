import { useEffect, useState } from 'react';
import { navigate } from '../../App';
import { PresenterPicture } from '../../components/Avatar';
import { Loading } from '../../components/Loading';
import { useClass, useMyTemplates, usePresenters, useSession, useStudents } from '../../data/live';
import {
    deletePresenterAndImage,
    photoUrls,
    removePresentationImage,
    removeProjectImage,
    removeSessionImage,
    uploadPresentationImage,
    uploadSessionImage,
} from '../../data/photos';
import { IMAGE_MAX_SIDE } from '../../data/projectImage';
import {
    addPresenters,
    countReviews,
    presenterReviewCount,
    setSessionRubric,
    reorderPresenters,
    setPresenterActive,
    setSessionState,
    updatePresenter,
    updateSessionDetails,
} from '../../data/store';
import { LIMITS, normalizeProjectUrl, projectUrlError, textError } from '../../data/validation';
import { sessionRubric, toRubric } from '../../data/rubric';
import type { Presenter, Session } from '../../types';
import { RubricPicker, RubricQuestions, templateOptions } from './RubricPicker';
import { presenterLabels } from '../ReviewPage';
import { Crumbs, errorMessage, formatDateTime, formatDay, StateBadge } from './shared';
import { DeleteSessionControl } from './DeleteSessionControl';

/** #/instructor/session/<id>: details, lifecycle, presenters and deletion. */
export function SessionPage({ sessionId }: { sessionId: string }) {
    const session = useSession(sessionId);
    const presenters = usePresenters(sessionId);
    const [error, setError] = useState<string | null>(null);

    if (session === undefined || presenters === undefined) return <Loading />;
    if (session === null) return <p className="console__error">That session doesn&apos;t exist, or it isn&apos;t yours.</p>;

    const active = presenters.filter((p) => p.active);

    const changeState = async (state: Session['state']) => {
        setError(null);
        if (state === 'open' && active.length === 0) {
            setError('Add or reactivate at least one presenter before opening collection.');
            return;
        }
        try {
            await setSessionState(sessionId, state);
        } catch (e) {
            setError(errorMessage(e));
        }
    };

    return (
        <>
            <Crumbs items={[{ href: '#/instructor', label: 'Sessions' }, { label: session.title }]} />
            <div className="spread">
                <div className="row">
                    <h1 className="console__title">{session.title}</h1>
                    <StateBadge state={session.state} />
                </div>
                <div className="row">
                    <a className="btn btn-ghost" href={`#/instructor/session/${sessionId}/join`}>
                        QR code &amp; link
                    </a>
                    <a className="btn btn-ghost" href={`#/instructor/session/${sessionId}/results`}>
                        Results
                    </a>
                </div>
            </div>

            <section className="card stack" aria-labelledby="collection-heading">
                <h2 id="collection-heading">Collection</h2>
                {session.state === 'draft' && (
                    <p>
                        Draft: reviewers can&apos;t join yet. Check the presenters below, then open collection and show the QR code.
                    </p>
                )}
                {session.state === 'open' && (
                    <p>
                        Open since {formatDateTime(session.openedAt)}. Reviewers can join and submit. Closing stops new joins and
                        submissions, including forms already open.
                    </p>
                )}
                {session.state === 'closed' && (
                    <p>
                        Closed {formatDateTime(session.closedAt)}. Reopening keeps existing reviews and the same QR code. Closing
                        doesn&apos;t affect published feedback links.
                    </p>
                )}
                <div className="row">
                    {session.state === 'draft' && (
                        <button className="btn" onClick={() => changeState('open')}>
                            Open collection
                        </button>
                    )}
                    {session.state === 'open' && (
                        <button className="btn btn-danger" onClick={() => changeState('closed')}>
                            Close collection
                        </button>
                    )}
                    {session.state === 'closed' && (
                        <button className="btn" onClick={() => changeState('open')}>
                            Reopen collection
                        </button>
                    )}
                </div>
                {error && (
                    <p className="console__error" role="alert">
                        {error}
                    </p>
                )}
            </section>

            <DetailsEditor session={session} />
            <SessionImageEditor session={session} />
            <QuestionsEditor session={session} />
            <PresentersEditor session={session} presenters={presenters} />
            <DeleteSessionControl session={session} onDeleted={() => navigate('/instructor')} />
        </>
    );
}

function SessionImageEditor({ session }: { session: Session }) {
    const [busy, setBusy] = useState(false);
    const [status, setStatus] = useState<string | null>(null);

    const upload = async (file: File) => {
        setBusy(true);
        setStatus(null);
        try {
            await uploadSessionImage(session.id, session, file);
            setStatus('Session logo uploaded.');
        } catch (e) {
            setStatus(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    const remove = async () => {
        if (!window.confirm('Remove the session logo? Reviewers will no longer see it above the session title.')) return;
        setBusy(true);
        setStatus(null);
        try {
            await removeSessionImage(session);
            setStatus('Session logo removed.');
        } catch (e) {
            setStatus(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="card stack" aria-labelledby="session-image-heading">
            <h2 id="session-image-heading">Session logo</h2>
            <p className="muted small">
                Shown above the session title on reviewer pages. Transparent PNGs stay transparent. Resized to {IMAGE_MAX_SIDE}px.
            </p>
            {session.sessionImageUrl && (
                <img
                    className="session-image-editor__preview"
                    src={session.sessionImageUrl}
                    alt={`${session.title} session logo preview`}
                />
            )}
            <div className="row">
                <label className="btn btn-ghost btn-small">
                    {busy ? 'Uploading…' : session.sessionImageUrl ? 'Replace session logo' : 'Add session logo'}
                    <input
                        type="file"
                        accept="image/*"
                        className="visually-hidden"
                        aria-label="Upload session logo"
                        disabled={busy}
                        onChange={(e) => {
                            const file = e.target.files?.[0];
                            e.target.value = '';
                            if (file) void upload(file);
                        }}
                    />
                </label>
                {session.sessionImageUrl && (
                    <button className="btn btn-ghost btn-small" type="button" onClick={remove} disabled={busy}>
                        Remove session logo
                    </button>
                )}
                <span className="small" role="status">{status}</span>
            </div>
        </section>
    );
}

function DetailsEditor({ session }: { session: Session }) {
    const [title, setTitle] = useState(session.title);
    const [description, setDescription] = useState(session.description ?? '');
    const [status, setStatus] = useState<string | null>(null);
    const titleError = textError(title, 'sessionTitle', 'Title');
    const descriptionError = textError(description, 'sessionDescription', 'Description');
    const dirty = title !== session.title || description !== (session.description ?? '');

    return (
        <section className="card stack" aria-labelledby="details-heading">
            <h2 id="details-heading">Details</h2>
            <form
                className="stack"
                onSubmit={async (e) => {
                    e.preventDefault();
                    if (titleError || descriptionError) return;
                    try {
                        await updateSessionDetails(session, { title, description });
                        setStatus('Saved.');
                    } catch (err) {
                        setStatus(errorMessage(err));
                    }
                }}
            >
                <div className="field">
                    <label htmlFor="s-title">Title</label>
                    <input id="s-title" className="input" value={title} onChange={(e) => { setTitle(e.target.value); setStatus(null); }} aria-invalid={!!titleError || undefined} />
                    {titleError && <p className="console__error small">{titleError}</p>}
                </div>
                <div className="field">
                    <label htmlFor="s-desc">Description (optional, shown to reviewers)</label>
                    <textarea
                        id="s-desc"
                        className="textarea"
                        rows={3}
                        value={description}
                        onChange={(e) => { setDescription(e.target.value); setStatus(null); }}
                        aria-invalid={!!descriptionError || undefined}
                    />
                    {descriptionError && <p className="console__error small">{descriptionError}</p>}
                </div>
                <div className="row">
                    <button className="btn btn-small" type="submit" disabled={!dirty || !!titleError || !!descriptionError}>
                        Save details
                    </button>
                    <span className="small" role="status">
                        {status}
                    </span>
                </div>
            </form>
            <p className="console__muted small">
                Created {formatDay(session.createdAt)}. This session, its reviews and links will be deleted on{' '}
                <strong>{formatDay(session.deleteAfter)}</strong>.
            </p>
        </section>
    );
}

/** The session's review questions; changeable until the first review arrives. */
function QuestionsEditor({ session }: { session: Session }) {
    const rubric = sessionRubric(session);
    const myTemplates = useMyTemplates(session.ownerUid);
    const [reviewCount, setReviewCount] = useState<number | null>(null);
    const [changing, setChanging] = useState(false);
    const [templateId, setTemplateId] = useState(rubric.templateId);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let live = true;
        countReviews(session.id)
            .then((n) => live && setReviewCount(n))
            .catch(() => live && setReviewCount(null));
        return () => {
            live = false;
        };
    }, [session.id, session.resultsRevision, changing]);

    const locked = reviewCount !== 0;

    const save = async () => {
        const t = templateOptions(myTemplates).find((x) => x.templateId === templateId);
        if (!t) return;
        setBusy(true);
        setError(null);
        try {
            await setSessionRubric(session.id, toRubric(t));
            setChanging(false);
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="card stack" aria-labelledby="questions-heading">
            <div className="spread">
                <h2 id="questions-heading">Review questions: {rubric.name}</h2>
                {!changing && reviewCount === 0 && (
                    <button className="btn btn-ghost btn-small" onClick={() => setChanging(true)}>
                        Change questions
                    </button>
                )}
            </div>
            {changing ? (
                <>
                    <RubricPicker value={templateId} onChange={setTemplateId} mine={myTemplates} />
                    {session.state === 'open' && (
                        <p className="notice notice--warning small">
                            Collection is open. Reviewers with the form open will see the new questions; anything they already
                            chose for removed questions is dropped.
                        </p>
                    )}
                    <div className="row">
                        <button className="btn btn-small" onClick={save} disabled={busy}>
                            {busy ? 'Saving…' : 'Use these questions'}
                        </button>
                        <button className="btn btn-ghost btn-small" onClick={() => setChanging(false)} disabled={busy}>
                            Cancel
                        </button>
                    </div>
                </>
            ) : (
                <>
                    <RubricQuestions rubric={rubric} />
                    {locked && reviewCount !== null && (
                        <p className="console__muted small">
                            Locked: this session has reviews, and they were given these questions. Create a new session to use different
                            ones.
                        </p>
                    )}
                </>
            )}
            {error && (
                <p className="console__error" role="alert">
                    {error}
                </p>
            )}
        </section>
    );
}

function PresentersEditor({ session, presenters }: { session: Session; presenters: Presenter[] }) {
    const [error, setError] = useState<string | null>(null);
    const labels = presenterLabels(presenters);
    const duplicateNames = new Set(
        presenters.filter((p, i) => presenters.findIndex((q) => q.displayName === p.displayName && (q.projectTitle ?? '') === (p.projectTitle ?? '')) !== i).map((p) => p.displayName)
    );
    const activeCount = presenters.filter((p) => p.active).length;

    const move = async (index: number, by: number) => {
        const ids = presenters.map((p) => p.id);
        const [id] = ids.splice(index, 1);
        ids.splice(index + by, 0, id);
        await reorderPresenters(session.id, ids).catch((e) => setError(errorMessage(e)));
    };

    const setActive = async (p: Presenter, active: boolean) => {
        setError(null);
        if (!active && session.state === 'open' && activeCount <= 1) {
            setError('An open session needs at least one active presenter. Close collection first.');
            return;
        }
        await setPresenterActive(session.id, p.id, active).catch((e) => setError(errorMessage(e)));
    };

    const remove = async (p: Presenter) => {
        setError(null);
        try {
            if ((await presenterReviewCount(session.id, p.id)) > 0) {
                setError(`${p.displayName} already has reviews, so they can't be deleted. Deactivate them instead to hide them from reviewers.`);
                return;
            }
            if (p.active && session.state === 'open' && activeCount <= 1) {
                setError('An open session needs at least one active presenter.');
                return;
            }
            if (window.confirm(`Delete ${p.displayName} from this session?`)) await deletePresenterAndImage(session.id, p);
        } catch (e) {
            setError(errorMessage(e));
        }
    };

    return (
        <section className="card stack" aria-labelledby="presenters-heading">
            <div className="spread">
                <h2 id="presenters-heading">
                    Presenters ({activeCount} active{presenters.length !== activeCount ? `, ${presenters.length - activeCount} inactive` : ''})
                </h2>
            </div>
            <p className="console__muted small">
                Reviewers see active presenters in this order. Renaming after publishing doesn&apos;t change published feedback until
                you republish.
            </p>
            <p className="console__muted small">
                Students can set their own name, project title, link, description and picture at{' '}
                <strong>{`${window.location.origin}${window.location.pathname}#/presenter`}</strong> (signed in with their student account)
                until you close collection. Your edits override theirs.
            </p>
            {duplicateNames.size > 0 && (
                <p className="notice notice--warning">
                    Some presenters have the same name ({[...duplicateNames].join(', ')}). Add a project title so reviewers can tell
                    them apart; until then they show as “(1)”, “(2)”.
                </p>
            )}
            {error && (
                <p className="console__error" role="alert">
                    {error}
                </p>
            )}
            {presenters.length === 0 ? (
                <p className="muted">No presenters. Add some from the roster below.</p>
            ) : (
                <ol className="list">
                    {presenters.map((p, i) => (
                        <PresenterRow
                            // A student's edit arrives live; remount so the form shows it.
                            key={`${p.id}:${p.studentEditedAt ?? ''}`}
                            sessionId={session.id}
                            presenter={p}
                            label={labels.get(p.id) ?? p.displayName}
                            first={i === 0}
                            last={i === presenters.length - 1}
                            onMove={(by) => move(i, by)}
                            onActive={(a) => setActive(p, a)}
                            onDelete={() => remove(p)}
                        />
                    ))}
                </ol>
            )}
            <AddPresenters session={session} presenters={presenters} />
        </section>
    );
}

function PresenterRow({
    sessionId,
    presenter: p,
    label,
    first,
    last,
    onMove,
    onActive,
    onDelete,
}: {
    sessionId: string;
    presenter: Presenter;
    label: string;
    first: boolean;
    last: boolean;
    onMove: (by: number) => void;
    onActive: (active: boolean) => void;
    onDelete: () => void;
}) {
    const [name, setName] = useState(p.displayName);
    const [project, setProject] = useState(p.projectTitle ?? '');
    const [description, setDescription] = useState(p.description ?? '');
    const [link, setLink] = useState(p.projectUrl ?? '');
    const [status, setStatus] = useState<string | null>(null);
    const [imageBusy, setImageBusy] = useState(false);
    const nameError = textError(name, 'presenterName', 'Name');
    const projectError = textError(project, 'projectTitle', 'Project title');
    const descriptionError = textError(description, 'presenterDescription', 'Description');
    const linkError = projectUrlError(link);
    const dirty =
        name.trim() !== p.displayName ||
        project.trim() !== (p.projectTitle ?? '') ||
        description.trim() !== (p.description ?? '') ||
        (normalizeProjectUrl(link) ?? link.trim()) !== (p.projectUrl ?? '');
    const invalid = !!(nameError || projectError || descriptionError || linkError);

    const save = async () => {
        if (invalid || !dirty) return;
        try {
            await updatePresenter(sessionId, p.id, { displayName: name, projectTitle: project, description, projectUrl: link });
            setLink(normalizeProjectUrl(link) ?? link);
            setStatus('Saved');
        } catch (e) {
            setStatus(errorMessage(e));
        }
    };

    const uploadPresentation = async (file: File) => {
        setImageBusy(true);
        setStatus(null);
        try {
            await uploadPresentationImage(sessionId, p, file);
            setStatus('Presentation image uploaded.');
        } catch (e) {
            setStatus(errorMessage(e));
        } finally {
            setImageBusy(false);
        }
    };

    const removeProjectPicture = async () => {
        if (!window.confirm(`Remove ${p.displayName}'s project image? Reviewers will see their portal photo or initials instead.`)) {
            return;
        }
        setImageBusy(true);
        setStatus(null);
        try {
            await removeProjectImage(sessionId, p);
            setStatus('Project image removed.');
        } catch (e) {
            setStatus(errorMessage(e));
        } finally {
            setImageBusy(false);
        }
    };

    const removePresentation = async () => {
        if (!window.confirm(`Remove ${p.displayName}'s presentation image?`)) return;
        setImageBusy(true);
        setStatus(null);
        try {
            await removePresentationImage(sessionId, p);
            setStatus('Presentation image removed.');
        } catch (e) {
            setStatus(errorMessage(e));
        } finally {
            setImageBusy(false);
        }
    };

    return (
        <li className={`card presenter-row${p.active ? '' : ' presenter-row--inactive'}`} aria-label={label}>
            <div className="presenter-row__picture">
                <PresenterPicture presenter={p} size={p.imageUrl ? 72 : 44} />
                {p.imageUrl && (
                    <button
                        type="button"
                        className="link-button link-button--danger small"
                        onClick={removeProjectPicture}
                        disabled={imageBusy}
                        aria-label={`Remove ${p.displayName}'s project image`}
                    >
                        Remove project image
                    </button>
                )}
            </div>
            <form
                className="presenter-row__fields"
                onSubmit={(e) => {
                    e.preventDefault();
                    save();
                }}
            >
                <div className="field">
                    <label className="small" htmlFor={`name-${p.id}`}>
                        Name {p.active ? '' : '(inactive: hidden from reviewers)'}
                    </label>
                    <input
                        id={`name-${p.id}`}
                        className="input"
                        value={name}
                        maxLength={LIMITS.presenterName.max * 2}
                        onChange={(e) => {
                            setName(e.target.value);
                            setStatus(null);
                        }}
                        aria-invalid={!!nameError || undefined}
                    />
                    {nameError && <p className="console__error small">{nameError}</p>}
                </div>
                <div className="field">
                    <label className="small" htmlFor={`project-${p.id}`}>
                        Project title (optional)
                    </label>
                    <input
                        id={`project-${p.id}`}
                        className="input"
                        value={project}
                        onChange={(e) => {
                            setProject(e.target.value);
                            setStatus(null);
                        }}
                        aria-invalid={!!projectError || undefined}
                    />
                    {projectError && <p className="console__error small">{projectError}</p>}
                </div>
                <div className="field presenter-row__wide">
                    <label className="small" htmlFor={`description-${p.id}`}>
                        Description (optional, shown to reviewers)
                    </label>
                    <textarea
                        id={`description-${p.id}`}
                        className="textarea"
                        rows={2}
                        value={description}
                        onChange={(e) => {
                            setDescription(e.target.value);
                            setStatus(null);
                        }}
                        aria-invalid={!!descriptionError || undefined}
                    />
                    {descriptionError && <p className="console__error small">{descriptionError}</p>}
                </div>
                <div className="field presenter-row__wide">
                    <label className="small" htmlFor={`link-${p.id}`}>
                        Project link (optional, https)
                    </label>
                    <input
                        id={`link-${p.id}`}
                        className="input"
                        inputMode="url"
                        spellCheck={false}
                        value={link}
                        onChange={(e) => {
                            setLink(e.target.value);
                            setStatus(null);
                        }}
                        aria-invalid={!!linkError || undefined}
                    />
                    {linkError && <p className="console__error small">{linkError}</p>}
                    {!linkError && p.projectUrl && link.trim() === p.projectUrl && (
                        <a className="small" href={p.projectUrl} target="_blank" rel="noopener noreferrer nofollow ugc">
                            Open link ↗
                        </a>
                    )}
                </div>
                <div className="field presenter-row__wide">
                    <span className="field__label">Presentation image (optional)</span>
                    <p className="field__hint">Shown above the presentation details to reviewers. Resized to {IMAGE_MAX_SIDE}px.</p>
                    {p.presentationImageUrl && (
                        <img
                            className="presenter-row__presentation-image"
                            src={p.presentationImageUrl}
                            alt={`${p.displayName}'s presentation image preview`}
                        />
                    )}
                    <div className="row">
                        <label className="btn btn-ghost btn-small">
                            {imageBusy ? 'Uploading…' : p.presentationImageUrl ? 'Replace image' : 'Add image'}
                            <input
                                type="file"
                                accept="image/*"
                                className="visually-hidden"
                                aria-label={`Upload presentation image for ${p.displayName}`}
                                disabled={imageBusy}
                                onChange={(e) => {
                                    const file = e.target.files?.[0];
                                    e.target.value = '';
                                    if (file) void uploadPresentation(file);
                                }}
                            />
                        </label>
                        {p.presentationImageUrl && (
                            <button className="btn btn-ghost btn-small" type="button" onClick={removePresentation} disabled={imageBusy}>
                                Remove image
                            </button>
                        )}
                    </div>
                </div>
                {p.studentEditedAt && (
                    <p className="presenter-row__wide small">
                        <span className="pill pill--draft">Edited by student</span> {formatDateTime(p.studentEditedAt)}
                    </p>
                )}
                {(dirty || status) && (
                    <div className="row">
                        {dirty && (
                            <button className="btn btn-small" type="submit" disabled={invalid}>
                                Save
                            </button>
                        )}
                        <span className="small" role="status">
                            {status}
                        </span>
                    </div>
                )}
            </form>
            <div className="presenter-row__actions">
                <div className="presenter-row__order">
                    <button className="icon-btn" disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${p.displayName} up`}>
                        ↑
                    </button>
                    <button className="icon-btn" disabled={last} onClick={() => onMove(1)} aria-label={`Move ${p.displayName} down`}>
                        ↓
                    </button>
                </div>
                <button className="link-button" onClick={() => onActive(!p.active)}>
                    {p.active ? 'Deactivate' : 'Reactivate'}
                </button>
                <button className="link-button link-button--danger" onClick={onDelete}>
                    Delete
                </button>
            </div>
        </li>
    );
}

/** Roster students not yet in the session. */
function AddPresenters({ session, presenters }: { session: Session; presenters: Presenter[] }) {
    const cls = useClass(session.classId);
    const students = useStudents(session.classId);
    const [picked, setPicked] = useState<Set<string>>(new Set());
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    if (!students || !cls) return null;
    const inSession = new Set(presenters.map((p) => p.studentId));
    const available = students.filter((s) => !inSession.has(s.id));
    if (available.length === 0) return <p className="console__muted small">Everyone on the {cls.name} roster is in this session.</p>;

    const add = async () => {
        setBusy(true);
        setError(null);
        try {
            const chosen = available.filter((s) => picked.has(s.id));
            const urls = await photoUrls(chosen.map((s) => s.photoPath));
            const start = presenters.reduce((m, p) => Math.max(m, p.sortOrder + 1), 0);
            await addPresenters(
                session.id,
                chosen.map((s) => ({
                    studentId: s.id,
                    displayName: `${s.firstName} ${s.lastName}`.trim().slice(0, LIMITS.presenterName.max),
                    photoUrl: s.photoPath ? (urls.get(s.photoPath) ?? null) : null,
                })),
                start
            );
            setPicked(new Set());
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <details className="stack">
            <summary style={{ cursor: 'pointer', fontWeight: 800, minHeight: 44, display: 'flex', alignItems: 'center' }}>
                Add presenters from the roster ({available.length} not in this session)
            </summary>
            <div className="stack" style={{ marginTop: 10 }}>
                <ul className="check-list">
                    {available.map((s) => (
                        <li key={s.id}>
                            <label>
                                <input
                                    type="checkbox"
                                    checked={picked.has(s.id)}
                                    onChange={() =>
                                        setPicked((prev) => {
                                            const next = new Set(prev);
                                            if (next.has(s.id)) next.delete(s.id);
                                            else next.add(s.id);
                                            return next;
                                        })
                                    }
                                />
                                {s.firstName} {s.lastName}
                            </label>
                        </li>
                    ))}
                </ul>
                <div>
                    <button className="btn btn-small" disabled={picked.size === 0 || busy} onClick={add}>
                        {busy ? 'Adding…' : `Add ${picked.size || ''} ${picked.size === 1 ? 'presenter' : 'presenters'}`}
                    </button>
                </div>
                {error && <p className="console__error">{error}</p>}
            </div>
        </details>
    );
}

