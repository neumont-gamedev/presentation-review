// Aggregate math (DESIGN.md §8). Pure, so the results views, the publication preview and the
// published snapshot all agree. Means are computed from raw values, never from rounded means.
import { hasCustomEnds, isRating, isText, isYesNo, MIN_CRITERION_SCORES, MIN_PUBLISH_REVIEWS, scaleEnds, STANDARD, type Criterion } from '../data/rubric';
import type { Answers, Moderation, Scores, Texts } from '../types';

export interface ReviewLike {
    overall: number;
    scores: Scores;
    answers?: Answers;
    texts?: Texts;
    feedback: string;
    moderation?: Pick<Moderation, 'excluded' | 'commentHidden'>;
}

export interface CriterionSummary {
    key: string;
    label: string;
    description: string;
    /** The question's own end labels, when it has them. */
    lowLabel?: string;
    highLabel?: string;
    /** null = no numeric scores ("No scores", never zero). */
    mean: number | null;
    numericCount: number;
    notObservedCount: number;
    /** Counts for scores 1–5; index 0 = score 1. */
    distribution: number[];
}

/** A yes/no question: counts, and % yes of those who answered yes or no. */
export interface YesNoSummary {
    key: string;
    label: string;
    description: string;
    yes: number;
    no: number;
    notObservedCount: number;
    /** yes + no. */
    answeredCount: number;
    /** 0–100, null when nobody answered yes or no. */
    percentYes: number | null;
}

/** A short-answer question: the answers presenters would see (included reviews, comment not hidden). */
export interface TextSummary {
    key: string;
    label: string;
    description: string;
    /** In review order; the snapshot shuffles them. */
    answers: string[];
    /** Answers left out because the review's written feedback is hidden. */
    hiddenCount: number;
}

export interface Summary {
    reviewCount: number;
    includedCount: number;
    excludedCount: number;
    hiddenCommentCount: number;
    overall: { mean: number | null; distribution: number[] };
    /** Rating questions, in rubric order. */
    criteria: CriterionSummary[];
    /** Yes/no questions, in rubric order. */
    yesNo: YesNoSummary[];
    /** Short-answer questions, in rubric order. */
    texts: TextSummary[];
}

export const isIncluded = (r: ReviewLike) => !r.moderation?.excluded;
export const isCommentVisible = (r: ReviewLike) => isIncluded(r) && !r.moderation?.commentHidden;

const emptyDistribution = () => [0, 0, 0, 0, 0];

function mean(values: number[]): number | null {
    return values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;
}

/** Summarizes reviews over the session's questions (older sessions: the standard rubric). */
export function summarize(reviews: ReviewLike[], criteriaList: Criterion[] = STANDARD.criteria): Summary {
    const included = reviews.filter(isIncluded);

    const overallDist = emptyDistribution();
    for (const r of included) overallDist[r.overall - 1]++;

    const yesNo = criteriaList.filter(isYesNo).map(({ key, label, description }): YesNoSummary => {
        let yes = 0;
        let no = 0;
        for (const r of included) {
            const a = r.answers?.[key];
            if (a === true) yes++;
            else if (a === false) no++;
        }
        const answeredCount = yes + no;
        return {
            key,
            label,
            description,
            yes,
            no,
            notObservedCount: included.length - answeredCount,
            answeredCount,
            percentYes: answeredCount === 0 ? null : (yes / answeredCount) * 100,
        };
    });

    const texts = criteriaList.filter(isText).map(({ key, label, description }): TextSummary => {
        const answered = included.filter((r) => typeof r.texts?.[key] === 'string' && r.texts[key] !== '');
        const visible = answered.filter(isCommentVisible);
        return { key, label, description, answers: visible.map((r) => r.texts![key]!), hiddenCount: answered.length - visible.length };
    });

    const criteria = criteriaList.filter(isRating).map((c): CriterionSummary => {
        const { key, label, description } = c;
        const values: number[] = [];
        let notObservedCount = 0;
        const distribution = emptyDistribution();
        for (const r of included) {
            const v = r.scores[key];
            if (v === null || v === undefined) notObservedCount++;
            else {
                values.push(v);
                distribution[v - 1]++;
            }
        }
        const ends = hasCustomEnds(c) ? { lowLabel: scaleEnds(c).low, highLabel: scaleEnds(c).high } : {};
        return { key, label, description, ...ends, mean: mean(values), numericCount: values.length, notObservedCount, distribution };
    });

    return {
        reviewCount: reviews.length,
        includedCount: included.length,
        excludedCount: reviews.length - included.length,
        hiddenCommentCount: included.filter((r) => r.moderation?.commentHidden).length,
        overall: { mean: mean(included.map((r) => r.overall)), distribution: overallDist },
        criteria,
        yesNo,
        texts,
    };
}

/** "80% yes", or "No answers". Whole percent, rounded half up. */
export function formatPercentYes(value: number | null): string {
    if (value === null) return 'No answers';
    return `${Math.round(value + Number.EPSILON)}% yes`;
}

/** Fewer than MIN_CRITERION_SCORES yes/no answers: hidden from presenters, like ratings. */
export const isYesNoSuppressed = (q: YesNoSummary) => q.answeredCount < MIN_CRITERION_SCORES;

/** One decimal place, or "No scores" when there's nothing to average. */
export function formatMean(value: number | null): string {
    if (value === null) return 'No scores';
    return (Math.round(value * 10 + Number.EPSILON) / 10).toFixed(1);
}

/** Whether a presenter's results may be published, with a reason when not. */
export function publishEligibility(summary: Summary): { ok: true } | { ok: false; reason: string } {
    if (summary.includedCount < MIN_PUBLISH_REVIEWS) {
        return {
            ok: false,
            reason: `Publishing needs at least ${MIN_PUBLISH_REVIEWS} included reviews (this presenter has ${summary.includedCount}).`,
        };
    }
    return { ok: true };
}

export const isCriterionSuppressed = (c: CriterionSummary) => c.numericCount < MIN_CRITERION_SCORES;
