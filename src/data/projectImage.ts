import { resizePhoto } from '../roster/readSavedPage';

export const IMAGE_MAX_SIDE = 1024;
const MAX_BYTES = 2 * 1024 * 1024;

export class ImageFileError extends Error {}

export function checkProjectImageSize(blob: Blob): void {
    if (blob.size >= MAX_BYTES) throw new ImageFileError('That image is too large even after resizing. Try a smaller one.');
}

export async function prepareProjectImage(file: File): Promise<Blob> {
    if (!file.type.startsWith('image/')) throw new ImageFileError('That file isn’t an image. Choose a JPEG, PNG or similar.');
    const blob = await resizePhoto(file, IMAGE_MAX_SIDE);
    if (!blob) throw new ImageFileError('That image couldn’t be read. Try a JPEG or PNG.');
    checkProjectImageSize(blob);
    return blob;
}

export async function prepareSessionImage(
    file: File
): Promise<{ blob: Blob; extension: 'jpg' | 'png'; contentType: 'image/jpeg' | 'image/png' }> {
    if (!file.type.startsWith('image/')) throw new ImageFileError('That file isn’t an image. Choose a JPEG, PNG or similar.');
    if (file.type === 'image/jpeg') {
        return { blob: await prepareProjectImage(file), extension: 'jpg', contentType: 'image/jpeg' };
    }

    const blob = await resizePng(file, IMAGE_MAX_SIDE);
    if (!blob) throw new ImageFileError('That image couldn’t be read. Try a JPEG or PNG.');
    checkProjectImageSize(blob);
    return { blob, extension: 'png', contentType: 'image/png' };
}

async function resizePng(file: File, maxSide: number): Promise<Blob | null> {
    let bitmap: ImageBitmap | undefined;
    try {
        bitmap = await createImageBitmap(file);
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);
        const context = canvas.getContext('2d');
        if (!context) return null;
        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        return await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
    } catch {
        return null;
    } finally {
        bitmap?.close();
    }
}
