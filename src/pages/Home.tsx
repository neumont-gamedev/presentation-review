/** What other visitors see: no session discovery, just where to go (DESIGN.md §3). */
export function Home() {
    return (
        <main className="page">
            <div className="card stack" style={{ marginTop: '8vh' }}>
                <p className="brand" style={{ fontSize: '1.4rem' }}>
                    <span className="brand__star" aria-hidden="true">
                        ★
                    </span>
                    Presentation Review
                </p>
                <h1>Peer feedback for student presentations</h1>
                <section className="stack" style={{ gap: 6 }}>
                    <h2>Reviewer</h2>
                    <p className="muted">
                        Scan the session QR code or open the invitation link your instructor shared. Each link takes you directly to
                        that session’s review form.
                    </p>
                </section>
                <div className="row">
                    <a className="btn" href="#/presenter">
                        Presenter sign in
                    </a>
                    <a className="btn btn-ghost" href="#/instructor">
                        Instructor sign in
                    </a>
                </div>
            </div>
        </main>
    );
}
