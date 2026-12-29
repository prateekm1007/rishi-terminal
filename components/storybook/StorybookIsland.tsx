'use client';
// P2-STORYBOOK-DOCK: the shell's mount point. The shell is a client-only
// interactive surface (live polling, history fetches, mode state) loaded
// through next/dynamic ssr:false — the repo's sanctioned pattern for such
// surfaces, and the only way the /stock/[symbol] first-load ratchet (+2 kB)
// survives: the chunk is not among the page's HTML script tags.
//
// CLS contract: the loading fallback and the mounted shell both reserve
// `min-height: 100vh` (storybook.css), so the page's existing modules sit
// below the fold at first paint and never move when the shell mounts (the
// pinned CLS < 0.01 spec on /stock/* stays true). Decorative — no text.
import dynamic from 'next/dynamic';
// The stylesheet rides the page's first-load CSS (NOT the dynamic chunk) so the
// fallback's reserved footprint exists at first paint — the legacy content
// below never moves when the shell mounts.
import './storybook.css';
import type { StorybookShellProps } from './StorybookShell';

function StorybookFallback() {
  return <div className="sb-island-loading" data-storybook-island-loading="true" aria-hidden="true" />;
}

const StorybookShell = dynamic(
  () => import('./StorybookShell').then((m) => m.StorybookShell),
  { ssr: false, loading: StorybookFallback },
);

export function StorybookIsland(props: StorybookShellProps) {
  return <StorybookShell {...props} />;
}
