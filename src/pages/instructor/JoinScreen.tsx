import { useEffect, useRef, useState } from 'react';
import { CopyButton } from '../../components/CopyButton';
import { Loading } from '../../components/Loading';
import { QrCode, qrPngBlob } from '../../components/QrCode';
import { useSession } from '../../data/live';
import { getJoinToken, rotateJoinLink, setSessionState } from '../../data/store';
import { Crumbs, errorMessage, joinUrl, StateBadge } from './shared';

/** #/instructor/session/<id>/join: the big QR code for the projector. */
export function JoinScreen({ sessionId }: { sessionId: string }) {
    const session = useSession(sessionId);
    const [token, setToken] = useState<string | null | undefined>(undefined);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const panelRef = useRef<HTMLDivElement>(null);
    const generation = session?.joinGeneration;

    useEffect(() => {
        let cancelled = false;
        getJoinToken(sessionId)
            .then((t) => !cancelled && setToken(t))
            .catch(() => !cancelled && setToken(null));
        return () => {
            cancelled = true;
        };
    }, [sessionId, generation]);

    if (session === undefined || token === undefined) return <Loading />;
    if (session === null || token === null) return <p className="console__error">That session doesn&apos;t exist, or it isn&apos;t yours.</p>;

    const url = joinUrl(token);

    const download = async () => {
        try {
            const blob = await qrPngBlob(url);
            const a = document.createElement('a');
            a.href = URL.createObjectURL(blob);
            a.download = `${session.title.replace(/[^\w-]+/g, '-').slice(0, 60) || 'session'}-qr.png`;
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
        } catch (e) {
            setError(errorMessage(e));
        }
    };

    const rotate = async () => {
        if (
            !window.confirm(
                'Replace the QR code and link? The current one stops working right away, and reviewers who joined with it must scan the new one. Submitted reviews are kept.'
            )
        ) {
            return;
        }
        setBusy(true);
        setError(null);
        try {
            setToken(await rotateJoinLink(session));
        } catch (e) {
            setError(errorMessage(e));
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <Crumbs
                items={[
                    { href: '#/instructor', label: 'Sessions' },
                    { href: `#/instructor/session/${sessionId}`, label: session.title },
                    { label: 'QR code' },
                ]}
            />
            <div className="join-screen" ref={panelRef} style={{ background: 'var(--bg)' }}>
                <div className="join-screen__qr">
                    <QrCode value={url} label={`QR code to review ${session.title}`} />
                </div>
                <div className="stack">
                    <div className="row">
                        <h1 className="console__title">{session.title}</h1>
                        <StateBadge state={session.state} />
                    </div>
                    <p style={{ fontSize: '1.2rem' }}>Scan to review a presentation you watched.</p>
                    {session.state !== 'open' && (
                        <div className="notice notice--warning stack" style={{ gap: 8 }}>
                            <p>
                                Collection is {session.state === 'draft' ? 'not open yet' : 'closed'}, so reviewers can&apos;t join.
                            </p>
                            <div>
                                <button className="btn btn-small" onClick={() => setSessionState(sessionId, 'open').catch((e) => setError(errorMessage(e)))}>
                                    {session.state === 'draft' ? 'Open collection' : 'Reopen collection'}
                                </button>
                            </div>
                        </div>
                    )}
                    <div className="field">
                        <span className="field__label">Join link</span>
                        <CopyButton text={url} />
                    </div>
                    <div className="row">
                        <button className="btn btn-ghost btn-small" onClick={download}>
                            Download QR image
                        </button>
                        <button
                            className="btn btn-ghost btn-small"
                            onClick={() => panelRef.current?.requestFullscreen?.().catch(() => {})}
                        >
                            Full screen
                        </button>
                        <button className="btn btn-danger btn-ghost btn-small" onClick={rotate} disabled={busy}>
                            {busy ? 'Replacing…' : 'Replace QR code'}
                        </button>
                    </div>
                    <p className="console__muted small">
                        Anyone with this link can join while collection is open. If it spreads beyond the class, replace it.
                    </p>
                    {error && (
                        <p className="console__error" role="alert">
                            {error}
                        </p>
                    )}
                </div>
            </div>
        </>
    );
}
