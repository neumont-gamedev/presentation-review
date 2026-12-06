import { describe, expect, it } from 'vitest';
import type { Scores } from '../types';
import { formatMean, formatPercentYes, publishEligibility, summarize, type ReviewLike } from './aggregate';
import { buildSnapshot, shuffle } from './snapshot';
import { templateById, toRubric } from '../data/rubric';

const scores = (overrides: Partial<Scores> = {}): Scores => ({
    clarity: 4,
    materials: 4,
    project: 4,
    delivery: 4,
    understanding: 4,
    timing: 4,
    ...overrides,
});

const review = (overall: number, s: Partial<Scores> = {}, extra: Partial<ReviewLike> = {}): ReviewLike => ({
    overall,
    scores: scores(s),
    feedback: `Feedback for a ${overall}-star talk.`,
    ...extra,
});

// DESIGN.md §8 arithmetic fixture: overall 5, 4, 3; a criterion with 5, 3 and Not observed.
const fixture = (): ReviewLike[] => [review(5, { clarity: 5 }), review(4, { clarity: 3 }), review(3, { clarity: null })];

describe('summarize (DESIGN.md §8 fixture)', () => {
    it('overall scores 5, 4, 3 give mean 4.0 and count 3', () => {
        const s = summarize(fixture());
        expect(s.includedCount).toBe(3);
        expect(s.overall.mean).toBe(4);
        expect(formatMean(s.overall.mean)).toBe('4.0');
        expect(s.overall.distribution).toEqual([0, 0, 1, 1, 1]);
    });

    it('a criterion with 5, 3 and Not observed has mean 4.0, numeric count 2, Not observed 1', () => {
        const clarity = summarize(fixture()).criteria.find((c) => c.key === 'clarity')!;
        expect(clarity.mean).toBe(4);
        expect(clarity.numericCount).toBe(2);
        expect(clarity.notObservedCount).toBe(1);
        expect(clarity.distribution).toEqual([0, 0, 1, 0, 1]);
    });

    it("suppresses that criterion in the presenter's snapshot", () => {
        const snap = buildSnapshot({ sessionTitle: 'S', presenterName: 'P', reviews: fixture(), publishedAt: 1 });
        const clarity = snap.criteria.find((c) => c.key === 'clarity')!;
        expect(clarity).toMatchObject({ suppressed: true, mean: null, distribution: null, numericCount: null });
        expect(snap.criteria.find((c) => c.key === 'timing')!.suppressed).toBe(false);
    });

    it('excluding the 3-star review leaves two included reviews and blocks publication', () => {
        const reviews = fixture();
        reviews[2].moderation = { excluded: true, commentHidden: false };
        const s = summarize(reviews);
        expect(s.includedCount).toBe(2);
        expect(s.excludedCount).toBe(1);
        expect(s.overall.mean).toBe(4.5);
        expect(publishEligibility(s).ok).toBe(false);
        expect(() => buildSnapshot({ sessionTitle: 'S', presenterName: 'P', reviews, publishedAt: 1 })).toThrow(/at least 3/);
    });
});

describe('summarize', () => {
    it('reports "No scores" rather than zero when nothing is numeric', () => {
        const s = summarize([review(4, { timing: null }), review(5, { timing: null })]);
        const timing = s.criteria.find((c) => c.key === 'timing')!;
        expect(timing.mean).toBeNull();
        expect(formatMean(timing.mean)).toBe('No scores');
    });

    it('handles no reviews', () => {
        const s = summarize([]);
        expect(s.overall.mean).toBeNull();
        expect(s.includedCount).toBe(0);
    });

    it('computes means from raw values, not rounded means', () => {
        // 1, 2, 2 → 1.666… → "1.7"
        const s = summarize([review(1), review(2), review(2)]);
        expect(formatMean(s.overall.mean)).toBe('1.7');
    });

    it('hidden comments keep their scores', () => {
        const s = summarize([review(5, {}, { moderation: { excluded: false, commentHidden: true } }), review(3)]);
        expect(s.includedCount).toBe(2);
        expect(s.overall.mean).toBe(4);
        expect(s.hiddenCommentCount).toBe(1);
    });
});

describe('buildSnapshot', () => {
    const reviews = [
        review(5, {}, { feedback: 'A' }),
        review(4, {}, { feedback: 'B', moderation: { excluded: false, commentHidden: true } }),
        review(3, {}, { feedback: 'C' }),
        review(1, {}, { feedback: 'D', moderation: { excluded: true, commentHidden: false } }),
    ];
    const snap = buildSnapshot({
        sessionTitle: 'Demo day',
        presenterName: 'Ann Lee',
        projectTitle: 'Robots',
        reviews,
        publishedAt: 123,
    });

    it('leaves out hidden comments and everything from excluded reviews', () => {
        expect([...snap.comments].sort()).toEqual(['A', 'C']);
        expect(snap.includedCount).toBe(3);
        expect(snap.overall.mean).toBe(4);
    });

    it('contains no ids, uids or per-review rows', () => {
        const json = JSON.stringify(snap);
        for (const word of ['participantUid', 'presenterId', 'idempotencyKey', 'reason', 'createdAt', 'moderation']) {
            expect(json).not.toContain(`"${word}"`);
        }
    });

    it('shuffles comments with the given random source', () => {
        expect(shuffle([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
        expect(shuffle([1, 2, 3], () => 0.999)).toEqual([1, 2, 3]);
    });
});

describe('custom rubrics', () => {
    const capstone = toRubric(templateById('capstone')!);
    const reviews = [review(5, { capstone: 5 }), review(4, { capstone: 4 }), review(3, { capstone: 3 })];

    it('summarizes exactly the session’s questions, in order, with their labels', () => {
        const s = summarize(reviews, capstone.criteria);
        expect(s.criteria.map((c) => c.key)).toEqual(capstone.criteria.map((c) => c.key));
        const c = s.criteria.find((x) => x.key === 'capstone')!;
        expect(c).toMatchObject({ label: 'Meets Capstone expectations', mean: 4, numericCount: 3, distribution: [0, 0, 1, 1, 1] });
        // The standard rubric ignores the extra question.
        expect(summarize(reviews).criteria.map((x) => x.key)).not.toContain('capstone');
    });

    it('older reviews without a newer question count it as unanswered, never zero', () => {
        const c = summarize([review(4), review(4)], capstone.criteria).criteria.find((x) => x.key === 'capstone')!;
        expect(c.mean).toBeNull();
        expect(c.notObservedCount).toBe(2);
    });

    it('publishes the session’s questions', () => {
        const snap = buildSnapshot({ sessionTitle: 'S', presenterName: 'P', reviews, criteria: capstone.criteria, publishedAt: 1 });
        expect(snap.criteria.map((c) => c.label)).toContain('Meets Capstone expectations');
        expect(snap.criteria.find((c) => c.key === 'capstone')!.mean).toBe(4);
    });
});

describe('yes/no questions', () => {
    const demo = toRubric(templateById('software-demo')!);
    const withAnswer = (a: boolean | null | undefined, extra: Partial<ReviewLike> = {}): ReviewLike => ({
        ...review(4),
        answers: a === undefined ? {} : { demoRan: a },
        ...extra,
    });

    it('% yes is of yes + no; not observed and missing answers are counted separately', () => {
        const s = summarize([withAnswer(true), withAnswer(true), withAnswer(true), withAnswer(false), withAnswer(null), withAnswer(undefined)], demo.criteria);
        expect(s.yesNo).toEqual([
            expect.objectContaining({ key: 'demoRan', yes: 3, no: 1, notObservedCount: 2, answeredCount: 4, percentYes: 75 }),
        ]);
        expect(s.criteria.map((c) => c.key)).not.toContain('demoRan');
        // Excluded reviews don't count.
        const ex = summarize([withAnswer(false, { moderation: { excluded: true, commentHidden: false } }), withAnswer(true)], demo.criteria);
        expect(ex.yesNo[0]).toMatchObject({ yes: 1, no: 0, percentYes: 100 });
    });

    it('formats % yes as a whole number', () => {
        expect(formatPercentYes(null)).toBe('No answers');
        expect(formatPercentYes(200 / 3)).toBe('67% yes');
        expect(formatPercentYes(62.5)).toBe('63% yes');
        expect(formatPercentYes(0)).toBe('0% yes');
    });

    it('publishes % yes, hiding questions with fewer than 3 answers', () => {
        const reviews = [withAnswer(true), withAnswer(false), withAnswer(true)];
        const snap = buildSnapshot({ sessionTitle: 'S', presenterName: 'P', reviews, criteria: demo.criteria, publishedAt: 1 });
        expect(snap.yesNo).toEqual([expect.objectContaining({ key: 'demoRan', suppressed: false, yes: 2, no: 1 })]);
        expect(snap.yesNo![0].percentYes).toBeCloseTo(66.67, 1);
        const few = buildSnapshot({ sessionTitle: 'S', presenterName: 'P', reviews: [withAnswer(true), withAnswer(null), withAnswer(null)], criteria: demo.criteria, publishedAt: 1 });
        expect(few.yesNo![0]).toMatchObject({ suppressed: true, percentYes: null, yes: null, no: null });
    });
});

describe('custom scale labels', () => {
    const criteria = [
        { key: 'clarity', label: 'Clarity', description: '', allowNotObserved: true, lowLabel: 'Hard to follow', highLabel: 'Crystal clear' },
        { key: 'project', label: 'Project', description: '', allowNotObserved: true },
    ];
    const reviews = [review(5), review(4), review(3)];

    it('carries a question’s own end labels into the summary and the snapshot, and only those', () => {
        const s = summarize(reviews, criteria);
        expect(s.criteria[0]).toMatchObject({ lowLabel: 'Hard to follow', highLabel: 'Crystal clear' });
        expect(s.criteria[1].lowLabel).toBeUndefined();
        const snap = buildSnapshot({ sessionTitle: 'T', presenterName: 'P', reviews, criteria, publishedAt: 1 });
        expect(snap.criteria[0]).toMatchObject({ lowLabel: 'Hard to follow', highLabel: 'Crystal clear' });
        expect('lowLabel' in snap.criteria[1]).toBe(false);
    });
});

describe('short answers', () => {
    const criteria = [
        ...toRubric(templateById('standard')!).criteria,
        { key: 'improve', label: 'Improve', description: 'One thing', allowNotObserved: true, type: 'text' as const },
    ];
    const reviews = [
        review(5, {}, { texts: { improve: 'A' } }),
        review(4, {}, { texts: { improve: 'B' }, moderation: { excluded: false, commentHidden: true } }),
        review(3, {}, { texts: { improve: null } }),
        review(2, {}, { texts: { improve: 'D' }, moderation: { excluded: true, commentHidden: false } }),
        review(4, {}, { texts: { improve: 'E' } }),
    ];

    it('shows only answers from included reviews whose written feedback isn’t hidden', () => {
        const s = summarize(reviews, criteria);
        expect(s.texts).toEqual([{ key: 'improve', label: 'Improve', description: 'One thing', answers: ['A', 'E'], hiddenCount: 1 }]);
        expect(s.criteria.map((c) => c.key)).not.toContain('improve');
    });

    it('snapshots carry the visible answers, shuffled', () => {
        const snap = buildSnapshot({ sessionTitle: 'T', presenterName: 'P', reviews, criteria, publishedAt: 1, random: () => 0 });
        expect(snap.texts).toEqual([{ key: 'improve', label: 'Improve', description: 'One thing', answers: ['E', 'A'] }]);
        expect(JSON.stringify(snap)).not.toContain('"B"');
    });
});
