import './Distribution.css';

/** Counts for scores 1–5 as horizontal bars (5 on top), with the numbers in text for screen readers. */
export function Distribution({ counts, label }: { counts: number[]; label: string }) {
    const max = Math.max(1, ...counts);
    return (
        <div className="dist" role="img" aria-label={`${label}: ${counts.map((c, i) => `${c} gave ${i + 1}`).join(', ')}`}>
            {[5, 4, 3, 2, 1].map((score) => {
                const count = counts[score - 1];
                return (
                    <div className="dist__row" key={score}>
                        <span className="dist__score">{score}</span>
                        <span className="dist__track">
                            <span className="dist__bar" style={{ width: `${(count / max) * 100}%` }} />
                        </span>
                        <span className="dist__count">{count}</span>
                    </div>
                );
            })}
        </div>
    );
}
