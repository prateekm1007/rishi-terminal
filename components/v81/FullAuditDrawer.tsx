"use client";

import { Drawer } from "./Drawer";
import { AUDIT_ITEMS, auditCounts } from "./auditItems";

const STATUS_BADGE: Record<string, string> = {
  VERIFIED: "b-em",
  IN_PROGRESS: "b-am",
  PENDING: "b-nt",
};

/**
 * <FullAuditDrawer> — the shell's "Full Audit (26)" drawer. Lists every
 * audit item the Master Storybook enumerates with the status production
 * has actually earned; the header count is computed from the data, never
 * asserted (C1/C24).
 */
export function FullAuditDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const c = auditCounts();
  return (
    <Drawer open={open} onClose={onClose} titleId="full-audit-title" width={720}
      title={
        <div>
          <div className="lbl neg">Full Live Production Audit</div>
          <h2 id="full-audit-title" style={{ margin: "2px 0 0", fontSize: 18 }}>
            {c.verified} of {c.total} audit items verified on production
          </h2>
          <p className="ks" style={{ marginTop: 4 }}>
            {c.inProgress} in progress · {c.pending} pending. A row is VERIFIED only when a named probe or
            evidence file proves it on the live ECS host.
          </p>
        </div>
      }>
      <div className="tbl-wrap">
        <table className="tbl">
          <thead>
            <tr>
              <th>#</th>
              <th>Route / Sub-tab</th>
              <th>Live defect found</th>
              <th>Master Storybook fix</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {AUDIT_ITEMS.map((it) => (
              <tr key={it.n} data-audit-item={it.n} data-audit-status={it.status}>
                <td className="r">{it.n}</td>
                <td><strong>{it.route}</strong></td>
                <td>{it.defect}</td>
                <td>{it.fix}</td>
                <td>
                  <span className={`badge ${STATUS_BADGE[it.status]}`}>{it.status.replace("_", " ")}</span>
                  {it.evidence ? <div className="ks" style={{ marginTop: 3, fontSize: 10.5 }}>{it.evidence}</div> : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="ks">
        Data provenance: every price, score and badge on this site carries its source and observation time.
        Rows marked PENDING are not claims of completion.
      </p>
    </Drawer>
  );
}
