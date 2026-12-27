import { StatusBadge } from "@/components/StatusBadge";
import { DATA_BASELINE } from "@/lib/shell/nav";

export function ProvenanceStrip({ researchFeedsEnabled = false }: { researchFeedsEnabled?: boolean }) {
  const researchFeeds = researchFeedsEnabled;

  return (
    <div className="shell-row3" data-provenance-strip>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <StatusBadge axis="observation" status="UNAVAILABLE" />
        <span>Live quotes unavailable</span>
        <StatusBadge axis="provenance" kind="SEEDED" />
        <StatusBadge axis="provenance" kind="REFERENCE" />
        <span>SEED / REFERENCE MODE</span>
      </div>
      <div>
        Baseline: {DATA_BASELINE} · ALLOW_RESEARCH_ONLY_FEEDS={researchFeeds ? "true" : "false"}
      </div>
    </div>
  );
}
