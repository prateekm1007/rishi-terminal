import Link from 'next/link';
import { notFound } from 'next/navigation';

import { AUDIT_ITEMS, auditCounts } from '@/components/v81/auditItems';
import { routeMetadata } from '@/lib/seo/routeMetadata';

/**
 * Full Audit — INTERNAL tooling, v8.7 Master Implementation Spec §07:
 * "Keep competitor research & QA evidence strictly internal — never ship
 * inside customer-facing production interface." The list is no longer a
 * button in the shell (PR for token v81-phase4-shell), and the 26 items
 * and their earned statuses are the SAME module the former drawer
 * rendered (components/v81/auditItems.ts) — nothing was deleted.
 *
 * AUDIT 2027-01-01 (P0-2, founder order "remove/gate"): reachable-by-URL
 * WAS the exposure — production served this register at 200 (live check
 * 2026-12-31T20:26Z) while §07 says internal tooling never ships on the
 * customer surface. The page now fails closed exactly like
 * /evidence-fixtures: it renders only when AUDIT_REGISTER_ENABLED=1 (a
 * QA build); production 404s. QA keeps the register on a gated build.
 */
export const metadata = {
  ...routeMetadata({
    path: '/methodology/audit',
    title: 'Full Live Production Audit (internal) | Rishi Terminal',
    description:
      'Internal QA register: the 26 live-production audit items and the status each has earned on the ECS host.',
  }),
  robots: { index: false, follow: false },
};

const STATUS_BADGE: Record<string, string> = {
  VERIFIED: 'b-em',
  IN_PROGRESS: 'b-am',
  PENDING: 'b-nt',
};

export default function FullAuditPage() {
  // AUDIT 2027-01-01 (P0-2): fail closed off production (v8.7 §07) — the
  // fixtures-route pattern. Only a QA build (AUDIT_REGISTER_ENABLED=1)
  // renders the register; production is a 404, never a partial state.
  if (process.env.AUDIT_REGISTER_ENABLED !== "1") notFound();
  const c = auditCounts();
  return (
    <main className="page-bg v81">
      <div className="page-content page-header" style={{ maxWidth: 900, margin: '0 auto', paddingBottom: 64 }}>
        <Link href="/" className="back-link">
          ← Back to Rishi Terminal
        </Link>
        <div className="lbl neg" style={{ marginTop: 12 }}>
          Internal QA register — not part of the customer interface
        </div>
        <h1 className="page-title" style={{ color: 'var(--accent-gold)', fontSize: 24 }}>
          {c.verified} of {c.total} audit items verified on production
        </h1>
        <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.7 }}>
          {c.inProgress} in progress · {c.pending} pending. A row is VERIFIED only when a named probe or evidence
          file proves it on the live ECS host. Rows marked PENDING are not claims of completion.
        </p>
        <div className="tbl-wrap" data-full-audit>
          <table className="tbl">
            <thead>
              <tr>
                <th>#</th>
                <th>Route</th>
                <th>Defect (prototype wording)</th>
                <th>Intended fix</th>
                <th>Status</th>
                <th>Evidence</th>
              </tr>
            </thead>
            <tbody>
              {AUDIT_ITEMS.map((it) => (
                <tr key={it.n} data-audit-item={it.n} data-audit-status={it.status}>
                  <td>{it.n}</td>
                  <td>{it.route}</td>
                  <td>{it.defect}</td>
                  <td>{it.fix}</td>
                  <td>
                    <span className={`badge ${STATUS_BADGE[it.status]}`}>{it.status.replace('_', ' ')}</span>
                  </td>
                  <td>{it.evidence ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </main>
  );
}
