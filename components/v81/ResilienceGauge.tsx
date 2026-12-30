/**
 * <ResilienceGauge> — the SVG ring behind "Portfolio Resilience (Sleep-Well)".
 * A null score renders the honest Insufficient Data face — never a zero.
 * Server-safe; the ring is a plain SVG arc with an accessible label.
 */
export function ResilienceGauge({ score, size = 84 }: { score: number | null; size?: number }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const clamped = score === null ? 0 : Math.min(100, Math.max(0, score));
  const dash = (clamped / 100) * c;
  const color = score === null ? "var(--border-hi)" : clamped < 40 ? "var(--neg-fg)" : clamped < 70 ? "var(--warn-fg)" : "var(--accent-strong)";
  return (
    <div
      className="v81 gauge"
      style={{ width: size, height: size }}
      role="img"
      aria-label={
        score === null
          ? "Portfolio resilience: insufficient data"
          : `Portfolio resilience ${score.toFixed(1)} out of 100`
      }
      data-resilience-score={score === null ? "unavailable" : score.toFixed(1)}
    >
      <svg viewBox="0 0 84 84" aria-hidden="true">
        <circle cx="42" cy="42" r={r} fill="none" stroke="var(--surface-3)" strokeWidth="7" />
        {score === null ? null : (
          <circle
            cx="42" cy="42" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round"
            strokeDasharray={`${dash} ${c - dash}`}
          />
        )}
      </svg>
      <div className="gauge-center">
        <b>{score === null ? "—" : score.toFixed(0)}</b>
        <span>Resilience</span>
      </div>
    </div>
  );
}
