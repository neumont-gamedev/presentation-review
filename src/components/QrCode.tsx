import { useMemo } from 'react';
import qrcode from 'qrcode-generator';

/** QR modules as an SVG path, generated locally so tokens never leave the browser. */
function qrPath(value: string): { size: number; path: string } {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const count = qr.getModuleCount();
    let d = '';
    for (let row = 0; row < count; row++) {
        for (let col = 0; col < count; col++) {
            if (qr.isDark(row, col)) d += `M${col + 2} ${row + 2}h1v1h-1z`;
        }
    }
    return { size: count + 4, path: d };
}

/** Standalone SVG markup, e.g. for downloading. */
export function qrSvgMarkup(value: string): string {
    const { size, path } = qrPath(value);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#fff"/><path d="${path}" fill="#000"/></svg>`;
}

/** Renders the QR code to a PNG (for the "Download QR" button). */
export async function qrPngBlob(value: string, pixels = 1024): Promise<Blob> {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([qrSvgMarkup(value)], { type: 'image/svg+xml' }));
    try {
        await new Promise<void>((resolve, reject) => {
            img.onload = () => resolve();
            img.onerror = () => reject(new Error('Could not draw the QR code.'));
            img.src = url;
        });
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = pixels;
        const ctx = canvas.getContext('2d')!;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(img, 0, 0, pixels, pixels);
        return await new Promise<Blob>((resolve, reject) =>
            canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not draw the QR code.'))), 'image/png')
        );
    } finally {
        URL.revokeObjectURL(url);
    }
}

/** A QR code as crisp SVG, sized by its container. */
export function QrCode({ value, label }: { value: string; label: string }) {
    const { size, path } = useMemo(() => qrPath(value), [value]);
    return (
        <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges">
            <rect width={size} height={size} rx={1.5} fill="#fff" />
            <path d={path} fill="#111" />
        </svg>
    );
}
