/**
 * <StressCard> — one X-Ray stress-test scenario. The outcome is ALWAYS
 * written as explicit text (Loss / Neutral / Gain) so colour is never the
 * sole indicator (locked PDF p.7, WCAG 1.4.1). Server-safe.
 */
export type StressVerdict = "LOSS" | "NEUTRAL" | "GAIN";

export function stressVerdictClass(verdict: StressVerdict): string {
  return verdict === "LOSS" ? "st-loss" : verdict === "GAIN" ? "st-gain" : "st-flat";
}

export function StressCard({
  name,
  verdict,
  shockPct,
  valueAfter,
  deltaLabel,
  mapping,
}: {
  name: string;
  verdict: StressVerdict;
  /** Applied scenario shock, negative for losses. */
  shockPct: number | null;
  /** Portfolio value after the shock, already formatted with its currency. */
  valueAfter: string;
  /** Formatted paise-exact change (e.g. "−₹12,797"). */
  deltaLabel: string;
  /** Documented exposure mapping ("Broad-market shock", "Sector-specific (IT)"). */
  mapping: string;
}) {
  const verdictWord = verdict === "LOSS" ? "Loss" : verdict === "GAIN" ? "Gain" : "Neutral";
  return (
    <div className={`v81 stress-card ${stressVerdictClass(verdict)}`} data-stress-verdict={verdict} role="group" aria-label={`${name}: ${verdictWord}`}>
      <div className="row" style={{ flexWrap: "nowrap" }}>
        <strong style={{ fontSize: 12.5 }}>{name}</strong>
        <span className="mono" style={{ fontSize: 12, fontWeight: 700, whiteSpace: "nowrap" }}>
          <span data-stress-verdict-word>{verdictWord}</span>
          {shockPct === null ? null : <span data-stress-pct> {shockPct > 0 ? "+" : ""}{shockPct.toFixed(1)}%</span>}
        </span>
      </div>
      <div className="mono" style={{ fontSize: 17, fontWeight: 800 }} data-stress-value>{valueAfter}</div>
      <div className="ks" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
        {mapping} · <span data-stress-delta>{deltaLabel}</span>
      </div>
    </div>
  );
}
