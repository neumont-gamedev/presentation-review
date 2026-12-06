import { useMemo, useState } from 'react';
import { PresenterPicture } from '../../components/Avatar';
import { CopyButton } from '../../components/CopyButton';
import { Distribution } from '../../components/Distribution';
import { FeedbackView } from '../../components/FeedbackView';
import { Loading } from '../../components/Loading';
import { usePresenters, usePublications, useSession } from '../../data/live';
import { isText, isYesNo, sessionRubric } from '../../data/rubric';
import { EXPIRY_CHOICES, moderateReview, publishFeedback, revokeFeedbackLink, rotateFeedbackLink, StaleResultsError } from '../../data/store';
import { textError } from '../../data/validation';
import { formatMean, formatPercentYes, isYesNoSuppressed, isCriterionSuppressed, publishEligibility, summarize } from '../../results/aggregate';
import { buildSnapshot } from '../../results/snapshot';
import type { Presenter, Publication, Review, Session } from '../../types';
import { presenterLabels } from '../ReviewPage';
import type { Me } from './InstructorApp';
import { publicationStatus, PublicationPill, useSessionReviews } from './results';
import { Crumbs, errorMessage, feedbackUrl, formatDateTime, formatDay } from './shared';

const PAGE_SIZE = 25;

/** #/instructor/session/<id>/presenter/<pid>: reviews, moderation, preview and publication. */
export function PresenterResultsPage({ me, sessionId, presenterId }: { me: Me; sessionId: string; presenterId: string }) {
    const session = useSession(sessionId);
    const presenters = usePresenters(sessionId);
    const publications = usePublications(sessionId);
    const data = useSessionReviews(session);
    const [page, setPage] = useState(0);

    const presenter = presenters?.find((p) => p.id === presenterId);
    const reviews = useMemo(() => data.reviews?.filter((r) => r.presenterId === presenterId) ?? [], [data.reviews, presenterId]);

    if (session === undefined || presenters === undefined) return <Loading />;
    if (session === null) return <p className="console__error">That session doesn&apos;t exist, or it isn&apos;t yours.</p>;
    if (!presenter) return <p className="console__error">That presenter isn&apos;t in this session.</p>;

    const label = presenterLabels(presenters).get(presenter.id) ?? presenter.displayName;
    const summary = summarize(reviews, sessionRubric(session).criteria);
    const pub = publications?.find((p) => p.presenterId === presenterId);
    const pages = Math.max(1, Math.ceil(reviews.length / PAGE_SIZE));
    const shown = reviews.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);
    const stale = data.revision !== undefined && data.revision !== session.resultsRevision;

    return (
        <>
            <Crumbs
                items={[
                    { href: '#/instructor', label: 'Sessions' },
                    { href: `#/instructor/session/${sessionId}`, label: session.title },
                    { href: `#/instructor/session/${sessionId}/results`, label: 'Results' },
                    { label: presenter.displayName },
                ]}
            />
            <div className="spread">
                <div className="row" style={{ flexWrap: 'nowrap' }}>
                    <PresenterPicture presenter={presenter} size={56} />
                    <div>
                        <h1 className="console__title">{label}</h1>
                        {!presenter.active && <p className="muted small">Inactive: hidden from reviewers</p>}
                    </div>
                </div>
                <div className="row">
                    <span className="muted small" role="status">
                        {data.loading ? 'Refreshing…' : data.loadedAt ? `Updated ${formatDateTime(data.loadedAt)}` : ''}
                    </span>
                    <button className="btn btn-small" onClick={data.refresh} disabled={data.loading}>
                        Refresh
                    </button>
                </div>
            </div>
            {stale && <p className="notice notice--warning">Results changed since this page loaded. Refresh to see the latest.</p>}
            {data.error && <p className="console__error">{data.error}</p>}

            {!data.reviews ? (
                <Loading />
            ) : (
                <>
                    <SummarySection summary={summary} />
                    <PublishSection
                        session={session}
                        presenter={presenter}
                        reviews={reviews}
                        allReviews={data.reviews}
                        revision={data.revision!}
                        pub={pub}
                        stale={stale}
                    />
                    <section className="stack" aria-labelledby="reviews-heading">
                        <h2 id="reviews-heading">
                            Individual reviews ({reviews.length}
                            {summary.excludedCount > 0 ? `, ${summary.excludedCount} excluded` : ''})
                        </h2>
                        <p className="console__muted small">
                            Reviews are anonymous and final. You can hide a comment (its scores still count) or exclude a whole
                            review. Reasons are private to you.
                        </p>
                        {reviews.length === 0 ? (
                            <p className="muted">No reviews yet.</p>
                        ) : (
                            <ul className="list">
                                {shown.map((r, i) => (
                                    <ReviewItem key={r.id} me={me} session={session} review={r} number={page * PAGE_SIZE + i + 1} />
                                ))}
                            </ul>
                        )}
                        {pages > 1 && (
                            <nav className="row" aria-label="Review pages">
                                <button className="btn btn-ghost btn-small" disabled={page === 0} onClick={() => setPage(page - 1)}>
                                    Previous
                                </button>
                                <span className="small">
                                    Page {page + 1} of {pages}
                                </span>
                                <button className="btn btn-ghost btn-small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>
                                    Next
                                </button>
                            </nav>
                        )}
                    </section>
                </>
            )}
        </>
    );
}

function SummarySection({ summary }: { summary: ReturnType<typeof summarize> }) {
    return (
        <section className="card stack" aria-labelledby="summary-heading">
            <h2 id="summary-heading">Summary</h2>
            <p className="muted small">
                {summary.includedCount} included {summary.includedCount === 1 ? 'review' : 'reviews'}
                {summary.excludedCount > 0 && `, ${summary.excludedCount} excluded`}
                {summary.hiddenCommentCount > 0 && `, ${summary.hiddenCommentCount} hidden ${summary.hiddenCommentCount === 1 ? 'comment' : 'comments'}`}.
            </p>
            <div className="table-wrap">
                <table className="table">
                    <thead>
                        <tr>
                            <th scope="col">Criterion</th>
                            <th scope="col" className="num">
                                Mean
                            </th>
                            <th scope="col" className="num">
                                Scores
                            </th>
                            <th scope="col" className="num">
                                Not observed
                            </th>
                            <th scope="col">Distribution</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <th scope="row">Overall ★</th>
                            <td className="num">{formatMean(summary.overall.mean)}</td>
                            <td className="num">{summary.includedCount}</td>
                            <td className="num">—</td>
                            <td>
                                <Distribution counts={summary.overall.distribution} label="Overall stars" />
                            </td>
                        </tr>
                        {summary.criteria.map((c) => (
                            <tr key={c.key}>
                                <th scope="row">
                                    {c.label}
                                    {c.lowLabel && (
                                        <span className="muted small" style={{ display: 'block', fontWeight: 400 }}>
                                            1 = {c.lowLabel} · 5 = {c.highLabel}
                                        </span>
                                    )}
                                    {isCriterionSuppressed(c) && summary.includedCount > 0 && (
                                        <span className="muted small" style={{ display: 'block', fontWeight: 400 }}>
                                            Hidden from presenter (fewer than 3 scores)
                                        </span>
                                    )}
                                </th>
                                <td className="num">{formatMean(c.mean)}</td>
                                <td className="num">{c.numericCount}</td>
                                <td className="num">{c.notObservedCount}</td>
                                <td>
                                    <Distribution counts={c.distribution} label={c.label} />
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
            {summary.yesNo.length > 0 && (
                <div className="table-wrap">
                    <table className="table">
                        <caption className="visually-hidden">Yes/no questions</caption>
                        <thead>
                            <tr>
                                <th scope="col">Yes/no question</th>
                                <th scope="col" className="num">
                                    % yes
                                </th>
                                <th scope="col" className="num">
                                    Yes
                                </th>
                                <th scope="col" className="num">
                                    No
                                </th>
                                <th scope="col" className="num">
                                    Not observed
                                </th>
                            </tr>
                        </thead>
                        <tbody>
                            {summary.yesNo.map((q) => (
                                <tr key={q.key}>
                                    <th scope="row">
                                        {q.label}
                                        {isYesNoSuppressed(q) && summary.includedCount > 0 && (
                                            <span className="muted small" style={{ display: 'block', fontWeight: 400 }}>
                                                Hidden from presenter (fewer than 3 answers)
                                            </span>
                                        )}
                                    </th>
                                    <td className="num">{formatPercentYes(q.percentYes)}</td>
                                    <td className="num">{q.yes}</td>
                                    <td className="num">{q.no}</td>
                                    <td className="num">{q.notObservedCount}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </section>
    );
}

function PublishSection({
    session,
    presenter,
    reviews,
    allReviews,
    revision,
    pub,
    stale,
}: {
    session: Session;
    presenter: Presenter;
    reviews: Review[];
    allReviews: Review[];
    revision: number;
    pub: Publication | undefined;
    stale: boolean;
}) {
    const [expiryDays, setExpiryDays] = useState<number>(30);
    const [showPreview, setShowPreview] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    /** The raw link, shown only right after it's made. */
    const [freshLink, setFreshLink] = useState<string | null>(null);

    const status = publicationStatus(pub, session, presenter, allReviews);
    const criteria = sessionRubric(session).criteria;
    const eligibility = publishEligibility(summarize(reviews, criteria));
    const preview = useMemo(() => {
        if (!eligibility.ok) return null;
        return buildSnapshot({
            sessionTitle: session.title,
            presenterName: presenter.displayName,
            projectTitle: presenter.projectTitle,
            reviews,
            criteria,
            publishedAt: Date.now(),
        });
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [eligibility.ok, reviews, session.title, session.rubric, presenter.displayName, presenter.projectTitle]);

    const run = async (action: () => Promise<string | null | void>) => {
        setBusy(true);
        setError(null);
        try {
            const token = await action();
            if (token) setFreshLink(feedbackUrl(token));
        } catch (e) {
            setError(e instanceof StaleResultsError ? e.message : errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    const publish = () => run(() => publishFeedback({ session, presenter, reviews, revision, expiryDays }));
    const rotate = () =>
        pub &&
        window.confirm('Make a new link? The current link stops working immediately.') &&
        run(() => rotateFeedbackLink(session.id, pub, expiryDays));
    const revoke = () =>
        pub &&
        window.confirm(`Revoke ${presenter.displayName}'s feedback link? It stops working immediately.`) &&
        run(async () => {
            await revokeFeedbackLink(session.id, pub);
            setFreshLink(null);
        });

    const hasLiveLink = !!pub?.linkHash;

    return (
        <section className="card stack" aria-labelledby="publish-heading">
            <div className="spread">
                <h2 id="publish-heading">Presenter feedback</h2>
                <PublicationPill status={status} />
            </div>

            {pub && (
                <p className="small">
                    Last published {formatDateTime(pub.publishedAt)} with {pub.snapshot.includedCount} reviews.
                    {hasLiveLink && ` Link expires ${formatDay(pub.expiresAt)}.`}
                    {!hasLiveLink && pub.revokedAt && ` Link revoked ${formatDateTime(pub.revokedAt)}.`}
                </p>
            )}

            {status.kind === 'changed' && (
                <div className="notice notice--warning stack" style={{ gap: 8 }} role="status">
                    <p>
                        <strong>Changes since publication.</strong> New reviews, moderation or renaming aren&apos;t in the published
                        feedback. Republish to update it, or revoke the link if the published content shouldn&apos;t be seen.
                    </p>
                    <div className="row">
                        <button className="btn btn-danger btn-small" onClick={revoke} disabled={busy}>
                            Revoke now
                        </button>
                    </div>
                </div>
            )}
            {status.kind === 'expired' && <p className="notice notice--warning">The link has expired. Make a new link to share it again.</p>}

            {!eligibility.ok ? (
                <p className="notice">{eligibility.reason} Presenters only see results with enough reviews to protect reviewers.</p>
            ) : (
                <>
                    <div className="row">
                        {!hasLiveLink && (
                            <label className="row small" style={{ gap: 6 }}>
                                Link expires after
                                <select className="select" style={{ width: 'auto', minHeight: 36 }} value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))}>
                                    {EXPIRY_CHOICES.map((d) => (
                                        <option key={d} value={d}>
                                            {d} days
                                        </option>
                                    ))}
                                </select>
                            </label>
                        )}
                        <button className="btn btn-ghost btn-small" onClick={() => setShowPreview(!showPreview)} aria-expanded={showPreview}>
                            {showPreview ? 'Hide preview' : 'Preview what the presenter sees'}
                        </button>
                        <button className="btn btn-small" onClick={publish} disabled={busy || stale}>
                            {busy ? 'Working…' : hasLiveLink ? 'Republish' : 'Publish'}
                        </button>
                    </div>
                    {stale && <p className="small error-text">Refresh before publishing so you publish the latest results.</p>}
                    {showPreview && preview && (
                        <div className="preview" aria-label="Preview">
                            <p className="muted small" style={{ marginBottom: 10 }}>
                                Preview. Comment order is shuffled again when you publish.
                            </p>
                            <FeedbackView snapshot={preview} />
                        </div>
                    )}
                </>
            )}

            {freshLink && (
                <div className="notice notice--success stack" style={{ gap: 8 }}>
                    <p>
                        <strong>Send this private link to {presenter.displayName}</strong> using your usual school tools. It&apos;s shown
                        only now. If you lose it, make a new link.
                    </p>
                    <CopyButton text={freshLink} />
                    <p className="small">Anyone the link is forwarded to can read this feedback.</p>
                </div>
            )}

            {hasLiveLink && (
                <div className="row">
                    <label className="row small" style={{ gap: 6 }}>
                        New link expires after
                        <select className="select" style={{ width: 'auto', minHeight: 36 }} value={expiryDays} onChange={(e) => setExpiryDays(Number(e.target.value))}>
                            {EXPIRY_CHOICES.map((d) => (
                                <option key={d} value={d}>
                                    {d} days
                                </option>
                            ))}
                        </select>
                    </label>
                    <button className="btn btn-ghost btn-small" onClick={rotate} disabled={busy}>
                        Make a new link
                    </button>
                    <button className="btn btn-danger btn-ghost btn-small" onClick={revoke} disabled={busy}>
                        Revoke link
                    </button>
                </div>
            )}
            {error && (
                <p className="console__error" role="alert">
                    {error}
                </p>
            )}
        </section>
    );
}

function ReviewItem({ me, session, review: r, number }: { me: Me; session: Session; review: Review; number: number }) {
    const [editing, setEditing] = useState<null | 'hide' | 'exclude'>(null);
    const [reason, setReason] = useState('');
    const [error, setError] = useState<string | null>(null);
    const m = r.moderation;
    const hidden = !!m?.commentHidden;
    const excluded = !!m?.excluded;
    // "Hide comment" also hides the review's short answers.
    const textQs = sessionRubric(session).criteria.filter(isText);
    const writing = textQs.length > 0 ? 'written answers' : 'comment';

    const apply = async (next: { commentHidden: boolean; excluded: boolean }, newReason?: string) => {
        setError(null);
        try {
            // Keep a reason while anything is still hidden/excluded; clear it once fully restored.
            const keep = next.commentHidden || next.excluded;
            await moderateReview(session.id, r.id, me.uid, { ...next, reason: keep ? (newReason ?? m?.reason ?? '') : '' });
            setEditing(null);
            setReason('');
        } catch (e) {
            setError(errorMessage(e));
        }
    };

    const reasonError = textError(reason, 'moderationReason', 'A reason');

    return (
        <li className={`card review-item${excluded ? ' review-item--excluded' : ''}`}>
            <div className="spread">
                <h3>
                    Review {number}
                    {excluded && <span className="pill pill--closed" style={{ marginLeft: 8 }}>Excluded</span>}
                    {hidden && !excluded && <span className="pill pill--draft" style={{ marginLeft: 8 }}>{textQs.length > 0 ? 'Written answers hidden' : 'Comment hidden'}</span>}
                </h3>
                <span className="muted small">{formatDateTime(r.createdAt)}</span>
            </div>
            <p>
                <strong>Overall:</strong>{' '}
                <span aria-hidden="true">
                    <span style={{ color: 'var(--star)' }}>{'★'.repeat(r.overall)}</span>
                    <span style={{ color: 'var(--star-empty)' }}>{'☆'.repeat(5 - r.overall)}</span>
                </span>{' '}
                {r.overall}/5
            </p>
            <div className="review-item__scores">
                {sessionRubric(session).criteria.filter((c) => !isText(c)).map((c) => {
                    const a = r.answers?.[c.key];
                    const value = isYesNo(c) ? (a === true ? 'Yes' : a === false ? 'No' : 'N/O') : (r.scores[c.key] ?? 'N/O');
                    return (
                        <span key={c.key} className="pill" title={c.label}>
                            {c.label.split(' ').slice(0, isYesNo(c) ? 3 : 1).join(' ')}: {value}
                        </span>
                    );
                })}
            </div>
            {/* Plain text: never rendered as HTML. */}
            <p className={`review-item__text${hidden || excluded ? ' review-item__text--hidden' : ''}`}>{r.feedback}</p>
            {textQs.map((c) =>
                r.texts?.[c.key] ? (
                    <div key={c.key} className="review-item__short">
                        <p className="small muted">{c.label}</p>
                        <p className={`review-item__text${hidden || excluded ? ' review-item__text--hidden' : ''}`}>{r.texts[c.key]}</p>
                    </div>
                ) : null
            )}
            {m && (hidden || excluded) && m.reason && (
                <p className="small muted">
                    Private reason: {m.reason} ({formatDateTime(m.updatedAt)})
                </p>
            )}

            {editing ? (
                <form
                    className="stack"
                    style={{ gap: 8 }}
                    onSubmit={(e) => {
                        e.preventDefault();
                        if (reasonError) return;
                        apply(editing === 'hide' ? { commentHidden: true, excluded } : { commentHidden: hidden, excluded: true }, reason);
                    }}
                >
                    <div className="field">
                        <label htmlFor={`reason-${r.id}`}>
                            Reason for {editing === 'hide' ? `hiding ${textQs.length > 0 ? 'these written answers' : 'this comment'}` : 'excluding this review'} (private)
                        </label>
                        <input id={`reason-${r.id}`} className="input" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
                    </div>
                    <div className="row">
                        <button className="btn btn-small" type="submit" disabled={!!reasonError}>
                            {editing === 'hide' ? `Hide ${writing}` : 'Exclude review'}
                        </button>
                        <button className="btn btn-ghost btn-small" type="button" onClick={() => setEditing(null)}>
                            Cancel
                        </button>
                    </div>
                </form>
            ) : (
                <div className="row">
                    {hidden ? (
                        <button className="link-button" onClick={() => apply({ commentHidden: false, excluded })}>
                            Show {writing} again
                        </button>
                    ) : (
                        <button className="link-button" onClick={() => setEditing('hide')}>
                            Hide {writing}
                        </button>
                    )}
                    {excluded ? (
                        <button className="link-button" onClick={() => apply({ commentHidden: hidden, excluded: false })}>
                            Include review again
                        </button>
                    ) : (
                        <button className="link-button link-button--danger" onClick={() => setEditing('exclude')}>
                            Exclude review
                        </button>
                    )}
                </div>
            )}
            {error && <p className="console__error">{error}</p>}
        </li>
    );
}
