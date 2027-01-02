// app/stocks/wisdom/[symbol]/page.tsx — stocks-unified-v9 §5: the standalone
// ✦ Rishi Wisdom Council pane (the dual entry; tab 6 of the dossier is the
// other). SERVER component, ISR like /stock/[symbol] (never reads
// searchParams). The council itself is ONE lazily loaded island shared with
// the dossier tab, so both entries render identically and a thread is keyed
// by canonical instrument_id. The matrix card lists the current sector's
// stocks as plain links and marks which of them carry verdict-allowed data
// (the only state in which any framework can be evaluated) — nothing here
// fetches a bundle per symbol.
import Link from 'next/link';
import { notFound, permanentRedirect } from 'next/navigation';
import { STOCKS } from '../../../../data/stocks';
import { resolveTickerSymbol } from '@/lib/registry/registryAudit';
import { identityFieldsFor } from '@/lib/registry/equityIdentityTable';
import { isBuildPhase } from '@/lib/dashboardSnapshot';
import { getFundamentalsOverlay } from '@/lib/screener/liveOverlay';
import { slimIndexWithFundamentals } from '@/lib/scoring/slimIndex';
import { toScreenerRows } from '@/lib/transport/slimWire';
import { verdictsAllowed } from '@/lib/dataQuality';
import { SuIslandLazy } from '@/components/stocksUnified/SuDossierLazy';
import SeedDataBanner from '@/components/shared/SeedDataBanner';
import { routeMetadata } from '@/lib/seo/routeMetadata';

export const revalidate = 60;

export async function generateStaticParams() {
  return Object.keys(STOCKS).map((symbol) => ({ symbol }));
}

/** The matrix card shows the current sector first; a long sector is capped with the palette named as the way to reach the rest. */
const MATRIX_CAP = 24;

export const metadata = routeMetadata({
  path: '/stocks/wisdom/[symbol]',
  title: 'Rishi Wisdom Council — India equities | Rishi Terminal',
  description: 'Ask the published equity frameworks about one stock. Every answer carries five fields: framework, methodology, inputs used, evidence cited and clear limitations.',
});

interface WisdomPageProps {
  params: Promise<{ symbol: string }>;
}

export default async function StockWisdomPage({ params }: WisdomPageProps) {
  const { symbol } = await params;
  const key = symbol.toUpperCase();
  const canonical = resolveTickerSymbol(key);
  if (canonical && canonical !== key) {
    permanentRedirect(`/stocks/wisdom/${encodeURIComponent(canonical)}`);
  }
  const stock = STOCKS[key];
  if (!stock) notFound();

  const identity = identityFieldsFor(key);
  const instrumentId = identity?.instrumentId ?? `${stock.exchange}:${key}`;

  // Which symbols carry verdict-allowed data (the build phase fetches nothing, as everywhere else).
  const allowed = new Set<string>();
  if (!isBuildPhase()) {
    const rows = toScreenerRows(slimIndexWithFundamentals(await getFundamentalsOverlay()));
    for (const r of rows) if (verdictsAllowed(r.dataQuality)) allowed.add(r.symbol);
  }
  const sector = Object.keys(STOCKS).filter((s) => STOCKS[s].sector === stock.sector).sort((a, b) => a.localeCompare(b));
  const shown = sector.filter((s) => s === key).concat(sector.filter((s) => s !== key)).slice(0, MATRIX_CAP);

  return (
    <main className="page-bg">
      <div style={{ maxWidth: 1240, margin: '0 auto', padding: '32px 24px 64px' }}>
        <p className="page-breadcrumb"><Link href="/">RISHI</Link><span>›</span><Link href="/stocks">STOCKS</Link><span>›</span><span>WISDOM</span></p>
        {/* Provenance contract (provenanceAudit): this page's import tree reads the registry, so the
            banner is required — its suffix says exactly what here is registry data. */}
        <SeedDataBanner suffix="on this page the stock's identity and sector membership come from the registry; a framework is evaluated only on observed data, and none is shown otherwise" />
        <header className="rw-page-head" data-su-wisdom-page={instrumentId}>
          <div>
            <div className="su-eyebrow">✦ Rishi Wisdom Council · Equities · {stock.sector}</div>
            <h1 className="page-title" style={{ fontSize: 32, margin: '6px 0 4px' }}>{stock.name} <span className="rw-symbol">{stock.symbol}</span></h1>
            <p className="page-subtitle" style={{ maxWidth: 640 }}>
              Published equity frameworks applied to this stock&apos;s own data snapshot. Every answer names its framework, methodology, inputs, evidence and limitations — and is never investment advice.
            </p>
          </div>
          <Link className="su-btn su-btn-accent" href={`/stock/${encodeURIComponent(key)}?tab=wisdom`}>Open full dossier →</Link>
        </header>

        <section className="rw-matrix" aria-label="Switch stock" data-su-wisdom-matrix>
          <div className="rw-matrix-row">
            <div className="rw-matrix-lbl">{stock.sector}</div>
            <div className="rw-matrix-pills">
              {shown.map((s) => {
                const active = s === key;
                const observed = allowed.has(s);
                return (
                  <Link key={s} className={`rw-sym-pill${active ? ' active' : ''}`} href={`/stocks/wisdom/${encodeURIComponent(s)}`} aria-current={active ? 'page' : undefined} data-su-wisdom-pill={s} data-observed={observed ? 'true' : 'false'}>
                    <span className={`rw-dot${observed ? ' observed' : ''}`} aria-hidden="true" />{s}{observed ? '' : ' · unavailable'}
                  </Link>
                );
              })}
            </div>
          </div>
          {sector.length > shown.length ? <p className="su-rail-note">{sector.length - shown.length} more in {stock.sector} — use ⌘ Jump (Ctrl+K) on the screener to reach any stock.</p> : null}
        </section>

        <SuIslandLazy kind="wisdom" instrumentId={instrumentId} symbol={key} />
      </div>
    </main>
  );
}
