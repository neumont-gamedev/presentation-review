export type ColorMode = 'light' | 'dark';

const STORAGE_KEY = 'presentation-review-color-mode';

export function initializeColorMode(): void {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    const mode: ColorMode = saved === 'light' || saved === 'dark' ? saved : 'dark';
    document.documentElement.dataset.theme = mode;
}

export function currentColorMode(): ColorMode {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
}

export function setColorMode(mode: ColorMode): void {
    document.documentElement.dataset.theme = mode;
    window.localStorage.setItem(STORAGE_KEY, mode);
}
