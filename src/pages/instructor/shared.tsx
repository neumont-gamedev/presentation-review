import type { SessionState } from '../../types';

export function StateBadge({ state }: { state: SessionState }) {
    const label = state === 'open' ? 'Open' : state === 'closed' ? 'Closed' : 'Draft';
    return <span className={`pill pill--${state}`}>{label}</span>;
}

export function formatDay(ms: number | undefined): string {
    if (!ms) return '—';
    return new Date(ms).toLocaleDateString(undefined, { dateStyle: 'medium' });
}

/** Local date and time with a timezone label (DESIGN.md §2). */
export function formatDateTime(ms: number | undefined): string {
    if (!ms) return '—';
    const d = new Date(ms);
    const tz = Intl.DateTimeFormat(undefined, { timeZoneName: 'short' })
        .formatToParts(d)
        .find((p) => p.type === 'timeZoneName')?.value;
    return `${d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}${tz ? ` ${tz}` : ''}`;
}

export function joinUrl(token: string): string {
    return `${window.location.origin}${window.location.pathname}#/join/${token}`;
}

export function feedbackUrl(token: string): string {
    return `${window.location.origin}${window.location.pathname}#/feedback/${token}`;
}

export function errorMessage(e: unknown): string {
    const code = (e as { code?: string }).code;
    if (code === 'permission-denied') return "You don't have permission to do that.";
    if (code === 'unavailable') return "Couldn't reach the server. Check your connection and try again.";
    return e instanceof Error ? e.message : String(e);
}

/** Breadcrumb back to a session. */
export function Crumbs({ items }: { items: { href?: string; label: string }[] }) {
    return (
        <nav className="crumbs" aria-label="Breadcrumb">
            {items.map((item, i) => (
                <span key={i}>
                    {i > 0 && <span className="muted"> / </span>}
                    {item.href ? <a href={item.href}>{item.label}</a> : <span className="muted">{item.label}</span>}
                </span>
            ))}
        </nav>
    );
}
