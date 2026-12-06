import { describe, expect, it } from 'vitest';
import { parsePortalPage, photoFileName, splitName } from './parsePortalPage';

// Trimmed-down copy of the portal markup (Angular attributes removed, names made up).
const card = (email: string, nameHtml: string, img?: string) => `
<app-student-card><div class="card"><div class="row g-0">
${img ? `<div class="col-4"><button><img loading="lazy" class="card-img-top" src="${img}" alt="x"></button></div>` : ''}
<div class="col"><div class="card-body p-2"><dl class="m-0"><dt class="din-regular">
<a href="mailto:${email}">${nameHtml}</a></dt><dt>BSCS</dt>
<dd><a href="mailto:studentaffairs@neumont.edu?subject=x">Not Found</a></dd></dl></div></div></div></div></app-student-card>`;

const page = `<html><head><title>NEU100-SA1 - College Success Strategies - Section A1 | My Neumont</title></head><body>
${card('abrown@student.neumont.edu', '<!----> Alex Brown', './Page_files/1111-aaaa')}
${card('dkim@student.neumont.edu', '<u class="din-bold">Danny</u><!----> Daniel Kim', './Page_files/2222-bbbb')}
${card('jdelarosa@student.neumont.edu', '<!----> Juan Carlos De La Rosa')}
${card('broken@example.com', 'Nobody')}
</body></html>`;

describe('parsePortalPage', () => {
    const roster = parsePortalPage(page);

    it('reads the class name and id from the title', () => {
        expect(roster.className).toBe('NEU100-SA1 - College Success Strategies - Section A1');
        expect(roster.classId).toBe('neu100-sa1');
    });

    it('extracts students sorted by last name', () => {
        expect(roster.students.map((s) => s.id)).toEqual(['abrown', 'jdelarosa', 'dkim']);
    });

    it('prefers the underlined preferred name', () => {
        const danny = roster.students.find((s) => s.id === 'dkim')!;
        expect(danny.firstName).toBe('Danny');
        expect(danny.lastName).toBe('Kim');
    });

    it('splits multi-word last names using the email', () => {
        const juan = roster.students.find((s) => s.id === 'jdelarosa')!;
        expect(juan.firstName).toBe('Juan Carlos');
        expect(juan.lastName).toBe('De La Rosa');
    });

    it('keeps the saved photo path and notes missing photos', () => {
        expect(roster.students.find((s) => s.id === 'abrown')!.photoSrc).toBe('./Page_files/1111-aaaa');
        expect(roster.students.find((s) => s.id === 'jdelarosa')!.photoSrc).toBeNull();
        expect(roster.warnings.some((w) => w.includes('Juan Carlos'))).toBe(true);
    });

    it('skips cards without a student email', () => {
        expect(roster.students).toHaveLength(3);
    });
});

describe('helpers', () => {
    it('photoFileName takes the last path segment', () => {
        expect(photoFileName('./My%20Page_files/abc-123')).toBe('abc-123');
    });

    it('splitName falls back to the last word', () => {
        expect(splitName('Sam Lee', 'unrelated')).toEqual({ first: 'Sam', last: 'Lee' });
    });
});
