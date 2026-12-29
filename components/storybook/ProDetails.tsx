'use client';
// P2-STORYBOOK-DOCK: the "Pro details" disclosure the page's EXISTING modules
// live inside. It renders OPEN in the HTML (no-JS and first paint see every
// module exactly as before — baseline preserved) and the user may collapse it;
// nothing is ever deleted, and no mode change hides it.
import type { ReactNode } from 'react';
import { useLanguage } from '@/lib/language';

export function ProDetails({ children }: { children: ReactNode }) {
  const { t } = useLanguage();
  return (
    <details data-storybook-pro-details open className="sb-pro-details">
      <summary>{t('storybook.pro.details')}</summary>
      {children}
    </details>
  );
}
