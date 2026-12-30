'use client';

// components/stock/workspace/AnchorBar.tsx — v8.8 Stock Detail workspace, the
// scroll-aware anchor bar over the single-scroll research area (spec §09: "Anchor
// navigation must expose active section state as the user scrolls and remain
// usable on mobile"). Seven numbered links to the section ids; the active one
// is derived from the scroll position (an IntersectionObserver, with a
// scroll-position fallback) and exposed with aria-current="true".
//
// Its accessible name contains "section tabs" on purpose: the founder's demo
// path (test/demo/*.spec.ts) opens the Rishi Wisdom section through a
// navigation named "Section tabs" → link "Rishi Wisdom". The shell strip no
// longer carries those links (lib/shell/subtabs.ts), so the walk keeps working
// THROUGH THE NEW NAVIGATION instead of breaking.

import { useEffect, useRef, useState } from 'react';
import { WORKSPACE_ANCHORS, anchorElementId, type WorkspaceAnchor } from '@/lib/stockDetail/client/anchors';
import { useLanguage } from '@/lib/language';

const LABEL_KEY: Record<WorkspaceAnchor, string> = {
  fundamentals: 'stockWorkspace.sections.fundamentals',
  financials: 'stockWorkspace.sections.financials',
  shareholding: 'stockWorkspace.sections.shareholding',
  peers: 'stock.peerComparison',
  wisdom: 'stock.rishiWisdom',
  evidence: 'stockWorkspace.sections.evidence',
  chat: 'stockWorkspace.sections.chat',
};

/** Pure: the section whose top has passed the sticky line (the last one above it). */
export function activeSectionId(offsets: ReadonlyArray<readonly [id: string, top: number]>, line: number): string | null {
  let active: string | null = null;
  for (const [id, top] of offsets) if (top <= line) active = id;
  return active ?? (offsets.length > 0 ? (offsets[0]![0] as string) : null);
}

export function AnchorBar() {
  const { t } = useLanguage();
  const [active, setActive] = useState<WorkspaceAnchor | null>(null);
  const frame = useRef<number | null>(null);

  useEffect(() => {
    const ids = WORKSPACE_ANCHORS.map((a) => `section-${a}`);
    const compute = () => {
      frame.current = null;
      const line = 140; // the sticky header + the bar itself
      const offsets = ids
        .map((id) => [id, (document.getElementById(id)?.getBoundingClientRect().top ?? Number.POSITIVE_INFINITY)] as const)
        .sort((a, b) => a[1] - b[1]);
      const id = activeSectionId(offsets, line);
      setActive(id ? (id.replace(/^section-/, '') as WorkspaceAnchor) : null);
    };
    const schedule = () => {
      if (frame.current === null) frame.current = window.requestAnimationFrame(compute);
    };
    compute();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    const observer = new IntersectionObserver(schedule, { rootMargin: '-140px 0px -60% 0px', threshold: 0 });
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) observer.observe(el);
    }
    return () => {
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      observer.disconnect();
    };
  }, []);

  return (
    <nav className="sdw-anchorbar" aria-label={t('stockWorkspace.sections.anchorNav')} data-sdw-anchorbar>
      {WORKSPACE_ANCHORS.map((anchor, i) => (
        <a
          key={anchor}
          className="sdw-anchor"
          href={`#${anchorElementId(anchor)}`}
          aria-current={active === anchor ? 'true' : undefined}
          data-sdw-anchor={anchor}
        >
          <span className="sdw-n" aria-hidden="true">{i + 1}</span>
          {t(LABEL_KEY[anchor])}
        </a>
      ))}
    </nav>
  );
}

export default AnchorBar;
