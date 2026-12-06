import { useEffect, useMemo, useRef, useState } from 'react';
import { Avatar, PresenterPicture } from '../components/Avatar';
import { ColorModeToggle } from '../components/ColorModeToggle';
import { ScoreChoice, ShortAnswer, StarChoice, YesNoChoice } from '../components/Choices';
import { Loading } from '../components/Loading';
import { Unavailable } from '../components/Unavailable';
import { useActivePresenters, useMyReviewedPresenters, useSession } from '../data/live';
import { useParticipant } from '../data/reviewer';
import { isText, isYesNo, sessionRubric, type Rubric } from '../data/rubric';
import { submitReview } from '../data/store';
import { randomKey } from '../data/tokens';
import { codePoints, draftHasContent, emptyDraft, LIMITS, validateReview, type ReviewDraft, type ReviewErrors } from '../data/validation';
import type { Presenter } from '../types';
import './ReviewPage.css';

/** "Ann Lee — Robots", with "(2)" etc. added when two presenters would otherwise look the same. */
export function presenterLabels(presenters: Presenter[]): Map<string, string> {
    const base = (p: Presenter) => (p.projectTitle ? `${p.displayName} — ${p.projectTitle}` : p.displayName);
    const seen = new Map<string, number>();
    const totals = new Map<string, number>();
    for (const p of presenters) totals.set(base(p), (totals.get(base(p)) ?? 0) + 1);
    return new Map(
        presenters.map((p) => {
            const b = base(p);
            if ((totals.get(b) ?? 0) < 2) return [p.id, b];
            const n = (seen.get(b) ?? 0) + 1;
            seen.set(b, n);
            return [p.id, `${b} (${n})`];
        })
    );
}

type Phase = { kind: 'editing' } | { kind: 'sending'; slow: boolean } | { kind: 'done'; presenterName: string };

/** #/review/<sessionId>: the reviewer's presenter list and form (DESIGN.md §6, §7B). */
export function ReviewPage({ sessionId }: { sessionId?: string }) {
    const uid = useParticipant();
    const ready = typeof uid === 'string' && uid !== 'error' ? uid : null;
    const session = useSession(ready && sessionId ? sessionId : null);
    const presenters = useActivePresenters(sessionId ?? null, ready);
    const reviewed = useMyReviewedPresenters(sessionId ?? null, ready);

    // Input lives in memory only, and survives failures, closing and rotation.
    const [draft, setDraft] = useState<ReviewDraft>(emptyDraft());
    const [errors, setErrors] = useState<ReviewErrors>({});
    const [showSummary, setShowSummary] = useState(false);
    const [phase, setPhase] = useState<Phase>({ kind: 'editing' });
    const [step, setStep] = useState<'presenters' | 'form'>('presenters');
    const [introVisible, setIntroVisible] = useState(true);
    const [submitError, setSubmitError] = useState<string | null>(null);
    const keyRef = useRef(randomKey());
    const summaryRef = useRef<HTMLDivElement>(null);

    // The session's questions. Remembered, so the form keeps working if the invitation is
    // replaced mid-review (the session then becomes unreadable) and the input isn't lost.
    const lastRubric = useRef<Rubric | null>(null);
    if (session) lastRubric.current = sessionRubric(session);
    const rubric = lastRubric.current ?? sessionRubric(null);

    const labels = useMemo(() => presenterLabels(presenters ?? []), [presenters]);
    const selected = presenters?.find((p) => p.id === draft.presenterId);
    const hasProjectInfo = !!(selected?.description || selected?.projectUrl);
    const hasProjectImage = !!selected?.imageUrl;

    useEffect(() => {
        if (showSummary) summaryRef.current?.focus();
    }, [showSummary, errors]);

    const reviewerDataReady = !!ready && session !== undefined && presenters !== undefined && reviewed !== undefined;
    useEffect(() => {
        if (!reviewerDataReady) return;
        const duration = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 900 : 2500;
        const timer = window.setTimeout(() => setIntroVisible(false), duration);
        return () => window.clearTimeout(timer);
    }, [reviewerDataReady]);

    // If the chosen presenter disappears (deactivated), keep the input but ask to choose again.
    const lostPresenter = !!draft.presenterId && presenters && !selected && phase.kind === 'editing';

    if (!sessionId) return <Unavailable />;
    if (uid === 'error') return <Unavailable title="Couldn't connect">Check your connection and reload this page.</Unavailable>;
    if (!ready || session === undefined || presenters === undefined || reviewed === undefined) {
        return <Loading label="Preparing review" />;
    }
    // null = the grant no longer works (e.g. rotated); keep the form so typed input isn't lost.
    const list = presenters ?? [];

    const hasContent = draftHasContent(draft);
    if (session === null && !hasContent) {
        return (
            <Unavailable title="This invitation is no longer valid">
                Scan the QR code your instructor is showing now to keep reviewing.
            </Unavailable>
        );
    }

    if (introVisible && phase.kind === 'editing') return <ReviewIntro />;

    const closed = session?.state !== 'open';
    const invalidInvite = session === null;

    const update = (changes: Partial<ReviewDraft>) => {
        setDraft((d) => ({ ...d, ...changes }));
        setSubmitError(null);
        if (showSummary) {
            const next = { ...draft, ...changes };
            setErrors(validateReview(next, rubric).errors);
        }
    };

    const changePresenter = (id: string) => {
        if (id === draft.presenterId) {
            setStep('form');
            return;
        }
        if (hasContent && !window.confirm('Switch presenter? Your answers, rating, and comment for the current presenter will be cleared.')) {
            return;
        }
        setDraft(hasContent ? emptyDraft(id) : { ...draft, presenterId: id });
        setErrors({});
        setShowSummary(false);
        keyRef.current = randomKey();
        setStep('form');
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (phase.kind === 'sending') return;
        const { errors: found, input } = validateReview(draft, rubric);
        setErrors(found);
        if (!input) {
            setShowSummary(true);
            return;
        }
        setShowSummary(false);
        setSubmitError(null);
        setPhase({ kind: 'sending', slow: false });
        const slowTimer = window.setTimeout(() => setPhase({ kind: 'sending', slow: true }), 8000);
        try {
            const result = await submitReview(sessionId, ready, input, keyRef.current);
            window.clearTimeout(slowTimer);
            if (result.status === 'already-submitted') {
                setPhase({ kind: 'editing' });
                setSubmitError('Already submitted: this browser has already reviewed this presenter. Choose another presenter.');
                return;
            }
            setPhase({ kind: 'done', presenterName: selected?.displayName ?? 'the presenter' });
            setDraft(emptyDraft());
            setStep('presenters');
            keyRef.current = randomKey();
            window.scrollTo(0, 0);
        } catch (err) {
            window.clearTimeout(slowTimer);
            setPhase({ kind: 'editing' });
            const code = (err as { code?: string }).code;
            setSubmitError(
                code === 'permission-denied'
                    ? closed || invalidInvite
                        ? 'Not saved: collection has closed or this invitation was replaced. Your answers are still here.'
                        : 'Not saved: this presenter may no longer be accepting reviews, or the session just closed. Your answers are still here.'
                    : 'Not saved: check your connection and try again. Your answers are still here.'
            );
        }
    };

    if (phase.kind === 'done') {
        const remaining = list.filter((p) => !reviewed?.has(p.id)).length;
        return (
            <main className="page">
                <Brand />
                <div className="card stack" role="status">
                    <h1>Review submitted</h1>
                    <p>Thanks! Your review of {phase.presenterName} was saved. Reviews are final.</p>
                    {!closed && remaining > 0 ? (
                        <button
                            className="btn btn-block"
                            onClick={() => {
                                setPhase({ kind: 'editing' });
                                setStep('presenters');
                            }}
                            autoFocus
                        >
                            Review another presenter
                        </button>
                    ) : (
                        <p className="muted">{closed ? 'Collection has closed.' : "You've reviewed everyone on the list. Nice work!"}</p>
                    )}
                </div>
            </main>
        );
    }

    const errorList = Object.entries(errors) as [keyof ReviewErrors, string][];
    const fieldFor = (key: string) =>
        key === 'presenter' ? 'presenter' : key === 'overall' ? 'field-overall' : key === 'feedback' ? 'feedback' : key === 'scores' ? 'field-clarity' : `field-${key}`;
    const feedbackLength = codePoints(draft.feedback.trim());
    const sending = phase.kind === 'sending';

    if (step === 'presenters') {
        return (
            <main className="page review review--presenters">
                <Brand />
                <SessionLogo imageUrl={session?.sessionImageUrl} title={session?.title ?? 'Peer review'} />
                <header className="review__page-heading stack" style={{ gap: 6 }}>
                    <h1 className="review__session-title">{session?.title ?? 'Peer review'}</h1>
                </header>

                {(closed || invalidInvite) && (
                    <div className="notice notice--warning" role="alert">
                        {invalidInvite
                            ? 'This invitation was replaced, so new reviews can’t be sent from it. Your answers are kept on this page: scan the new QR code and fill them in again there.'
                            : 'Collection is closed, so reviews can’t be sent right now. Your answers are kept on this page while it stays open.'}
                    </div>
                )}

                <section className="stack" aria-labelledby="presenters-heading">
                    <div>
                        <h2 id="presenters-heading">Choose a presenter</h2>
                        <p className="muted small">Select the presentation you watched to open its review form.</p>
                    </div>
                    {list.length === 0 ? (
                        <p className="card muted">No active presenters are available right now.</p>
                    ) : (
                        <ul className="review__presenter-list" aria-label="Presenters">
                            {list.map((p) => {
                                const done = reviewed.has(p.id);
                                const label = labels.get(p.id) ?? p.displayName;
                                return (
                                    <li key={p.id}>
                                        <button
                                            type="button"
                                            className="review__presenter-choice"
                                            aria-label={
                                                done
                                                    ? `Already reviewed on this browser: ${label}`
                                                    : `Review ${label}`
                                            }
                                            disabled={done}
                                            onClick={() => changePresenter(p.id)}
                                        >
                                            <PresenterPicture presenter={p} size={56} />
                                            <span className="review__presenter-choice-copy">
                                                <span className="review__presenter-choice-name">{p.displayName}</span>
                                                {p.projectTitle && <span className="muted">{p.projectTitle}</span>}
                                                <span className="review__presenter-choice-status">
                                                    {done ? 'Already reviewed on this browser' : 'Open review form'}
                                                </span>
                                            </span>
                                            {!done && <span className="review__presenter-choice-arrow" aria-hidden="true">›</span>}
                                        </button>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>
            </main>
        );
    }

    return (
        <main className="page review">
            <Brand />
            <SessionLogo imageUrl={session?.sessionImageUrl} title={session?.title ?? 'Peer review'} />
            <header className="review__page-heading stack" style={{ gap: 6 }}>
                <h1 className="review__session-title">{session?.title ?? 'Peer review'}</h1>
            </header>

            {(closed || invalidInvite) && (
                <div className="notice notice--warning" role="alert">
                    {invalidInvite
                        ? 'This invitation was replaced, so new reviews can’t be sent from it. Your answers are kept on this page: scan the new QR code and fill them in again there.'
                        : 'Collection is closed, so reviews can’t be sent right now. Your answers are kept on this page while it stays open.'}
                </div>
            )}

            {selected && (
                <section className="review__presenter card" aria-label="Presenter and project details" aria-live="polite">
                    {selected.presentationImageUrl && (
                        <img
                            className="review__presentation-image"
                            src={selected.presentationImageUrl}
                            alt={`${selected.displayName}'s presentation image`}
                        />
                    )}
                    <div
                        className={[
                            'review__presenter-content',
                            hasProjectInfo && 'review__presenter-content--details',
                            hasProjectImage && 'review__presenter-content--project-image',
                        ]
                            .filter(Boolean)
                            .join(' ')}
                    >
                        <div className="review__presenter-identity">
                            <Avatar id={selected.studentId} name={selected.displayName} photo={selected.photoUrl} size={64} />
                            <p className="review__presenter-name">{selected.displayName}</p>
                            {selected.projectTitle && (
                                <p className="review__presenter-project-title muted">{selected.projectTitle}</p>
                            )}
                        </div>
                        {hasProjectInfo && (
                            <div className="review__project-info">
                                {selected.description && (
                                    <p className="review__presenter-description small">{selected.description}</p>
                                )}
                                {selected.projectUrl && <ProjectLink url={selected.projectUrl} />}
                            </div>
                        )}
                        {selected.imageUrl && (
                            <img
                                className="review__project-image"
                                src={selected.imageUrl}
                                alt={`Project image submitted by ${selected.displayName}`}
                            />
                        )}
                    </div>
                </section>
            )}

            {showSummary && errorList.length > 0 && (
                <div className="notice notice--danger" role="alert" tabIndex={-1} ref={summaryRef}>
                    <h2 style={{ fontSize: '1.05rem' }}>Please fix {errorList.length === 1 ? 'this' : `these ${errorList.length} things`}:</h2>
                    <ul style={{ margin: '6px 0 0', paddingLeft: '1.2em' }}>
                        {errorList.map(([key, message]) => {
                            const criterion = rubric.criteria.find((c) => c.key === key);
                            return (
                                <li key={key}>
                                    <a
                                        href={`#${fieldFor(key)}`}
                                        onClick={(e) => {
                                            e.preventDefault();
                                            focusField(fieldFor(key));
                                        }}
                                    >
                                        {criterion ? `${criterion.label}: ` : ''}
                                        {message}
                                    </a>
                                </li>
                            );
                        })}
                    </ul>
                </div>
            )}

            <form className="stack" onSubmit={submit} noValidate>
                {!selected && (
                    <div className="notice notice--danger" id="presenter" role="alert">
                        <p>{lostPresenter ? 'That presenter is no longer on the list.' : 'Choose a presenter to review.'}</p>
                        <button type="button" className="btn btn-ghost btn-small" onClick={() => setStep('presenters')}>
                            Choose another presenter
                        </button>
                    </div>
                )}

                <section className="stack" aria-label="Review questions">
                    {errors.scores && <p className="error-text small">{errors.scores}</p>}
                    {rubric.criteria.map((c) =>
                        isText(c) ? (
                            <ShortAnswer
                                key={c.key}
                                name={c.key}
                                legend={c.label}
                                description={c.description}
                                required={!c.allowNotObserved}
                                value={draft.texts?.[c.key] ?? ''}
                                onChange={(v) => update({ texts: { ...draft.texts, [c.key]: v } })}
                                error={errors[c.key]}
                            />
                        ) : isYesNo(c) ? (
                            <YesNoChoice
                                key={c.key}
                                name={c.key}
                                legend={c.label}
                                description={c.description}
                                allowNotObserved={c.allowNotObserved}
                                value={draft.answers[c.key]}
                                onChange={(v) => update({ answers: { ...draft.answers, [c.key]: v } })}
                                error={errors[c.key]}
                            />
                        ) : (
                        <ScoreChoice
                            key={c.key}
                            name={c.key}
                            allowNotObserved={c.allowNotObserved}
                            legend={c.label}
                            description={c.description}
                            lowLabel={c.lowLabel}
                            highLabel={c.highLabel}
                            value={draft.scores[c.key]}
                            onChange={(v) => update({ scores: { ...draft.scores, [c.key]: v } })}
                            error={errors[c.key]}
                        />
                        )
                    )}
                </section>

                <StarChoice value={draft.overall} onChange={(v) => update({ overall: v })} error={errors.overall} />

                <div className="field">
                    <label htmlFor="feedback">Please provide any additional comments and feedback to the presenter.</label>
                    <p className="field__hint" id="feedback-hint">
                        Be respectful and specific, and leave out personal information. {LIMITS.feedback.min}–{LIMITS.feedback.max} characters.
                    </p>
                    <textarea
                        id="feedback"
                        className="textarea"
                        value={draft.feedback}
                        onChange={(e) => update({ feedback: e.target.value })}
                        aria-invalid={!!errors.feedback || undefined}
                        aria-describedby={`feedback-hint feedback-count${errors.feedback ? ' feedback-error' : ''}`}
                        rows={5}
                    />
                    <p
                        id="feedback-count"
                        className={`small ${feedbackLength > LIMITS.feedback.max ? 'error-text' : 'muted'}`}
                        aria-live="polite"
                    >
                        {feedbackLength} / {LIMITS.feedback.max}
                    </p>
                    {errors.feedback && (
                        <p className="error-text small" id="feedback-error">
                            {errors.feedback}
                        </p>
                    )}
                </div>

                {selected && (
                    <p className="review__confirm">
                        Submitting a review of <strong>{labels.get(selected.id)}</strong>
                    </p>
                )}

                {submitError && (
                    <p className="notice notice--danger" role="alert">
                        {submitError}
                    </p>
                )}

                <button type="submit" className="btn btn-block" disabled={sending || closed || invalidInvite}>
                    {sending ? 'Sending…' : 'Submit review'}
                </button>
                <button
                    type="button"
                    className="btn btn-ghost btn-block"
                    disabled={sending}
                    onClick={() => setStep('presenters')}
                >
                    Exit review
                </button>
                <p className="small muted" role="status" aria-live="polite">
                    {sending && phase.slow && 'Still sending: keep this page open. It will finish when your connection returns.'}
                </p>
            </form>
        </main>
    );
}

/** Error summary links: scroll to the field and focus its first control (not the hash router). */
function focusField(id: string) {
    const el = document.getElementById(id);
    if (!el) return;
    el.scrollIntoView({ block: 'center' });
    const control = el.matches('input, select, textarea') ? el : el.querySelector<HTMLElement>('input, select, textarea');
    (control ?? el).focus({ preventScroll: true });
}

function Brand() {
    return (
        <div className="review__brand">
            <img className="brand__logo" src="/images/neumont-logo.png" alt="Neumont University" />
            <div className="review__brand-mode">
                <ColorModeToggle />
            </div>
        </div>
    );
}

function SessionLogo({ imageUrl, title }: { imageUrl?: string; title: string }) {
    if (!imageUrl) return null;
    return <img className="review__session-image" src={imageUrl} alt={`Session logo for ${title}`} />;
}

function ReviewIntro() {
    return (
        <main className="review-intro" role="status">
            <div className="review-intro__stage">
                <span className="review-intro__ring" aria-hidden="true" />
                <span className="review-intro__ring" aria-hidden="true" />
                <span className="review-intro__ring" aria-hidden="true" />
                <img src="/images/neumont-n-logo.png" alt="Neumont" className="review-intro__logo" />
            </div>
            <span className="visually-hidden">Preparing your review.</span>
        </main>
    );
}

/**
 * The presenter's own project link. Shows the address itself (so nobody is fooled by link text),
 * opens in a new tab so the review in progress stays put, and passes no referrer.
 */
export function ProjectLink({ url }: { url: string }) {
    const shown = url.replace(/^https:\/\//, '').replace(/\/$/, '');
    return (
        <p className="review__presenter-link small">
            <a href={url} target="_blank" rel="noopener noreferrer nofollow ugc">
                {shown}
                <span className="visually-hidden"> (project link, opens in a new tab)</span>
            </a>
            <span aria-hidden="true"> ↗</span>
        </p>
    );
}
