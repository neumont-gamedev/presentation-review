import { describe, expect, it } from 'vitest';
import { presenterImageFolder, presenterPresentationImageFolder, sessionImageFolder, storagePathFromUrl } from './storagePath';

describe('storagePathFromUrl', () => {
    it('reads production and emulator download URLs', () => {
        expect(
            storagePathFromUrl(
                'https://firebasestorage.googleapis.com/v0/b/presentation-review-d7c78.firebasestorage.app/o/sessions%2Fs1%2Fpresenters%2Fp1%2Fabc.jpg?alt=media&token=1234-abcd'
            )
        ).toBe('sessions/s1/presenters/p1/abc.jpg');
        expect(storagePathFromUrl('http://127.0.0.1:9198/v0/b/demo.appspot.com/o/sessions%2Fs1%2Fpresenters%2Fp1%2Fx.jpg?alt=media')).toBe(
            'sessions/s1/presenters/p1/x.jpg'
        );
    });

    it('returns null for anything else', () => {
        expect(storagePathFromUrl('https://example.com/a.jpg')).toBeNull();
        expect(storagePathFromUrl('http://h:9198/v0/b/x/o/%E0%A4%A')).toBeNull();
    });

    it('builds the folder the rules expect', () => {
        expect(presenterImageFolder('s1', 'p1')).toBe('sessions/s1/presenters/p1');
        expect(presenterPresentationImageFolder('s1', 'p1')).toBe('sessions/s1/presenters/p1/presentation');
        expect(sessionImageFolder('s1')).toBe('sessions/s1/cover');
    });
});
