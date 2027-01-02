import { notFound, permanentRedirect } from 'next/navigation';
import type { Metadata } from 'next';
import { STOCKS } from '../../../data/stocks';
import { getStockScore, resolveStockMetrics, calculateQvpsDual } from '@/lib/scoring'; // T10: single scoring surface
import { overlayVerdict } from '@/lib/screener/overlayVerdict'; // P0-1 cbef6a61: the ONE overlay verdict resolver /stocks scores through
import { getFundamentalsOverlay } from '@/lib/screener/liveOverlay'; // P0-1 cbef6a61: the overlay snapshot (page-path getter)
import { sanitizeConsensus } from '@/lib/consensus/sanitize';
// A1 (Round 14): the wisdom rail's historical parallel is resolved on the
// server per regeneration — the dataset and detector no longer ship in
// the client bundle.
import { detectArchetype, HISTORICAL_PARALLELS } from '@/lib/wisdom/historicalParallels';
// R4-04: consensus + dissent + verified levers, computed once per regeneration
import { buildCouncil } from '@/lib/consensus/council';
import { RishiCouncil } from '@/components/stock/RishiCouncil';
import { buildEliteKnowledgeGraph } from '@/lib/consensus/eliteGraph';
import { resolveTickerSymbol } from '@/lib/registry/registryAudit'; // T12: ticker aliases (seed-validated server path)
import { generateStockDetail } from '../../../data/stockDetails';
import { isQuoteFresh, serveCachedQuotes, QUOTE_FRESH_WINDOW_S } from '@/lib/quotePath'; // X3+Y1+Y2: SSR peek — the last cached quotes, read-only
import { readMoversSnapshot } from '@/lib/movers/store'; // AUDIT 2026-12-27: the NSE session observation
import { gateSnapshotToSession } from '@/lib/movers/sessionGate';
import { resolveSymbolQuote, sessionCandidateFor } from '@/lib/quoteResolution'; // AUDIT 2026-12-27: ONE price per symbol
// P0 (Round 52): the observation label derives market state from IST
// trading hours at display time (lib/pricePresentation) — the page no
// longer freezes a regen-time market state into the HTML.
import { isBuildPhase, toPriceData, type InitialPriceEntry } from '@/lib/dashboardSnapshot'; // Y1: builds fetch nothing, hermetically; Y2: peer entries
import { StockPageClient } from '../../../components/stock/StockPageClient';
import { EvidenceSection } from '@/components/stock/detail/EvidenceSection'; // v8.8 §08: the server-rendered evidence index (section 6)
import { stockQuoteFace } from '@/components/stock/detail/quoteFace';
import { ChatSection } from '@/components/stock/detail/ChatSection'; // v8.8 §05 D: the server-rendered Research Chat section (section 7)
import { InsufficientDataRecord } from '../../../components/stock/InsufficientDataRecord';
import { LedgerVerdictCard } from '../../../components/stock/LedgerVerdictCard';
import { NoVerdictRecord } from '../../../components/stock/NoVerdictRecord'; // AUDIT 2026-12-27: the page shows the verdict the ledger counted
import { verdictsAllowed } from '@/lib/dataQuality';
import { priceScoresPublic } from '@/lib/licensing'; // P0-8: the exchange-data license state
import { readVerdictForSymbol } from '@/lib/verdicts/store'; // AUDIT 2026-12-27: the permanent record, per symbol
import { NamespaceProvider } from '../../../components/shared/NamespaceProvider';
// `stock as stockNs`: this page's OWN `stock` binding (the resolved Stock
// record) shadows the namespace identifier inside the component scope —
// the alias keeps the two apart.
import { stock as stockNs, chart, kg, rishiGrid, storybook, replay } from '../../../messages/en.json';
import { StorybookIsland } from '@/components/storybook/StorybookIsland';
import { ProDetails } from '@/components/storybook/ProDetails';
import { StockDetailWorkspaceLazy } from '@/components/stockDetail/StockDetailWorkspaceLazy'; // v88 chart-first workspace (be61079d); lazy for the bundle ratchet
import { identityFieldsFor } from '@/lib/registry/equityIdentityTable'; // v88eqid2: canonical identity through the ONE owner
// stocks-unified-v2 (founder order 2027-01-02: spec §4 + prototype "Full
// 9-Tab Dossier"): the v8.8 single-scroll anchor strip becomes a 9-tab bar
// with URL state. Section bodies and ids are unchanged — they are now panels.
import { SuDossierShell, SuVisitGate } from '@/components/stocksUnified/SuDossierShell';
import { DossierTabStrip } from '@/components/stocksUnified/DossierTabStrip';
import { KeyNumbersRail } from '@/components/stocksUnified/KeyNumbersRail';
import { SuIslandLazy } from '@/components/stocksUnified/SuDossierLazy';
import { DossierIdentity, DossierStepper } from '@/components/stocksUnified/DossierChrome';
import { yahooTickerFromSymbol } from '@/lib/registry/yahooTicker'; // declared chart mapping for the rail (verified bars come from the bundle)

/** P0 (Round 52): the ISR generation clock. Reads the time once per
 *  regeneration — the same server-render pattern marketState() served
 *  from this page for months (its default parameter is Date.now()). The
 *  helper body keeps the react-compiler impure-call rule (a CLIENT render
 *  purity guard) from misfiring on a server component's sanctioned
 *  once-per-generation clock read. */
function isrRenderClock(): number {
  return Date.now();
}

// X4 (Round 11): the stock page's dictionary namespaces arrive from the
// server via <NamespaceProvider> (see the homepage's note) — the heaviest
// route keeps only its own strings in the flight payload.

// Y1 (Round 12): stock pages are ISR again (revalidate 60 s). The X3
// force-dynamic render answered the W5 stale-bake defect by making every
// first byte pay a server render — the measured cost on production was
// warm page TTFB p95 ~0.36 s (above the 300 ms acceptance), with
// cache-control: no-store on every response. The Y1 contract:
//   - the 916-page universe pre-renders at build (generateStaticParams);
//   - the build phase fetches NOTHING (CI has no database) — the bake
//     carries the honest "price unavailable" state;
//   - every ISR regeneration (at most 60 s apart, under traffic) re-peeks
//     the shared quote cache for this symbol AND its peers (Y2: ONE
//     batch read, never a vendor fetch) so the served HTML carries the
//     last cached observations with their own "as of" labels;
//   - the client hook still refreshes on mount (its /api/prices call is
//     what warms the cache).
// A stale or missing observation is LABELLED as such by the tile (X3
// states; Y3 honest labels) — never presented as fresh (Rule 3).


// Round-5 audit (finding 18): every stock page shared the site-default
// <title> — 916 pages of duplicated metadata. Each page now names its
// stock, sector and headline scores. Follow-up: INCOMPLETE records get a
// title/description that matches the insufficient-data page they render —
// the metadata must not promise scores the page no longer shows.
// Audit M6/B.3 (retest 2026-10-02): per-symbol canonical + Open Graph —
// aliases 308 to the canonical symbol, and the canonical link makes each
// company exactly one indexable URL; og gives WhatsApp/X/LinkedIn unfurls.
export async function generateMetadata({ params }: StockPageProps): Promise<Metadata> {
  const { symbol } = await params;
  const key = symbol.toUpperCase();
  const canonicalSym = resolveTickerSymbol(key) ?? key;
  const stock = STOCKS[canonicalSym];
  if (!stock) {
    return { title: `Stock not found | Rishi Terminal` };
  }
  // Percent-encode: J&KBANK/M&M/M&MFIN carry & — the encoded canonical
  // matches the sitemap URL form exactly (both forms serve the same page).
  const ogUrl = `/stock/${encodeURIComponent(canonicalSym)}`;
  // Round-46 P0-1: the closed dataQuality vocabulary — "missing" (no usable
  // data) gets the whole-page insufficient record; a "seed" record (the
  // founder's P0-1: seed rows show no verdict) gets its own honest title.
  // P0-1 cbef6a61: the metadata gate reads the SAME overlay-derived report
  // the page body scores through — a symbol the overlay covers must not
  // carry a "no verdict (seed data)" title above a live-verdict page. The
  // build phase stays seed (builds fetch nothing, hermetically — Y1).
  const dq = isBuildPhase()
    ? getStockScore(stock).dataQuality
    : overlayVerdict(stock, await getFundamentalsOverlay()).report.dataQuality;
  if (dq === "missing") {
    const title = `${stock.name} (${canonicalSym}) — insufficient data | Rishi Terminal`;
    const description = `${stock.name} (${canonicalSym}, ${stock.sector}) has internally inconsistent fundamentals — no scores or verdicts are produced for this record. Listed for universe completeness.`;
    return {
      title,
      description,
      alternates: { canonical: ogUrl },
      openGraph: { title, description, url: ogUrl, type: "article" },
    };
  }
  if (!verdictsAllowed(dq)) {
    const title = `${stock.name} (${canonicalSym}) — no verdict (seed data) | Rishi Terminal`;
    const description = `${stock.name} (${canonicalSym}, ${stock.sector}) carries illustrative seed fundamentals — no consensus, no per-Rishi verdicts and no QVPS are produced on seed data. Prices, labelled metrics and peers are shown with their own provenance.`;
    return {
      title,
      description,
      alternates: { canonical: ogUrl },
      openGraph: { title, description, url: ogUrl, type: "article" },
    };
  }
  // Round-47 P0-8: while the exchange-data license is pending, price-based
  // verdicts are not published — the metadata must not promise the
  // consensus or the QVPS the page does not render (rule 1).
  if (!priceScoresPublic()) {
    // FD-26 (founder default, 11 Oct 2026): the canonical label.
    const title = `${stock.name} (${canonicalSym}) — licence pending | Rishi Terminal`;
    const description = `${stock.name} (${canonicalSym}, ${stock.sector}) — licence pending: price-based framework verdicts and the consensus are own-use only while the exchange-data licence is pending (NSE display / non-display enquiry). Fundamental-only framework checks and labelled metrics are shown with their own provenance.`;
    return {
      title,
      description,
      alternates: { canonical: ogUrl },
      openGraph: { title, description, url: ogUrl, type: "article" },
    };
  }
  const title = `${stock.name} (${canonicalSym}) — Rishi scores & fundamentals | Rishi Terminal`;
  const description = `${stock.name} (${canonicalSym}, ${stock.sector}) analysed through 20 Rishi frameworks — consensus score, QVPS pillars, valuation and quality metrics. Illustrative seed data, labelled per field.`;
  return {
    title,
    description,
    alternates: { canonical: ogUrl },
    openGraph: { title, description, url: ogUrl, type: "article" },
  };
}

export const revalidate = 60;

export async function generateStaticParams() {
  return Object.keys(STOCKS).map((symbol) => ({ symbol }));
}

interface StockPageProps {
  params: Promise<{ symbol: string }>;
}

export default async function StockPage({ params }: StockPageProps) {
  const { symbol } = await params;
  const key = symbol.toUpperCase();

  // T12: renamed/legacy symbols get a permanent (308) redirect to the
  // canonical NSE symbol so saved links and share URLs keep working.
  const canonical = resolveTickerSymbol(key);
  if (canonical && canonical !== key) {
    permanentRedirect(`/stock/${encodeURIComponent(canonical)}`);
  }

  const stock = STOCKS[key];

  if (!stock) notFound();

  // P0-1 cbef6a61 (live audit 2026-12-28): verdict parity — this page
  // scores through the SAME overlay-derived report /stocks scores through
  // (lib/screener/overlayVerdict), never a second seed-only pipeline. A
  // symbol the live-fundamentals overlay covers renders its live consensus
  // here exactly as the table does; an uncovered symbol keeps the honest
  // seed report (verdicts suppressed by the data-quality gate). The build
  // phase stays seed (builds fetch nothing, hermetically — Y1).
  const verdict = isBuildPhase()
    ? null
    : overlayVerdict(stock, await getFundamentalsOverlay());
  const consensus = verdict?.report ?? getStockScore(stock);
  // The merged stock (live fundamentals over seed) feeds every
  // verdict-adjacent context below — the council and the knowledge graph
  // quote P/E and ROE, and seed metrics must never mix into a live
  // verdict's narrative. `stock` itself (the registry row) still feeds the
  // peers generator, which ranks the founder's master list, not metrics.
  const scoringStock = verdict?.resolved?.stock ?? stock;

  // Round-5 audit (findings 1, 8): an internally inconsistent record
  // (impossible P/E-0-with-profit etc.) renders NO scored surface — no
  // verdicts, no QVPS, no debate graph, no technical-edge signals.
  // Rankings were gated in this same round; this gates the page itself.
  // Round-46 P0-1: the gate reads the closed vocabulary — "missing" is
  // the whole-page record; "seed" renders the page with the verdict area
  // suppressed inside StockPageClient (founder: seed rows show no verdict).
  if (consensus.dataQuality === 'missing') {
    return <InsufficientDataRecord stock={stock} />;
  }

  // Commit M3 (free access): the RSC payload carries the FULL verdict set
  // for every visitor — the seeker slice and the paid upgrade path are
  // gone. The embedded set is the complete council, publicly, for everyone.
  const sanitized = sanitizeConsensus(consensus);
  // R4-04: the council is server-computed once per regeneration — the
  // lever paths were verified by re-running the scorers (council.ts) and
  // re-verified by the acceptance test over the whole universe.
  const council = buildCouncil(scoringStock, sanitized.verdicts);
  const stockDetail = generateStockDetail(stock);

  // X3+Y1+Y2: the SSR price peek — ONE read-only batch read of the shared
  // quote cache at ISR REGENERATION (skipped in the build phase: builds
  // fetch nothing, hermetically) covering the symbol AND its comparison
  // peers, so the peer table prices exist in the first byte instead of
  // “—” (the founder's Y2 defect list). Misses are omitted and the client
  // hook fills them (its /api/prices call also warms the cache).
  const peerSymbols = stockDetail.peers.map((p) => p.symbol);
  const peeked = isBuildPhase() ? {} : await serveCachedQuotes([key, ...peerSymbols]);
  const initialQuote = peeked[key] ?? null;
  // Y2 follow-up: the SELF symbol stays in the mapped peer prices too — the
  // peer table's highlighted self row renders the same cached observation
  // the hero shows, instead of "—" until client hydration. One peek, one
  // mapping, no second read; misses are still omitted (honest "—").
  const initialPeerPrices: Record<string, InitialPriceEntry> = {};
  for (const [sym, q] of Object.entries(peeked)) {
    const mapped = toPriceData(q);
    if (mapped) initialPeerPrices[sym] = mapped;
  }

  // AUDIT 2026-12-27 (P0): production served TWO prices for one stock. The
  // homepage rendered ADANIENT ₹2,286.8 from the NSE session snapshot while
  // this page served ₹2,674.5 from a Yahoo observation a month older; GRASIM
  // read ₹3,123.4 there and ₹3,076.4 here. lib/quoteResolution is now the ONE
  // rule: the NEWEST timestamped observation wins, ties go to the licensed NSE
  // transport, and the winner keeps its own source and as-of.
  const moversRaw = isBuildPhase() ? null : await readMoversSnapshot();
  const moversGated = gateSnapshotToSession(moversRaw, isrRenderClock());
  const session = sessionCandidateFor(key, moversGated.snapshot);
  const resolution = resolveSymbolQuote(
    {
      session,
      cache: initialQuote
        ? { value: initialQuote.price, asOf: initialQuote.observedAt, source: initialQuote.source }
        : null,
    },
    { nowMs: isrRenderClock(), freshWindowS: QUOTE_FRESH_WINDOW_S },
  );
  // The resolved observation REPLACES the cache peek for the hero/peer row —
  // same input the homepage uses, same value, same dated label. A resolution
  // with no value leaves the honest unavailable state (nothing injected).
  if (resolution.value !== null && resolution.source !== null) {
    const sessionWon =
      session != null &&
      session.value === resolution.value &&
      (session.source == null || session.source === resolution.source);
    initialPeerPrices[key] = {
      price: resolution.value,
      change: (sessionWon ? session?.changePct : null) ?? initialPeerPrices[key]?.change ?? null,
      changePercent24h: (sessionWon ? session?.changePct : null) ?? initialPeerPrices[key]?.changePercent24h ?? null,
      changeAbs: (sessionWon ? session?.changeAbs : null) ?? initialPeerPrices[key]?.changeAbs ?? null,
      volume24h: initialPeerPrices[key]?.volume24h ?? null,
      lastUpdated: resolution.asOf,
      status: resolution.status === 'fresh' ? 'LIVE' : 'CACHED',
      source: resolution.source,
    };
  }

  // N1 (round 3): every engine call happens here, on the server. The
  // client components below receive RESULTS — the resolved seed-baseline
  // metrics (MetricsPanel overlays live fundamentals with overlaySourced),
  // both QVPS modes, and the knowledge graph for the FULL verdict set.
  // P1-PB-PRICE-BASIS (founder audit 2026-10-11): the resolver receives
  // the SAME peeked quote price the header renders, so the panel's P/B
  // and the header's price share one basis (RELIANCE: 1,170.90 / 1,100
  // = 1.06x, not the seed-price 2.27x). Build phase / cache miss: no
  // operand, the derivation falls back to the seed price and declares
  // that basis.
  // C36 (auditor 2026-12-25): the operand is attested fresh only when the
  // peeked observation is inside the quote-freshness window — a cached
  // price from weeks ago must not divide into seed book value as if it
  // were the displayed price (the header labels it stale; the P/B must
  // not silently claim it).
  // P0-1 cbef6a61: the resolver also receives the SAME overlay entry the
  // verdict was scored from — the panel's P/E/ROE read the numbers the
  // consensus read, never a second dataset (the liveOverlay contract).
  const resolved = resolveStockMetrics(
    key,
    verdict?.live ?? null,
    resolution.value,
    isQuoteFresh(resolution.asOf, Date.now()),
  );
  // Round-47 P0-8: the QVPS pillars read P/E, P/B and market cap —
  // price-derived inputs. While the exchange-data license is pending the
  // dual-gauge is not produced (the client renders the honest absent
  // state), mirroring the scorers' licenseRefusal.
  const qvpsDual = resolved && priceScoresPublic() ? calculateQvpsDual(resolved.metrics) : null;
  const eliteGraph = buildEliteKnowledgeGraph(scoringStock, sanitized.verdicts);
  // A1: the historical parallel for the wisdom rail — server-resolved;
  // null renders the honest "no parallels detected" state.
  const archetypeKey = detectArchetype(scoringStock);
  const parallel = archetypeKey ? HISTORICAL_PARALLELS[archetypeKey] : null;

  // P0 (Round 52): the page's regeneration clock — passed to the price
  // widget so its first paint is deterministic (SSR and hydration share
  // the same `now`, Rule 18) and DISCLOSED on the root element
  // (data-rendered-at) so the post-deploy probe and the demo-path spec can
  // assert the served prerender is no more than 15 minutes old. Pure
  // computation (no I/O) — safe in the build phase, where it bakes the
  // build time until the first regeneration replaces it. (The clock read
  // sits in a helper for the same reason marketState's did before it: the
  // react-compiler impure-call rule guards CLIENT render purity; an ISR
  // server render reads the clock once per generation — the sanctioned
  // pattern this exact line used via marketState() for months.)
  const renderedAtMs = isrRenderClock();

  // AUDIT 2026-12-27 (P0): the homepage counts the verdicts the production
  // run recorded today ("3 verdicts produced today on live fundamentals"),
  // while this page — whose own inputs are seed data — said only "no verdict".
  // The reader could not see the record that was counted. When the page's own
  // verdicts are suppressed AND the permanent ledger holds a verdict for this
  // symbol, render that record verbatim (never recomputed from the seed
  // metrics on this page). Build phase reads nothing, as everywhere else.
  const ledgerVerdict = isBuildPhase() ? null : await readVerdictForSymbol(key);
  const showLedgerVerdict = ledgerVerdict !== null && !verdictsAllowed(consensus.dataQuality);
  const quoteFace = stockQuoteFace(stock.symbol, initialPeerPrices, initialQuote); // v8.8 §07: the same quote face the client component derives

  // P2-STORYBOOK-DOCK: the Quality Radar's five axes are the page's own
  // computed QVPS pillar scores (empty — "not observed" — when the licence
  // gate withholds the dual result).
  const radarAxes = (qvpsDual?.long.pillars ?? []).slice(0, 5).map((p) => ({ label: p.name, score: p.score }));

  // v88eqid: canonical identity is static reference data resolved on the
  // server and passed to the workspace so the stable instrument id paints
  // with its shell (no async-bundle dependency, no late layout insertion).
  // v88eqid2: ONE owner of the identity fields (identityFieldsFor) — the same
  // mapping the stock-detail bundle uses, so page and bundle can never disagree.
  const identity = identityFieldsFor(key);
  // The dossier's canonical key: the identity table's instrument_id (never a
  // bare ticker), so every bundle/snippet/journal request is instrument-scoped.
  const dossierInstrumentId = identity?.instrumentId ?? `${stock.exchange}:${key}`;
  const workspaceIdentity = identity
    ? {
        instrumentId: identity.instrumentId,
        isin: identity.isin,
        status: identity.status,
        source: identity.source,
        listedOn: identity.listedOn,
        exchange: identity.exchange,
        exchangeSymbol: identity.exchangeSymbol,
      }
    : null;

  return (
    <NamespaceProvider ns={{ stock: stockNs, chart, kg, rishiGrid, storybook, replay }}>
      {/* stocks-unified v2/v9: the same nine sections, now as TABS. ONE
          chart-first workspace leads (section "Chart"); the research sections
          follow as panels 2–8 and the Storybook shell + decision journal as
          panel 9. Every panel's server-rendered body stays in the first byte
          (hidden by CSS until its tab is active); client-only chart islands
          mount on first visit (SuVisitGate). The legacy pro modules stay
          mounted below inside the OPEN "Pro details" disclosure
          (data-storybook-pro-details). Nothing is deleted. */}
      <SuDossierShell key={key}>
      {/* stocks-unified-v9: the honest NO-VERDICT record is PAGE-level and
          server-rendered — visible on every tab, never hidden inside the Wisdom
          panel (the smoke and demo-path specs pin it on load). Rendered only
          when no verdict is allowed; it costs no client JS. */}
      {!verdictsAllowed(consensus.dataQuality) && (
        <div className="content-wrapper" style={{ padding: '0 24px' }} data-su-no-verdict>
          <NoVerdictRecord />
        </div>
      )}
      <DossierStepper symbol={key} />
      <DossierTabStrip />
      <div className="su-grid">
      <div className="su-main">
      <section id="sd-sec-chart" className="sd-chart-host su-panel" data-su-panel="chart" aria-label="Chart">
        <StockDetailWorkspaceLazy key={key} symbol={key} companyName={stock.name} sector={stock.sector} identity={workspaceIdentity} />
        {/* v9 tab 1: timeframe lenses, the 52-week thermometer and the rule-based signal gauge. */}
        <SuIslandLazy kind="pulse" instrumentId={dossierInstrumentId} />
        <SuIslandLazy kind="replay" instrumentId={dossierInstrumentId} />
        <SuIslandLazy kind="story" instrumentId={dossierInstrumentId} />
      </section>
      <StockPageClient
        instrumentId={dossierInstrumentId}
        rangeBox={<SuIslandLazy kind="range" instrumentId={dossierInstrumentId} />}
        heroMeta={<DossierIdentity instrumentId={dossierInstrumentId} />}
        stock={stock}
        consensus={sanitized}
        detail={stockDetail}
        resolved={resolved}
        qvpsDual={qvpsDual}
        eliteGraph={eliteGraph}
        initialQuote={initialQuote}
        initialPeerPrices={initialPeerPrices}
        renderedAtMs={renderedAtMs}
        parallel={parallel}
        hasLedgerVerdict={showLedgerVerdict}
        evidenceSection={<EvidenceSection dataQuality={consensus.dataQuality} allowed={verdictsAllowed(consensus.dataQuality)} quoteSource={quoteFace.source} quoteStatus={quoteFace.status} />}
        chatSection={<ChatSection symbol={stock.symbol} name={stock.name} />}
      />
      <section id="sd-sec-story" className="sd-section su-panel" data-su-panel="story" aria-label="Story">
      <SuVisitGate tab="story">
      <StorybookIsland asset="stocks" symbol={key} name={stock.name} sector={stock.sector} aliases={[stock.name]}
        verdict={{ score: sanitized.consensus, allowed: verdictsAllowed(consensus.dataQuality), scoresCount: sanitized.scoresCount, hasLedgerVerdict: showLedgerVerdict }}
        peerSymbols={peerSymbols}
        radarAxes={radarAxes}
        initialPrices={initialPeerPrices[key] ? { [key]: { price: initialPeerPrices[key].price, change: initialPeerPrices[key].change ?? null, changePercent24h: initialPeerPrices[key].changePercent24h ?? null, changeAbs: initialPeerPrices[key].changeAbs ?? null, volume24h: initialPeerPrices[key].volume24h ?? null, lastUpdated: initialPeerPrices[key].lastUpdated ?? null, status: initialPeerPrices[key].status ?? null, source: initialPeerPrices[key].source ?? null } } : null}
      />
      </SuVisitGate>
      <SuIslandLazy kind="journal" instrumentId={dossierInstrumentId} symbol={key} />
      </section>
      <ProDetails>
      {/* AUDIT 2026-12-27: the ledger's own record for this symbol, shown
          only when this page cannot produce one itself. */}
      {showLedgerVerdict && ledgerVerdict !== null && <LedgerVerdictCard verdict={ledgerVerdict} />}
      {/* P0-1: the council is verdict content — suppressed on seed data. */}
      {verdictsAllowed(consensus.dataQuality) && <RishiCouncil council={council} />}
      </ProDetails>
      </div>
      <KeyNumbersRail
        symbol={key}
        price={initialPeerPrices[key]?.price ?? null}
        quoteSource={initialPeerPrices[key]?.source ?? null}
        resolved={resolved}
        hasChartMapping={yahooTickerFromSymbol(key) !== ""}
        peerCount={new Set(peerSymbols).size + 1}
      />
      </div>
      </SuDossierShell>
    </NamespaceProvider>
  );
}
