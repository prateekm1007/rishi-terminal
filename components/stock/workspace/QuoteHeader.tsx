'use client';

// components/stock/workspace/QuoteHeader.tsx — v8.8 Stock Detail workspace,
// zone A: identity & quote header.
//
//   · Breadcrumb "Rishi Terminal / Stocks / <SYMBOL>" — "Stocks" returns to the
//     screener WITH state (query in the href; the page + scroll through the
//     parent's return handler) (spec §05 "Back to Screener").
//   · H1 = company name + SYMBOL · exchange · sector. THIS is the first byte.
//   · The quote block (QuoteBlock.tsx) — the bundle's LTP, the absolute and the
//     percentage change as TWO separate values (C36 — never one derived from the
//     other), previous close, "as of <IST>", the provider, the registry's own
//     badge (DELAYED / STALE … — Yahoo is never LIVE) and the 52-week position
//     shown ONCE — is LOADED LAZILY (ssr:false): none of it exists before the
//     CLIENT bundle lands, so its code, and the registry badge it renders, ride
//     their own chunk instead of the page's first load. The block's frame is
//     reserved in workspace.css, so nothing below it moves.

import Link from 'next/link';
import dynamic from 'next/dynamic';
import type { EvidenceRequest } from '@/lib/stockDetail/client/evidence';
import type { WorkspaceSnapshot } from '@/lib/stockDetail/client/workspaceStore';
import type { Stock } from '@/lib/types';
import type { MouseEvent } from 'react';
import { useLanguage } from '@/lib/language';

const QuoteBlock = dynamic(() => import('./QuoteBlock').then((m) => m.QuoteBlock), {
  ssr: false,
  loading: () => <div className="sdw-quote sdw-quote--reserved" aria-hidden="true" />,
});

interface Props {
  stock: Stock;
  snapshot: WorkspaceSnapshot | null;
  /** Where "Back to Screener" goes (query + page; the parent restores scroll). */
  screenerHref: string;
  onBack: (e: MouseEvent<HTMLAnchorElement>) => void;
  /** The header's verdict status line (the P0-3 ledger reconciliation lives in the parent). */
  verdictLine: string;
  onEvidence: (request: EvidenceRequest) => void;
}

export function QuoteHeader({ stock, snapshot, screenerHref, onBack, verdictLine, onEvidence }: Props) {
  const { t } = useLanguage();
  return (
    <header id="stock-top" className="sdw-head" data-zone="identity">
      <nav className="sdw-breadcrumb" aria-label={t('stockWorkspace.breadcrumb')}>
        <Link href="/">{t('nav.terminal')}</Link>
        <span aria-hidden="true">/</span>
        <Link href={screenerHref} onClick={onBack}>{t('nav.screener')}</Link>
        <span aria-hidden="true">/</span>
        <span className="sdw-crumb-here">{stock.symbol}</span>
      </nav>
      <Link className="sdw-link sdw-link--ghost" href={screenerHref} onClick={onBack}>
        ← {t('stockWorkspace.backToScreener')}
      </Link>

      <div className="sdw-identity">
        <h1>{stock.name}</h1>
        <span className="sdw-symbol">{stock.symbol}</span>
      </div>
      <p className="sdw-meta">
        <b>{stock.symbol}</b> · {stock.exchange} · {stock.sector} · <span>{verdictLine}</span>
      </p>

      <QuoteBlock snapshot={snapshot} onEvidence={onEvidence} />
    </header>
  );
}

export default QuoteHeader;
