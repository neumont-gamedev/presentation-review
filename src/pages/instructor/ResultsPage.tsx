import { Loading } from '../../components/Loading';
import { usePresenters, usePublications, useSession } from '../../data/live';
import { isText, isYesNo, sessionRubric } from '../../data/rubric';
import { formatMean, formatPercentYes, summarize } from '../../results/aggregate';
import { presenterLabels } from '../ReviewPage';
import { publicationStatus, PublicationPill, useSessionReviews } from './results';
import { Crumbs, formatDateTime, StateBadge } from './shared';

/** #/instructor/session/<id>/results: counts and means per presenter. Instructor sees everything immediately. */
export function ResultsPage({ sessionId }: { sessionId: string }) {
    const session = useSession(sessionId);
    const presenters = usePresenters(sessionId);
    const publications = usePublications(sessionId);
    const { reviews, loading, error, refresh, loadedAt, revision } = useSessionReviews(session);

    if (session === undefined || presenters === undefined) return <Loading />;
    if (session === null) return <p className="console__error">That session doesn&apos;t exist, or it isn&apos;t yours.</p>;

    const labels = presenterLabels(presenters);
    const criteria = sessionRubric(session).criteria.filter((c) => !isText(c)); // short answers: on each presenter's page
    const stale = revision !== undefined && revision !== session.resultsRevision;

    return (
        <>
            <Crumbs
                items={[
                    { href: '#/instructor', label: 'Sessions' },
                    { href: `#/instructor/session/${sessionId}`, label: session.title },
                    { label: 'Results' },
                ]}
            />
            <div className="spread">
                <div className="row">
                    <h1 className="console__title">Results</h1>
                    <StateBadge state={session.state} />
                </div>
                <div className="row">
                    <span className="muted small" role="status">
                        {loading ? 'Refreshing…' : loadedAt ? `Updated ${formatDateTime(loadedAt)}` : ''}
                    </span>
                    <button className="btn btn-small" onClick={refresh} disabled={loading}>
                        Refresh
                    </button>
                </div>
            </div>
            {stale && <p className="notice notice--warning">Results changed since this page loaded. Refresh to see the latest.</p>}
            {error && <p className="console__error">{error}</p>}
            {!reviews ? (
                <Loading />
            ) : (
                <>
                    <p className="console__muted">
                        {reviews.length} {reviews.length === 1 ? 'review' : 'reviews'} from {new Set(reviews.map((r) => r.participantUid)).size}{' '}
                        browsers. Means ignore Not observed and excluded reviews. Presenters see nothing until you publish.
                    </p>
                    {presenters.length === 0 ? (
                        <p className="muted">No presenters in this session.</p>
                    ) : (
                        <div className="table-wrap">
                            <table className="table">
                                <caption className="visually-hidden">Results by presenter</caption>
                                <thead>
                                    <tr>
                                        <th scope="col">Presenter</th>
                                        <th scope="col" className="num">
                                            Reviews
                                        </th>
                                        <th scope="col" className="num">
                                            Overall ★
                                        </th>
                                        {criteria.map((c) => (
                                            <th key={c.key} scope="col" className="num" title={c.label}>
                                                {c.label.split(' ')[0]}
                                            </th>
                                        ))}
                                        <th scope="col">Feedback</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {presenters.map((p) => {
                                        const mine = reviews.filter((r) => r.presenterId === p.id);
                                        const s = summarize(mine, criteria);
                                        const status = publicationStatus(publications?.find((x) => x.presenterId === p.id), session, p, reviews);
                                        return (
                                            <tr key={p.id}>
                                                <th scope="row">
                                                    <a href={`#/instructor/session/${sessionId}/presenter/${p.id}`}>{labels.get(p.id)}</a>
                                                    {!p.active && <span className="muted small"> (inactive)</span>}
                                                </th>
                                                <td className="num">
                                                    {s.includedCount}
                                                    {s.excludedCount > 0 && <span className="muted small"> (+{s.excludedCount} excl.)</span>}
                                                </td>
                                                <td className="num">{formatMean(s.overall.mean)}</td>
                                                {criteria.map((c) => {
                                                    if (isYesNo(c)) {
                                                        const q = s.yesNo.find((x) => x.key === c.key)!;
                                                        return (
                                                            <td key={c.key} className="num">
                                                                {q.percentYes === null ? '—' : formatPercentYes(q.percentYes)}
                                                            </td>
                                                        );
                                                    }
                                                    return (
                                                        <td key={c.key} className="num">
                                                            {formatMean(s.criteria.find((x) => x.key === c.key)!.mean)}
                                                        </td>
                                                    );
                                                })}
                                                <td>
                                                    <PublicationPill status={status} />
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
                </>
            )}
        </>
    );
}
