import { describe, expect, it } from 'vitest';
import { ANCHORS, cleanCriterion, criterionProblem, hasCustomEnds, isBankKey, scaleEnds, scoreLabel, MAX_CRITERIA, newQuestionKey, QUESTION_BANK, rubricProblem, templateProblem, rubricRuleFields, STANDARD, TEMPLATES, templateById, toRubric, type Criterion } from './rubric';
import { codePoints, normalizeProjectUrl, projectUrlError, studentIdFromEmail, textError, validateReview, type ReviewDraft } from './validation';
import { looksLikeToken, randomToken, sha256, sha256Hex } from './tokens';

const allScores = (v: number | null) => Object.fromEntries(STANDARD.criteria.map((c) => [c.key, v]));

const draft = (overrides: Partial<ReviewDraft> = {}): ReviewDraft => ({
    presenterId: 'p1',
    scores: allScores(4),
    answers: {},
    texts: {},
    overall: 4,
    feedback: 'Clear slides, speak a bit slower.',
    ...overrides,
});

describe('feedback length (AC-06)', () => {
    const text = (n: number) => 'x'.repeat(n);
    it.each([
        [9, false],
        [10, true],
        [500, true],
        [501, false],
    ])('%i code points → valid: %s', (n, ok) => {
        expect(textError(text(n), 'feedback', 'Feedback') === null).toBe(ok);
    });

    it('counts code points after trimming', () => {
        expect(textError(`   ${'x'.repeat(9)}   `, 'feedback', 'Feedback')).not.toBeNull();
        expect(codePoints('😀😀')).toBe(2);
        expect(textError('😀'.repeat(500), 'feedback', 'Feedback')).toBeNull();
        expect(textError('😀'.repeat(501), 'feedback', 'Feedback')).not.toBeNull();
    });

    it('treats markup as plain text', () => {
        const r = validateReview(draft({ feedback: '<b>bold</b> <script>x</script>' }));
        expect(r.input?.feedback).toBe('<b>bold</b> <script>x</script>');
    });
});

describe('validateReview (AC-05)', () => {
    it('accepts a complete review and trims the feedback', () => {
        const r = validateReview(draft({ feedback: '  Great demo, more eye contact.  ' }));
        expect(r.errors).toEqual({});
        expect(r.input?.feedback).toBe('Great demo, more eye contact.');
        expect(Object.keys(r.input!.scores)).toHaveLength(6);
    });

    it('rejects a missing presenter, criterion, or stars', () => {
        const { clarity: _omit, ...five } = allScores(4);
        expect(validateReview(draft({ presenterId: '' })).errors.presenter).toBeDefined();
        expect(validateReview(draft({ scores: five })).errors.clarity).toBeDefined();
        expect(validateReview(draft({ overall: undefined })).errors.overall).toBeDefined();
    });

    it('allows Not observed but requires four numeric scores', () => {
        const two = { ...allScores(3), timing: null, materials: null };
        expect(validateReview(draft({ scores: two })).errors).toEqual({});
        const three = { ...two, project: null };
        expect(validateReview(draft({ scores: three })).errors.scores).toBeDefined();
    });

    it('rejects out-of-range scores', () => {
        expect(validateReview(draft({ scores: { ...allScores(4), clarity: 6 } })).errors.clarity).toBeDefined();
        expect(validateReview(draft({ overall: 0 })).errors.overall).toBeDefined();
        expect(validateReview(draft({ overall: 2.5 })).errors.overall).toBeDefined();
    });
});

describe('tokens', () => {
    it('makes 256-bit url-safe tokens', () => {
        const t = randomToken();
        expect(t).toHaveLength(43);
        expect(looksLikeToken(t)).toBe(true);
        expect(looksLikeToken('short')).toBe(false);
        expect(looksLikeToken('../../etc/passwd/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')).toBe(false);
    });

    it('fallback SHA-256 matches known vectors and WebCrypto', async () => {
        const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
        expect(hex(sha256(new TextEncoder().encode('')))).toBe(
            'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
        );
        expect(hex(sha256(new TextEncoder().encode('abc')))).toBe(
            'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
        );
        const long = 'a'.repeat(1000);
        expect(hex(sha256(new TextEncoder().encode(long)))).toBe(await sha256Hex(long));
    });
});

describe('studentIdFromEmail', () => {
    it('maps student accounts to roster ids and rejects everything else', () => {
        expect(studentIdFromEmail('alee@student.neumont.edu')).toBe('alee');
        expect(studentIdFromEmail('ALee@Student.Neumont.edu')).toBe('alee');
        expect(studentIdFromEmail('rmaple@neumont.edu')).toBeNull();
        expect(studentIdFromEmail('alee@student.neumont.edu.evil.com')).toBeNull();
        expect(studentIdFromEmail('a@b@student.neumont.edu')).toBeNull();
        expect(studentIdFromEmail(null)).toBeNull();
    });
});

describe('project links', () => {
    it('normalizes to an https URL, adding the scheme when missing', () => {
        expect(normalizeProjectUrl('')).toBe('');
        expect(normalizeProjectUrl('  github.com/alee/robot  ')).toBe('https://github.com/alee/robot');
        expect(normalizeProjectUrl('https://GitHub.com/alee')).toBe('https://github.com/alee');
        expect(normalizeProjectUrl('alee.itch.io')).toBe('https://alee.itch.io/');
        expect(normalizeProjectUrl('example.com:8080/demo')).toBe('https://example.com:8080/demo');
        // Non-ASCII is encoded, so it passes the rules' printable-ASCII check.
        expect(normalizeProjectUrl('https://münchen.de/é')).toBe('https://xn--mnchen-3ya.de/%C3%A9');
    });

    it('rejects anything that is not a public https link', () => {
        for (const bad of ['http://github.com', 'javascript:alert(1)', 'data:text/html,x', 'ftp://x.com', 'localhost:3000', 'not a link', 'https://user:pw@x.com']) {
            expect(normalizeProjectUrl(bad)).toBeNull();
        }
        expect(normalizeProjectUrl('https://e.com/' + 'a'.repeat(300))).toBeNull();
    });

    it('explains the problem', () => {
        expect(projectUrlError('')).toBeNull();
        expect(projectUrlError('github.com/x')).toBeNull();
        expect(projectUrlError('http://github.com/x')).toMatch(/https/);
        expect(projectUrlError('nope')).toMatch(/web link/);
    });
});

describe('templates', () => {
    it('built-in templates are well formed and the standard one is DESIGN.md §6', () => {
        for (const t of TEMPLATES) expect(rubricProblem(toRubric(t)), t.name).toBeNull();
        expect(STANDARD.criteria.map((c) => c.key)).toEqual(['clarity', 'materials', 'project', 'delivery', 'understanding', 'timing']);
        expect(STANDARD.minNumeric).toBe(4);
        expect(new Set(QUESTION_BANK.map((q) => q.key)).size).toBe(QUESTION_BANK.length);
    });

    it('capstone adds an always-scored question', () => {
        const capstone = toRubric(templateById('capstone')!);
        expect(rubricRuleFields(capstone)).toEqual({
            rubricKeys: [...STANDARD.criteria.map((c) => c.key), 'capstone'],
            requiredKeys: ['capstone'],
            yesNoKeys: [],
            requiredYesNoKeys: [],
            textKeys: [],
            requiredTextKeys: [],
            minNumeric: 5,
        });
    });

    it('rejects malformed rubrics', () => {
        const base = toRubric(templateById('standard')!);
        expect(rubricProblem({ ...base, criteria: [] })).toMatch(/at least one/);
        expect(rubricProblem({ ...base, criteria: [...base.criteria, base.criteria[0]] })).toMatch(/different key/);
        const many = Array.from({ length: MAX_CRITERIA + 1 }, (_, i) => ({ ...base.criteria[0], key: `q${i}` }));
        expect(rubricProblem({ ...base, criteria: many, minNumeric: 1 })).toMatch(/at most/);
        expect(rubricProblem({ ...base, criteria: [{ ...base.criteria[0], key: 'overall' }], minNumeric: 1 })).toMatch(/can't be/);
        expect(rubricProblem({ ...base, criteria: [{ ...base.criteria[0], key: 'has space' }], minNumeric: 1 })).toMatch(/letters/);
        expect(rubricProblem({ ...base, minNumeric: 7 })).toMatch(/must score/);
        expect(rubricProblem({ ...base, minNumeric: 0 })).toMatch(/must score/);
    });

    it('validates reviews against the session rubric', () => {
        const capstone = toRubric(templateById('capstone')!);
        const scores = { ...allScores(4), capstone: 4 };
        expect(validateReview(draft({ scores }), capstone).errors).toEqual({});
        expect(validateReview(draft({ scores }), capstone).input!.scores).toEqual(scores);
        // Capstone has no "Not observed".
        expect(validateReview(draft({ scores: { ...scores, capstone: null } }), capstone).errors.capstone).toMatch(/1 to 5/);
        // Missing the extra question.
        expect(validateReview(draft({ scores: allScores(4) }), capstone).errors.capstone).toBeDefined();
        // 5 of 7 scored is the minimum.
        const four = { ...allScores(null), clarity: 4, materials: 4, project: 4, capstone: 4 };
        expect(validateReview(draft({ scores: four }), capstone).errors.scores).toMatch(/at least 5/);
        expect(validateReview(draft({ scores: { ...four, delivery: 3 } }), capstone).errors).toEqual({});
        // Extra keys from another rubric are dropped from the input.
        expect(Object.keys(validateReview(draft({ scores }), STANDARD).input!.scores)).not.toContain('capstone');
    });
});

describe('own templates and questions', () => {
    it('new question keys are random identifiers the bank accepts', () => {
        const keys = new Set(Array.from({ length: 200 }, newQuestionKey));
        expect(keys.size).toBe(200);
        for (const k of keys) expect(isBankKey(k)).toBe(true);
        for (const k of ['clarity', 'capstone', 'q12345678', 'Q123456789', 'q12345678!']) expect(isBankKey(k)).toBe(false);
        const rubric = { ...STANDARD, criteria: [...STANDARD.criteria, { key: newQuestionKey(), label: 'Extra', description: '', allowNotObserved: true }] };
        expect(rubricProblem(rubric)).toBeNull();
    });

    it('checks a template’s name, summary and question text', () => {
        const t = { name: 'Capstone final', summary: '', criteria: STANDARD.criteria, minNumeric: 4 };
        expect(templateProblem(t)).toBeNull();
        expect(templateProblem({ ...t, name: '  ' })).toMatch(/Template name/);
        expect(templateProblem({ ...t, name: 'x'.repeat(81) })).toMatch(/at most 80/);
        expect(templateProblem({ ...t, criteria: [{ ...STANDARD.criteria[0], label: '' }, ...STANDARD.criteria.slice(1)] })).toMatch(/title/);
        expect(templateProblem({ ...t, criteria: [{ ...STANDARD.criteria[0], description: 'd'.repeat(201) }], minNumeric: 1 })).toMatch(/description/);
    });
});

describe('yes/no questions', () => {
    const demo = toRubric(templateById('software-demo')!);
    const rated = Object.fromEntries(demo.criteria.filter((c) => c.type !== 'yesno').map((c) => [c.key, 4]));

    it('the software demo template has one optional yes/no question, kept out of the ratings', () => {
        expect(rubricProblem(demo)).toBeNull();
        expect(rubricRuleFields(demo)).toMatchObject({ yesNoKeys: ['demoRan'], requiredYesNoKeys: [] });
        expect(rubricRuleFields(demo).rubricKeys).not.toContain('demoRan');
    });

    it('validates answers and puts them in their own map', () => {
        const ok = validateReview(draft({ scores: rated, answers: { demoRan: false } }), demo);
        expect(ok.errors).toEqual({});
        expect(ok.input!.answers).toEqual({ demoRan: false });
        expect(ok.input!.scores).not.toHaveProperty('demoRan');
        expect(validateReview(draft({ scores: rated, answers: { demoRan: null } }), demo).errors).toEqual({});
        expect(validateReview(draft({ scores: rated, answers: {} }), demo).errors.demoRan).toMatch(/Yes, No or Not observed/);
        const always = { ...demo, criteria: demo.criteria.map((c) => (c.key === 'demoRan' ? { ...c, allowNotObserved: false } : c)) };
        expect(validateReview(draft({ scores: rated, answers: { demoRan: null } }), always).errors.demoRan).toMatch(/Yes or No/);
    });

    it('a rubric needs at least one rating question, and yes/no don’t count toward the minimum', () => {
        const yesNoOnly = { ...STANDARD, criteria: [QUESTION_BANK.find((q) => q.key === 'demoRan')!], minNumeric: 1 };
        expect(rubricProblem(yesNoOnly)).toMatch(/at least one 1–5 rating/);
        expect(rubricProblem({ ...demo, minNumeric: 8 })).toMatch(/must score/); // 7 ratings + 1 yes/no
    });
});

describe('scale end labels', () => {
    const base: Criterion = { key: 'clarity', label: 'Clarity', description: '', allowNotObserved: true };

    it('defaults to the standard anchors', () => {
        expect(scaleEnds(base)).toEqual({ low: ANCHORS[0], high: ANCHORS[4] });
        expect(hasCustomEnds(base)).toBe(false);
        expect(scoreLabel(base, 4)).toBe('Strong');
    });

    it('uses a question’s own labels; the middle scores are then just numbers', () => {
        const c = { ...base, lowLabel: ' Strongly disagree ', highLabel: '' };
        expect(scaleEnds(c)).toEqual({ low: 'Strongly disagree', high: ANCHORS[4] });
        expect(hasCustomEnds(c)).toBe(true);
        expect(scoreLabel(c, 1)).toBe('Strongly disagree');
        expect(scoreLabel(c, 3)).toBe('3 of 5');
        expect(scoreLabel(c, 5)).toBe(ANCHORS[4]);
    });

    it('stores labels only when they differ from the standard ones, and never on yes/no questions', () => {
        expect(cleanCriterion({ ...base, lowLabel: '', highLabel: ANCHORS[4] })).toEqual(base);
        expect(cleanCriterion({ ...base, lowLabel: 'Never', highLabel: ' Always ' })).toEqual({ ...base, lowLabel: 'Never', highLabel: 'Always' });
        expect(cleanCriterion({ ...base, type: 'yesno', lowLabel: 'Never' })).toEqual({ ...base, type: 'yesno' });
    });

    it('limits labels to 40 characters', () => {
        expect(criterionProblem({ ...base, lowLabel: 'x'.repeat(40) })).toBeNull();
        expect(criterionProblem({ ...base, highLabel: 'x'.repeat(41) })).toMatch(/What 5 means/);
        expect(criterionProblem({ ...base, type: 'yesno', highLabel: 'x'.repeat(41) })).toBeNull();
    });
});

describe('short answers', () => {
    const rubric = {
        ...STANDARD,
        criteria: [
            ...STANDARD.criteria,
            { key: 'improve', label: 'Improve', description: '', allowNotObserved: false, type: 'text' as const },
            { key: 'strongest', label: 'Strongest', description: '', allowNotObserved: true, type: 'text' as const },
        ],
    };

    it('trims answers, stores empty optional ones as null, and never counts them as scores', () => {
        const { errors, input } = validateReview(draft({ texts: { improve: '  Slow down  ', strongest: '   ' } }), rubric);
        expect(errors).toEqual({});
        expect(input!.texts).toEqual({ improve: 'Slow down', strongest: null });
        expect(Object.keys(input!.scores)).toEqual(STANDARD.criteria.map((c) => c.key));
    });

    it('requires always-answered ones and limits length to 200 code points', () => {
        expect(validateReview(draft({ texts: {} }), rubric).errors.improve).toMatch(/Write a short answer/);
        expect(validateReview(draft({ texts: { improve: '😀'.repeat(200) } }), rubric).errors).toEqual({});
        expect(validateReview(draft({ texts: { improve: 'ok', strongest: 'x'.repeat(201) } }), rubric).errors.strongest).toMatch(/at most 200/);
    });

    it('rule fields, type checks and the three-question limit', () => {
        expect(rubricRuleFields(rubric)).toMatchObject({ textKeys: ['improve', 'strongest'], requiredTextKeys: ['improve'], rubricKeys: STANDARD.criteria.map((c) => c.key) });
        expect(rubricProblem(rubric)).toBeNull();
        const many = ['a1', 'a2', 'a3', 'a4'].map((key) => ({ key, label: key, description: '', allowNotObserved: true, type: 'text' as const }));
        expect(rubricProblem({ ...STANDARD, criteria: [...STANDARD.criteria, ...many] })).toMatch(/at most 3 short-answer/);
        expect(cleanCriterion({ ...rubric.criteria[6], lowLabel: 'x' })).toEqual({ key: 'improve', label: 'Improve', description: '', allowNotObserved: false, type: 'text' });
    });
});
