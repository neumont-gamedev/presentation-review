// Choosing a session's review questions from the built-in templates and the instructor's own.
import { hasCustomEnds, isText, isYesNo, ratingQuestions, requiredLabel, typeLabel, scaleEnds, TEMPLATES, type MyTemplate, type Rubric, type RubricTemplate } from '../../data/rubric';

/** The questions in a rubric, with the scoring rule. */
export function RubricQuestions({ rubric }: { rubric: Rubric }) {
    return (
        <>
            <ol className="rubric-questions">
                {rubric.criteria.map((c) => (
                    <li key={c.key}>
                        <strong>{c.label}</strong>
                        {typeLabel(c) && <span className="pill rubric-questions__pill">{typeLabel(c)}</span>}
                        {!c.allowNotObserved && (
                            <span className="pill pill--draft rubric-questions__pill">{requiredLabel(c)}</span>
                        )}
                        <span className="console__muted small" style={{ display: 'block' }}>
                            {c.description}
                        </span>
                        {hasCustomEnds(c) && (
                            <span className="console__muted small" style={{ display: 'block' }}>
                                1 = {scaleEnds(c).low} · 5 = {scaleEnds(c).high}
                            </span>
                        )}
                    </li>
                ))}
            </ol>
            <p className="console__muted small">
                {`Reviewers score at least ${rubric.minNumeric} of ${ratingQuestions(rubric.criteria).length} rating questions${
                    rubric.criteria.some(isYesNo) ? ', answer the yes/no questions,' : ','
                } plus the overall stars and a written comment.${
                    rubric.criteria.some(isText) ? ' Short answers are optional unless marked “Always answered”.' : ''
                }`}
            </p>
        </>
    );
}

/** Built-in templates, then the instructor's own. */
export const templateOptions = (mine: MyTemplate[] | undefined): RubricTemplate[] => [...TEMPLATES, ...(mine ?? [])];

/** Native radio cards: the built-in templates, then the instructor's own. */
export function RubricPicker({
    value,
    onChange,
    mine,
    name = 'template',
}: {
    value: string;
    onChange: (templateId: string) => void;
    mine: MyTemplate[] | undefined;
    name?: string;
}) {
    const all = templateOptions(mine);
    const chosen = all.find((t) => t.templateId === value) ?? TEMPLATES[0];
    const option = (t: RubricTemplate) => (
                    <label key={t.templateId} className={`rubric-picker__option${t.templateId === chosen.templateId ? ' is-checked' : ''}`}>
                        <input
                            type="radio"
                            name={name}
                            value={t.templateId}
                            checked={t.templateId === chosen.templateId}
                            onChange={() => onChange(t.templateId)}
                        />
                        <span>
                            <strong>{t.name}</strong>
                            <span className="console__muted small" style={{ display: 'block' }}>
                                {t.criteria.length} questions · {t.summary}
                            </span>
                        </span>
                    </label>
    );
    return (
        <fieldset className="rubric-picker">
            <legend className="field__label">Review questions</legend>
            <div className="rubric-picker__options">{TEMPLATES.map(option)}</div>
            {mine && mine.length > 0 && (
                <>
                    <p className="rubric-picker__group">Your templates</p>
                    <div className="rubric-picker__options">{mine.map(option)}</div>
                </>
            )}
            <p className="console__muted small">
                <a href="#/instructor/templates">Make or edit your own templates</a>
            </p>
            <details className="rubric-picker__details">
                <summary>Questions in “{chosen.name}”</summary>
                <RubricQuestions rubric={chosen} />
            </details>
        </fieldset>
    );
}
