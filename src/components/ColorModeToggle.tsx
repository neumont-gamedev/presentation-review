import { useState } from 'react';
import { currentColorMode, setColorMode } from '../theme';

export function ColorModeToggle() {
    const [mode, setMode] = useState(currentColorMode);
    const next = mode === 'dark' ? 'light' : 'dark';

    return (
        <button
            type="button"
            className="btn btn-ghost color-mode-toggle"
            aria-label={`Switch to ${next} mode`}
            title={`Switch to ${next} mode`}
            onClick={() => {
                setColorMode(next);
                setMode(next);
            }}
        >
            {next === 'light' ? (
                <svg
                    aria-hidden="true"
                    data-icon="sun"
                    focusable="false"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <circle cx="12" cy="12" r="4" />
                    <path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42" />
                </svg>
            ) : (
                <svg
                    aria-hidden="true"
                    data-icon="moon"
                    focusable="false"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                >
                    <path d="M20.985 12.486A9 9 0 1 1 11.514 3.015a7 7 0 0 0 9.471 9.471Z" />
                </svg>
            )}
        </button>
    );
}
