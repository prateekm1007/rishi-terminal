"use client";

/**
 * Lens reads for an Economy Plus tab (v8.1 §4.C). The selector itself is
 * the shared <EconomistLens> (components/v81); this component only renders
 * the reads the selected lens produces — templated over observed values by
 * lib/pulse/lens and always disclosed as a simulated persona read.
 */
import { LENS_LABEL } from "@/lib/economistLens";
import type { LensRead } from "@/lib/pulse/lens";

export function LensReads({ reads, lens }: { reads: readonly LensRead[]; lens: keyof typeof LENS_LABEL }) {
  if (lens === "none") {
    return (
      <div className="sb-callout" style={{ fontSize: 12.5 }}>
        Lens off — the figures on this tab are shown as observed, without a framing.
      </div>
    );
  }
  if (reads.length === 0) {
    return (
      <div className="sb-callout" style={{ fontSize: 12.5 }}>
        No lens read available.
      </div>
    );
  }
  return (
    <div className="stack" style={{ gap: 6 }}>
      {reads.map((r) => (
        <div key={r.lens} className="sb-callout" style={{ fontSize: 12.5, justifyContent: "flex-start", gap: 6 }}>
          <span className="lbl pos" style={{ marginRight: 0 }}>
            {LENS_LABEL[r.lens]}
          </span>
          <span>{r.text}</span>
        </div>
      ))}
      <div className="ks" style={{ fontSize: 11 }}>
        Simulated illustrative persona read of observed values — a description of what the data shows, not a real person&apos;s view and not advice.
      </div>
    </div>
  );
}
