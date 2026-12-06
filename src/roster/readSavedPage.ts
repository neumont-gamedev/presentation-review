import type { UploadStudent } from '../data/photos';
import { parsePortalPage, photoFileName, type ParsedRoster } from './parsePortalPage';

export interface SavedPageImport {
    roster: ParsedRoster;
    /** Students with their photo files (not yet resized). */
    students: (Omit<UploadStudent, 'photo' | 'photoPath'> & { photoFile: File | null })[];
    missingPhotos: number;
}

/** The saved course pages in a folder chosen with <input webkitdirectory>. */
export function findSavedPages(files: File[]): File[] {
    return files.filter((f) => /\.html?$/i.test(f.name));
}

/**
 * Reads a "Webpage, Complete" save: the .html file plus the files saved next to it.
 * Photos are matched by file name, which is unique (a GUID) in the portal's saved files.
 */
export async function readSavedPage(page: File, allFiles: File[]): Promise<SavedPageImport> {
    const roster = parsePortalPage(await page.text(), page.name.replace(/\.html?$/i, ''));
    const byName = new Map(allFiles.map((f) => [f.name, f]));
    let missingPhotos = 0;
    const students = roster.students.map(({ photoSrc, ...s }) => {
        const photoFile = photoSrc ? (byName.get(photoFileName(photoSrc)) ?? null) : null;
        if (!photoFile) missingPhotos++;
        return { ...s, photoFile };
    });
    return { roster, students, missingPhotos };
}

/**
 * Scales a portrait down for phones and projectors (and strips metadata) by redrawing it.
 * Returns null if the file isn't a readable image.
 */
export async function resizePhoto(file: File, maxSide = 360): Promise<Blob | null> {
    try {
        const bitmap = await createImageBitmap(file);
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        bitmap.close();
        return await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
    } catch {
        return null;
    }
}
