"use client";

/**
 * Sector performance bars — the NSE sector-index snapshot (real
 * observations from /api/pulse/breadth). A missing change renders "—"
 * with no bar and no colour claim (R9 §17 / rule 3).
 */
import { Badge, Tile } from "@/components/v81/Bento";
import { pctOrDash } from "@/lib/storybook/facts";

export interface SectorRow {
  sector: string;
  last?: number | null;
  open?: number | null;
  changePct?: number | null;
}

function safe(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

export function sectorBreadth(sectors: readonly SectorRow[]): { advancing: number; declining: number; unobserved: number } {
  let advancing = 0;
  let declining = 0;
  let unobserved = 0;
  for (const s of sectors) {
    const p = safe(s.changePct);
    if (p === null) unobserved += 1;
    else if (p >= 0) advancing += 1;
    else declining += 1;
  }
  return { advancing, declining, unobserved };
}

export function SectorBars({ sectors, status, generatedAt }: { sectors: readonly SectorRow[] | null; status?: string | null; generatedAt?: string | null }) {
  const rows = (sectors ?? []).filter((s) => s.sector !== "NIFTY 50");
  const sorted = [...rows].sort((a, b) => (safe(b.changePct) ?? -Infinity) - (safe(a.changePct) ?? -Infinity));
  const b = sectorBreadth(rows);
  const maxAbs = Math.max(0.25, ...rows.map((r) => Math.abs(safe(r.changePct) ?? 0)));
  return (
    <Tile>
      <div className="row" style={{ marginBottom: 10 }}>
        <div>
          <h2>NSE Sector Snapshot</h2>
          <div className="ks" style={{ textTransform: "uppercase", fontSize: 10.5, letterSpacing: ".04em" }}>
            {rows.length} sector indices{generatedAt ? ` · observed ${generatedAt.slice(11, 16)} UTC` : ""}
          </div>
        </div>
        <Badge tone="nt">
          {b.advancing} advancing · {b.declining} declining
          {b.unobserved ? ` · ${b.unobserved} unobserved` : ""}
        </Badge>
      </div>
      {rows.length === 0 ? (
        <div className="hint-box ks">No sector observation in the current payload — nothing is estimated.</div>
      ) : (
        <div className="stack" style={{ gap: 7 }} role="list" aria-label="Sector day change">
          {sorted.map((s) => {
            const p = safe(s.changePct);
            const w = p === null ? 0 : (Math.abs(p) / maxAbs) * 100;
            return (
              <div key={s.sector} role="listitem">
                <div className="row" style={{ fontSize: 12.5, marginBottom: 2 }}>
                  <strong>{s.sector}</strong>
                  <span className={`mono ${p === null ? "muted" : p >= 0 ? "pos" : "neg"}`}>{pctOrDash(p)}</span>
                </div>
                <div className="bar-bg" aria-hidden="true">
                  <div className="bar-fg" style={{ width: `${w}%`, background: p === null ? "transparent" : p >= 0 ? "var(--accent)" : "var(--neg-fg)" }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {status ? <div className="ks" style={{ marginTop: 8, fontSize: 11 }}>Source: NSE sector indices · {status}</div> : null}
    </Tile>
  );
}
