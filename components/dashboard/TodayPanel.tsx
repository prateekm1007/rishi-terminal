import 'server-only';

// components/dashboard/TodayPanel.tsx — SERVER component (zero JS of its own).
//
// today-v7-unified-intelligence (owner directive 2027-01-01: "implement the
// Today page using the design specifications I am attaching"): the panel is
// the Rishi Today v7 reading sequence — Market Pulse desks strip, My Brief
// drawer, the computed edition (lead + deck + "the tape, at a glance"), the
// reading route with Skim / Deep, "the session in three observations", the
// front grid (news stream + numbers rail), the scenario lab, the decision
// journal, "how to read" and the bottom workspace.
//
// Every figure still comes from the page's EXISTING data sources (the ISR
// regeneration's quote snapshot, the movers snapshot, the verdicts ledger,
// the news bundle) and every honest module below keeps its own wording:
// the movers panel, the news bento, the benchmark / mood / yield cards, the
// Stock-of-the-Day row, the verdicts row, the tracking footer, the Economist
// Lens. The prototype's figures are a frozen exemplar and are never typed
// in: every sentence is computed by lib/today/* from what this render
// observed, and a missing input renders "not observed" — never a guess.
//
// One client island (components/today/TodayInteractions) wires the controls
// onto this server-rendered markup; nothing here reads storage or a clock
// beyond the IST-date pattern the panel always used.

import Link from 'next/link';
import { trackingStatusFor, trackingFactsFor } from '@/lib/demoState';
import { MoversPanel } from '@/components/dashboard/MoversPanel';
import { HomeMarketCards } from '@/components/dashboard/HomeMarketCards';
import { WorldMarketsRow, MoversHeading, DeskGrid, FiveThings } from '@/components/dashboard/p1/TodayCommand';
import { TodayAsOf } from '@/components/dashboard/p1/TodayAsOf';
import { TodayHeading } from '@/components/dashboard/p1/TodayHeading';
import { TodayAskBar } from '@/components/dashboard/p1/TodayAskBar';
import { TodayLabCardLazy } from '@/components/dashboard/p1/TodayLabCardLazy';
import { buildHeroHeadline } from '@/lib/today/heroHeadline';
import { buildAskChips } from '@/lib/today/askChips';
import { tickerRowFace } from '@/lib/markets/sourcedRow';
import { STATS, WORLD_MARKETS } from '@/lib/dashboardSymbols';
import { livePickFace } from '@/lib/movers/presentation';
import { verdictsRowText } from '@/lib/verdicts/presentation';
import { marketState } from '@/lib/marketHours';
import type { GatedMovers } from '@/lib/movers/sessionGate';
import type { IndexStripSnapshot } from '@/lib/markets/indexStrip';
import type { IndexStripRowFace } from '@/lib/markets/indexStrip';
import type { TrackingState, VerdictsTodayFace } from '@/lib/verdicts/types';
import type { PriceData } from '@/hooks/useLivePrices';
import type { FiveThing } from '@/lib/news/homeBento';
import { HomeNewsBento } from '@/components/dashboard/HomeNewsBento';
import { ageLabel } from '@/components/dashboard/HomeNewsBento';
import { EMPTY_HOME_NEWS_BUNDLE, type HomeNewsBentoData } from '@/lib/news/homeBento';
import { buildEdition, buildOpeningSpread, moveOf, selectedSpread, signedPct, stampOf } from '@/lib/today/edition';
import { buildYouCallItCards, goldSilverRatio, type YciSeed } from '@/lib/today/v9';
import { crossPrints, largestPrint, selectedStockOf, tapeQuote } from '@/lib/today/faces';
import { buildLeadStory, buildStories, instrumentVocab, tapeCheckFor, type FeedItem, type TapeCheck } from '@/lib/today/story';
import { derivedRatios, pageTriggers, unknownRows, type Priced } from '@/lib/today/numbers';
import { TodayBriefDrawer, TodayDeskStrip, TodayMastheadTools } from '@/components/today/TodayShell';
import { TodayInteractionsLazy } from '@/components/today/TodayInteractionsLazy';
import { OpeningSpread, ReadingRoute, TodayGlance } from '@/components/today/TodayHero';
import { CheckedRow, DeskHandoff, DeskNewsFilter, HeadlinesChecked, LeadStory, SequenceTimeline, Stories, TransmissionExplorer, TransmissionPath, TimelineCell } from '@/components/today/TodayStream';
import { DerivedRatios, LeadersLaggards, MoneyPrices, MoverMap, RailHead, WhatRemainsUnknown } from '@/components/today/NumbersRail';
import { DecisionJournal, HowToRead, PortfolioLabLink, ScenarioLab } from '@/components/today/TodayStudio';
import { ContinuityStrip, ExpectationsTable, FinishLine } from '@/components/today/TodayV9';
import { EDITION_LABEL, buildExpectations, finishCheckpoints, microSpread, microZero, morningBriefLines } from '@/lib/today/v9';
import { ConvictionCard, DigitalAssets, WiderMarket } from '@/components/today/NumbersRail';
import { TodayCommandBar } from '@/components/today/TodayCommandBar';

/** today-v8-integrated-today: the edition's standing Ask prompts (directive
 *  §3.C). Each REPLACES the composer text; the reader submits it. */
const ASK_PROMPTS = [
  { label: 'Explain the index divergence', question: 'Why is the Nifty quiet while selected stocks are moving so much?' },
  { label: 'Stress-test crude', question: 'What could a sustained rise in crude mean for India, and what evidence is missing?' },
  { label: 'Check news against the tape', question: 'Compare the latest market news with the observed price action. Separate confirmation from coincidence.' },
  { label: 'Stress-test my book', question: 'Stress-test my saved portfolio using only observed prices and clearly labelled assumptions.' },
] as const;

/** v88: the identity's ONE disclosure — the sources and observation stamps
 *  behind the observed values, each named once (the retired strip repeated a
 *  source per clause). Pure over the hero clauses lib/today/heroHeadline
 *  already built. A news clause names a publisher, not an observation: it is
 *  a source, and never contributes an observation stamp. */
function disclosureOf(clauses: { attribution: string }[]): { sources: string[]; observed: string[] } {
  const parts = clauses.map((c) => c.attribution.split(' · '));
  const isNews = (attribution: string) => attribution.endsWith('(news headline)') || attribution.startsWith('news headline');
  const sources = [...new Set(parts.map((p) => p[0]).filter((s): s is string => Boolean(s)))];
  const observed = [...new Set(
    clauses
      .filter((c) => !isNews(c.attribution))
      .map((c) => c.attribution.split(' · ')[1])
      .filter((s): s is string => Boolean(s)),
  )];
  return { sources, observed };
}

/** Cross-asset rows the page quotes (world indices, crypto, real assets) —
 *  instrument identity only, never a number. */
const CROSS_ROWS = [
  ...WORLD_MARKETS.map((m) => ({ label: m.label, sym: m.sym, usd: m.usd })),
  { label: 'Bitcoin', sym: 'BTC', usd: true },
  { label: 'Ethereum', sym: 'ETH', usd: true },
  { label: 'Gold', sym: 'GOLD', usd: true },
  { label: 'Silver', sym: 'SILVER', usd: true },
  { label: 'WTI Crude', sym: 'WTI', usd: true },
] as const;

/** The "priced" input a derived ratio needs: a positive, sourced price. */
function pricedOf(entry: PriceData | null | undefined): Priced | null {
  if (!entry || typeof entry.source !== 'string' || !entry.source) return null;
  return { price: typeof entry.price === 'number' && entry.price > 0 ? entry.price : null, at: stampOf(entry.lastUpdated) };
}

/** Applies the reader's saved Skim / Deep preference BEFORE first paint, so
 *  a Skim reader never sees deep content flash (storage is read here, in a
 *  script — never during render). */
const DEPTH_BOOTSTRAP = `try{var d=JSON.parse(localStorage.getItem('rishi_pulse_depth_v3')||'"deep"');var r=document.currentScript&&document.currentScript.closest('[data-today-panel]');if(r&&d==='skim')r.setAttribute('data-depth','skim');}catch(e){}`;

export function TodayPanel({
  movers,
  newsBento = EMPTY_HOME_NEWS_BUNDLE,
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
  // v88: the server decides the WORDING KEY; the catalog supplies the text.
  const marketOpen = marketState().open;
  // NOTE: the session freshness gate reads `movers.stale` — the same flag
  // the as-of line's badge renders (its semantics equal the read-time gate's
  // current-session answer, and test/pr-t.falseSignals.test.ts keeps the
  // gate object's other accessor out of this file, because the old
  // empty-SOD dashed box keyed off it; the flag's meaning is identical,
  // the leaked UI it once drove is what the pin guards against).
  const sessionKey = marketOpen && !movers.stale ? 'today.sessionLive' : 'today.sessionLastCompleted';
  // today-v8-integrated-today: the explicit session + data state the v8
  // dateline carries (open / closed, and whether the movers are this
  // session's or the last completed one).
  const sessionState = marketOpen
    ? (movers.stale ? 'NSE session open · stock activity below is the last completed session’s' : 'NSE session open · quotes are delayed')
    : (movers.stale ? 'NSE session closed · showing the last completed session' : 'NSE session closed · today’s completed session');
  void indices;
  void indexStripFallback;

  const prices = initialPrices ?? null;

  // P1: the hero headline — PURE over data this panel already holds: the
  // India index faces (the SAME snapshot the 3-card row hydrates from), the
  // USD/INR row when the snapshot carries one, and the freshest market/
  // finance headline of the news store. Each clause drops when unobserved.
  // v88: the headline text no longer renders as a strip; its clauses still
  // drive the Ask chips and the identity's source disclosure.
  const hero = buildHeroHeadline({
    indices: STATS.filter((s) => !s.usd).map((s) => ({ label: s.label, face: tickerRowFace(initialPrices?.[s.sym], { usd: s.usd }) })),
    usdInr: tickerRowFace(initialPrices?.["USD/INR"], { usd: false }),
    headline: [...newsBento.market, ...newsBento.finance].sort((a, b) => a.minutesAgo - b.minutesAgo)[0] ?? null,
  });
  const disclosure = disclosureOf(hero.clauses);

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

  /* ── today-v9: You Call It cards — built ONLY from observed prints in
     this snapshot (lib/today/v9 builders drop any card whose inputs were
     not observed; an absent card is never padded with a guessed reveal) ── */
  const yciCards = (() => {
    const clock = (at: string | null) => (at ? (at.split(", ").pop() ?? at) : "");
    const seeds: YciSeed[] = [];
    const band = (pct: number) =>
      pct > 0.05
        ? { correct: `Higher (${signedPct(pct)})`, wrongs: ["Down sharply (−3% or worse)", "Nearly flat (±0.2%)"] }
        : pct < -0.05
          ? { correct: `Lower (${signedPct(pct)})`, wrongs: ["Higher (+1% or more)", "Nearly flat (±0.2%)"] }
          : { correct: `Nearly flat (${signedPct(pct)})`, wrongs: ["Higher (+1% or more)", "Down sharply (−3% or worse)"] };
    const niftyM = moveOf(prices?.NIFTY50 ?? null);
    const sensexM = moveOf(prices?.SENSEX ?? null);
    if (niftyM.pct !== null && sensexM.pct !== null) {
      const b = band(sensexM.pct);
      seeds.push({
        id: "benchmarks",
        eyebrow: "01 · BENCHMARK GAP",
        question: `Nifty 50 printed ${signedPct(niftyM.pct)}${niftyM.at ? ` at ${clock(niftyM.at)}` : ""}. Where was the Sensex at its own print?`,
        options: [
          { id: "wrong1", label: b.wrongs[0] },
          { id: "correct", label: b.correct },
          { id: "wrong2", label: b.wrongs[1] },
        ],
        prints: [
          { pct: sensexM.pct, istLabel: clock(sensexM.at) },
          { pct: niftyM.pct, istLabel: clock(niftyM.at) },
        ],
        revealNote: "Two benchmarks, two clocks — each print keeps its own observation time; neither is averaged into the other.",
      });
    }
    const wtiM = moveOf(prices?.WTI ?? null);
    const fxM = moveOf(prices?.["USD/INR"] ?? null);
    if (wtiM.pct !== null && fxM.pct !== null) {
      const weaker = fxM.pct > 0.05;
      const stronger = fxM.pct < -0.05;
      seeds.push({
        id: "oil-fx",
        eyebrow: "02 · IMPORTER PARADOX",
        question: `WTI crude printed ${signedPct(wtiM.pct)}${wtiM.at ? ` at ${clock(wtiM.at)}` : ""}. What did USD/INR do at its own print?`,
        options: [
          { id: "correct", label: weaker ? `Rupee weaker (USD/INR ${signedPct(fxM.pct)})` : stronger ? `Rupee stronger (USD/INR ${signedPct(fxM.pct)})` : `Nearly flat (USD/INR ${signedPct(fxM.pct)})` },
          { id: "wrong1", label: weaker ? "Rupee stronger" : "Rupee weaker" },
          { id: "wrong2", label: "Unchanged to the tick" },
        ],
        prints: [{ pct: fxM.pct, istLabel: clock(fxM.at) }],
        revealNote: "One cross-asset read from two observed prints — crude is one input among many for the rupee, never a causal claim.",
      });
    }
    const goldPx = prices?.GOLD?.price ?? null;
    const silverPx = prices?.SILVER?.price ?? null;
    const ratio = goldSilverRatio(goldPx, silverPx);
    const goldM = moveOf(prices?.GOLD ?? null);
    const silverM = moveOf(prices?.SILVER ?? null);
    if (ratio && goldPx !== null && silverPx !== null) {
      const fmtUsd = (v: number) => `$${v.toLocaleString("en-IN", { maximumFractionDigits: 2 })}`;
      seeds.push({
        id: "ratio",
        eyebrow: "03 · CROSS-ASSET RATIO",
        question: `Gold is ${fmtUsd(goldPx)} and silver is ${fmtUsd(silverPx)} at their prints. What does the gold-to-silver ratio say?`,
        options: [
          { id: "wrong1", label: `Derived: ${(ratio.ratio + 4).toFixed(1)} oz of silver per oz of gold` },
          { id: "correct", label: `Derived: ${ratio.ratio.toFixed(1)} oz of silver per oz of gold` },
          { id: "wrong2", label: `Derived: ${Math.max(1, ratio.ratio - 4).toFixed(1)} oz of silver per oz of gold` },
        ],
        prints: [
          { pct: goldM.pct, istLabel: clock(goldM.at) },
          { pct: silverM.pct, istLabel: clock(silverM.at) },
        ],
        revealNote: "Derived arithmetic from the two observed prints above — labelled derived wherever it renders.",
      });
    }
    return buildYouCallItCards(seeds);
  })();
  const yciCheckedLabel = `0 / ${yciCards.length} checked`;

  /* ── today-v7: the computed edition ─────────────────────────────────── */
  const snap = movers.snapshot;
  const benchmark = moveOf(prices?.NIFTY50 ?? null);
  const benchmarkLabel = STATS.find((s) => s.sym === 'NIFTY50')?.label ?? 'NIFTY 50';
  // A stale snapshot carries the last session's extremes: they render in the
  // rail under the gate's own label, but never shape today's lead (the same
  // precedent the Ask chips follow).
  const leader = movers.stale ? null : selectedStockOf(snap?.gainers[0] ?? null);
  const laggard = movers.stale ? null : selectedStockOf(snap?.losers[0] ?? null);
  const crossRows = crossPrints(CROSS_ROWS, prices);
  const largest = largestPrint(crossRows);
  const crossAsset = largest ? { label: largest.label, move: largest.move } : null;
  const edition = buildEdition({ benchmark, benchmarkLabel, leader, laggard, crossAsset });
  const opening = buildOpeningSpread({
    benchmark,
    benchmarkLabel,
    leader,
    laggard,
    crossAsset,
    otherCross: crossRows.filter((p) => p !== largest).map((p) => ({ label: p.label, move: p.move })),
  });
  const spread = selectedSpread(leader?.move, laggard?.move);

  // the instrument vocabulary: aliases from the page's own labels, symbols
  // and registry names — a tape check exists only for an observed quote.
  const quotesFor = (usd: boolean) => (entry: Parameters<typeof tapeQuote>[0]) => tapeQuote(entry, usd);
  const indexRows = STATS.filter((s) => !s.usd).map((s) => ({ label: s.label, entry: prices?.[s.sym] ?? null }));
  const worldRows = WORLD_MARKETS.map((m) => ({ label: m.label, entry: prices?.[m.sym] ?? null }));
  const assetRows = CROSS_ROWS.filter((r) => r.usd).map((r) => ({ label: r.label, entry: prices?.[r.sym] ?? null }));
  const moverRows = [...(snap?.gainers ?? []), ...(snap?.losers ?? []), ...(snap?.movers ?? [])];
  // indices / world quotes are index points (usd: false); assets are currency amounts (usd: true)
  const vocab = [
    ...instrumentVocab({ indices: indexRows, world: worldRows, assets: [], movers: moverRows, quotes: quotesFor(false) }),
    ...instrumentVocab({ indices: [], world: [], assets: assetRows, movers: [], quotes: quotesFor(true) }),
  ];
  const check = (headline: string): TapeCheck | null => tapeCheckFor(headline, vocab);

  const items: FeedItem[] = [...newsBento.market, ...newsBento.finance];
  const lead = buildLeadStory(items, check);
  const stories = buildStories(items, check, ageLabel);
  const checked: CheckedRow[] = items.slice(0, 6).map((item) => {
    const tape = check(item.headline);
    return {
      subject: tape?.instrument ?? item.headline.split(/\s+/).slice(0, 3).join(' '),
      reported: item.headline,
      source: item.source,
      confirm:
        tape?.observed
          ? `Tape${tape.at ? ` at ${tape.at}` : ''}: ${tape.changeText} for ${tape.instrument}. A move at its own clock — not proof of cause.`
          : tape
            ? `No quote for ${tape.instrument} is observed on this page. Unverified here.`
            : 'No matching instrument on this page. Unverified here.',
      verified: tape?.observed ? 'observed' : tape ? 'unobserved' : 'no-match',
    };
  });

  const timeline: TimelineCell[] = [
    ...WORLD_MARKETS.map((m) => {
      const entry = prices?.[m.sym] ?? null;
      return { at: stampOf(entry?.lastUpdated), iso: entry?.lastUpdated ?? null, label: m.label, group: "World", move: moveOf(entry) };
    }),
    ...CROSS_ROWS.filter((r) => r.usd).map((r) => {
      const entry = prices?.[r.sym] ?? null;
      const group = r.sym === "BTC" || r.sym === "ETH" ? "Crypto" : "Real assets";
      return { at: stampOf(entry?.lastUpdated), iso: entry?.lastUpdated ?? null, label: r.label, group, move: moveOf(entry) };
    }),
    ...STATS.filter((s) => !s.usd).map((s) => {
      const entry = prices?.[s.sym] ?? null;
      return { at: stampOf(entry?.lastUpdated), iso: entry?.lastUpdated ?? null, label: s.label, group: "India", move: moveOf(entry) };
    }),
  ];

  const ratios = derivedRatios({ gold: pricedOf(prices?.GOLD), silver: pricedOf(prices?.SILVER), btc: pricedOf(prices?.BTC), eth: pricedOf(prices?.ETH) });
  const usdInrMove = moveOf(prices?.['USD/INR'] ?? null);
  const unknowns = unknownRows({ breadth: false, usdInr: usdInrMove, yields: false, lens: false });
  const triggers = pageTriggers({ benchmark, benchmarkLabel, spread, cross: largest ? { label: largest.label, pct: largest.move.pct } : null, ratio: ratios[0] ? { label: ratios[0].label, value: ratios[0].value } : null });

  const wtiEntry = prices?.WTI ?? null;
  const wtiQuote = tapeQuote(wtiEntry, true);
  const wtiBase = wtiQuote ? wtiEntry?.price ?? null : null;
  const wtiAt = stampOf(wtiEntry?.lastUpdated);
  // the auto path's observation: a stock the lead reports name, quoted on this page
  const moverLabels = new Set(moverRows.map((r) => r.symbol));
  const autoHit = items.map((i) => check(i.headline)).find((t) => t?.observed && moverLabels.has(t.instrument) && t.changeText) ?? null;
  const paths: TransmissionPath[] = [
    {
      key: 'oil',
      tab: 'Oil → India',
      observed: wtiQuote ? `WTI ${wtiQuote.changeText ?? '—'}${wtiAt ? ` at ${wtiAt}` : ''}.` : 'WTI crude: not observed on this render.',
      observedNote: wtiQuote ? 'The quote is the page\u2019s own print, at its own observation time.' : 'No sourced WTI quote reached this render, so the path starts without an observation.',
      channel: 'Imported input-cost pressure.',
      channelNote: 'A persistent rise in crude can affect the import bill, fuel-linked costs and margins. The channel depends on duration, pass-through and company exposure.',
      missing: wtiQuote ? 'Rupee and yield observations are not on this server render.' : 'No oil observation, and no rupee or yield observation on this render.',
      missingNote: 'The snapshot does not establish the FX response, inflation pass-through or individual company earnings impact.',
      next: 'The next oil close and a dated USD/INR print.',
      nextNote: 'A second observation and instrument-specific data are needed before calling this a sustained transmission.',
      link: '/pulse?tab=macro',
      desk: 'Open Macro & Brief →',
    },
    {
      key: 'auto',
      tab: 'Auto → demand',
      observed: autoHit ? `${autoHit.instrument} ${autoHit.changeText}${autoHit.at ? ` at ${autoHit.at}` : ''}.` : 'Not observed: no auto-sector instrument is quoted on this render.',
      observedNote: autoHit ? 'A stock named in the day\u2019s reports, at the page\u2019s own clock. A dispatch or sales figure itself is not an instrument this page observes.' : 'The movers snapshot lists stocks without sector labels; this page does not infer a sector or a sales figure.',
      channel: 'Product mix, dealer inventory and end demand.',
      channelNote: 'Manufacturer dispatches are shipments to dealers. Registrations provide a second, closer-to-customer view; model mix and exports can change the read.',
      missing: 'Retail registrations and dealer inventory are not shown.',
      missingNote: 'Reported dispatch numbers do not prove the same change in end-customer demand or future earnings.',
      next: 'Registration data, dealer inventory and the next company filing.',
      nextNote: 'Compare the follow-through by manufacturer rather than treating the sector headline as one uniform signal.',
      link: '/pulse?tab=sectors',
      desk: 'Open Sectors →',
    },
    {
      key: 'gst',
      tab: 'GST → activity',
      observed: 'Not observed: no GST collection series is fetched by this page.',
      observedNote: 'A headline about collections is a report, not an observation of the series.',
      channel: 'Trade, imports and domestic activity.',
      channelNote: 'A rise in gross collections can reflect several components. Net growth and the import contribution help distinguish broad demand from composition effects.',
      missing: 'The underlying series is not on this page.',
      missingNote: 'One monthly print does not establish a durable acceleration in household demand or business activity.',
      next: 'The next monthly release and a source-level component breakdown.',
      nextNote: 'Look for persistence and composition, not just the headline year-on-year percentage.',
      link: '/pulse?tab=macro',
      desk: 'Open Macro & Brief →',
    },
  ];

  const railLabel = movers.labelText;
  const usdInrFace = tickerRowFace(prices?.['USD/INR'] ?? null, { usd: false });

  /* ── today-v9-editorial-intelligence (additive follow-up on the v9-delta
   * lane): the modules #775 did not carry — the expectations reframe, the
   * hairline micro-diagrams, the reading-progress bar, the 4-line copy
   * brief and the checkpoint finish line. Pure derivations over what THIS
   * render already observed; each renders its honest empty state. */
  const expectations = buildExpectations(stories);
  const checkpoints = finishCheckpoints(
    stories,
    paths.map((p) => p.next),
  );
  const briefLines = morningBriefLines(edition.stats);
  const briefReady = edition.stats.some((s) => s.observed);
  const finishDate = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric" }).format(new Date());

  return (
    <section data-today-panel aria-label="Today" className="rt-root" data-depth="deep">
      {/* Skim / Deep is applied before first paint from the shared preference */}
      <script dangerouslySetInnerHTML={{ __html: DEPTH_BOOTSTRAP }} />
      {/* v9: the hairline reading-progress indicator (fixed, aria-hidden —
          decorative pacing only; the island drives its width on scroll). */}
      <div aria-hidden="true" className="reading-progress" id="readingProgress" />
      <TodayInteractionsLazy />

      {/* 1 · Market Pulse desks */}
      <TodayDeskStrip />

      {/* 3 · the ONE identity block: h1, the as-of line, the computed lead, Ask, the tape at a glance */}
      {/* 3 · the ONE identity block: h1, the as-of line, the computed lead, Ask, the tape at a glance.
          today-v8-integrated-today: it precedes the My Brief drawer so the page's first heading is its h1. */}
      <header data-today-identity className="today-identity rt-identity">
        <TodayMastheadTools briefReady={briefReady} />
        <TodayHeading level={1} id="today-title" title="today.title" />
        <TodayAsOf
          istDate={istDate}
          sessionKey={sessionKey}
          sessionDate={sessionDate}
          stale={movers.stale}
          sources={disclosure.sources}
          observed={disclosure.observed}
        />
        <p className="rt-session-state" data-today-session-state={marketOpen ? 'open' : 'closed'} data-movers-stale={movers.stale ? 'true' : 'false'}>
          {sessionState}
        </p>
        <TodayCommandBar screenedCount={universeCount} />
        <div className="hero-split">
          <div className="hero-copy">
            <h2 className="rt-lead" data-today-lead>
              {edition.headline}
            </h2>
            <p className="rt-deck" data-today-deck>
              {edition.deck}
            </p>
            {/* v8.7 §01: the command bar sits under the lead — date, then
                the way to ask about it. */}
            <TodayAskBar chips={askChips} prompts={ASK_PROMPTS} />
            <div className="home-hero-actions rt-ctas">
              <Link href="/lab?tab=compare" className="home-btn-secondary">Compare Stocks</Link>
              <Link href="/stocks" className="home-btn-primary">Screen {universeCount} Stocks</Link>
            </div>
          </div>
          <TodayGlance edition={edition} />
        </div>
      </header>

      {/* 2 · My Brief — pins and note shared with Market Pulse */}
      <TodayBriefDrawer />

      {/* 2b · v9: the edition state strip (directive §5.C) — the date, the
          copy-morning-brief action, the reader's own counts (painted by
          the island from the shared keys) and the quick jumps. The server
          renders the honest zero-state sentence (never a "Loading"
          placeholder). */}
      <ContinuityStrip briefReady={briefReady} editionDate={finishDate} />

      {/* 4 · the reading route + Skim / Deep */}
      <ReadingRoute />

      {/* 5 · the session in three observations (+ the v9 hairline micro-diagrams) */}
      <OpeningSpread
        opening={opening}
        micro={{
          centre: microZero(benchmark),
          edges: microSpread(leader?.move ?? null, laggard?.move ?? null),
          outside: microZero(largest ? largest.move : { pct: null, at: null }),
        }}
      />

      {/* 6 · the front grid: the news stream + the numbers rail */}
      <div className="front-grid">
        {/* A section, not a second main: the shell already owns the page's ONE
            main landmark (a11y — HTML allows one visible main; the CI smoke's
            locator("main") hit a strict-mode violation on two). The anchor
            route (#news-stream) and the news-column styling are unchanged. */}
        <section aria-label="Market news and stories" className="news-column" id="news-stream">
          <h2 className="h" id="news-heading">What&rsquo;s news</h2>
          <DeskNewsFilter news={newsBento} />
          <p className="brief-mode-note">Skim view is on. Open a story or switch to Deep for its countercase, evidence and next checkpoint.</p>
          <HomeNewsBento news={newsBento} tapeCheck={check} />

          <LeadStory story={lead} />

          <TransmissionExplorer paths={paths} />

          <p className="principle-line">
            In the gutter: a headline reports, a price prints at its own clock. The two together are a question to investigate — not a conclusion.
          </p>

          {/* today-v9 · You Call It — guess before you check; the reveal
              names each observed print at its own clock (dual-timestamp
              reconciliation in lib/today/v9). No streaks, no prompts.
              The follow-up lane keeps the section mounted with its honest
              empty note when no observed pair could anchor a check — the
              page never pads a quiz on an unobserved number. */}
          <section aria-labelledby="yciTitle" className="you-call-it" id="you-call-it">
            <div className="yci-head">
              <div>
                <span className="eyebrow">YOU CALL IT · GUESS BEFORE YOU CHECK</span>
                <h2 id="yciTitle">Where the headline and the tape disagreed.</h2>
              </div>
              <span className="yci-score" data-yci-score>{yciCards.length > 0 ? yciCheckedLabel : "—"}</span>
            </div>
            {yciCards.length === 0 ? (
              <p className="mute" data-yci-empty>
                — No observed pair on this render could anchor a check. The page will not quiz on an unobserved number.
              </p>
            ) : (
              <div className="yci-grid">
                {yciCards.map((card) => (
                  <article className="yci-card" data-yci={card.id} key={card.id}>
                    <span className="eyebrow">{card.eyebrow}</span>
                    <p className="yci-q">{card.question}</p>
                    <div className="yci-opts">
                      {card.options.map((opt) => (
                        <button className="yci-opt" data-yci-choice={opt.id} key={opt.id} type="button">{opt.label}</button>
                      ))}
                    </div>
                    <div className="yci-reveal" data-yci-reveal hidden>
                      <strong>{card.revealHeading}</strong>
                      {card.revealNote}
                    </div>
                  </article>
                ))}
              </div>
            )}
            <p className="yci-foot mute">Wrong options are quiz mechanics, not market claims. Each reveal cites the observation it was derived from, at its own clock.</p>
          </section>

          <aside className="explain-note deep-only">
            <strong>A market price is a verdict on expectations, not just on the headline.</strong>
            <p>Strong news can arrive alongside a flat share price; weak news can coexist with a rising stock. The missing variable is often what investors already expected, plus margins, mix, timing and future cash flows. Without those inputs, the divergence is a question to investigate — not a causal conclusion.</p>
          </aside>

          {/* v9 (follow-up): the expectations table — computed from the
              stories this render verified against its own tape; renders
              its honest empty state when no story carried one. The You Call
              It section above (v9-delta) stays the lane's own. */}
          <ExpectationsTable rows={expectations} />

          <Stories stories={stories} />

          <SequenceTimeline cells={timeline} />

          <DeskHandoff />

          <HeadlinesChecked rows={checked} />

          <FiveThings items={fiveThings} />

          {/* today-v9 · Finish Line (anti-infinite-scroll edition closer) */}
          <footer className="finish-line" data-today-finish>
            <span className="finish-line-title">End of today&rsquo;s edition</span>
            <span>{EDITION_LABEL} · One screen, several clocks — every figure above carries its own.</span>
          </footer>
        </section>

        <aside aria-label="Live market numbers" className="market-column" id="market-rail">
          <RailHead stale={movers.stale} />
          {/* 1 · Your book — the reader's saved holdings (never a sample); the empty state links to the Lab */}
          <section className="rail-card rt-book" data-today-section="your-book" aria-labelledby="today-heading-your-book">
            <TodayHeading id="today-heading-your-book" title="today.yourBook" purpose="today.yourBookPurpose" />
            <div className="rail-card-head">
              <span className="eyebrow">YOUR PORTFOLIO LAB</span>
              <Link className="jump-link" href="/lab">Open Lab →</Link>
            </div>
            <TodayLabCardLazy initialPrices={initialPrices} />
          </section>
          <HomeMarketCards initialPrices={initialPrices}>
            {/* 2–4 · India benchmarks, Market Mood, US Treasury yield curve (the three cards above) */}
            {/* 5 · leaders & laggards, then 6 · the selected-stock spread (moves only; one LEVEL per index above) */}
            <LeadersLaggards gainers={snap?.gainers ?? []} losers={snap?.losers ?? []} label={railLabel} />
            <MoverMap gainers={snap?.gainers ?? []} losers={snap?.losers ?? []} label={railLabel} />

            {/* 7 · the conviction gate (readiness, never a ranked list before five) */}
            <ConvictionCard verdicts={verdicts} />

            {/* 8 · wider market: broad movers, coverage, price-band caution */}
            <WiderMarket rows={snap?.movers ?? []} observed={snap?.moversUniverseObserved ?? null} screened={universeCount} label={railLabel} />

            {/* 9 · most traded / Stock of the Day + the movers panel */}
            <section className="rail-card wide-card" data-today-section="important-moves" data-p1-movers aria-labelledby="today-heading-important-moves">
              <div className="rail-card-head">
                <div>
                  <span className="eyebrow">STOCK ACTIVITY · BEYOND THE BENCHMARK</span>
                  <MoversHeading />
                </div>
                <Link className="jump-link" href="/stocks">All stocks →</Link>
              </div>
              <MoversPanel movers={movers} screenedUniverse={universeCount} />
              {pick && snap?.pick ? (
                <div data-today-sod-row className="bento-card">
                  <span style={{ color: "var(--text-secondary)" }}>Most traded by value · Stock of the Day: </span>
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
                    {pick.attribution} · top of {snap.pick.universeObserved} symbols observed with {movers.pickIsToday ? "today's" : "that session's"} session data{universeCount > 0 ? ` (of ${universeCount} screened symbols)` : ""}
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
            </section>

            {/* 10 · world & real assets */}
            <section className="rail-card world-card" aria-label="World and real assets">
              <div className="rail-card-head">
                <div>
                  <span className="eyebrow">CROSS-ASSET</span>
                  <h3>World &amp; real assets</h3>
                </div>
                <Link className="jump-link" href="/pulse?tab=global">Global desk →</Link>
              </div>
              <WorldMarketsRow prices={initialPrices} />
              <DeskGrid prices={initialPrices} />
              <DerivedRatios ratios={ratios} />
              <p className="rail-source-note">Each print keeps its own source and observation time. Older observations are explicitly not presented as live.</p>
            </section>

            {/* 11 · digital assets (24/7; day change only when supplied) */}
            <DigitalAssets prices={initialPrices} />

            {/* 12 · currency and rates, 13 · what remains unknown */}
            <MoneyPrices usdInr={{ value: usdInrFace.value, move: usdInrMove, attribution: usdInrFace.attribution }} />

            <WhatRemainsUnknown rows={unknowns} triggers={triggers} breadthLoaded={false} />
          </HomeMarketCards>
        </aside>
      </div>

      {/* 7 · the scenario lab (withheld without a base print) */}
      <ScenarioLab base={wtiBase} baseAt={wtiAt} />

      {/* 8 · the decision journal */}
      <DecisionJournal />

      {/* 9 · how to read, then the bottom workspace */}
      <HowToRead />
      <section className="bottom-workspace">
        <h2 className="h">Your book and your decision</h2>
        <div className="g2">
          <div>
            {/* v8.7.1 blueprint P0: the Lab figures on Today are locked to the user's
                SAVED holdings — never a hypothetical or a sample book. The book
                itself now opens the numbers rail (today-v8-integrated-today). */}
            <p className="mute rt-small">Your book opens the numbers rail on this page. Value, holding-period return and today&rsquo;s profit or loss appear once you save holdings; a sample book is never substituted. The desk note lives in My Brief and is shared with Market Pulse.</p>
            <PortfolioLabLink />
          </div>
        </div>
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
      <p className="mute rt-disclaimer">
        Each value keeps its own source, observation time and state; a missing observation is never zero or estimated. Educational research only; not investment advice.
      </p>

      {/* 10 · v9: the finish line — the page ends and says what would make the
          next edition worth opening. The brief lines ride a JSON script the
          island reads at click time (the same embed pattern as the depth
          bootstrap; nothing sensitive, no storage). */}
      {briefReady ? (
        <script dangerouslySetInnerHTML={{ __html: JSON.stringify(briefLines) }} id="todayBriefLines" type="application/json" />
      ) : null}
      <FinishLine checkpoints={checkpoints} editionDate={finishDate} briefReady={briefReady} />
    </section>
  );
}
