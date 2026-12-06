import { useRef, useState } from 'react';

/** Copies text, says whether it worked, and always shows the text for manual copying. */
export function CopyButton({ text, label = 'Copy link' }: { text: string; label?: string }) {
    const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');
    const inputRef = useRef<HTMLInputElement>(null);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(text);
            setStatus('copied');
        } catch {
            // The Clipboard API is missing on plain-http origins and in some browsers.
            inputRef.current?.select();
            let ok = false;
            try {
                ok = document.execCommand('copy');
            } catch {
                ok = false;
            }
            setStatus(ok ? 'copied' : 'failed');
        }
    };

    return (
        <div className="stack" style={{ gap: 6 }}>
            <div className="row" style={{ flexWrap: 'nowrap' }}>
                <input
                    ref={inputRef}
                    className="input"
                    readOnly
                    value={text}
                    aria-label="Link"
                    onFocus={(e) => e.currentTarget.select()}
                    style={{ fontSize: '0.85rem', minWidth: 0 }}
                />
                <button type="button" className="btn btn-small" onClick={copy}>
                    {label}
                </button>
            </div>
            <p className="small" role="status" aria-live="polite">
                {status === 'copied' && <span style={{ color: 'var(--success)', fontWeight: 700 }}>Copied.</span>}
                {status === 'failed' && (
                    <span className="error-text">Couldn&apos;t copy automatically. Select the link above and copy it.</span>
                )}
            </p>
        </div>
    );
}
