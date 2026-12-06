// Native radio groups for rubric scores and overall stars (DESIGN.md §6, §9): keyboard
// navigation, labels and screen-reader semantics come from the browser.
import { ANCHORS, SCORE_VALUES, scoreLabel } from '../data/rubric';
import { codePoints, LIMITS } from '../data/validation';
import './Choices.css';

export function ScoreChoice({
    name,
    legend,
    description,
    value,
    onChange,
    error,
    allowNotObserved = true,
    lowLabel,
    highLabel,
}: {
    name: string;
    legend: string;
    /** false = the question must be scored (no "Not observed" option). */
    allowNotObserved?: boolean;
    /** The question's own meaning of 1 and 5 (default: the standard anchors). */
    lowLabel?: string;
    highLabel?: string;
    description: string;
    /** undefined = nothing chosen, null = Not observed. */
    value: number | null | undefined;
    onChange: (value: number | null) => void;
    error?: string;
}) {
    const errorId = `${name}-error`;
    const descId = `${name}-desc`;
    const label = (v: number) => scoreLabel({ lowLabel, highLabel }, v);
    return (
        <fieldset
            className="choice"
            id={`field-${name}`}
            aria-describedby={`${descId}${error ? ` ${errorId}` : ''}`}
            aria-invalid={!!error || undefined}
        >
            <legend className="choice__legend">{legend}</legend>
            <p className="choice__desc" id={descId}>
                {description}
                {!allowNotObserved && <span className="choice__required">Always scored (no “Not observed”).</span>}
            </p>
            <div className="choice__options">
                {SCORE_VALUES.map((v) => (
                    <label key={v} className="choice__option choice__option--score" data-score={v} title={label(v)}>
                        <input type="radio" name={name} value={v} checked={value === v} onChange={() => onChange(v)} />
                        <span className="choice__face">
                            <span className="choice__num">{v}</span>
                            <span className="visually-hidden">: {label(v)}</span>
                        </span>
                    </label>
                ))}
                {allowNotObserved && (
                    <label className="choice__option choice__option--na">
                        <input type="radio" name={name} value="na" checked={value === null} onChange={() => onChange(null)} />
                        <span className="choice__face">Not observed</span>
                    </label>
                )}
            </div>
            <p className="choice__picked choice__picked--score" aria-hidden="true">
                {value === undefined ? null : value === null ? 'Not observed' : `${value} – ${label(value)}`}
            </p>
            {error && (
                <p className="error-text small" id={errorId}>
                    {error}
                </p>
            )}
        </fieldset>
    );
}

/** A yes/no question: Yes, No and (unless always answered) Not observed. */
export function YesNoChoice({
    name,
    legend,
    description,
    value,
    onChange,
    error,
    allowNotObserved = true,
}: {
    name: string;
    legend: string;
    description: string;
    /** undefined = nothing chosen, null = Not observed. */
    value: boolean | null | undefined;
    onChange: (value: boolean | null) => void;
    error?: string;
    allowNotObserved?: boolean;
}) {
    const errorId = `${name}-error`;
    const descId = `${name}-desc`;
    const options: { label: string; v: boolean | null }[] = [
        { label: 'Yes', v: true },
        { label: 'No', v: false },
        ...(allowNotObserved ? [{ label: 'Not observed', v: null }] : []),
    ];
    return (
        <fieldset
            className="choice"
            id={`field-${name}`}
            aria-describedby={`${descId}${error ? ` ${errorId}` : ''}`}
            aria-invalid={!!error || undefined}
        >
            <legend className="choice__legend">{legend}</legend>
            <p className="choice__desc" id={descId}>
                {description}
                {!allowNotObserved && <span className="choice__required">Always answered (no “Not observed”).</span>}
            </p>
            <div className="choice__options choice__options--yesno">
                {options.map(({ label, v }) => (
                    <label key={label} className={`choice__option${v === null ? ' choice__option--na' : ''}`}>
                        <input type="radio" name={name} value={String(v)} checked={value === v} onChange={() => onChange(v)} />
                        <span className="choice__face">{label}</span>
                    </label>
                ))}
            </div>
            {error && (
                <p className="error-text small" id={errorId}>
                    {error}
                </p>
            )}
        </fieldset>
    );
}

/** A short written answer (plain text, at most LIMITS.shortAnswer.max code points). */
export function ShortAnswer({
    name,
    legend,
    description,
    value,
    onChange,
    error,
    required,
}: {
    name: string;
    legend: string;
    description: string;
    value: string;
    onChange: (value: string) => void;
    error?: string;
    /** false = the reviewer may leave it empty. */
    required: boolean;
}) {
    const length = codePoints(value.trim());
    const max = LIMITS.shortAnswer.max;
    const ids = `${name}-desc ${name}-count${error ? ` ${name}-error` : ''}`;
    return (
        <div className="choice">
            <label className="choice__legend" htmlFor={`field-${name}`}>
                {legend}
            </label>
            <p className="choice__desc" id={`${name}-desc`}>
                {description}
                <span className="choice__required">{required ? 'Required.' : 'Optional: leave it empty if you have nothing to add.'}</span>
            </p>
            <textarea
                id={`field-${name}`}
                className="textarea"
                rows={2}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                aria-invalid={!!error || undefined}
                aria-describedby={ids}
            />
            <p id={`${name}-count`} className={`small ${length > max ? 'error-text' : 'muted'}`} aria-live="polite">
                {length} / {max}
            </p>
            {error && (
                <p className="error-text small" id={`${name}-error`}>
                    {error}
                </p>
            )}
        </div>
    );
}

export function StarChoice({
    value,
    onChange,
    error,
}: {
    value: number | undefined;
    onChange: (value: number) => void;
    error?: string;
}) {
    return (
        <fieldset
            className="choice"
            id="field-overall"
            aria-describedby={error ? 'overall-error' : undefined}
            aria-invalid={!!error || undefined}
        >
            <legend className="choice__legend">Overall rating</legend>
            <div className="stars">
                {SCORE_VALUES.map((v) => (
                    <label key={v} className={`stars__star${value !== undefined && v <= value ? ' stars__star--on' : ''}`}>
                        <input type="radio" name="overall" value={v} checked={value === v} onChange={() => onChange(v)} />
                        <span className="stars__glyph" aria-hidden="true">
                            ★
                        </span>
                        <span className="stars__num" aria-hidden="true">
                            {v}
                        </span>
                        <span className="visually-hidden">
                            {v} {v === 1 ? 'star' : 'stars'}: {ANCHORS[v - 1]}
                        </span>
                    </label>
                ))}
            </div>
            <p className="choice__picked" aria-live="polite">
                {value !== undefined ? `${value} of 5 stars – ${ANCHORS[value - 1]}` : 'No rating chosen yet'}
            </p>
            {error && (
                <p className="error-text small" id="overall-error">
                    {error}
                </p>
            )}
        </fieldset>
    );
}
