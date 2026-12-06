// #/instructor/templates: the instructor's own review templates and question bank (stage 2).
// Templates hold copies of their questions, as sessions do, so editing or deleting a question or
// template never changes a template or session that already uses it.
import { useState } from 'react';
import { navigate } from '../../App';
import { Loading } from '../../components/Loading';
import { useMyQuestions, useMyTemplates } from '../../data/live';
import {
    ANCHORS,
    cleanCriterion,
    criterionProblem,
    isBankKey,
    hasCustomEnds,
    isRating,
    isText,
    MAX_CRITERIA,
    MAX_TEXT_QUESTIONS,
    requiredLabel,
    textQuestions,
    typeLabel,
    newQuestionKey,
    QUESTION_BANK,
    ratingQuestions,
    scaleEnds,
    TEMPLATES,
    templateProblem,
    type BankQuestion,
    type Criterion,
    type QuestionType,
    type RubricTemplate,
} from '../../data/rubric';
import { deleteQuestion, deleteTemplate, saveQuestion, saveTemplate } from '../../data/store';
import { LIMITS, textError } from '../../data/validation';
import type { Me } from './InstructorApp';
import { RubricQuestions } from './RubricPicker';
import { Crumbs, errorMessage } from './shared';

// ---------- List ----------

export function TemplatesPage({ me }: { me: Me }) {
    const mine = useMyTemplates(me.uid);
    const questions = useMyQuestions(me.uid);
    const [error, setError] = useState<string | null>(null);

    if (mine === undefined || questions === undefined) return <Loading />;

    const remove = async (t: RubricTemplate) => {
        if (!window.confirm(`Delete the template “${t.name}”? Sessions that already use it keep their questions.`)) return;
        setError(null);
        await deleteTemplate(t.templateId).catch((e) => setError(errorMessage(e)));
    };

    return (
        <>
            <h1 className="console__title">Review questions</h1>
            <p className="console__muted">
                Choose a template when you create a session. Every review also has the overall stars and a written comment. A session
                keeps its own copy of the questions, so changing a template here never changes a session or its reviews.
            </p>
            {error && (
                <p className="console__error" role="alert">
                    {error}
                </p>
            )}

            <section className="card stack" aria-labelledby="mine-heading">
                <div className="spread">
                    <h2 id="mine-heading">Your templates</h2>
                    <a className="btn btn-small" href="#/instructor/templates/new">
                        New template
                    </a>
                </div>
                {mine.length === 0 ? (
                    <p className="muted">None yet. Start from scratch, or copy a built-in template below and change it.</p>
                ) : (
                    <ul className="list">
                        {mine.map((t) => (
                            <li key={t.templateId} className="card list__item">
                                <div className="list__main" style={{ display: 'block' }}>
                                    <a className="list__title" href={`#/instructor/templates/${t.templateId}`}>
                                        {t.name}
                                    </a>
                                    <p className="console__muted small">
                                        {t.criteria.length} questions, at least {t.minNumeric} scored{t.summary ? ` · ${t.summary}` : ''}
                                    </p>
                                </div>
                                <div className="row">
                                    <a className="btn btn-ghost btn-small" href={`#/instructor/templates/${t.templateId}`}>
                                        Edit
                                    </a>
                                    <a className="btn btn-ghost btn-small" href={`#/instructor/templates/new/${t.templateId}`}>
                                        Copy
                                    </a>
                                    <button className="btn btn-danger btn-ghost btn-small" onClick={() => remove(t)} aria-label={`Delete ${t.name}`}>
                                        Delete
                                    </button>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="card stack" aria-labelledby="builtin-heading">
                <h2 id="builtin-heading">Built-in templates</h2>
                <p className="console__muted small">These can&apos;t be changed. Copy one to make your own version.</p>
                <ul className="list">
                    {TEMPLATES.map((t) => (
                        <li key={t.templateId} className="card list__item">
                            <details className="list__main" style={{ display: 'block' }}>
                                <summary className="list__title" style={{ cursor: 'pointer' }}>
                                    {t.name}
                                </summary>
                                <p className="console__muted small">{t.summary}</p>
                                <RubricQuestions rubric={t} />
                            </details>
                            <a className="btn btn-ghost btn-small" href={`#/instructor/templates/new/${t.templateId}`}>
                                Copy
                            </a>
                        </li>
                    ))}
                </ul>
            </section>

            <QuestionBankSection me={me} questions={questions} />
        </>
    );
}

function QuestionBankSection({ me, questions }: { me: Me; questions: BankQuestion[] }) {
    const [adding, setAdding] = useState(false);
    return (
        <section className="card stack" aria-labelledby="bank-heading">
            <div className="spread">
                <h2 id="bank-heading">Your question bank ({questions.length})</h2>
                {!adding && (
                    <button className="btn btn-ghost btn-small" onClick={() => setAdding(true)}>
                        New question
                    </button>
                )}
            </div>
            <p className="console__muted small">
                Questions you can add to any of your templates, alongside the built-in ones. Editing one here doesn&apos;t change templates
                that already include it.
            </p>
            {adding && (
                <QuestionForm
                    initial={{ key: newQuestionKey(), label: '', description: '', allowNotObserved: true }}
                    submitLabel="Save question"
                    onSubmit={async (q) => {
                        await saveQuestion(me.uid, q);
                        setAdding(false);
                    }}
                    onCancel={() => setAdding(false)}
                />
            )}
            {questions.length === 0 && !adding ? (
                <p className="muted">No questions of your own yet.</p>
            ) : (
                <ul className="roster">
                    {questions.map((q) => (
                        <BankRow key={q.key} me={me} question={q} />
                    ))}
                </ul>
            )}
            <BuiltInQuestions me={me} questions={questions} />
        </section>
    );
}

/** The built-in questions, each with "Edit a copy": the copy goes in the bank and replaces it in the picker. */
function BuiltInQuestions({ me, questions }: { me: Me; questions: BankQuestion[] }) {
    const [copying, setCopying] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const copies = new Map(questions.filter((q) => q.basedOn).map((q) => [q.basedOn!, q]));
    return (
        <details className="builtin-questions" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
            <summary>Built-in questions ({QUESTION_BANK.length})</summary>
            <p className="console__muted small">
                These can&apos;t be changed, but you can edit a copy. Your copy goes in your bank and takes the built-in one&apos;s place when
                you add questions to a template. Delete your copy to get the built-in one back.
            </p>
            <ul className="roster">
                {QUESTION_BANK.map((q) =>
                    copying === q.key ? (
                        <li key={q.key} className="roster__row" style={{ display: 'block' }}>
                            <QuestionForm
                                initial={{ ...q, key: newQuestionKey() }}
                                submitLabel="Save my copy"
                                onSubmit={async (changed) => {
                                    await saveQuestion(me.uid, { ...changed, basedOn: q.key });
                                    setCopying(null);
                                }}
                                onCancel={() => setCopying(null)}
                            />
                        </li>
                    ) : (
                        <li key={q.key} className="roster__row">
                            <span style={{ minWidth: 0 }}>
                                <span className="roster__name">{q.label}</span>
                                <QuestionPills q={q} />
                                {q.description && <span className="console__muted small" style={{ display: 'block' }}>{q.description}</span>}
                                {copies.has(q.key) && (
                                    <span className="console__muted small" style={{ display: 'block' }}>
                                        Replaced by your copy “{copies.get(q.key)!.label}”
                                    </span>
                                )}
                            </span>
                            {!copies.has(q.key) && (
                                <button className="link-button" onClick={() => setCopying(q.key)} aria-label={`Edit a copy of ${q.label}`}>
                                    Edit a copy
                                </button>
                            )}
                        </li>
                    )
                )}
            </ul>
        </details>
    );
}

/** Yes / No, Always scored/answered, and custom 1 and 5 labels. */
function QuestionPills({ q }: { q: Criterion }) {
    return (
        <>
            {typeLabel(q) && <span className="pill rubric-questions__pill">{typeLabel(q)}</span>}
            {!q.allowNotObserved && <span className="pill pill--draft rubric-questions__pill">{requiredLabel(q)}</span>}
            {hasCustomEnds(q) && (
                <span className="console__muted small" style={{ display: 'block' }}>
                    1 = {scaleEnds(q).low} · 5 = {scaleEnds(q).high}
                </span>
            )}
        </>
    );
}

function BankRow({ me, question: q }: { me: Me; question: BankQuestion }) {
    const [editing, setEditing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    if (editing) {
        return (
            <li className="roster__row" style={{ display: 'block' }}>
                <QuestionForm
                    initial={q}
                    submitLabel="Save"
                    onSubmit={async (changed) => {
                        await saveQuestion(me.uid, changed);
                        setEditing(false);
                    }}
                    onCancel={() => setEditing(false)}
                />
            </li>
        );
    }
    return (
        <li className="roster__row">
            <span style={{ minWidth: 0 }}>
                <span className="roster__name">{q.label}</span>
                {q.basedOn && <span className="pill rubric-questions__pill">Your copy</span>}
                <QuestionPills q={q} />
                {q.description && <span className="console__muted small" style={{ display: 'block' }}>{q.description}</span>}
                {error && <span className="console__error small">{error}</span>}
            </span>
            <span className="row" style={{ flexWrap: 'nowrap' }}>
                <button className="link-button" onClick={() => setEditing(true)} aria-label={`Edit ${q.label}`}>
                    Edit
                </button>
                <button
                    className="link-button link-button--danger"
                    onClick={() =>
                        window.confirm(`Delete “${q.label}” from your bank? Templates that include it keep their copy.`) &&
                        deleteQuestion(q.key).catch((e) => setError(errorMessage(e)))
                    }
                    aria-label={`Delete ${q.label}`}
                >
                    Delete
                </button>
            </span>
        </li>
    );
}

/** Title, description, type, what 1 and 5 mean, and "always scored" for one question. */
function QuestionForm({
    initial,
    submitLabel,
    onSubmit,
    onCancel,
    extra,
}: {
    initial: Criterion;
    submitLabel: string;
    onSubmit: (q: Criterion) => Promise<void> | void;
    onCancel: () => void;
    extra?: React.ReactNode;
}) {
    const [q, setQ] = useState(initial);
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const problem = criterionProblem(q);
    const id = (f: string) => `${f}-${initial.key}`;

    // A group, not a <form>: it's also used inside the template editor's form.
    const submit = async () => {
        setTouched(true);
        if (problem) return;
        setBusy(true);
        setError(null);
        try {
            await onSubmit(q);
        } catch (err) {
            setError(errorMessage(err));
        } finally {
            setBusy(false);
        }
    };

    return (
        <div className="stack question-form" role="group" aria-label="Question details">
            <div className="field">
                <label htmlFor={id('label')}>Question</label>
                <input
                    id={id('label')}
                    className="input"
                    value={q.label}
                    onChange={(e) => setQ({ ...q, label: e.target.value })}
                    placeholder="e.g. Meets Capstone expectations"
                    aria-invalid={(touched && !!textError(q.label, 'questionLabel', 'x')) || undefined}
                />
            </div>
            <div className="field">
                <label htmlFor={id('desc')}>Description (optional)</label>
                <input
                    id={id('desc')}
                    className="input"
                    value={q.description}
                    onChange={(e) => setQ({ ...q, description: e.target.value })}
                    placeholder="What reviewers should look for"
                />
            </div>
            <TypeSelect id={id('type')} value={q.type} onChange={(type) => setQ({ ...q, type })} />
            {isRating(q) && <EndLabels id={id('ends')} c={q} onChange={(ends) => setQ({ ...q, ...ends })} />}
            <label className="row" style={{ gap: 8, minHeight: 44 }}>
                <input
                    type="checkbox"
                    style={{ width: 20, height: 20 }}
                    checked={!q.allowNotObserved}
                    onChange={(e) => setQ({ ...q, allowNotObserved: !e.target.checked })}
                />
                {requiredLabel(q)} {isText(q) ? '(reviewers must write an answer)' : '(reviewers can’t choose “Not observed”)'}
            </label>
            {extra}
            {touched && problem && <p className="console__error small">{problem}</p>}
            {error && (
                <p className="console__error small" role="alert">
                    {error}
                </p>
            )}
            <div className="row">
                <button className="btn btn-small" type="button" onClick={submit} disabled={busy}>
                    {busy ? 'Saving…' : submitLabel}
                </button>
                <button className="btn btn-ghost btn-small" type="button" onClick={onCancel} disabled={busy}>
                    Cancel
                </button>
            </div>
        </div>
    );
}

// ---------- Editor ----------

type Draft = Pick<RubricTemplate, 'name' | 'summary' | 'criteria' | 'minNumeric'>;

/**
 * #/instructor/templates/<id> edits one of the instructor's templates; #/instructor/templates/new
 * starts empty, and #/instructor/templates/new/<id> starts as a copy of a built-in or own template.
 */
export function TemplateEditorPage({ me, templateId, copyFrom }: { me: Me; templateId?: string; copyFrom?: string }) {
    const mine = useMyTemplates(me.uid);
    const bank = useMyQuestions(me.uid);
    if (mine === undefined || bank === undefined) return <Loading />;

    let initial: Draft;
    if (templateId) {
        const t = mine.find((x) => x.templateId === templateId);
        if (!t) return <p className="console__error">That template doesn&apos;t exist, or it isn&apos;t yours.</p>;
        initial = t;
    } else {
        const source = [...TEMPLATES, ...mine].find((x) => x.templateId === copyFrom);
        initial = source
            ? { name: `${source.name} (copy)`.slice(0, LIMITS.templateName.max), summary: source.summary, criteria: source.criteria, minNumeric: source.minNumeric }
            : { name: '', summary: '', criteria: [], minNumeric: 1 };
    }
    // Remount when switching between templates.
    return <TemplateEditor key={templateId ?? `new:${copyFrom ?? ''}`} me={me} templateId={templateId} initial={initial} bank={bank} />;
}

function TemplateEditor({ me, templateId, initial, bank }: { me: Me; templateId?: string; initial: Draft; bank: BankQuestion[] }) {
    const [draft, setDraft] = useState<Draft>(() => ({ ...initial, criteria: initial.criteria.map((c) => ({ ...c })) }));
    const [touched, setTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [adding, setAdding] = useState(false);
    const [pick, setPick] = useState('');

    const problem = templateProblem(draft);
    const ratings = ratingQuestions(draft.criteria);
    const required = ratings.filter((c) => !c.allowNotObserved).length;
    const used = new Set(draft.criteria.map((c) => c.key));
    // Same wording as a question already in the template counts as "already added".
    const usedLabels = new Set(draft.criteria.map((c) => c.label.trim().toLowerCase()));
    const textFull = textQuestions(draft.criteria).length >= MAX_TEXT_QUESTIONS;
    // A built-in question the instructor has edited a copy of is offered as their copy only.
    const replaced = new Set(bank.map((q) => q.basedOn).filter(Boolean));
    const available = [...QUESTION_BANK.filter((q) => !replaced.has(q.key)), ...bank].filter((q) => !(textFull && isText(q))).filter((q) => !used.has(q.key) && !usedLabels.has(q.label.trim().toLowerCase()));
    const full = draft.criteria.length >= MAX_CRITERIA;

    const setCriteria = (criteria: Criterion[]) => {
        // Keep the minimum valid as questions come and go.
        const rated = ratingQuestions(criteria);
        const req = rated.filter((c) => !c.allowNotObserved).length;
        const minNumeric = Math.min(Math.max(draft.minNumeric, req, 1), Math.max(rated.length, 1));
        setDraft({ ...draft, criteria, minNumeric });
    };
    const move = (i: number, by: number) => {
        const next = [...draft.criteria];
        [next[i], next[i + by]] = [next[i + by], next[i]];
        setCriteria(next);
    };

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        setTouched(true);
        if (problem) return;
        setBusy(true);
        setError(null);
        try {
            await saveTemplate(me.uid, { ...draft, templateId });
            navigate('/instructor/templates');
        } catch (err) {
            setError(errorMessage(err));
            setBusy(false);
        }
    };

    return (
        <>
            <Crumbs items={[{ href: '#/instructor/templates', label: 'Review questions' }, { label: templateId ? draft.name || 'Template' : 'New template' }]} />
            <h1 className="console__title">{templateId ? 'Edit template' : 'New template'}</h1>
            <form className="stack" onSubmit={save} noValidate>
                <section className="card stack">
                    <div className="field">
                        <label htmlFor="tpl-name">Name</label>
                        <input
                            id="tpl-name"
                            className="input"
                            value={draft.name}
                            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                            placeholder="e.g. Capstone final demo"
                        />
                    </div>
                    <div className="field">
                        <label htmlFor="tpl-summary">Summary (optional)</label>
                        <p className="field__hint">Shown when you choose a template for a session.</p>
                        <input id="tpl-summary" className="input" value={draft.summary} onChange={(e) => setDraft({ ...draft, summary: e.target.value })} />
                    </div>
                    {templateId && (
                        <p className="console__muted small">Sessions that already use this template keep their own copy of its questions.</p>
                    )}
                </section>

                <section className="card stack" aria-labelledby="tpl-questions">
                    <h2 id="tpl-questions">
                        Questions ({draft.criteria.length} of at most {MAX_CRITERIA})
                    </h2>
                    {draft.criteria.length === 0 && <p className="muted">No questions yet. Add some below.</p>}
                    <ol className="list">
                        {draft.criteria.map((c, i) => (
                            <QuestionRow
                                key={c.key}
                                criterion={c}
                                index={i}
                                count={draft.criteria.length}
                                onChange={(changed) => setCriteria(draft.criteria.map((x) => (x.key === c.key ? changed : x)))}
                                onMove={(by) => move(i, by)}
                                onRemove={() => setCriteria(draft.criteria.filter((x) => x.key !== c.key))}
                            />
                        ))}
                    </ol>

                    {full ? (
                        <p className="console__muted small">That&apos;s the maximum of {MAX_CRITERIA} questions.</p>
                    ) : (
                        <div className="stack add-question">
                            <p className="console__muted small">
                                Up to {MAX_TEXT_QUESTIONS} short-answer questions
                                {textFull ? ' (reached: change one to another type to add more)' : ''}. Reviewers see them as small text boxes of up
                                to {LIMITS.shortAnswer.max} characters, and they&apos;re optional unless “Always answered”.
                            </p>
                            <div className="field">
                                <label htmlFor="tpl-pick">Add from the question bank</label>
                                <div className="row">
                                    <select id="tpl-pick" className="select" value={pick} onChange={(e) => setPick(e.target.value)} style={{ flex: '1 1 220px' }}>
                                        <option value="">Choose a question</option>
                                        <optgroup label="Built-in">
                                            {available
                                                .filter((q) => !isBankKey(q.key))
                                                .map((q) => (
                                                    <option key={q.key} value={q.key}>
                                                        {q.label}
                                                        {typeLabel(q) ? ` (${typeLabel(q)})` : ''}
                                                    </option>
                                                ))}
                                        </optgroup>
                                        {bank.length > 0 && (
                                            <optgroup label="Your questions">
                                                {available
                                                    .filter((q) => isBankKey(q.key))
                                                    .map((q) => (
                                                        <option key={q.key} value={q.key}>
                                                            {q.label}
                                                            {typeLabel(q) ? ` (${typeLabel(q)})` : ''}
                                                        </option>
                                                    ))}
                                            </optgroup>
                                        )}
                                    </select>
                                    <button
                                        type="button"
                                        className="btn btn-small"
                                        disabled={!pick}
                                        onClick={() => {
                                            const q = available.find((x) => x.key === pick);
                                            if (q) setCriteria([...draft.criteria, cleanCriterion(q)]);
                                            setPick('');
                                        }}
                                    >
                                        Add
                                    </button>
                                </div>
                            </div>
                            {adding ? (
                                <NewQuestion
                                    me={me}
                                    onAdd={(q) => {
                                        setCriteria([...draft.criteria, q]);
                                        setAdding(false);
                                    }}
                                    onCancel={() => setAdding(false)}
                                />
                            ) : (
                                <div>
                                    <button type="button" className="btn btn-ghost btn-small" onClick={() => setAdding(true)}>
                                        Write a new question
                                    </button>
                                </div>
                            )}
                        </div>
                    )}
                </section>

                <section className="card stack">
                    <div className="field">
                        <label htmlFor="tpl-min">Rating questions a reviewer must score</label>
                        <p className="field__hint">
                            Of the {ratings.length} 1–5 rating {ratings.length === 1 ? 'question' : 'questions'}; the rest can be “Not observed”.
                            At least {Math.max(required, 1)} (the always-scored ones), at most {Math.max(ratings.length, 1)}. Yes/no and
                            short-answer questions don&apos;t count here.
                        </p>
                        <input
                            id="tpl-min"
                            className="input"
                            type="number"
                            inputMode="numeric"
                            min={Math.max(required, 1)}
                            max={Math.max(ratings.length, 1)}
                            value={draft.minNumeric}
                            onChange={(e) => setDraft({ ...draft, minNumeric: Number.parseInt(e.target.value, 10) || 0 })}
                            style={{ maxWidth: 120 }}
                        />
                    </div>
                </section>

                {touched && problem && (
                    <p className="notice notice--danger" role="alert">
                        {problem}
                    </p>
                )}
                {error && (
                    <p className="notice notice--danger" role="alert">
                        {error}
                    </p>
                )}
                <div className="row">
                    <button className="btn" type="submit" disabled={busy}>
                        {busy ? 'Saving…' : 'Save template'}
                    </button>
                    <a className="btn btn-ghost" href="#/instructor/templates">
                        Cancel
                    </a>
                </div>
            </form>
        </>
    );
}

/** One question inside a template: editable copy, reorder, remove. */
function QuestionRow({
    criterion: c,
    index,
    count,
    onChange,
    onMove,
    onRemove,
}: {
    criterion: Criterion;
    index: number;
    count: number;
    onChange: (c: Criterion) => void;
    onMove: (by: number) => void;
    onRemove: () => void;
}) {
    const labelError = textError(c.label, 'questionLabel', 'Question');
    return (
        <li className="card question-row" aria-label={c.label || `Question ${index + 1}`}>
            <span className="question-row__num" aria-hidden="true">
                {index + 1}
            </span>
            <div className="question-row__fields">
                <div className="field">
                    <label className="small" htmlFor={`q-label-${c.key}`}>
                        Question
                    </label>
                    <input
                        id={`q-label-${c.key}`}
                        className="input"
                        value={c.label}
                        onChange={(e) => onChange({ ...c, label: e.target.value })}
                        aria-invalid={!!labelError || undefined}
                    />
                    {labelError && <p className="console__error small">{labelError}</p>}
                </div>
                <div className="field">
                    <label className="small" htmlFor={`q-desc-${c.key}`}>
                        Description
                    </label>
                    <input id={`q-desc-${c.key}`} className="input" value={c.description} onChange={(e) => onChange({ ...c, description: e.target.value })} />
                </div>
                <TypeSelect id={`q-type-${c.key}`} value={c.type} onChange={(type) => onChange({ ...c, type })} small />
                {isRating(c) && <EndLabels id={`q-ends-${c.key}`} c={c} onChange={(ends) => onChange({ ...c, ...ends })} small />}
                <label className="row small" style={{ gap: 8, minHeight: 44 }}>
                    <input
                        type="checkbox"
                        style={{ width: 20, height: 20 }}
                        checked={!c.allowNotObserved}
                        onChange={(e) => onChange({ ...c, allowNotObserved: !e.target.checked })}
                    />
                    {requiredLabel(c)}
                </label>
            </div>
            <div className="presenter-row__actions">
                <div className="presenter-row__order">
                    <button type="button" className="icon-btn" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${c.label} up`}>
                        ↑
                    </button>
                    <button type="button" className="icon-btn" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move ${c.label} down`}>
                        ↓
                    </button>
                </div>
                <button type="button" className="link-button link-button--danger" onClick={onRemove} aria-label={`Remove ${c.label}`}>
                    Remove
                </button>
            </div>
        </li>
    );
}

/** Writing a new question while editing a template; optionally also saved to the bank. */
function NewQuestion({ me, onAdd, onCancel }: { me: Me; onAdd: (q: Criterion) => void; onCancel: () => void }) {
    const [toBank, setToBank] = useState(true);
    return (
        <QuestionForm
            initial={{ key: newQuestionKey(), label: '', description: '', allowNotObserved: true }}
            submitLabel="Add question"
            onSubmit={async (q) => {
                if (toBank) await saveQuestion(me.uid, q);
                onAdd({ ...q, label: q.label.trim(), description: q.description.trim() });
            }}
            onCancel={onCancel}
            extra={
                <label className="row small" style={{ gap: 8, minHeight: 44 }}>
                    <input type="checkbox" style={{ width: 20, height: 20 }} checked={toBank} onChange={(e) => setToBank(e.target.checked)} />
                    Also save to my question bank
                </label>
            }
        />
    );
}

/** What 1 and 5 mean on a rating question. Empty = the standard labels (shown as placeholders). */
function EndLabels({
    id,
    c,
    onChange,
    small,
}: {
    id: string;
    c: Criterion;
    onChange: (ends: Pick<Criterion, 'lowLabel' | 'highLabel'>) => void;
    small?: boolean;
}) {
    const low = c.lowLabel ?? '';
    const high = c.highLabel ?? '';
    const lowError = textError(low, 'endLabel', 'What 1 means');
    const highError = textError(high, 'endLabel', 'What 5 means');
    return (
        <div className="end-labels" role="group" aria-label="Scale labels">
            <div className="field">
                <label className={small ? 'small' : undefined} htmlFor={`${id}-low`}>
                    1 means
                </label>
                <input
                    id={`${id}-low`}
                    className="input"
                    value={low}
                    placeholder={ANCHORS[0]}
                    onChange={(e) => onChange({ lowLabel: e.target.value, highLabel: high })}
                    aria-invalid={!!lowError || undefined}
                />
                {lowError && <p className="console__error small">{lowError}</p>}
            </div>
            <div className="field">
                <label className={small ? 'small' : undefined} htmlFor={`${id}-high`}>
                    5 means
                </label>
                <input
                    id={`${id}-high`}
                    className="input"
                    value={high}
                    placeholder={ANCHORS[4]}
                    onChange={(e) => onChange({ lowLabel: low, highLabel: e.target.value })}
                    aria-invalid={!!highError || undefined}
                />
                {highError && <p className="console__error small">{highError}</p>}
            </div>
            <p className="field__hint end-labels__hint">Leave empty for “{ANCHORS[0]}” and “{ANCHORS[4]}”.</p>
        </div>
    );
}

/** Rating 1–5, Yes / No or Short answer. Ratings are stored without a type, like older data. */
function TypeSelect({ id, value, onChange, small }: { id: string; value: QuestionType | undefined; onChange: (t: QuestionType | undefined) => void; small?: boolean }) {
    return (
        <div className="field">
            <label className={small ? 'small' : undefined} htmlFor={id}>
                Type
            </label>
            <select id={id} className="select" value={value ?? 'scale'} onChange={(e) => onChange(e.target.value === 'yesno' || e.target.value === 'text' ? e.target.value : undefined)}>
                <option value="scale">Rating 1–5</option>
                <option value="yesno">Yes / No</option>
                <option value="text">Short answer</option>
            </select>
        </div>
    );
}
