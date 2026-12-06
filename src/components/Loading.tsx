import './Loading.css';

export function Loading({ label = 'Loading' }: { label?: string }) {
    return (
        <div className="loading" role="status">
            <span className="loading__dot" />
            <span className="loading__dot" />
            <span className="loading__dot" />
            <span className="visually-hidden">{label}…</span>
        </div>
    );
}
