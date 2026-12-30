import 'server-only';

// components/dashboard/TodayPanel.tsx — SERVER component (zero JS).
//
// P1-GLOBAL-COMMAND (round 63): the "Unified Global Command Today page" is
// LAYERED on top of this panel — the hero, the 3-card row, the movers, the
// SotD / verdicts rows, the news bento and the tracking footer all stay as
// they were; the new sections (data-backed hero headline, World Markets, the
// Multi-Asset Desk, 5 Things Moving Markets) are server components fed by the
// same props the page's ISR regeneration already loaded. The macro-briefing
// date is the SAME en-CA Asia/Kolkata date the subtitle prints.

import Link from 'next/link';
import { trackingStatusFor, trackingFactsFor } from '@/lib/demoState';
import { MoversPanel } from '@/components/dashboard/MoversPanel';
import { HomeMarketCards } from '@/components/dashboard/HomeMarketCards';
import { HeroBriefing, WorldMarketsRow, MoversHeading, DeskGrid, FiveThings } from '@/components/dashboard/p1/TodayCommand';
import { buildHeroHeadline } from '@/lib/today/heroHeadline';
import { buildAskChips } from '@/lib/today/askChips';
import { TodayAskBar } from '@/components/dashboard/p1/TodayAskBar';
import { TodayLabCardLazy } from '@/components/dashboard/p1/TodayLabCardLazy';
import { tickerRowFace } from '@/lib/markets/sourcedRow';
import { STATS } from '@/lib/dashboardSymbols';
import { livePickFace } from '@/lib/movers/presentation';
import { verdictsRowText } from '@/lib/verdicts/presentation';
import { marketState } from '@/lib/marketHours';
import type { GatedMovers } from '@/lib/movers/sessionGate';
import type { IndexStripSnapshot } from '@/lib/markets/indexStrip';
import type { IndexStripRowFace } from '@/lib/markets/indexStrip';
import type { TrackingState, VerdictsTodayFace } from '@/lib/verdicts/types';
import type { PriceData } from '@/hooks/useLivePrices';
import type { FiveThing } from '@/lib/news/homeBento';
import { StatusBadge } from '@/components/StatusBadge';
import { HomeNewsBento } from '@/components/dashboard/HomeNewsBento';
import { EMPTY_HOME_NEWS_BENTO, type HomeNewsBentoData } from '@/lib/news/homeBento';

export function TodayPanel({
  movers,
  newsBento = EMPTY_HOME_NEWS_BENTO,
  verdicts,
  tracking,
  indices,
  indexStripFallback = [],
  initialPrices = null,
  universeCount = 0,
  fiveThings = [],
}: {
  movers: GatedMovers;
  newsBento?: HomeNewsBentoData;
  verdicts: VerdictsTodayFace | null;
  tracking: TrackingState | null;
  indices: IndexStripSnapshot | null;
  indexStripFallback?: IndexStripRowFace[];
  initialPrices?: Record<string, PriceData> | null;
  universeCount?: number;
  /** P1: "5 Things Moving Markets Today" — the same ONE news load. */
  fiveThings?: FiveThing[];
}) {
  const istDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const pick = movers.snapshot?.pick ? livePickFace(movers.snapshot.pick) : null;
  const sessionDate = movers.labelText ?? "—";
  // P0 (live audit 2026-12-28, 13:02 IST): the subtitle hard-coded "last
  // completed NSE session" while NSE was OPEN and the movers carried
  // 13:29 intraday observations — a live market described as finished.
  // The wording now follows the display-time market state (P0 Round 52
  // discipline: market status derives from IST trading hours at display
  // time) plus the read-time session gate the snapshot already carries.
  const marketOpen = marketState().open;
  // NOTE: the session freshness gate reads `movers.stale` — the same flag
  // the badge below uses (its semantics equal the read-time gate's
  // current-session answer, and test/pr-t.falseSignals.test.ts keeps the
  // gate object's other accessor out of this file, because the old
  // empty-SOD dashed box keyed off it; the flag's meaning is identical,
  // the leaked UI it once drove is what the pin guards against).
  const sessionLine = marketOpen && !movers.stale
    ? `Live intraday NSE session (${sessionDate})`
    : `Showing last completed NSE session (${sessionDate})`;
  void indices;
  void indexStripFallback;

  // P1: the hero headline — PURE over data this panel already holds: the
  // India index faces (the SAME snapshot the 3-card row hydrates from), the
  // USD/INR row when the snapshot carries one, and the freshest market/
  // finance headline of the news store. Each clause drops when unobserved.
  const hero = buildHeroHeadline({
    indices: STATS.filter((s) => !s.usd).map((s) => ({ label: s.label, face: tickerRowFace(initialPrices?.[s.sym], { usd: s.usd }) })),
    usdInr: tickerRowFace(initialPrices?.["USD/INR"], { usd: false }),
    headline: [...newsBento.market, ...newsBento.finance].sort((a, b) => a.minutesAgo - b.minutesAgo)[0] ?? null,
  });

  // v8.7 §01: the hero's prompt chips carry what THIS render observed — the
  // pick's disclosed change, the first hero clause, the USD/INR face. Each
  // drops when unobserved; the stress-test chip needs no observation.
  const usdInr = tickerRowFace(initialPrices?.["USD/INR"], { usd: false });
  const askChips = buildAskChips({
    // A STALE movers snapshot carries the last session's move — never a "today" chip.
    pick: pick && pick.symbol && !movers.stale ? { symbol: pick.symbol, changePct: movers.snapshot?.pick?.changePct ?? null } : null,
    heroClauses: hero.clauses.map((c) => c.text),
    usdInrValue: usdInr.value && usdInr.value !== "—" ? usdInr.value : null,
  });

  return (
    <section data-today-panel aria-label="Today" style={{ display: "grid", gap: 16 }}>
      <div className="home-hero-row">
        <div data-p1-hero>
          <div className="kpi-label">Rishi Terminal / Dashboard</div>
          <HeroBriefing istDate={istDate} text={hero.text} clauses={hero.clauses} />
          <h1 style={{ fontSize: 28, fontWeight: 800, margin: "4px 0", color: "var(--text-primary)" }}>
            Today — Market Overview
          </h1>
          <p data-today-subtitle style={{ margin: 0, color: "var(--text-secondary)", fontSize: 13 }}>
            {istDate} IST · {sessionLine}
            {" "}
            {movers.stale ? (
              <StatusBadge axis="observation" status="STALE" />
            ) : (
              <StatusBadge axis="observation" status="DELAYED" />
            )}
          </p>
          {/* v8.7 §01: the command bar sits under the session line — date, then
              headline, then the way to ask about it. */}
          <TodayAskBar chips={askChips} />
        </div>
        <div className="home-hero-actions">
          <Link href="/lab?tab=compare" className="home-btn-secondary">Compare Stocks</Link>
          <Link href="/stocks" className="home-btn-primary">Screen {universeCount} Stocks</Link>
        </div>
      </div>

      {/* v8.7.1 blueprint P0: the Lab figures on Today are locked to the user's
          SAVED holdings — never a hypothetical or a sample book. */}
      <TodayLabCardLazy initialPrices={initialPrices} />

      <HomeMarketCards initialPrices={initialPrices} />

      <WorldMarketsRow prices={initialPrices} />

      <MoversHeading />
      <MoversPanel movers={movers} screenedUniverse={universeCount} />

      <DeskGrid prices={initialPrices} />

      <FiveThings items={fiveThings} />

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
            {pick.attribution} · top of {movers.snapshot?.pick?.universeObserved ?? 0} symbols observed with {movers.pickIsToday ? "today's" : "that session's"} session data{universeCount > 0 ? ` (of ${universeCount} screened symbols)` : ""}
          </span>
        </div>
      ) : null}

      {verdicts && verdicts.count > 0 ? (
        <div data-today-verdicts-row style={{ color: "var(--text-muted)" }}>
          Verdicts produced today:{" "}
          <strong style={{ color: "var(--text-secondary)" }} data-today-verdicts-count>
            {verdicts.count}
          </strong>{" "}
          — {verdictsRowText(verdicts)}
        </div>
      ) : null}

      <HomeNewsBento news={newsBento} />

      <div data-today-tracking-footer style={{ color: "var(--text-muted)", fontSize: 12 }}>
        Forward-return tracking:{" "}
        <strong data-tracking-status style={{ color: "var(--text-secondary)" }}>
          {trackingStatusFor(tracking)}
        </strong>{" "}
        ({trackingFactsFor(tracking)}) —{" "}
        <Link href="/methodology" style={{ color: "var(--text-secondary)", textDecoration: "underline" }}>methodology</Link> carries the
        same line.
      </div>
    </section>
  );
}
