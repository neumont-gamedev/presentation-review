// Builds the sanitized feedback snapshot a presenter sees (DESIGN.md §8). It contains no review
// ids, reviewer ids, timestamps, individual score rows or moderation reasons.
import { STANDARD, type Criterion } from '../data/rubric';
import type { FeedbackSnapshot } from '../types';
import { isCommentVisible, isCriterionSuppressed, isYesNoSuppressed, publishEligibility, summarize, type ReviewLike } from './aggregate';

export interface SnapshotInput {
    sessionTitle: string;
    presenterName: string;
    projectTitle?: string | null;
    reviews: ReviewLike[];
    /** The session's questions (default: the standard rubric). */
    criteria?: Criterion[];
    publishedAt: number;
    /** Injectable for tests. */
    random?: () => number;
}

/** Fisher–Yates; comment order is shuffled once per snapshot and then stored. */
export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

/** Throws when the presenter isn't eligible for publication. */
export function buildSnapshot(input: SnapshotInput): FeedbackSnapshot {
    const summary = summarize(input.reviews, input.criteria ?? STANDARD.criteria);
    const eligibility = publishEligibility(summary);
    if (!eligibility.ok) throw new Error(eligibility.reason);

    return {
        schemaVersion: 1,
        sessionTitle: input.sessionTitle,
        presenterName: input.presenterName,
        projectTitle: input.projectTitle || null,
        publishedAt: input.publishedAt,
        includedCount: summary.includedCount,
        overall: { mean: summary.overall.mean!, distribution: summary.overall.distribution },
        criteria: summary.criteria.map((c) => {
            const { label, description } = c;
            const ends = c.lowLabel ? { lowLabel: c.lowLabel, highLabel: c.highLabel } : {};
            const suppressed = isCriterionSuppressed(c);
            return suppressed
                ? { key: c.key, label, description, ...ends, suppressed, mean: null, numericCount: null, notObservedCount: null, distribution: null }
                : {
                      key: c.key,
                      label,
                      description,
                      ...ends,
                      suppressed,
                      mean: c.mean,
                      numericCount: c.numericCount,
                      notObservedCount: c.notObservedCount,
                      distribution: c.distribution,
                  };
        }),
        yesNo: summary.yesNo.map((q) =>
            isYesNoSuppressed(q)
                ? { key: q.key, label: q.label, description: q.description, suppressed: true, percentYes: null, yes: null, no: null, notObservedCount: null }
                : {
                      key: q.key,
                      label: q.label,
                      description: q.description,
                      suppressed: false,
                      percentYes: q.percentYes,
                      yes: q.yes,
                      no: q.no,
                      notObservedCount: q.notObservedCount,
                  }
        ),
        // Each question's answers are shuffled on their own, so they can't be lined up across questions.
        texts: summary.texts.map((q) => ({ key: q.key, label: q.label, description: q.description, answers: shuffle(q.answers, input.random) })),
        comments: shuffle(
            input.reviews.filter(isCommentVisible).map((r) => r.feedback),
            input.random
        ),
    };
}
