"use client";

// The vocabulary lives in lib/economistLens (one owner, rule 14) so the
// Economy Plus reads and the philosopher filters share these keys too.
import { LENS_LABEL, LENS_ORDER, type LensKey } from "@/lib/economistLens";

export { LENS_LABEL, LENS_ORDER };
export type { LensKey };

/**
 * <EconomistLens> — the shared lens selector used by Today and every
 * analytical Economy Plus tab. Changing the lens re-frames the takeaways
 * on the consuming page (the page owns `value`); the selector itself holds
 * no economics. The "Simulated" disclosure sits beside it because the lens
 * commentary is an interpretive frame, not an observed quantity.
 */
export function EconomistLens({
  value,
  onChange,
  showAll = true,
  simulated = true,
}: {
  value: LensKey;
  onChange: (next: LensKey) => void;
  showAll?: boolean;
  simulated?: boolean;
}) {
  const keys = showAll ? LENS_ORDER : LENS_ORDER.filter((k) => k !== "all");
  return (
    <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <div className="v81 seg" role="radiogroup" aria-label="Economist lens" data-lens={value}>
        {keys.map((k) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={value === k}
            className={value === k ? "active" : ""}
            onClick={() => onChange(k)}
            data-lens-key={k}
          >
            {LENS_LABEL[k]}
          </button>
        ))}
      </div>
      {simulated ? <span className="v81 badge b-pu" data-lens-simulated>Simulated</span> : null}
    </div>
  );
}
