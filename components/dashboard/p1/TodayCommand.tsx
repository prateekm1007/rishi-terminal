import 'server-only';

// components/dashboard/p1/TodayCommand.tsx — P1-GLOBAL-COMMAND.
//
// The Today page's new SERVER sections (zero client JS): the hero briefing
// line, the World Markets tile row, the Global Multi-Asset Desk, "5 Things
// Moving Markets Today" and the Top Conviction Stocks preview. Everything is
// fed by props the page's ISR regeneration already loaded (the price snapshot,
// the ONE news aggregation, the verdicts ranking) — never a fetch here (the
// Y1 contract: no vendor fetch in the render path). Missing data renders the
// honest em-dash / UNAVAILABLE state.

import Link from 'next/link';
import type { PriceData } from '@/hooks/useLivePrices';
import type { TickerRowFace } from '@/lib/markets/sourcedRow';
import { tickerRowFace } from '@/lib/markets/sourcedRow';
import { WORLD_MARKETS } from '@/lib/dashboardSymbols';
import { StatusBadge } from '@/components/StatusBadge';
import { ageLabel } from '@/components/dashboard/HomeNewsBento';
import type { FiveThing } from '@/lib/news/homeBento';
import type { VerdictRanking, RankedVerdictRow } from '@/lib/verdicts/rank';
import { verdictCoverageLine, verdictTopBuyBasis } from '@/lib/verdicts/rank';
import { verdictRowProvenance } from '@/lib/verdicts/presentation';

export interface HeroClauseView {
  text: string;
  attribution: string;
}

/** P1: the "GLOBAL COMMAND BRIEFING · <IST date> IST" line. `istDate` is the
 *  page's existing IST-date pattern (en-CA in Asia/Kolkata) — passed in so the
 *  hero prints ONE date, the same the subtitle already shows. */
export function HeroBriefing({ istDate, text, clauses }: { istDate: string; text: string; clauses: HeroClauseView[] }) {
  return (
    <div data-p1-hero-headline>
      <p className="p1-hero-brief">GLOBAL COMMAND BRIEFING · {istDate} IST</p>
      <p className="p1-hero-headline">{text}</p>
      {clauses.length > 0 ? (
        <p className="p1-hero-sources">
          Observed: {clauses.map((c) => c.attribution).join(' · ')}
        </p>
      ) : null}
    </div>
  );
}

/** One sourced tile: value, change, "Source · IST stamp" — or em-dash + UNAVAILABLE. */
function Tile({ label, face, href, points }: { label: string; face: TickerRowFace; href: string; points: string }) {
  const observed = face.value !== '—';
  return (
    <Link href={href} className="p1-tile" data-p1-tile={label} data-p1-observed={observed ? 'yes' : 'no'}>
      <div className="p1-tile-label">{label}</div>
      <div className="p1-tile-value">{face.value}</div>
      <div className={face.positive === null ? 'p1-tile-change' : face.positive ? 'p1-tile-change p1-tile-change--up' : 'p1-tile-change p1-tile-change--down'}>
        {face.change}
      </div>
      <div className="p1-tile-attr">
        {face.attribution}
        {observed ? null : ' · '}
        {observed ? null : <StatusBadge axis="observation" status="UNAVAILABLE" />}
      </div>
      <div className="p1-tile-attr">{points}</div>
    </Link>
  );
}

/** P1 deliverable 3: World Markets — SPX, DJI, IXIC, DAX, FTSE, HSI as POINTS. */
export function WorldMarketsRow({ prices }: { prices: Record<string, PriceData> | null | undefined }) {
  return (
    <section className="p1-section" data-p1-world-markets aria-label="World Markets">
      <div className="p1-section-head">
        <h2>World Markets</h2>
        <span className="p1-sub">Index levels in points · each tile carries its source and observation time</span>
        <Link href="/pulse/markets">Open World Markets →</Link>
      </div>
      <div className="p1-tile-grid">
        {WORLD_MARKETS.map((m) => (
          <Tile key={m.sym} label={m.label} face={tickerRowFace(prices?.[m.sym], { usd: m.usd })} href="/pulse/markets" points="index points" />
        ))}
      </div>
    </section>
  );
}

/** P1 deliverable 4: the movers panel's new section heading (the panel itself
 *  is unchanged — its not-generated / empty copy is the honest state). */
export function MoversHeading() {
  return (
    <div className="p1-section-head" data-p1-movers style={{ marginTop: 2 }}>
      <h2>India Market Movers</h2>
      <span className="p1-sub">Top gainers and losers of the labelled session</span>
    </div>
  );
}

// The desk's five instruments. `usd: true` is the instrument's unit (a
// currency amount); the SOURCE name is never hardcoded — it comes from each
// row's own disclosed transport via tickerRowFace.
const DESK = [
  { sym: 'BTC', label: 'Bitcoin', href: '/crypto' },
  { sym: 'ETH', label: 'Ethereum', href: '/crypto' },
  { sym: 'GOLD', label: 'Gold', href: '/commodities' },
  { sym: 'SILVER', label: 'Silver', href: '/commodities' },
  { sym: 'WTI', label: 'WTI Crude', href: '/commodities' },
] as const;

/** P1 deliverable 5: Global Multi-Asset Desk — a uniform 5-card grid over the
 *  same server snapshot. `—` + UNAVAILABLE when a row is missing. */
export function DeskGrid({ prices }: { prices: Record<string, PriceData> | null | undefined }) {
  return (
    <section className="p1-section" data-p1-desk aria-label="Global Multi-Asset Desk">
      <div className="p1-section-head">
        <h2>Global Multi-Asset Desk</h2>
        <span className="p1-sub">USD quotes · source and observation time per card</span>
      </div>
      <div className="p1-desk-grid">
        {DESK.map((d) => (
          <Tile key={d.sym} label={d.label} face={tickerRowFace(prices?.[d.sym], { usd: true })} href={d.href} points="USD" />
        ))}
      </div>
    </section>
  );
}

const REGION_LABEL: Record<FiveThing['region'], string> = { INDIA: 'India', GLOBAL: 'Global', CRYPTO: 'Crypto' };

/** P1 deliverable 6: 5 Things Moving Markets Today — the SAME aggregated news
 *  aggregation /api/news serves. The Ask Rishi link PREFILLS /chat's
 *  composer; the user sends. */
export function FiveThings({ items }: { items: FiveThing[] | null | undefined }) {
  const rows = items ?? [];
  return (
    <section className="p1-section" data-p1-five-things aria-label="5 Things Moving Markets Today">
      <div className="p1-section-head">
        <h2>5 Things Moving Markets Today</h2>
        <Link href="/news">All news →</Link>
      </div>
      {rows.length === 0 ? (
        <p className="p1-empty" data-p1-five-things-empty style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          — <StatusBadge axis="observation" status="UNAVAILABLE" /> No articles from the news feeds right now — nothing is estimated in the meantime.
        </p>
      ) : (
        <ul className="p1-list">
          {rows.map((item) => (
            <li key={`${item.region}-${item.headline}`} className="p1-thing" data-p1-thing={item.region}>
              <div className="p1-thing-body">
                <div className="p1-thing-headline">{item.headline}</div>
                <div className="p1-thing-meta">
                  {item.source} · {ageLabel(item.minutesAgo)} · {REGION_LABEL[item.region]}
                </div>
              </div>
              <Link href={`/chat?q=${encodeURIComponent(item.headline)}`} className="p1-ask" data-p1-ask-rishi>
                Ask Rishi →
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** P1 deliverable 8: top 3 of the EXISTING verdictBuy ranking; the honest
 *  coverage line (the ranking module's own wording owner) when none qualifies. */
export function ConvictionPreview({ ranking }: { ranking: VerdictRanking }) {
  const top: RankedVerdictRow[] = ranking.rows.slice(0, 3);
  return (
    <section className="bento-card" data-p1-conviction data-p1-conviction-state={top.length > 0 ? 'ranked' : 'empty'} style={{ display: 'grid', gap: 10 }}>
      <div className="kpi-label">Top Conviction Stocks</div>
      {top.length === 0 ? (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <span className="kpi-value">—</span>
            <StatusBadge axis="observation" status="UNAVAILABLE" />
          </div>
          <p className="p1-empty" data-p1-conviction-empty>{verdictCoverageLine(ranking.coverage)}</p>
        </>
      ) : (
        <>
          <ul className="p1-conviction-list">
            {top.map((row) => (
              <li key={row.symbol} className="p1-conviction-row" data-p1-conviction-row={row.symbol}>
                <div>
                  <Link href={`/stock/${row.symbol}`}>{row.symbol}</Link>
                  <span style={{ color: 'var(--text-muted)', fontSize: 12 }}> {row.name ?? 'untracked symbol'}</span>
                  <div style={{ fontSize: 11, color: 'var(--text-muted)', marginTop: 2 }}>{verdictRowProvenance(row)}</div>
                </div>
                <span style={{ fontWeight: 800, fontVariantNumeric: 'tabular-nums' }}>{row.consensus.toFixed(1)}/100</span>
              </li>
            ))}
          </ul>
          <p className="p1-conviction-basis">{verdictTopBuyBasis(ranking)}</p>
        </>
      )}
    </section>
  );
}
