import { useRef, useState } from 'react';
import type { UploadStudent } from '../../data/photos';
import type { ParsedRoster } from '../../roster/parsePortalPage';
import { findSavedPages, readSavedPage, resizePhoto, type SavedPageImport } from '../../roster/readSavedPage';

export interface RosterImportResult {
    roster: ParsedRoster;
    students: UploadStudent[];
}

type State =
    | { kind: 'idle'; error?: string }
    | { kind: 'choose'; pages: File[]; files: File[] }
    | { kind: 'preview'; data: SavedPageImport }
    | { kind: 'importing'; done: number; total: number };

/**
 * Picks a folder containing a saved My Neumont course page, previews what was found, and
 * hands the students (with resized photos) to `onImport`.
 */
export function RosterImport({
    actionLabel,
    onImport,
}: {
    actionLabel: string;
    onImport: (result: RosterImportResult, onProgress: (done: number, total: number) => void) => Promise<void>;
}) {
    const [state, setState] = useState<State>({ kind: 'idle' });
    const inputRef = useRef<HTMLInputElement>(null);

    const openPage = async (page: File, files: File[]) => {
        const data = await readSavedPage(page, files);
        if (data.students.length === 0) {
            setState({ kind: 'idle', error: `No students found in “${page.name}”. Is it a My Neumont course page?` });
        } else {
            setState({ kind: 'preview', data });
        }
    };

    const onFiles = async (list: FileList | null) => {
        const files = Array.from(list ?? []);
        if (inputRef.current) inputRef.current.value = '';
        const pages = findSavedPages(files);
        if (pages.length === 0) setState({ kind: 'idle', error: 'That folder has no saved web page (.html) in it.' });
        else if (pages.length === 1) await openPage(pages[0], files);
        else setState({ kind: 'choose', pages, files });
    };

    const runImport = async (data: SavedPageImport) => {
        const total = data.students.length;
        setState({ kind: 'importing', done: 0, total });
        try {
            // Resize first (fast, local), then upload with progress.
            const students: UploadStudent[] = [];
            for (const { photoFile, ...s } of data.students) {
                students.push({ ...s, photo: photoFile ? await resizePhoto(photoFile) : null });
            }
            await onImport({ roster: data.roster, students }, (done) => setState({ kind: 'importing', done, total }));
            setState({ kind: 'idle' });
        } catch (e) {
            setState({ kind: 'idle', error: `Import failed: ${e instanceof Error ? e.message : String(e)}` });
        }
    };

    return (
        <div className="import">
            <input
                ref={inputRef}
                type="file"
                hidden
                // Folder picker: gives the .html plus its "_files" folder of photos.
                {...{ webkitdirectory: '', directory: '' }}
                multiple
                onChange={(e) => onFiles(e.target.files)}
            />

            {state.kind === 'idle' && (
                <>
                    <button className="btn btn-small" onClick={() => inputRef.current?.click()}>
                        Choose folder…
                    </button>
                    {state.error && <p className="console__error">{state.error}</p>}
                </>
            )}

            {state.kind === 'choose' && (
                <>
                    <p>That folder has several saved pages. Which class?</p>
                    <div className="import__choices">
                        {state.pages.map((p) => (
                            <button key={p.name} className="btn btn-ghost" onClick={() => openPage(p, state.files)}>
                                {p.name.replace(/\s*_ My Neumont\.html?$/i, '').replace(/\.html?$/i, '')}
                            </button>
                        ))}
                    </div>
                    <button className="btn btn-ghost btn-small" onClick={() => setState({ kind: 'idle' })}>
                        Cancel
                    </button>
                </>
            )}

            {state.kind === 'preview' && (
                <>
                    <p>
                        <strong>{state.data.roster.className}</strong>: {state.data.students.length} students
                        {state.data.missingPhotos > 0 && ` (${state.data.missingPhotos} without a photo — they'll show initials)`}
                    </p>
                    <ul className="import__names">
                        {state.data.students.map((s) => (
                            <li key={s.id} className={s.photoFile ? undefined : 'import__no-photo'}>
                                {s.firstName} {s.lastName}
                            </li>
                        ))}
                    </ul>
                    <div className="row">
                        <button className="btn btn-small" onClick={() => runImport(state.data)}>
                            {actionLabel}
                        </button>
                        <button className="btn btn-ghost btn-small" onClick={() => setState({ kind: 'idle' })}>
                            Cancel
                        </button>
                    </div>
                </>
            )}

            {state.kind === 'importing' && (
                <div className="import__progress">
                    <progress value={state.done} max={state.total} />
                    <span>
                        Importing {state.done} / {state.total}…
                    </span>
                </div>
            )}
        </div>
    );
}
