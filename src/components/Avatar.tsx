import { useState } from 'react';
import './Avatar.css';

const colors = ['#d9485f', '#d97a1e', '#2a9d74', '#2f6fd3', '#8a55d6', '#c0548a'];

function colorFor(id: string): string {
    let hash = 0;
    for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) | 0;
    return colors[Math.abs(hash) % colors.length];
}

export function initials(name: string): string {
    const words = name.trim().split(/\s+/).filter(Boolean);
    const first = words[0]?.[0] ?? '';
    const last = words.length > 1 ? words[words.length - 1][0] : '';
    return `${first}${last}`.toUpperCase();
}

/** A circular portrait, falling back to initials (as in Herd's StudentAvatar). Decorative: put the name next to it. */
export function Avatar({
    id,
    name,
    photo,
    size = 56,
    square = false,
}: {
    id: string;
    name: string;
    photo: string | null;
    size?: number;
    /** A rounded square (for project images) instead of a circle. */
    square?: boolean;
}) {
    const [failed, setFailed] = useState(false);
    const showPhoto = photo && !failed;
    return (
        <span
            className={`avatar${square && showPhoto ? ' avatar--square' : ''}`}
            style={{ width: size, height: size, background: showPhoto ? undefined : colorFor(id), fontSize: size * 0.38 }}
            aria-hidden="true"
        >
            {showPhoto ? (
                <img src={photo} alt="" draggable={false} loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
            ) : (
                initials(name)
            )}
        </span>
    );
}

/** A presenter's picture: the student's project image if they uploaded one, otherwise their portal photo. */
export function PresenterPicture({
    presenter,
    size = 56,
}: {
    presenter: { studentId: string; displayName: string; photoUrl: string | null; imageUrl?: string };
    size?: number;
}) {
    return (
        <Avatar
            // Remount when the picture changes, so a failed earlier image doesn't stick.
            key={presenter.imageUrl ?? presenter.photoUrl ?? ''}
            id={presenter.studentId}
            name={presenter.displayName}
            photo={presenter.imageUrl ?? presenter.photoUrl}
            size={size}
            square={!!presenter.imageUrl}
        />
    );
}
