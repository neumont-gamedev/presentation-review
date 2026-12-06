// Parses a "Webpage, Complete" save of a My Neumont course page into a roster.
// String-based (no DOM) so it runs in the browser and in Node alike.

export interface ParsedStudent {
    /** Email username, e.g. "jdoe". */
    id: string;
    firstName: string;
    lastName: string;
    /** The <img src> as saved, e.g. "./Page_files/9320ff92-…", or null when the card has no photo. */
    photoSrc: string | null;
}

export interface ParsedRoster {
    /** e.g. "NEU100-SA1 - College Success Strategies - Section A1" */
    className: string;
    /** e.g. "neu100-sa1" */
    classId: string;
    students: ParsedStudent[];
    warnings: string[];
}

export function parsePortalPage(html: string, fallbackName = 'class'): ParsedRoster {
    // Page title looks like "NEU100-SA1 - College Success Strategies - Section A1 | My Neumont".
    const title = decodeEntities(html.match(/<title>([^<]*)<\/title>/)?.[1] ?? '').trim();
    const className = title.replace(/\s*[|_]\s*My Neumont\s*$/, '').trim() || fallbackName;
    const classId = slugify(className.split(' - ')[0] || fallbackName);

    const students: ParsedStudent[] = [];
    const warnings: string[] = [];

    // Each student is rendered as an <app-student-card> containing the photo and a mailto link.
    for (const card of html.split('<app-student-card').slice(1)) {
        const img = card.match(/<img[^>]*class="card-img-top"[^>]*>/)?.[0];
        const email = card.match(/href="mailto:([^"?]+@student\.neumont\.edu)"/)?.[1];
        // Link text is "Legal Last", or "<u>Preferred</u> Legal Last" when the student has a preferred name.
        const linkHtml = card.match(/href="mailto:[^"?]+@student\.neumont\.edu"[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? '';
        const preferred = decodeEntities(linkHtml.match(/<u[^>]*>([^<]*)<\/u>/)?.[1] ?? '').trim();
        const legalName = decodeEntities(linkHtml.replace(/<u[^>]*>[^<]*<\/u>/, '').replace(/<[^>]*>/g, ''))
            .replace(/\s+/g, ' ')
            .trim();

        if (!email || !legalName) {
            warnings.push(`Skipped a card with missing ${!email ? 'email' : 'name'}.`);
            continue;
        }

        const id = email.split('@')[0].toLowerCase();
        const { first, last: lastName } = splitName(legalName, id);
        const firstName = preferred || first;

        const src = img?.match(/src="([^"]*)"/)?.[1];
        const photoSrc = src && !src.startsWith('http') && !src.startsWith('data:') ? decodeEntities(src) : null;
        if (!photoSrc) warnings.push(`No photo for ${firstName} ${lastName} (will use initials).`);

        // The email is only used to derive the id; it isn't kept.
        students.push({ id, firstName, lastName, photoSrc });
    }

    students.sort((a, b) => a.lastName.localeCompare(b.lastName) || a.firstName.localeCompare(b.firstName));
    return { className, classId, students, warnings };
}

/** The file name part of a saved <img src>, used to find the photo among the saved files. */
export function photoFileName(photoSrc: string): string {
    return decodeURIComponent(photoSrc).split(/[\\/]/).pop() ?? photoSrc;
}

// Student emails are <first initial(s)><last name>, so the longest run of trailing words that
// matches the end of the email id is the last name ("Juan Carlos De La Rosa" / jdelarosa).
export function splitName(name: string, id: string): { first: string; last: string } {
    const words = name.split(' ');
    for (let i = 1; i < words.length; i++) {
        const last = words.slice(i).join(' ');
        if (id.endsWith(last.toLowerCase().replace(/[^a-z]/g, ''))) {
            return { first: words.slice(0, i).join(' '), last };
        }
    }
    return { first: words.slice(0, -1).join(' ') || name, last: words.length > 1 ? words[words.length - 1] : '' };
}

function slugify(s: string): string {
    return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function decodeEntities(s: string): string {
    return s
        .replace(/&amp;/g, '&')
        .replace(/&#39;|&apos;/g, "'")
        .replace(/&quot;/g, '"')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&nbsp;/g, ' ');
}
