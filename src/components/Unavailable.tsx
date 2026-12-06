/** The one generic page for unknown, malformed, expired or revoked links (DESIGN.md §7D). */
export function Unavailable({ title = 'This link is unavailable', children }: { title?: string; children?: React.ReactNode }) {
    return (
        <main className="page">
            <div className="card stack" style={{ marginTop: '10vh', textAlign: 'center' }}>
                <h1>{title}</h1>
                <p className="muted">
                    {children ?? 'The link may be mistyped, expired or no longer active. Ask your instructor for a current link.'}
                </p>
            </div>
        </main>
    );
}
