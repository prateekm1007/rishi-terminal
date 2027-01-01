"use client";

/**
 * The Global tab (token: pulse-global-sectors, PR 2 of 3; v7 upgrade token:
 * pulse-v7-tables-explorers) — the Cross-Asset Global Desk. The locked
 * mockup merges the former standalone World Markets, Crypto and Forex views
 * into one workspace with three sub-views behind a sub-nav: World Markets /
 * Crypto / Forex.
 *
 * Ticker parity (owner directive, 2027-01-01): every quote this tab
 * renders comes from the PULSE's ONE snapshot — the page's single
 * /api/prices fetch, passed down as the `prices` prop. This component
 * performs NO quote fetch of its own; a symbol absent from the snapshot
 * renders the honest "—" state, never a second fetch. The shell's top
 * TickerStrip rides the same canonical fetcher underneath
 * (lib/livePrice's coalesced observations), so the two surfaces agree
 * symbol-for-symbol on the same snapshot.
 *
 * The one fetch this tab DOES make is /api/crypto/analytics — the
 * /crypto page's AGGREGATES wire (CMC global metrics, alternative.me
 * Fear & Greed, per-coin RSI(14) and volumes). Aggregates are not ticker
 * quote values; the #750 tracked-subset volume disclosure needs them.
 * Every figure renders from the observed payload; the mockup's example
 * values are never hardcoded and a missing observation renders "—"
 * (C36: null is a real value, never zero).
 *
 * v7 (pulse-v7-tables-explorers):
 *   - the cross-asset divergence chart (`#crossAssetSvg`): one row per
 *     observable print on the snapshot, ranked on one shared scale, with the
 *     0% / vs. Nifty / vs. S&P 500 baseline toggle (a relative mode
 *     re-centres zero on the benchmark and labels values in pp) and the
 *     spotlight pills (`#caSpotPills`, fed by `&ca=`) that dim non-matching
 *     rows to 18%; the figure title and caption are computed from the rows —
 *     the caption states the non-simultaneous-print caveat from the rows'
 *     own as-of stamps (lib/pulse/crossAsset.ts);
 *   - every world card and every crypto / forex row is inspectable
 *     (`data-inspect`, a keyboard-reachable button target) and carries a
 *     pin button (`data-pin`, the plain `+` — the desk shell owns the
 *     pressed face);
 *   - the sub-nav is a row of tab-strip links carrying `&sub=`, so a
 *     sub-view is a deep link and the first response already carries it;
 *   - the marginalia on the Global 24H Vol cell and the skim-hidden
 *     markers sit exactly where the mockup places them.
 *
 * Honesty notes carried by design:
 *   - the Global 24H Vol cell prints the #750 tracked-subset disclosure
 *     (a global total beside a 12-asset list is a partial-aggregate trap);
 *   - forex bid/ask spreads stay withheld — the feed reports indicative
 *     spot only, and pairs do not share a print time (the non-
 *     simultaneous-print disclosure);
 *   - the legacy crypto-commentary dev block is NOT rendered here
 *     (deleted until live commentary is sourced).
 *
 * The URL is the one source of truth for the sub-view and the spotlight
 * (read through next/navigation, null-safe without a router; written only in
 * event handlers), so SSR output never depends on persisted browser state.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CRYPTO_ASSETS } from "@/data/crypto";
import { FOREX_PAIRS } from "@/data/forex";
import { formatUsdCompact } from "@/lib/format";
import { presentationState } from "@/lib/pricePresentation";
import {
  classifyMarketRegime,
  crossMarketCorrelation,
  flowForRegime,
  formatAsOfIST,
  netFlowLabel,
  summarizeFlows,
} from "@/lib/pulse/marketsRegime";
import { signedPct, tapeAsOf, tapePct } from "@/lib/pulse/overviewStory";
import { Storyboard3 } from "@/components/pulse/Storyboard3";
import { globalPanels } from "@/lib/pulse/storyboardPanels";
import { globalStory } from "@/lib/pulse/tabStories";
import {
  CA_BASES,
  CA_SPOTS,
  benchmarkChange,
  caMatchesSpot,
  caValue,
  crossAssetCaption,
  crossAssetRows,
  crossAssetScale,
  crossAssetTitle,
  formatCaValue,
  parseCaSpot,
  sortCrossAssetRows,
  type CaBase,
  type CaSpot,
} from "@/lib/pulse/crossAsset";
import {
  cryptoCategoryOf,
  feedTag,
  filterWorldByRegion,
  forexGroupOf,
  fxDecimalPlaces,
  inspectKeyForSymbol,
  WORLD_ROSTER,
  type GlobalSubView,
  type PulseQuoteEntry,
} from "@/lib/pulse/globalView";
import { ScrollRegion } from "@/components/pulse/ScrollRegion";
import "../../app/pulse/pulse-v7-tables.css";

/** The /api/crypto/analytics wire shape (structural local type — the
 * server route is the single owner; this only types the consumption,
 * all fields nullable by contract — the /crypto page's convention). */
interface CryptoAnalyticsPayload {
  global: {
    totalMarketCapUsd: number | null;
    totalVolume24hUsd: number | null;
    btcDominancePct: number | null;
    asOf: string | null;
    source: string | null;
  } | null;
  fearGreed: {
    value: number | null;
    classification: string | null;
    asOf: string | null;
    yesterday: number | null;
  } | null;
  coins: Record<string, { rsi14: number | null; [k: string]: unknown }> | null;
}

/** The region filter pills — the mockup's five (labels are structural,
 *  the filtered rows come from filterWorldByRegion). */
const REGION_PILLS: ReadonlyArray<{ value: string; label: string }> = [
  { value: "All", label: "All Regions" },
  { value: "US", label: "US" },
  { value: "Europe", label: "Europe" },
  { value: "Asia", label: "Asia" },
  { value: "India", label: "India" },
];

/** An explicit empty state per non-All group — an empty group is a stated
 *  fact, never a silently hidden one (#755's convention). */
const FX_EMPTY_NOTE: Record<"INR" | "G10", string> = {
  INR: "No INR crosses in the tracked pairs roster — an empty group, not a hidden one.",
  G10: "No G10 majors in the tracked pairs roster — an empty group, not a hidden one.",
};

/** An entry's observed percent change, or null — never a read of `change`
 *  (the B-41 absolute/percent aliasing class). */
function obsChange(e: PulseQuoteEntry | null | undefined): number | null {
  return e && typeof e.changePercent24h === "number" && Number.isFinite(e.changePercent24h)
    ? e.changePercent24h
    : null;
}

/** An entry's observed level, or null. */
function obsPrice(e: PulseQuoteEntry | null | undefined): number | null {
  return e && typeof e.price === "number" && Number.isFinite(e.price) ? e.price : null;
}

/** The entry's own observation timestamp, or null (never the fetch time). */
function obsAt(e: PulseQuoteEntry | null | undefined): string | null {
  const iso = e?.observedAt ?? e?.lastUpdated ?? null;
  return typeof iso === "string" && iso ? iso : null;
}

function pctTone(v: number | null): string {
  return v === null ? "pb-mute" : v > 0 ? "pb-up" : v < 0 ? "pb-down" : "pb-mute";
}

/** The sub-nav — counts computed from the rosters, never typed. */
const SUB_NAV: ReadonlyArray<{ key: GlobalSubView; label: string; count: number }> = [
  { key: "world", label: "World Markets", count: WORLD_ROSTER.length },
  { key: "crypto", label: "Crypto", count: CRYPTO_ASSETS.length },
  { key: "forex", label: "Forex", count: FOREX_PAIRS.length },
];

/** The pin button every card and row carries — the plain `+`; the desk shell owns the pressed face. */
function PinButton({ pinKey }: { pinKey: string }) {
  return (
    <button type="button" className="pin-btn" data-pin={pinKey} aria-label={`Pin ${pinKey} to My Brief`}>
      +
    </button>
  );
}

/** A table row's keyboard/pointer target (a native button in the name cell); the
 *  row carries `data-inspect`, so the shell's delegated click resolves it from
 *  any cell without nesting one interactive control inside another. */
function RowOpen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <button type="button" className="pb-row-open" aria-label={label}>
      {children}
    </button>
  );
}

/** The storyboard panels' spotlight picks, in panel order (the mockup's `data-ca-pick`). */
const STORYBOARD_CA_PICKS: readonly CaSpot[] = ["india_us", "eu_asia", "Commodity"];

export function GlobalTab({ prices }: { prices: Readonly<Record<string, PulseQuoteEntry>> | null }) {
  // The URL is the one source of truth for the sub-view and the spotlight
  // (the desk chrome and the Overview's curiosity rail jump with them).
  const params = useSearchParams();
  const subParam = params?.get("sub");
  const sub: GlobalSubView = subParam === "crypto" || subParam === "forex" ? subParam : "world";
  const caSpot = parseCaSpot(params?.get("ca"));
  const [caBase, setCaBase] = useState<CaBase>("abs");
  const [region, setRegion] = useState<string>("All");
  const [cryptoCat, setCryptoCat] = useState<string>("All");
  const [fxGroup, setFxGroup] = useState<"All" | "INR" | "G10">("All");
  const [analytics, setAnalytics] = useState<CryptoAnalyticsPayload | null>(null);
  const [margOpen, setMargOpen] = useState(false);
  const storyboardRef = useRef<HTMLDivElement>(null);

  // The URL is written only from event handlers (hydration-safe).
  function setUrlParam(key: string, value: string | null) {
    try {
      const next = new URLSearchParams(window.location.search);
      if (value === null) next.delete(key);
      else next.set(key, value);
      const qs = next.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
    } catch {}
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/crypto/analytics", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d && typeof d === "object") setAnalytics(d as CryptoAnalyticsPayload);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // The storyboard's panels double as spotlight picks for the cross-asset
  // chart (the mockup's data-ca-pick, in panel order). The storyboard
  // builder is not this token's file, so the attribute is set on the
  // rendered panels here, after mount — never during render.
  useEffect(() => {
    storyboardRef.current?.querySelectorAll<HTMLElement>(".sb-panel").forEach((el, i) => {
      const pick = STORYBOARD_CA_PICKS[i];
      if (pick) el.setAttribute("data-ca-pick", pick);
    });
  }, []);

  // ── world sub-view derivations (all from the observed payload) ─────────
  const worldRows = filterWorldByRegion(WORLD_ROSTER, region);
  const quote = (sym: string): PulseQuoteEntry | null => prices?.[sym] ?? null;
  // v7 McCloud pass: the Global 3-panel storyboard (US trio → Europe/Asia
  // trio → strongest commodity), each average computed from the observed
  // day changes on this snapshot.
  const storyboardPanels = globalPanels({
    us: [
      { name: "S&P 500", changePct: obsChange(quote("SPX")) },
      { name: "Dow Jones", changePct: obsChange(quote("DJI")) },
      { name: "Nasdaq", changePct: obsChange(quote("IXIC")) },
    ],
    euAsia: [
      { name: "DAX", changePct: obsChange(quote("DAX")) },
      { name: "FTSE 100", changePct: obsChange(quote("FTSE")) },
      { name: "Hang Seng", changePct: obsChange(quote("HSI")) },
    ],
    commodity: (
      ["WTI", "SILVER", "GOLD"] as const
    ).map((sym) => ({ name: sym === "WTI" ? "WTI crude" : sym === "SILVER" ? "Silver" : "Gold", changePct: obsChange(quote(sym)) }))
      .filter((c) => c.changePct !== null)
      .sort((a, b) => Math.abs(b.changePct as number) - Math.abs(a.changePct as number))[0] ?? null,
  });
  const changeOf = (sym: string) => obsChange(quote(sym));
  const correlation = crossMarketCorrelation(
    ["SPX", "DJI", "IXIC"].map(changeOf),
    ["NIFTY50", "SENSEX"].map(changeOf),
  );
  const flows = summarizeFlows(WORLD_ROSTER.map((w) => obsChange(quote(w.sym))));
  // The headline and deck (pulse-remove-legacy-board) — derived from the SAME
  // observed day changes the sub-views render; an unobserved roster withholds
  // its clause instead of borrowing a number.
  const story = globalStory({
    world: WORLD_ROSTER.map((w) => ({ name: w.label, changePct: obsChange(quote(w.sym)) })),
    crypto: CRYPTO_ASSETS.map((a) => ({ name: a.name, changePct: obsChange(quote(a.symbol)) })),
    usdInr: { spot: obsPrice(quote("USD/INR")), changePct: obsChange(quote("USD/INR")) },
  });
  const netFlow = netFlowLabel(flows);
  const regimeRegions = Array.from(new Set(WORLD_ROSTER.map((w) => w.region)));

  // ── the cross-asset divergence chart (v7) — every input from the snapshot ──
  const caRows = crossAssetRows(prices);
  const caBench = benchmarkChange(caRows, caBase);
  const caSorted = sortCrossAssetRows(caRows, caBase, caBench);
  const caScale = crossAssetScale(caSorted.map((r) => caValue(r, caBase, caBench)));
  const caTitle = crossAssetTitle(caRows, caBase);
  const caCaption = crossAssetCaption(caRows, caSpot);
  const CA_LABEL_X = 118;
  const CA_ROW_H = 20.5;
  const caHeight = Math.ceil(14 + caSorted.length * CA_ROW_H + 28);
  const caAxisLabel = (t: number) =>
    t === 0
      ? caBase === "abs"
        ? "0%"
        : caBase === "nifty"
          ? "vs. Nifty"
          : "vs. S&P 500"
      : `${t > 0 ? "+" : t < 0 ? "−" : ""}${Math.abs(t) % 1 === 0 ? Math.abs(t).toFixed(0) : Math.abs(t).toFixed(1)}${caBase === "abs" ? "%" : " pp"}`;
  const caBaseTitle = (b: CaBase) =>
    b === "abs"
      ? "Show each print's own percentage change against 0%"
      : `Re-center every bar relative to ${b === "nifty" ? "Nifty 50" : "S&P 500"} (${
          benchmarkChange(caRows, b) === null ? "benchmark change not observed" : signedPct(benchmarkChange(caRows, b))
        })`;

  // ── crypto sub-view derivations ───────────────────────────────────────
  const globalMetrics = analytics?.global ?? null;
  const fearGreed = analytics?.fearGreed ?? null;
  const coinAnalytics = analytics?.coins ?? null;
  const avgRsi = (() => {
    const rsis = CRYPTO_ASSETS.map((a) => coinAnalytics?.[a.symbol]?.rsi14 ?? null).filter(
      (v): v is number => typeof v === "number" && Number.isFinite(v),
    );
    return rsis.length > 0 ? Math.round((rsis.reduce((s, v) => s + v, 0) / rsis.length) * 10) / 10 : null;
  })();
  const rsiCount = CRYPTO_ASSETS.filter((a) => typeof coinAnalytics?.[a.symbol]?.rsi14 === "number").length;
  const cryptoObserved = CRYPTO_ASSETS.filter((a) => obsPrice(quote(a.symbol)) !== null);
  const cryptoLatestIso = CRYPTO_ASSETS.reduce<string | null>((best, a) => {
    const iso = obsAt(prices?.[a.symbol]);
    return iso !== null && (best === null || iso > best) ? iso : best;
  }, null);
  // The #750 partial-aggregate disclosure: the global 24H volume is the
  // WHOLE market while the visible list is this desk's tracked universe —
  // two figures, distinguished with counts. The subtotal only sums assets
  // with an OBSERVED volume (never presented as the market total). The
  // /api/prices quote wire carries no volume field, so the per-coin
  // volumes ride the /crypto analytics wire — the exact fallback the
  // /crypto volume column uses (one data layer, no second quote fetch).
  const trackedVolumes = CRYPTO_ASSETS.map((a) => coinAnalytics?.[a.symbol]?.volume24h ?? null).filter(
    (v): v is number => typeof v === "number" && v > 0,
  );
  const trackedVolumeTotal = trackedVolumes.length > 0 ? trackedVolumes.reduce((s, v) => s + v, 0) : null;
  const volumeDisclosure =
    globalMetrics?.totalVolume24hUsd != null
      ? trackedVolumeTotal === null
        ? `Global total — all crypto. No tracked-universe volume observed (0 of ${CRYPTO_ASSETS.length} assets).`
        : `Global total — all crypto. The ${CRYPTO_ASSETS.length} tracked assets on this view sum to ${formatUsdCompact(trackedVolumeTotal)} (${trackedVolumes.length} with observed volume).`
      : trackedVolumeTotal !== null
        ? `Tracked-universe subtotal — ${trackedVolumes.length} of ${CRYPTO_ASSETS.length} assets with observed volume; not the global market total.`
        : null;
  // Category pills exist only for categories the tracked list actually
  // contains (the /crypto presence pattern — an empty category is a bug).
  const presentCategories = Array.from(new Set(CRYPTO_ASSETS.map((c) => cryptoCategoryOf(c.sector))));
  const preferredCategories = ["Layer 1", "DeFi", "Stablecoins"];
  const cryptoCategories = [
    "All",
    ...preferredCategories.filter((c) => presentCategories.includes(c)),
    ...presentCategories.filter((c) => !preferredCategories.includes(c)),
  ];
  const filteredCrypto =
    cryptoCat === "All" ? CRYPTO_ASSETS : CRYPTO_ASSETS.filter((c) => cryptoCategoryOf(c.sector) === cryptoCat);

  // ── forex sub-view derivations (#755 pill groups) ─────────────────────
  const inrCrosses = FOREX_PAIRS.filter((p) => forexGroupOf(p) === "INR");
  const g10Majors = FOREX_PAIRS.filter((p) => forexGroupOf(p) === "G10");
  const visiblePairs = fxGroup === "INR" ? inrCrosses : fxGroup === "G10" ? g10Majors : FOREX_PAIRS;

  // A sub-view link keeps the active spotlight (the mockup's spotlight
  // survives a sub-view switch); the world sub-view is the bare route.
  const subHref = (key: GlobalSubView): string => {
    const parts = ["tab=global"];
    if (key !== "world") parts.push(`sub=${key}`);
    if (caSpot !== "all") parts.push(`ca=${encodeURIComponent(caSpot)}`);
    return `/pulse?${parts.join("&")}`;
  };

  const fxKpi = (pair: string) => {
    const e = quote(pair);
    const spot = obsPrice(e);
    const chg = obsChange(e);
    const tag = feedTag(presentationState(e));
    return { spot, chg, stateLabel: tag?.label ?? "—" };
  };

  return (
    <section className="pb-global" aria-label="Cross-Asset Global Desk">
      <div className="pb-dateline">
        <span className="pb-mono">Cross-Asset Global Desk</span>
        <span className="pb-tag pb-tag-cached">Unified Markets · Crypto · Forex</span>
      </div>
      <h1 className="pb-headline">{story.headline}</h1>
      <p className="pb-deck">{story.deck}</p>

      {/* v7 McCloud pass: the 3-panel opening rhythm — every statistic and
          sentence computed from the same snapshot the tape renders. Each
          panel also spotlights its rows on the cross-asset chart below. */}
      <div
        ref={storyboardRef}
        data-ca-storyboard=""
        onClick={(e) => {
          const pick = (e.target as HTMLElement).closest("[data-ca-pick]")?.getAttribute("data-ca-pick") ?? null;
          if (pick === null) return;
          setUrlParam("ca", pick === "all" ? null : pick);
          document.getElementById("crossAssetSvg")?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}
      >
        <Storyboard3 label="Global session in three visual panels" panels={storyboardPanels} />
      </div>

      {/* ── the cross-asset divergence chart (v7): one shared scale, the
          baseline toggle and the spotlight pills; the title and caption are
          computed from the rows. ── */}
      <div className="pb-sec-rule-hair" style={{ marginTop: 18, marginBottom: 22 }}>
        <figure className="pb-fig" style={{ margin: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "baseline", gap: "8px 16px", marginBottom: 6 }}>
            <p className="pb-fig-title" id="caFigTitle">
              {caTitle}
            </p>
          </div>
          <div className="pb-ca-controls">
            <div className="pb-pill-row" id="caSpotPills">
              {CA_SPOTS.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  className={`pb-pill ${caSpot === s.value ? "active" : ""}`}
                  data-ca={s.value}
                  aria-pressed={caSpot === s.value}
                  onClick={() => setUrlParam("ca", s.value === "all" ? null : s.value)}
                >
                  {s.value === "all" ? `All (${caRows.length})` : s.label}
                </button>
              ))}
            </div>
            <div className="pb-seg-toggle" role="group" aria-label="Cross-asset baseline reference">
              {CA_BASES.map((b) => (
                <button
                  key={b.value}
                  type="button"
                  className={caBase === b.value ? "active" : ""}
                  data-ca-base={b.value}
                  aria-pressed={caBase === b.value}
                  title={caBaseTitle(b.value)}
                  onClick={() => setCaBase(b.value)}
                >
                  {b.label}
                </button>
              ))}
            </div>
          </div>
          <svg
            id="crossAssetSvg"
            viewBox={`0 0 760 ${caHeight}`}
            width="100%"
            role="group"
            aria-label={`Cross-asset ${caBase === "abs" ? "percentage change" : "change relative to the benchmark, in percentage points"} comparison`}
            style={{ display: "block" }}
          >
            {caScale.ticks.map((t) => {
              const tx = caScale.zeroX + t * caScale.pxPerPct;
              const isZero = t === 0;
              return (
                <g key={`tick${t}`}>
                  <line
                    x1={tx}
                    y1={isZero ? 8 : 10}
                    x2={tx}
                    y2={isZero ? caHeight - 24 : caHeight - 28}
                    stroke={isZero ? "var(--pb-hair-strong)" : "var(--pb-hair)"}
                    strokeWidth={isZero ? 1.5 : 1}
                    strokeDasharray={isZero ? undefined : "3 3"}
                  />
                  <text
                    x={tx}
                    y={caHeight - 8}
                    textAnchor="middle"
                    fontSize="11.5"
                    fill={isZero ? "var(--pb-ink)" : "var(--pb-mute)"}
                    fontWeight={isZero ? 500 : 400}
                    fontFamily="var(--pb-mono)"
                  >
                    {caAxisLabel(t)}
                  </text>
                </g>
              );
            })}
            {caSorted.map((r, i) => {
              const v = caValue(r, caBase, caBench);
              const y = 14 + i * CA_ROW_H;
              const lit = caMatchesSpot(r, caSpot);
              const valTxt = formatCaValue(v, caBase);
              if (v === null) {
                return (
                  <g
                    key={r.key}
                    className={`pb-svg-hover${lit ? "" : " pb-svg-dim"}`}
                    data-inspect={r.key}
                    tabIndex={0}
                    role="button"
                    aria-label={`Inspect ${r.label}`}
                  >
                    <title>{`${r.label} (${r.group}): — not observed on this snapshot`}</title>
                    <text x={CA_LABEL_X} y={y + 11.5} textAnchor="end" fontSize="12" fontWeight="500" fill="var(--pb-ink)" fontFamily="var(--pb-sans)">
                      {r.label}
                    </text>
                    <text x={caScale.zeroX + 8} y={y + 11.5} fontSize="11" fontWeight="500" fill="var(--pb-mute)" fontFamily="var(--pb-mono)">
                      —
                    </text>
                  </g>
                );
              }
              const w = Math.max(Math.abs(v) * caScale.pxPerPct, 1);
              const x = v >= 0 ? caScale.zeroX : caScale.zeroX - w;
              const fill = v > 0.001 ? "var(--pb-up)" : v < -0.001 ? "var(--pb-down)" : "var(--pb-mute)";
              const lx = v >= 0 ? caScale.zeroX + w + 8 : caScale.zeroX + 8;
              return (
                <g
                  key={r.key}
                  className={`pb-svg-hover${lit ? "" : " pb-svg-dim"}`}
                  data-inspect={r.key}
                  tabIndex={0}
                  role="button"
                  aria-label={`Inspect ${r.label}`}
                >
                  <title>{`${r.label} (${r.group}): ${valTxt} — click to inspect`}</title>
                  <text x={CA_LABEL_X} y={y + 11.5} textAnchor="end" fontSize="12" fontWeight="500" fill="var(--pb-ink)" fontFamily="var(--pb-sans)">
                    {r.label}
                  </text>
                  <rect x={x} y={y + 1} width={w} height={12} fill={fill} />
                  <text x={lx} y={y + 11.5} fontSize="11" fontWeight="500" fill={fill} fontFamily="var(--pb-mono)">
                    {valTxt}
                  </text>
                </g>
              );
            })}
          </svg>
          <figcaption className="pb-figcaption" id="crossAssetCap">
            {caCaption}
          </figcaption>
        </figure>
      </div>

      {/* the sub-nav — the mockup's three sub-views, counts from the rosters;
          each is a tab-strip link carrying &sub= (a deep link) */}
      <div className="pb-sub-nav" role="tablist" aria-label="Global sub-views">
        {SUB_NAV.map((s) => (
          <Link
            key={s.key}
            href={subHref(s.key)}
            role="tab"
            data-sub={s.key}
            aria-selected={sub === s.key}
            aria-current={sub === s.key ? "page" : undefined}
            className={`pb-sub-btn ${sub === s.key ? "active" : ""}`}
          >
            {s.label} ({s.count})
          </Link>
        ))}
      </div>

      {/* ── World Markets ── */}
      {sub === "world" && (
        <div className="pb-subview">
          <div className="pb-pill-row">
            {REGION_PILLS.map((r) => (
              <button
                key={r.value}
                type="button"
                className={`pb-pill ${region === r.value ? "active" : ""}`}
                aria-pressed={region === r.value}
                onClick={() => setRegion(r.value)}
              >
                {r.label}
              </button>
            ))}
          </div>
          <div className="pb-index-grid">
            {worldRows.map((m) => {
              const e = quote(m.sym);
              const price = obsPrice(e);
              const chg = obsChange(e);
              const asOf = formatAsOfIST(obsAt(e));
              const regime = classifyMarketRegime(chg);
              const flow = flowForRegime(regime);
              const key = inspectKeyForSymbol(m.sym);
              return (
                <div className="pb-index-card" data-inspect={key} data-sym={m.sym} title={m.desc} key={m.sym}>
                  <div role="button" tabIndex={0} aria-label={`Inspect ${m.label} (${key})`}>
                    <p className="pb-index-region">{m.region}</p>
                    <p className="pb-index-name">{m.label}</p>
                    <p className="pb-index-price pb-mono" data-price>
                      {price === null
                        ? "—"
                        : price.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </p>
                    <p className={`pb-index-chg pb-mono ${pctTone(chg)}`} style={{ fontSize: 13, margin: 0 }}>
                      {tapePct(chg)}
                    </p>
                    <p className="pb-index-meta">
                      {asOf ?? "—"} · {regime} · {flow}
                    </p>
                  </div>
                  <PinButton pinKey={key} />
                </div>
              );
            })}
          </div>
          {worldRows.length === 0 && (
            <p className="pb-p pb-mute">
              No tracked index in the {region} region — an empty group, not a hidden one.
            </p>
          )}

          <div className="pb-cols-3 pb-sec-rule-hair deep-only">
            <div>
              <h3 className="pb-h3">
                Cross-Market Correlation <span className="pb-tag pb-tag-sim">HEURISTIC</span>
              </h3>
              <p className="pb-p">
                <strong>US ↔ India:</strong> {correlation.correlation}
              </p>
              <p className="pb-p">
                US Trend: <span className={correlation.usTrend === "Positive" ? "pb-up" : correlation.usTrend === "Negative" ? "pb-down" : "pb-mute"}>{correlation.usTrend}</span>
                {" · "}
                India Trend: <span className={correlation.indiaTrend === "Positive" ? "pb-up" : correlation.indiaTrend === "Negative" ? "pb-down" : "pb-mute"}>{correlation.indiaTrend}</span>
              </p>
            </div>
            <div>
              <h3 className="pb-h3">Global Regime Map</h3>
              {regimeRegions.map((r) => {
                const observed = WORLD_ROSTER.filter((w) => w.region === r)
                  .map((w) => obsChange(quote(w.sym)))
                  .filter((v): v is number => v !== null);
                const avg = observed.length > 0 ? observed.reduce((s, v) => s + v, 0) / observed.length : null;
                const regime = classifyMarketRegime(avg);
                return (
                  <p className="pb-p" key={r}>
                    {r}: <strong>{regime}</strong>{" "}
                    <span className={`pb-mono ${pctTone(avg)}`}>
                      {avg === null ? "—" : `${avg > 0 ? "▲" : avg < 0 ? "▼" : ""} ${Math.abs(avg).toFixed(2)}%`}
                    </span>
                  </p>
                );
              })}
            </div>
            <div>
              <h3 className="pb-h3">
                Capital Flow Analysis <span className="pb-tag pb-tag-sim">HEURISTIC</span>
              </h3>
              <p className="pb-p pb-mono">
                Inflow markets: <strong>{flows.inflows}</strong> · Outflow: <strong>{flows.outflows}</strong> · Neutral: <strong>{flows.neutral}</strong>
              </p>
              <p className="pb-p">
                Signal:{" "}
                {netFlow === "Unavailable" ? (
                  "— no observed markets"
                ) : (
                  <span className={netFlow === "Net Global Inflow" ? "pb-up" : netFlow === "Net Global Outflow" ? "pb-down" : ""}>
                    <strong>{netFlow}</strong> ({flows.inflows} in / {flows.outflows} out)
                  </span>
                )}
              </p>
              {flows.missing > 0 && (
                <p className="pb-p pb-mute">
                  {flows.missing} of {WORLD_ROSTER.length} markets without an observed change — counted separately, never as neutral.
                </p>
              )}
            </div>
          </div>
          {/* C1: this band is a tally over same-day index moves. The labels above
              are the design's; the derivation is stated once, under all three. */}
          <p className="pb-p pb-mute deep-only" style={{ fontSize: 12, marginTop: -6 }}>
            Derived from same-day index moves — no correlation is computed and no capital flow is measured.
          </p>
        </div>
      )}

      {/* ── Crypto ── */}
      {sub === "crypto" && (
        <div className="pb-subview">
          <div className="pb-kpi-strip pb-kpi-strip-6">
            <div className="pb-kpi-cell">
              <p className="pb-kpi-label">Total Market Cap</p>
              <p className="pb-kpi-val">
                {globalMetrics?.totalMarketCapUsd != null
                  ? `$${(globalMetrics.totalMarketCapUsd / 1e12).toFixed(2)}T`
                  : "—"}
              </p>
              <p className="pb-kpi-sub">
                {globalMetrics ? `Global · ${globalMetrics.source ?? "source not disclosed"}` : "No live market-cap source"}
              </p>
            </div>
            <div className="pb-kpi-cell">
              <p className="pb-kpi-label">Global 24H Vol</p>
              <p className="pb-kpi-val">
                {globalMetrics?.totalVolume24hUsd != null
                  ? formatUsdCompact(globalMetrics.totalVolume24hUsd)
                  : trackedVolumeTotal !== null
                    ? formatUsdCompact(trackedVolumeTotal)
                    : "—"}
              </p>
              <p className="pb-kpi-sub">
                {volumeDisclosure ?? "No live 24h volume disclosed by the upstream"}
                <button
                  type="button"
                  className="pb-marg-toggle"
                  data-marg="marg-cvol"
                  aria-expanded={margOpen}
                  aria-controls="marg-cvol"
                  onClick={() => setMargOpen((o) => !o)}
                >
                  ?
                </button>
              </p>
              {/* the same reveal as the Overview's marginalia: the hidden attribute */}
              <p className="pb-marg-note" id="marg-cvol" hidden={!margOpen} style={{ fontSize: 12 }}>
                Why it matters: the global 24h volume covers the whole crypto market — stablecoins and thousands of
                altcoins included. Keep it separate from the tracked-asset figure in this cell so a total is never
                overstated.
              </p>
            </div>
            <div className="pb-kpi-cell">
              <p className="pb-kpi-label">BTC Dominance</p>
              <p className="pb-kpi-val">
                {globalMetrics?.btcDominancePct == null ? "—" : `${globalMetrics.btcDominancePct.toFixed(2)}%`}
              </p>
              <p className="pb-kpi-sub">{globalMetrics ? `Global · ${globalMetrics.source ?? "source not disclosed"}` : "Dominance not fetched"}</p>
            </div>
            <div className="pb-kpi-cell">
              <p className="pb-kpi-label">Avg RSI</p>
              <p className="pb-kpi-val">{avgRsi === null ? "—" : String(avgRsi)}</p>
              <p className="pb-kpi-sub">Mean RSI(14) over {rsiCount} of {CRYPTO_ASSETS.length} assets</p>
            </div>
            <div className="pb-kpi-cell">
              <p className="pb-kpi-label">Fear &amp; Greed</p>
              <p className={`pb-kpi-val ${fearGreed?.value != null && fearGreed.value <= 25 ? "pb-down" : fearGreed?.value != null && fearGreed.value >= 75 ? "pb-up" : ""}`}>
                {fearGreed?.value == null ? "—" : String(fearGreed.value)}
              </p>
              <p className="pb-kpi-sub">
                {fearGreed?.value != null
                  ? `${fearGreed.classification ?? "—"} (Yest: ${fearGreed.yesterday ?? "—"})`
                  : "Not fetched — unavailable"}
              </p>
            </div>
            <div className="pb-kpi-cell">
              <p className="pb-kpi-label">Coverage</p>
              <p className="pb-kpi-val">{cryptoObserved.length} / {CRYPTO_ASSETS.length}</p>
              <p className="pb-kpi-sub">Observed {tapeAsOf(cryptoLatestIso) ?? "—"}</p>
            </div>
          </div>

          <div className="pb-pill-row">
            {cryptoCategories.map((c) => (
              <button
                key={c}
                type="button"
                className={`pb-pill ${cryptoCat === c ? "active" : ""}`}
                aria-pressed={cryptoCat === c}
                onClick={() => setCryptoCat(c)}
              >
                {c === "All"
                  ? `All (${CRYPTO_ASSETS.length})`
                  : `${c} (${CRYPTO_ASSETS.filter((a) => cryptoCategoryOf(a.sector) === c).length})`}
              </button>
            ))}
          </div>

          <ScrollRegion label="Crypto assets table">
            <table className="pb-table">
              <thead>
                <tr>
                  <th>Asset</th>
                  <th>Category</th>
                  <th className="r">Price (USD)</th>
                  <th className="r">24H %</th>
                  <th>Status</th>
                  <th className="r">Pin</th>
                </tr>
              </thead>
              <tbody>
                {filteredCrypto.map((a) => {
                  const e = quote(a.symbol);
                  const price = obsPrice(e);
                  const chg = obsChange(e);
                  const tag = feedTag(presentationState(e));
                  return (
                    <tr key={a.symbol} data-sym={a.symbol} data-inspect={a.symbol}>
                      <td>
                        <RowOpen label={`Inspect ${a.symbol}`}>
                          <strong>{a.symbol}</strong> <span className="pb-mute">· {a.name}</span>
                        </RowOpen>
                      </td>
                      <td>{cryptoCategoryOf(a.sector)}</td>
                      <td className="r pb-mono" data-price>
                        {price === null ? "—" : `$${price.toLocaleString("en-US", { maximumFractionDigits: 2 })}`}
                      </td>
                      <td className={`r pb-mono ${pctTone(chg)}`}>{signedPct(chg)}</td>
                      <td>{tag ? <span className={`pb-tag ${tag.cls}`}>{tag.label}</span> : "—"}</td>
                      <td className="r pb-pin-cell">
                        <PinButton pinKey={a.symbol} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="pb-p pb-mute deep-only" style={{ fontSize: 12.5, marginTop: 12 }}>
            Click any row to inspect its snapshot on this page. Commentary blocks stay withheld until a live
            commentary source connects.
          </p>
        </div>
      )}

      {/* ── Forex ── */}
      {sub === "forex" && (
        <div className="pb-subview">
          <div className="pb-kpi-strip">
            <div className="pb-kpi-cell">
              <p className="pb-kpi-label">Tracked Pairs</p>
              <p className="pb-kpi-val">{FOREX_PAIRS.length}</p>
              <p className="pb-kpi-sub">{inrCrosses.length} INR crosses · {g10Majors.length} G10</p>
            </div>
            {(["USD/INR", "EUR/INR", "GBP/INR"] as const).map((pair) => {
              const k = fxKpi(pair);
              return (
                <div className="pb-kpi-cell" key={pair}>
                  <p className="pb-kpi-label">{pair.replace("/", " / ")}</p>
                  <p className="pb-kpi-val pb-mono">
                    {k.spot === null ? "—" : k.spot.toFixed(fxDecimalPlaces(k.spot))}
                  </p>
                  <p className="pb-kpi-sub">
                    <span className={pctTone(k.chg)}>{signedPct(k.chg)}</span> · {k.stateLabel}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="pb-pill-row">
            {([
              ["All", `All Pairs (${FOREX_PAIRS.length})`],
              ["INR", `INR Crosses (${inrCrosses.length})`],
              ["G10", `G10 Majors (${g10Majors.length})`],
            ] as const).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={`pb-pill ${fxGroup === value ? "active" : ""}`}
                aria-pressed={fxGroup === value}
                onClick={() => setFxGroup(value)}
              >
                {label}
              </button>
            ))}
          </div>

          <ScrollRegion label="Forex pairs table">
            <table className="pb-table">
              <thead>
                <tr>
                  <th>Pair</th>
                  <th>Group</th>
                  <th className="r">Spot</th>
                  <th className="r">Day %</th>
                  <th>Feed State</th>
                  <th className="r">Pin</th>
                </tr>
              </thead>
              <tbody>
                {visiblePairs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="pb-mute" style={{ padding: 16, textAlign: "center" }}>
                      {fxGroup === "All"
                        ? "No tracked pairs in the roster — nothing is estimated."
                        : FX_EMPTY_NOTE[fxGroup]}
                    </td>
                  </tr>
                ) : (
                  visiblePairs.map((p) => {
                    const e = quote(p.pair);
                    const spot = obsPrice(e);
                    const chg = obsChange(e);
                    const tag = feedTag(presentationState(e));
                    return (
                      <tr key={p.symbol} data-inspect={p.pair}>
                        <td>
                          <RowOpen label={`Inspect ${p.pair}`}>
                            <strong>{p.pair}</strong>
                          </RowOpen>
                        </td>
                        <td>{forexGroupOf(p) === "INR" ? "INR Cross" : "G10 Major"}</td>
                        <td className="r pb-mono">
                          {spot === null ? "—" : spot.toFixed(fxDecimalPlaces(spot))}
                        </td>
                        <td className={`r pb-mono ${pctTone(chg)}`}>{signedPct(chg)}</td>
                        <td>{tag ? <span className={`pb-tag ${tag.cls}`}>{tag.label}</span> : "—"}</td>
                        <td className="r pb-pin-cell">
                          <PinButton pinKey={p.pair} />
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </ScrollRegion>
          <p className="pb-p pb-mute deep-only" style={{ fontSize: 12.5, marginTop: 12 }}>
            Non-simultaneous print: each pair&rsquo;s spot, day change and state come from that pair&rsquo;s own
            observation — quotes do not share a print time, and bid/ask spreads stay withheld (—) while the
            underlying feed reports indicative spot only.
          </p>
        </div>
      )}
    </section>
  );
}
