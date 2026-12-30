'use client';

// components/dashboard/p1/TodayAsOf.tsx — v88 Today hierarchy (founder
// order 2026-12-30).
//
// The identity block's ONE as-of line: the IST date, the session wording,
// the observation chip and the page-level data-source + observation-time
// disclosure (the strip's "GLOBAL COMMAND BRIEFING · <date>" and its
// duplicated "Observed:" line folded into this one line). Everything that
// depends on the clock or on the snapshot is decided by the SERVER and
// arrives as props, so hydration is deterministic; only the wording follows
// the active locale (`today` catalog). A missing disclosure renders as an
// em-dash, never a plausible value (C1).

import { StatusBadge } from '@/components/StatusBadge';
import { useLanguage } from '@/lib/language';

export function TodayAsOf({
  istDate,
  sessionKey,
  sessionDate,
  stale,
  sources,
  observed,
}: {
  /** en-CA IST date — the page's existing IST-date pattern. */
  istDate: string;
  /** `today.*` catalog key of the session wording (decided server-side). */
  sessionKey: string;
  sessionDate: string;
  /** The movers read-time session gate: stale → STALE chip, else DELAYED. */
  stale: boolean;
  /** Deduplicated source names behind the observed values; empty → em-dash. */
  sources: readonly string[];
  /** Deduplicated observation stamps of those values; empty → em-dash. */
  observed: readonly string[];
}) {
  const { t } = useLanguage();
  return (
    <p data-today-subtitle data-today-as-of className="today-as-of">
      <span>{istDate} IST</span>
      {' · '}
      <span>{t(sessionKey)} ({sessionDate})</span>
      {' · '}
      {stale ? <StatusBadge axis="observation" status="STALE" /> : <StatusBadge axis="observation" status="DELAYED" />}
      {' · '}
      <span data-today-as-of-sources>
        {t('today.sourcesLabel')} {sources.length > 0 ? sources.join(', ') : '—'}
        {' · '}
        {t('today.observedLabel')} {observed.length > 0 ? observed.join(', ') : '—'}
      </span>
    </p>
  );
}
