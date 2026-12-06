import type { Rubric } from '../data/rubric';

/** A class section with its roster, e.g. "CSC280-SA1". Owned by the instructor who created it. */
export interface ClassInfo {
    id: string;
    ownerUid: string;
    name: string;
    createdAt: number;
}

/** A roster entry imported from My Neumont. */
export interface Student {
    /** Email username, e.g. "jdoe". Stable and unique within a school. */
    id: string;
    firstName: string;
    lastName: string;
    /** Storage path of the portrait, or null to show initials. */
    photoPath: string | null;
    /** The instructor edited the name, so re-imports keep it instead of the portal's. */
    nameEdited?: boolean;
}

export type SessionState = 'draft' | 'open' | 'closed';

export interface Session {
    id: string;
    ownerUid: string;
    classId: string;
    title: string;
    description?: string;
    /** Instructor-provided image shown above the reviewer's presenter list. */
    sessionImageUrl?: string;
    state: SessionState;
    /** Bumped when the join link is rotated; grants from older generations stop working. */
    joinGeneration: number;
    /** Bumped on moderation and presenter renames, to detect changes since publication. */
    resultsRevision: number;
    createdAt: number;
    openedAt?: number;
    closedAt?: number;
    /** Retention: the session and everything in it is deleted after this time (ms). */
    deleteAfter: number;
    /** Roster ids of its presenters, so students can find their sessions (#/presenter). Kept by the console. */
    presenterStudentIds?: string[];
    /** The review questions (copied from a template). Missing on older sessions = STANDARD. */
    rubric?: Rubric;
    /** Derived from rubric for firestore.rules (rubricRuleFields). */
    rubricKeys?: string[];
    requiredKeys?: string[];
    yesNoKeys?: string[];
    requiredYesNoKeys?: string[];
    textKeys?: string[];
    requiredTextKeys?: string[];
    minNumeric?: number;
}

export interface Presenter {
    id: string;
    studentId: string;
    displayName: string;
    projectTitle?: string;
    /** Short plain-text description, shown to reviewers (not in published feedback). */
    description?: string;
    /** https link to the project (GitHub, demo…), shown to reviewers (not in published feedback). */
    projectUrl?: string;
    sortOrder: number;
    active: boolean;
    /** Download URL copied from the roster photo, so phones don't need the Storage SDK. */
    photoUrl: string | null;
    /** The student's own project image (Storage download URL), shown instead of photoUrl in portraits. */
    imageUrl?: string;
    /** Instructor-provided image shown above the presentation details for reviewers. */
    presentationImageUrl?: string;
    /** When the student last edited their own name/title/description/image; cleared when the instructor edits presenter info. */
    studentEditedAt?: number;
}

/** null = "Not observed". */
/** Keyed by the session rubric's rating question keys. */
export type Scores = Record<string, number | null>;

/** Yes/no answers, keyed by the session rubric's yes/no question keys. null = Not observed. */
export type Answers = Record<string, boolean | null>;

/** Short answers, keyed by the session rubric's short-answer question keys. null = left empty. */
export type Texts = Record<string, string | null>;

export interface Moderation {
    commentHidden: boolean;
    excluded: boolean;
    /** Private to the instructor. */
    reason: string;
    updatedBy: string;
    updatedAt: number;
}

export interface Review {
    id: string;
    presenterId: string;
    participantUid: string;
    overall: number;
    scores: Scores;
    /** Missing on reviews from before yes/no questions. */
    answers?: Answers;
    /** Missing on reviews from sessions without short-answer questions. */
    texts?: Texts;
    feedback: string;
    idempotencyKey: string;
    createdAt: number;
    moderation?: Moderation;
}

/** Instructor-only record of what was published for a presenter (sessions/{id}/publications/{presenterId}). */
export interface Publication {
    presenterId: string;
    /** SHA-256 of the current link's token, or null once revoked. */
    linkHash: string | null;
    expiryDays: number;
    expiresAt: number;
    publishedAt: number;
    sourceRevision: number;
    /** How many reviews (included or not) the presenter had when published. */
    sourceReviewCount: number;
    revokedAt?: number;
    snapshot: FeedbackSnapshot;
}

export interface SnapshotCriterion {
    key: string;
    label: string;
    description: string;
    /** What 1 and 5 meant, when the question had its own labels (else the standard anchors). */
    lowLabel?: string;
    highLabel?: string;
    /** Fewer than the minimum numeric scores: presenters see "Insufficient responses". */
    suppressed: boolean;
    mean: number | null;
    numericCount: number | null;
    notObservedCount: number | null;
    /** Counts for scores 1–5 (index 0 = score 1), or null when suppressed. */
    distribution: number[] | null;
}

export interface SnapshotYesNo {
    key: string;
    label: string;
    description: string;
    /** Fewer than the minimum yes/no answers: presenters see "Insufficient responses". */
    suppressed: boolean;
    percentYes: number | null;
    yes: number | null;
    no: number | null;
    notObservedCount: number | null;
}

export interface SnapshotText {
    key: string;
    label: string;
    description: string;
    answers: string[];
}

/** The sanitized, read-only feedback a presenter sees. Contains no reviewer or review ids. */
export interface FeedbackSnapshot {
    schemaVersion: 1;
    sessionTitle: string;
    presenterName: string;
    projectTitle: string | null;
    publishedAt: number;
    includedCount: number;
    overall: { mean: number; distribution: number[] };
    criteria: SnapshotCriterion[];
    /** Yes/no questions (missing on snapshots published before they existed). */
    yesNo?: SnapshotYesNo[];
    /** Short-answer questions with their visible answers, each list shuffled on its own. */
    texts?: SnapshotText[];
    comments: string[];
}
