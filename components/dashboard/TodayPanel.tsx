import 'server-only';

import Link from 'next/link';
import { trackingStatusFor, trackingLineFor } from '@/lib/demoState';
import { MoversPanel } from '@/components/dashboard/MoversPanel';
import { HomeMarketCards } from '@/components/dashboard/HomeMarketCards';
import { livePickFace } from '@/lib/movers/presentation';
import { verdictsRowText } from '@/lib/verdicts/presentation';
import type { GatedMovers } from '@/lib/movers/sessionGate';
import type { IndexStripSnapshot } from '@/lib/markets/indexStrip';
import type { IndexStripRowFace } from '@/lib/markets/indexStrip';
import type { TrackingState, VerdictsTodayFace } from '@/lib/verdicts/types';
import type { PriceData } from '@/hooks/useLivePrices';
import { StatusBadge } from '@/components/StatusBadge';

export interface TodayLatestNews {
  headline: string;
  source: string;
  minutesAgo: number;
}

export function TodayPanel({
  movers,
  latestNews,
  verdicts,
  tracking,
  indices,
  indexStripFallback = [],
  initialPrices = null,
  universeCount = 0,
}: {
  movers: GatedMovers;
  latestNews: TodayLatestNews | null;
  verdicts: VerdictsTodayFace | null;
  tracking: TrackingState | null;
  indices: IndexStripSnapshot | null;
  indexStripFallback?: IndexStripRowFace[];
  initialPrices?: Record<string, PriceData> | null;
  universeCount?: number;
}) {
  const istDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const pick = movers.snapshot?.pick ? livePickFace(movers.snapshot.pick) : null;
  const sessionDate = movers.labelText ?? "—";
  void indices;
  void indexStripFallback;

  return (
    <section data-today-panel aria-label="Today" style={{ display: "grid", gap: 16 }}>
      <div className="home-hero-row">
        <div>
          <div className="kpi-label">Rishi Terminal / Dashboard</div>
          <h1 style={{ fontSize: 28, fontWeight: 800, margin: "4px 0", color: "var(--text-primary)" }}>
            Today — Market Overview
          </h1>
          <p data-today-subtitle style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13 }}>
            {istDate} IST · Showing last completed NSE session ({sessionDate})
            {" "}
            {movers.stale ? (
              <StatusBadge axis="observation" status="STALE" />
            ) : (
              <StatusBadge axis="observation" status="DELAYED" />
            )}
          </p>
        </div>
        <div className="home-hero-actions">
          <Link href="/lab?tab=compare" className="home-btn-secondary">Compare Stocks</Link>
          <Link href="/stocks" className="home-btn-primary">Screen {universeCount} Stocks</Link>
        </div>
      </div>

      <HomeMarketCards initialPrices={initialPrices} />

      <MoversPanel movers={movers} />

      {pick && movers.snapshot?.pick ? (
        <div data-today-sod-row className="bento-card">
          <span style={{ color: "var(--text-secondary)" }}>Stock of the Day: </span>
          {pick.href ? (
            <Link href={pick.href} data-today-sod style={{ color: "var(--accent)", fontWeight: 600 }}>
              {pick.symbol}
            </Link>
          ) : (
            <span data-today-sod style={{ color: "var(--accent)", fontWeight: 600 }}>{pick.symbol}</span>
          )}
          <span style={{ color: "var(--text-muted)" }}>
            {" — "}
            {pick.name ?? "untracked symbol"} · {pick.priceText} {pick.changeText} ·{" "}
            {movers.pickIsToday
              ? `${pick.turnoverText} traded today — the session's most-traded stock by value (live market data, not a verdict)`
              : `${pick.turnoverText} traded in the labelled session — the most-traded stock by value in that session's data (labelled history, not a verdict)`}
          </span>
          <span data-today-sod-attribution style={{ display: "block", fontSize: 10.5, color: "var(--text-muted)" }}>
            {pick.attribution} · top of {movers.snapshot?.pick?.universeObserved ?? 0} tracked symbols with {movers.pickIsToday ? "today's" : "that session's"} session data
          </span>
        </div>
      ) : (
        <div data-today-sod-empty className="bento-card bento-card--dashed" style={{ color: "var(--text-muted)" }}>
          Stock of the Day: — no live pick yet ({"the market is closed — the last trading session's ranked data is in the movers above"}){"; "}
          {movers.currentSession
            ? "this session has not produced ranked market data yet"
            : "no new session data arrives while the market is closed"}
          ; nothing is estimated in the meantime
        </div>
      )}

      {verdicts && verdicts.count > 0 ? (
        <div data-today-verdicts-row style={{ color: "var(--text-muted)" }}>
          Verdicts produced today:{" "}
          <strong style={{ color: "var(--text-secondary)" }} data-today-verdicts-count>
            {verdicts.count}
          </strong>{" "}
          — {verdictsRowText(verdicts)}
        </div>
      ) : (
        <div data-today-verdicts-empty className="bento-card bento-card--dashed" style={{ color: "var(--text-muted)" }}>
          Verdicts produced today: <strong style={{ color: "var(--text-secondary)" }}>none</strong> — the record set is
          illustrative seed data, so no Rishi verdicts are produced; the honest record renders on every stock page.
        </div>
      )}

      {latestNews ? (
        <div style={{ color: "var(--text-muted)" }}>
          News:{" "}
          <Link href="/news" style={{ color: "var(--text-secondary)", textDecoration: "underline" }}>
            {latestNews.headline}
          </Link>{" "}
          <span>
            — {latestNews.source} · {latestNews.minutesAgo < 60 ? `${latestNews.minutesAgo} min ago` : `${Math.floor(latestNews.minutesAgo / 60)} h ago`}
          </span>
        </div>
      ) : (
        <div style={{ color: "var(--text-muted)" }}>
          News: <Link href="/news" style={{ color: "var(--text-secondary)", textDecoration: "underline" }}>No headlines yet</Link>{" "}
          — the live feed returned nothing in its freshness window.
        </div>
      )}

      <div style={{ color: "var(--text-muted)" }}>
        Forward-return tracking:{" "}
        <strong data-tracking-status style={{ color: "var(--text-secondary)" }}>
          {trackingStatusFor(tracking)}
        </strong>{" "}
        ({trackingLineFor(tracking)}) —{" "}
        <Link href="/methodology" style={{ color: "var(--text-secondary)", textDecoration: "underline" }}>methodology</Link> carries the
        same line; forward-return measurements begin after the next session close.
      </div>
    </section>
  );
}
