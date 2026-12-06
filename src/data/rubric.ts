// Review questions and templates. Each session stores its own copy of the questions it uses
// (session.rubric), so changing a template never changes the meaning of reviews already
// collected. Sessions without one use STANDARD (the original DESIGN.md §6 rubric).
// firestore.rules reads rubricKeys / requiredKeys / minNumeric from the session doc; keep
// MAX_CRITERIA in sync with requiredScored() there.
import { textError } from './validation';

/** 'scale' = a 1–5 rating (the default; older data has no type). 'yesno' = Yes / No. 'text' = a short written answer. */
export type QuestionType = 'scale' | 'yesno' | 'text';

/** One review question. */
export interface Criterion {
    /** Stable id, used as the key in each review's scores map. Letters, digits and _ only. */
    key: string;
    label: string;
    description: string;
    /** Whether the reviewer may answer "Not observed" instead of a score or yes/no (short answers: leave it empty). */
    allowNotObserved: boolean;
    /** Missing = 'scale'. Ratings go in a review's scores map, yes/no in its answers map, short answers in texts. */
    type?: QuestionType;
    /** Ratings only: what 1 and 5 mean. Missing = the standard ANCHORS ends. */
    lowLabel?: string;
    highLabel?: string;
}

export const isYesNo = (c: Pick<Criterion, 'type'>) => c.type === 'yesno';
export const isText = (c: Pick<Criterion, 'type'>) => c.type === 'text';
export const isRating = (c: Pick<Criterion, 'type'>) => !isYesNo(c) && !isText(c);
export const ratingQuestions = (criteria: Criterion[]) => criteria.filter(isRating);
export const yesNoQuestions = (criteria: Criterion[]) => criteria.filter(isYesNo);
export const textQuestions = (criteria: Criterion[]) => criteria.filter(isText);

/** What "not allowing Not observed" means for each type, as the editor and lists say it. */
export const requiredLabel = (c: Pick<Criterion, 'type'>) => (isRating(c) ? 'Always scored' : 'Always answered');

/** The type's name in lists and pickers ('' for ratings, the default). */
export const typeLabel = (c: Pick<Criterion, 'type'>) => (isYesNo(c) ? 'Yes / No' : isText(c) ? 'Short answer' : '');

/** The questions a session uses, copied from a template when the session is created. */
export interface Rubric {
    /** The template it came from (for display; the copy is what counts). */
    templateId: string;
    name: string;
    criteria: Criterion[];
    /** A review needs at least this many numeric (not "Not observed") rating scores. Yes/no don't count. */
    minNumeric: number;
}

export interface RubricTemplate extends Rubric {
    /** Shown when choosing a template. */
    summary: string;
}

/** An instructor's own template (templates/{templateId}). Its questions are copies, like a session's. */
export interface MyTemplate extends RubricTemplate {
    ownerUid: string;
    updatedAt: number;
}

/** A question in an instructor's own bank (questions/{key}). */
export interface BankQuestion extends Criterion {
    ownerUid: string;
    /** The built-in question this is an edited copy of; it then replaces that one in the picker. */
    basedOn?: string;
}

/** Whether a key came from newQuestionKey() (the only keys the bank and the rules accept). */
export const isBankKey = (key: string) => /^q[a-z0-9]{9}$/.test(key);

/** A new, unique question key: "q" + 9 random lowercase letters/digits (an identifier, never reserved). */
export function newQuestionKey(): string {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789';
    const bytes = crypto.getRandomValues(new Uint8Array(9));
    return 'q' + Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/** Field names the review form uses for its own errors (ReviewErrors). */
const RESERVED_KEYS = ['presenter', 'scores', 'overall', 'feedback'];

/** The rules unroll the required-question check, so a rubric has at most this many questions. */
export const MAX_CRITERIA = 12;

/** The rules check each short answer's length one by one (unrolled), so at most this many. */
export const MAX_TEXT_QUESTIONS = 3;

/** The question bank. The first six are DESIGN.md §6's rubric; keep those keys unchanged. */
export const QUESTION_BANK: Criterion[] = [
    {
        key: 'clarity',
        label: 'Clarity and organization',
        description: 'Clear purpose, understandable explanations, logical sequence',
        allowNotObserved: true,
    },
    {
        key: 'materials',
        label: 'Slides and materials',
        description: 'Readability, useful visuals, appropriate amount of content',
        allowNotObserved: true,
    },
    {
        key: 'project',
        label: 'Project quality',
        description: 'Quality of work, reasoning, evidence, and demonstrated results',
        allowNotObserved: true,
    },
    {
        key: 'delivery',
        label: 'Delivery and engagement',
        description: 'Audible voice, pace, audience connection, explanation',
        allowNotObserved: true,
    },
    {
        key: 'understanding',
        label: 'Subject understanding',
        description: 'Command of topic and explanation of choices/tradeoffs',
        allowNotObserved: true,
    },
    {
        key: 'timing',
        label: 'Time management',
        description: 'Pacing and completion within allotted time',
        allowNotObserved: true,
    },
    {
        key: 'capstone',
        label: 'Meets Capstone expectations',
        description: 'Scope, polish and rigor expected of a Capstone project',
        allowNotObserved: false,
    },
    {
        key: 'technical',
        label: 'Technical depth',
        description: 'Difficulty of the work and how well the technical choices are explained',
        allowNotObserved: true,
    },
    {
        key: 'demo',
        label: 'Demo',
        description: 'The demo worked and showed the key features',
        allowNotObserved: true,
    },
    {
        key: 'questions',
        label: 'Handling questions',
        description: 'Clear, accurate answers to audience questions',
        allowNotObserved: true,
    },
    {
        key: 'teamwork',
        label: 'Teamwork',
        description: 'Every member contributed and the team presented as one',
        allowNotObserved: true,
    },
    {
        key: 'demoRan',
        label: 'Did the demo run without crashing?',
        description: 'The software worked during the presentation',
        allowNotObserved: true,
        type: 'yesno',
    },
    {
        key: 'onTime',
        label: 'Did they finish within the time limit?',
        description: 'Ended on time without rushing the last part',
        allowNotObserved: true,
        type: 'yesno',
    },
    {
        key: 'buildShown',
        label: 'Was a working build shown?',
        description: 'A real, running version of the project, not only slides or video',
        allowNotObserved: true,
        type: 'yesno',
    },
    {
        key: 'improve',
        label: 'One thing they should improve',
        description: 'Specific and kind: what would make the next version better?',
        allowNotObserved: true,
        type: 'text',
    },
    {
        key: 'strongest',
        label: 'The strongest part',
        description: 'What should they keep doing?',
        allowNotObserved: true,
        type: 'text',
    },
    {
        key: 'question',
        label: 'A question you still have',
        description: 'Something you wanted to ask but didn’t get to',
        allowNotObserved: true,
        type: 'text',
    },
];

const bank = (...keys: string[]): Criterion[] =>
    keys.map((key) => {
        const c = QUESTION_BANK.find((q) => q.key === key);
        if (!c) throw new Error(`Unknown question ${key}`);
        return { ...c };
    });

const STANDARD_KEYS = ['clarity', 'materials', 'project', 'delivery', 'understanding', 'timing'];

/** Built-in templates (read-only). The first is the default. */
export const TEMPLATES: RubricTemplate[] = [
    {
        templateId: 'standard',
        name: 'Standard presentation',
        summary: 'The six core criteria. Good for most class presentations.',
        criteria: bank(...STANDARD_KEYS),
        minNumeric: 4,
    },
    {
        templateId: 'capstone',
        name: 'Capstone',
        summary: 'The six core criteria plus “Meets Capstone expectations” (always scored).',
        criteria: bank(...STANDARD_KEYS, 'capstone'),
        minNumeric: 5,
    },
    {
        templateId: 'software-demo',
        name: 'Software demo',
        summary: 'For project demos: technical depth, the demo itself, handling questions, and “Did the demo run without crashing?”.',
        criteria: bank('clarity', 'project', 'technical', 'demo', 'demoRan', 'delivery', 'questions', 'timing'),
        minNumeric: 5,
    },
    {
        templateId: 'team',
        name: 'Team presentation',
        summary: 'The six core criteria plus teamwork.',
        criteria: bank(...STANDARD_KEYS, 'teamwork'),
        minNumeric: 5,
    },
];

export const STANDARD: Rubric = toRubric(TEMPLATES[0]);

/** The session's copy of a template (drops the display-only summary). */
export function toRubric(t: RubricTemplate): Rubric {
    return { templateId: t.templateId, name: t.name, criteria: t.criteria.map((c) => ({ ...c })), minNumeric: t.minNumeric };
}

/** A copy of a question with only the stored fields (and no type for ratings, like older data). */
export function cleanCriterion(c: Criterion): Criterion {
    return {
        key: c.key,
        label: c.label.trim(),
        description: c.description.trim(),
        allowNotObserved: c.allowNotObserved,
        ...(isYesNo(c) ? { type: 'yesno' as const } : isText(c) ? { type: 'text' as const } : customEnds(c)),
    };
}

/** What 1 and 5 mean for a rating question (the standard anchors unless it says otherwise). */
export function scaleEnds(c: Pick<Criterion, 'lowLabel' | 'highLabel'>): { low: string; high: string } {
    return { low: c.lowLabel?.trim() || ANCHORS[0], high: c.highLabel?.trim() || ANCHORS[4] };
}

/** Whether a rating question has its own end labels (then the 2–4 anchors don't apply). */
export function hasCustomEnds(c: Pick<Criterion, 'lowLabel' | 'highLabel' | 'type'>): boolean {
    if (!isRating(c)) return false;
    const { low, high } = scaleEnds(c);
    return low !== ANCHORS[0] || high !== ANCHORS[4];
}

/** The end labels to store: none when they're the standard ones. */
function customEnds(c: Criterion): Pick<Criterion, 'lowLabel' | 'highLabel'> {
    if (!hasCustomEnds(c)) return {};
    const { low, high } = scaleEnds(c);
    return { lowLabel: low, highLabel: high };
}

/** The label for one score of a question: an end label, a standard anchor, or just "n of 5". */
export function scoreLabel(c: Pick<Criterion, 'lowLabel' | 'highLabel' | 'type'>, v: number): string {
    if (!hasCustomEnds(c)) return ANCHORS[v - 1];
    const { low, high } = scaleEnds(c);
    return v === 1 ? low : v === 5 ? high : `${v} of 5`;
}

export const templateById = (id: string) => TEMPLATES.find((t) => t.templateId === id);

/** The questions a session uses (older sessions have none stored: the standard rubric). */
export const sessionRubric = (session: { rubric?: Rubric } | null | undefined): Rubric => session?.rubric ?? STANDARD;

/**
 * What firestore.rules checks reviews against; written next to the rubric on the session.
 * rubricKeys/requiredKeys are the rating questions (a review's scores), yesNoKeys/
 * requiredYesNoKeys the yes/no ones (its answers), textKeys/requiredTextKeys the short answers (its texts).
 */
export function rubricRuleFields(r: Rubric) {
    const ratings = ratingQuestions(r.criteria);
    const yesNo = yesNoQuestions(r.criteria);
    const texts = textQuestions(r.criteria);
    return {
        rubricKeys: ratings.map((c) => c.key),
        requiredKeys: ratings.filter((c) => !c.allowNotObserved).map((c) => c.key),
        yesNoKeys: yesNo.map((c) => c.key),
        requiredYesNoKeys: yesNo.filter((c) => !c.allowNotObserved).map((c) => c.key),
        textKeys: texts.map((c) => c.key),
        requiredTextKeys: texts.filter((c) => !c.allowNotObserved).map((c) => c.key),
        minNumeric: r.minNumeric,
    };
}

/** A problem with a rubric's shape, or null. (Built-ins are checked by the unit tests.) */
export function rubricProblem(r: Rubric): string | null {
    if (r.criteria.length === 0) return 'A rubric needs at least one question.';
    if (r.criteria.length > MAX_CRITERIA) return `A rubric can have at most ${MAX_CRITERIA} questions.`;
    const keys = r.criteria.map((c) => c.key);
    if (new Set(keys).size !== keys.length) return 'Each question needs a different key.';
    if (keys.some((k) => !/^[A-Za-z][A-Za-z0-9_]{0,39}$/.test(k))) return 'Question keys must be letters, digits and _.';
    if (keys.some((k) => RESERVED_KEYS.includes(k))) return `Question keys can't be ${RESERVED_KEYS.join(', ')}.`;
    for (const c of r.criteria) {
        const problem = criterionProblem(c);
        if (problem) return problem;
    }
    if (r.criteria.some((c) => c.type !== undefined && c.type !== 'scale' && c.type !== 'yesno' && c.type !== 'text')) return 'Unknown question type.';
    if (textQuestions(r.criteria).length > MAX_TEXT_QUESTIONS) return `A rubric can have at most ${MAX_TEXT_QUESTIONS} short-answer questions.`;
    const ratings = ratingQuestions(r.criteria);
    if (ratings.length === 0) return 'A rubric needs at least one 1–5 rating question.';
    const required = ratings.filter((c) => !c.allowNotObserved).length;
    if (!Number.isInteger(r.minNumeric) || r.minNumeric < Math.max(1, required) || r.minNumeric > ratings.length) {
        return 'The number of rating questions reviewers must score has to be between the always-scored ones and all of them.';
    }
    return null;
}

/** A problem with one question's text, or null. */
export function criterionProblem(c: Pick<Criterion, 'label' | 'description' | 'lowLabel' | 'highLabel' | 'type'>): string | null {
    const named = c.label.trim();
    return (
        textError(c.label, 'questionLabel', 'Each question’s title') ??
        textError(c.description, 'questionDescription', `The description of “${named}”`) ??
        (!isRating(c)
            ? null
            : textError(c.lowLabel ?? '', 'endLabel', `What 1 means for “${named}”`) ??
              textError(c.highLabel ?? '', 'endLabel', `What 5 means for “${named}”`))
    );
}

/** A problem with a template (its name, then its questions), or null. */
export function templateProblem(t: Pick<RubricTemplate, 'name' | 'summary' | 'criteria' | 'minNumeric'>): string | null {
    return (
        textError(t.name, 'templateName', 'Template name') ??
        textError(t.summary, 'templateSummary', 'Summary') ??
        rubricProblem({ templateId: '', name: t.name, criteria: t.criteria, minNumeric: t.minNumeric })
    );
}

/** Anchors for scores and overall stars. Index 0 = score 1. */
export const ANCHORS = ['Needs substantial improvement', 'Developing', 'Meets expectations', 'Strong', 'Excellent'] as const;

export const SCORE_VALUES = [1, 2, 3, 4, 5] as const;

/** Publishing needs at least this many included reviews. */
export const MIN_PUBLISH_REVIEWS = 3;

/** A criterion is shown to presenters only with at least this many numeric scores. */
export const MIN_CRITERION_SCORES = 3;
