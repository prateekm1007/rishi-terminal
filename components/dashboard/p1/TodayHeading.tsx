'use client';

// components/dashboard/p1/TodayHeading.tsx — v88 Today hierarchy (founder
// order 2026-12-30).
//
// ONE heading component for the Today page's identity (h1) and its titled
// sections (h2): the text comes from the `today` catalog through the shell's
// language provider, so the copy has one source and follows the active
// locale. `id` is the anchor the section's aria-labelledby points at, so
// every titled section is a labelled region. The h1 lives on the page's
// identity block ONLY (one h1 per page — pinned by test/v88.todayHierarchy).

import { useLanguage } from '@/lib/language';
import './today-hierarchy.css';

export function TodayHeading({
  level = 2,
  id,
  title,
  purpose,
}: {
  /** 1 for the page's identity heading; every titled section is a 2 (the default). */
  level?: 1 | 2;
  id: string;
  /** `today.*` catalog key of the title. */
  title: string;
  /** `today.*` catalog key of the purpose line; omitted for a bare heading. */
  purpose?: string;
}) {
  const { t } = useLanguage();
  const Tag = level === 1 ? 'h1' : 'h2';
  return (
    <div className="today-heading" data-today-heading>
      <Tag id={id} className="today-heading-title">{t(title)}</Tag>
      {purpose ? <p className="today-heading-purpose">{t(purpose)}</p> : null}
    </div>
  );
}
