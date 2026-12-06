// Field limits (DESIGN.md §5–6), counted in Unicode code points. firestore.rules enforces the
// same limits; this module gives fast, friendly errors in the browser.
import { isText, isYesNo, ratingQuestions, STANDARD, type Rubric } from './rubric';
import type { Answers, Scores, Texts } from '../types';

export const LIMITS = {
    className: { min: 1, max: 120 },
    firstName: { min: 1, max: 50 },
    lastName: { min: 0, max: 50 },
    sessionTitle: { min: 1, max: 120 },
    sessionDescription: { min: 0, max: 500 },
    presenterName: { min: 1, max: 100 },
    projectTitle: { min: 0, max: 150 },
    presenterDescription: { min: 0, max: 280 },
    projectUrl: { min: 0, max: 300 },
    feedback: { min: 10, max: 500 },
    moderationReason: { min: 1, max: 500 },
    templateName: { min: 1, max: 80 },
    templateSummary: { min: 0, max: 200 },
    questionLabel: { min: 1, max: 80 },
    questionDescription: { min: 0, max: 200 },
    endLabel: { min: 0, max: 40 },
    /** A short-answer question's answer (empty = not answered). */
    shortAnswer: { min: 0, max: 200 },
} as const;

export type LimitName = keyof typeof LIMITS;

/** Length in Unicode code points, so an emoji counts as one. */
export function codePoints(s: string): number {
    return Array.from(s).length;
}

/**
 * The roster student id for a student's Google account ("jdoe@student.neumont.edu" → "jdoe"),
 * or null for any other account. Same check as isStudent() in firestore.rules.
 */
export function studentIdFromEmail(email: string | null | undefined): string | null {
    const match = /^([^@]+)@student\.neumont\.edu$/i.exec(email ?? '');
    return match ? match[1].toLowerCase() : null;
}

/**
 * A project link as stored: https only, as a plain-ASCII URL (international names and spaces are
 * encoded). Adds "https://" when there's no scheme. '' for none, null when it isn't a usable link.
 * firestore.rules checks the same shape.
 */
export function normalizeProjectUrl(input: string): string | null {
    const trimmed = input.trim();
    if (!trimmed) return '';
    const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) && !/^[^:/]+\.[^:/]+:\d/.test(trimmed) ? trimmed : `https://${trimmed}`;
    let url: URL;
    try {
        url = new URL(withScheme);
    } catch {
        return null;
    }
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password) return null;
    const href = url.href;
    return href.length <= LIMITS.projectUrl.max && /^https:\/\/[!-~]+$/.test(href) ? href : null;
}

/** An error message for the project link field, or null when it's empty or valid. */
export function projectUrlError(input: string): string | null {
    if (!input.trim()) return null;
    if (/^http:\/\//i.test(input.trim())) return 'Use a secure link that starts with https://.';
    if (normalizeProjectUrl(input) === null) {
        return input.trim().length > LIMITS.projectUrl.max
            ? `The link can be at most ${LIMITS.projectUrl.max} characters.`
            : 'Enter a web link, like https://github.com/you/project.';
    }
    return null;
}

/** Collapses nothing: only trims surrounding whitespace, as the spec requires. */
export const clean = (s: string) => s.trim();

/** An error message for a text field, or null when it's valid. Checks the trimmed value. */
export function textError(value: string, limit: LimitName, label: string): string | null {
    const { min, max } = LIMITS[limit];
    const length = codePoints(clean(value));
    if (min > 0 && length === 0) return `${label} is required.`;
    if (length < min) return `${label} needs at least ${min} characters (now ${length}).`;
    if (length > max) return `${label} can be at most ${max} characters (now ${length}).`;
    return null;
}

/** What the review form holds while the reviewer fills it in. undefined = not chosen yet. */
export interface ReviewDraft {
    presenterId: string;
    scores: Partial<Record<string, number | null>>;
    /** Yes/no questions: true, false, null = Not observed. */
    answers: Partial<Record<string, boolean | null>>;
    /** Short answers as typed. */
    texts: Partial<Record<string, string>>;
    overall?: number;
    feedback: string;
}

export interface ReviewInput {
    presenterId: string;
    scores: Scores;
    /** Yes/no answers (empty when the session has none). */
    answers?: Answers;
    /** Short answers, trimmed; null = left empty (empty when the session has none). */
    texts?: Texts;
    overall: number;
    feedback: string;
}

/** Keyed by field ('presenter', 'scores', 'overall', 'feedback') or question key (never those names: rubricProblem). */
export type ReviewErrors = Partial<Record<string, string>>;

export const emptyDraft = (presenterId = ''): ReviewDraft => ({ presenterId, scores: {}, answers: {}, texts: {}, feedback: '' });

export function draftHasContent(d: ReviewDraft): boolean {
    return (
        Object.keys(d.scores).length > 0 ||
        Object.keys(d.answers ?? {}).length > 0 ||
        Object.values(d.texts ?? {}).some((t) => (t ?? '').trim() !== '') ||
        d.overall !== undefined ||
        d.feedback.trim() !== ''
    );
}

const isScore = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 5;

export function numericCount(scores: Partial<Record<string, number | null>>, rubric: Rubric = STANDARD): number {
    return ratingQuestions(rubric.criteria).filter((c) => isScore(scores[c.key])).length;
}

/** Validates a draft. Returns the errors (empty when valid) and the clean input when valid. */
export function validateReview(d: ReviewDraft, rubric: Rubric = STANDARD): { errors: ReviewErrors; input?: ReviewInput } {
    const errors: ReviewErrors = {};
    if (!d.presenterId) errors.presenter = 'Select the presenter you are reviewing.';

    for (const c of rubric.criteria) {
        const { key, allowNotObserved } = c;
        if (isYesNo(c)) {
            const a = d.answers?.[key];
            if (allowNotObserved ? a === undefined : typeof a !== 'boolean') {
                errors[key] = allowNotObserved ? 'Choose Yes, No or Not observed.' : 'Choose Yes or No.';
            }
            continue;
        }
        if (isText(c)) {
            const t = d.texts?.[key] ?? '';
            const problem = textError(t, 'shortAnswer', 'This answer');
            if (problem) errors[key] = problem;
            else if (!allowNotObserved && clean(t) === '') errors[key] = 'Write a short answer.';
            continue;
        }
        const v = d.scores[key];
        if (allowNotObserved) {
            if (v === undefined) errors[key] = 'Choose a score or Not observed.';
            else if (v !== null && !isScore(v)) errors[key] = 'Choose a score from 1 to 5 or Not observed.';
        } else if (!isScore(v)) {
            errors[key] = 'Choose a score from 1 to 5.';
        }
    }
    const missing = rubric.criteria.some((c) => errors[c.key]);
    if (!missing && numericCount(d.scores, rubric) < rubric.minNumeric) {
        errors.scores = `Give a 1–5 score for at least ${rubric.minNumeric} of the rating questions. Use Not observed only when you couldn't judge it.`;
    }

    if (!isScore(d.overall)) errors.overall = 'Choose an overall rating from 1 to 5 stars.';

    const feedbackError = textError(d.feedback, 'feedback', 'Feedback');
    if (feedbackError) errors.feedback = feedbackError;

    if (Object.keys(errors).length > 0) return { errors };
    const scores = Object.fromEntries(ratingQuestions(rubric.criteria).map((c) => [c.key, d.scores[c.key] ?? null])) as Scores;
    const answers = Object.fromEntries(rubric.criteria.filter(isYesNo).map((c) => [c.key, d.answers?.[c.key] ?? null])) as Answers;
    const texts = Object.fromEntries(rubric.criteria.filter(isText).map((c) => [c.key, clean(d.texts?.[c.key] ?? '') || null])) as Texts;
    return { errors, input: { presenterId: d.presenterId, scores, answers, texts, overall: d.overall!, feedback: clean(d.feedback) } };
}
