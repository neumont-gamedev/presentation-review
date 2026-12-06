import { useState } from 'react';
import { deleteSessionAndImages } from '../../data/photos';
import type { Session } from '../../types';
import { errorMessage } from './shared';

export function DeleteSessionControl({
    session,
    compact = false,
    onDeleted,
}: {
    session: Session;
    compact?: boolean;
    onDeleted?: () => void;
}) {
    const [confirm, setConfirm] = useState('');
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const deleteSession = async () => {
        setBusy(true);
        setError(null);
        try {
            await deleteSessionAndImages(session.id);
            onDeleted?.();
        } catch (e) {
            setError(errorMessage(e));
            setBusy(false);
        }
    };

    const confirmation = (
        <div className="stack" style={compact ? { flex: '1 1 100%', minWidth: 0 } : undefined}>
            <p className="console__muted">
                Deletes every review, presenter and publication in <strong>{session.title}</strong>. The QR code and all presenter
                feedback links stop working immediately. This can&apos;t be undone. Type the session title to confirm.
            </p>
            <input
                className="input"
                aria-label={`Type ${session.title} to confirm`}
                placeholder={session.title}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                disabled={busy}
            />
            <div className="row">
                <button
                    className="btn btn-danger btn-small"
                    disabled={confirm.trim() !== session.title.trim() || busy}
                    onClick={deleteSession}
                >
                    {busy ? 'Deleting…' : 'Delete session'}
                </button>
                {compact && (
                    <button
                        className="btn btn-ghost btn-small"
                        disabled={busy}
                        onClick={() => {
                            setConfirm('');
                            setConfirming(false);
                            setError(null);
                        }}
                    >
                        Cancel
                    </button>
                )}
            </div>
            {error && (
                <p className="console__error" role="alert">
                    {error}
                </p>
            )}
        </div>
    );

    if (compact) {
        return (
            confirming ? (
                <section className="card stack" aria-label={`Delete ${session.title}`} style={{ flex: '1 1 100%', minWidth: 0 }}>
                    <h3 style={{ margin: 0 }}>Delete {session.title}?</h3>
                    {confirmation}
                </section>
            ) : (
                <button
                    className="btn btn-danger btn-ghost btn-small"
                    onClick={() => {
                        setConfirming(true);
                        setError(null);
                    }}
                >
                    Delete
                </button>
            )
        );
    }

    return (
        <section className="card stack" style={{ borderColor: 'var(--danger)' }} aria-labelledby="delete-heading">
            <h2 id="delete-heading">Delete session</h2>
            {confirmation}
        </section>
    );
}
