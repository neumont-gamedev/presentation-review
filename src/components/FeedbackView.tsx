import { formatMean, formatPercentYes } from '../results/aggregate';
import type { FeedbackSnapshot } from '../types';
import { Distribution } from './Distribution';
import './FeedbackView.css';

function formatDate(ms: number): string {
    const d = new Date(ms);
    const tz = Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
        .formatToParts(d)
        .find((p) => p.type === 'timeZoneName')?.value;
    return `${d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}${tz ? ` ${tz}` : ''}`;
}

/** A presenter's published feedback. Used by the presenter page and the instructor's preview, so they match. */
export function FeedbackView({ snapshot }: { snapshot: FeedbackSnapshot }) {
    const s = snapshot;
    return (
        <article className="feedback stack">
            <header className="stack" style={{ gap: 4 }}>
                <p className="muted small">{s.sessionTitle}</p>
                <h1>{s.presenterName}</h1>
                {s.projectTitle && <p className="feedback__project">{s.projectTitle}</p>}
                <p className="muted small">
                    Published {formatDate(s.publishedAt)} · Based on {s.includedCount} {s.includedCount === 1 ? 'review' : 'reviews'}
                </p>
            </header>

            <section className="card feedback__overall" aria-labelledby="fb-overall">
                <div>
                    <h2 id="fb-overall">Overall rating</h2>
                    <p className="feedback__big">
                        <span className="feedback__star" aria-hidden="true">
                            ★
                        </span>{' '}
                        {formatMean(s.overall.mean)} <span className="muted small">out of 5</span>
                    </p>
                </div>
                <Distribution counts={s.overall.distribution} label="Overall stars" />
            </section>

            <section className="stack" aria-labelledby="fb-criteria">
                <h2 id="fb-criteria">Rubric</h2>
                {s.criteria.some((c) => !c.lowLabel) && (
                    <p className="muted small">
                        1 = Needs substantial improvement · 3 = Meets expectations · 5 = Excellent
                        {s.criteria.some((c) => c.lowLabel) ? ', unless a question shows its own labels' : ''}
                    </p>
                )}
                <ul className="feedback__criteria">
                    {s.criteria.map((c) => (
                        <li key={c.key} className="card feedback__criterion">
                            <div className="stack" style={{ gap: 2 }}>
                                <h3>{c.label}</h3>
                                <p className="muted small">{c.description}</p>
                                {c.lowLabel && (
                                    <p className="muted small">
                                        1 = {c.lowLabel} · 5 = {c.highLabel}
                                    </p>
                                )}
                            </div>
                            {c.suppressed ? (
                                <p className="feedback__insufficient">Insufficient responses</p>
                            ) : (
                                <div className="feedback__score">
                                    <p>
                                        <span className="feedback__mean">{formatMean(c.mean)}</span>
                                        <span className="muted small">
                                            {' '}
                                            · {c.numericCount} {c.numericCount === 1 ? 'score' : 'scores'}
                                            {c.notObservedCount ? `, ${c.notObservedCount} not observed` : ''}
                                        </span>
                                    </p>
                                    <Distribution counts={c.distribution!} label={c.label} />
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            </section>

            {s.yesNo && s.yesNo.length > 0 && (
                <section className="stack" aria-labelledby="fb-yesno">
                    <h2 id="fb-yesno">Yes / no questions</h2>
                    <ul className="feedback__criteria">
                        {s.yesNo.map((q) => (
                            <li key={q.key} className="card feedback__criterion">
                                <div className="stack" style={{ gap: 2 }}>
                                    <h3>{q.label}</h3>
                                    {q.description && <p className="muted small">{q.description}</p>}
                                </div>
                                {q.suppressed ? (
                                    <p className="feedback__insufficient">Insufficient responses</p>
                                ) : (
                                    <div className="feedback__score">
                                        <p>
                                            <span className="feedback__mean">{formatPercentYes(q.percentYes)}</span>
                                            <span className="muted small">
                                                {' '}
                                                · {q.yes} yes, {q.no} no
                                                {q.notObservedCount ? `, ${q.notObservedCount} not observed` : ''}
                                            </span>
                                        </p>
                                        <div
                                            className="feedback__yesbar"
                                            role="img"
                                            aria-label={`${q.yes} yes and ${q.no} no`}
                                        >
                                            <span style={{ width: `${q.percentYes ?? 0}%` }} />
                                        </div>
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            {s.texts && s.texts.length > 0 && (
                <section className="stack" aria-labelledby="fb-texts">
                    <h2 id="fb-texts">Short answers</h2>
                    {s.texts.map((q) => (
                        <div key={q.key} className="stack" style={{ gap: 6 }}>
                            <div className="stack" style={{ gap: 2 }}>
                                <h3>{q.label}</h3>
                                {q.description && <p className="muted small">{q.description}</p>}
                            </div>
                            {q.answers.length === 0 ? (
                                <p className="muted small">No answers to show.</p>
                            ) : (
                                <ul className="feedback__comments">
                                    {/* Plain text only: never rendered as HTML or Markdown. */}
                                    {q.answers.map((answer, i) => (
                                        <li key={i} className="card">
                                            {answer}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ))}
                </section>
            )}

            <section className="stack" aria-labelledby="fb-comments">
                <h2 id="fb-comments">Comments</h2>
                {s.comments.length === 0 ? (
                    <p className="muted">No written comments to show.</p>
                ) : (
                    <ul className="feedback__comments">
                        {/* Plain text only: never rendered as HTML or Markdown. */}
                        {s.comments.map((c, i) => (
                            <li key={i} className="card">
                                {c}
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </article>
    );
}
