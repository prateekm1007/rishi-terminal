import type { ReactNode } from "react";
import { BentoCard } from "./BentoCard";

export function KpiTile({
  label,
  value,
  hint,
  badge,
  variant = "solid",
  cyan = false,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  badge?: ReactNode;
  variant?: "solid" | "dashed" | "dotted";
  cyan?: boolean;
}) {
  return (
    <BentoCard variant={variant} cyan={cyan} className="kpi-tile">
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}>
        <div className="kpi-label">{label}</div>
        {badge}
      </div>
      <div className="kpi-value">{value}</div>
      {hint ? <div style={{ marginTop: 6, fontSize: 12, color: "var(--text-muted)" }}>{hint}</div> : null}
    </BentoCard>
  );
}
