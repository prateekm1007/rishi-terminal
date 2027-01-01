// components/stockDetail/StockDetailWorkspaceView.tsx — v88 chart-first
// Stock Detail workspace, PRESENTATIONAL half (feat/be61079d-…).
//
// The container (StockDetailWorkspace.tsx) owns fetching + the chart
// instance; this view owns everything the user reads, from ONE bundle
// snapshot: identity + quote (DELAYED daily-close basis, labelled — the
// page hero above keeps its own quoteResolution observation), the nine
// timeframe controls, chart-mode/overlay toggles, the bar-inspection
// HUD, the compact intelligence rail (technical pulse, 52-week range,
// VWAP position, volume), metric-level Evidence Drawer entry points on
// the shared components/ui/EvidenceDrawer, and the accessible data
// table. Numbers come only from the bundle (plus VWAP / 20D-average
// volume derived from its visible bars in lib/stockDetail/vwap.ts);
// missing values render `—` with their reason, never a substitute.
//
// Support/Resistance: the v8.8 bundle carries no reproducible S/R
// method, so the control opens the drawer on an explicit UNAVAILABLE
// note (spec §06) instead of plotting an invented level.
"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { buildScreenerHref, readScreenerBack } from "@/lib/screener/backContext";
import { TIMEFRAMES, type Timeframe } from "@/lib/stockDetail/indicatorSeries";
import {
  clampBarIndex,
  clampRangePosition,
  sliceAligned,
  visibleBars,
  type StockDetailBundle,
} from "@/lib/stockDetail/clientBundle";
import type { StockEvidenceRecord } from "@/lib/stockDetail/evidence";
import { averageVolume20, vwapSeries } from "@/lib/stockDetail/vwap";
import { formatIstDateTime } from "@/lib/priceChartContract";
import { EvidenceDrawer } from "@/components/ui/EvidenceDrawer";

export type DetailChartMode = "candles" | "area";
export type OverlayKey = "volume" | "sma20" | "bollinger" | "vwap";
export type WorkspacePhase = "loading" | "ready" | "unavailable";

/** Canonical identity passed from the SERVER page (generated NSE table) so it
 *  paints with the workspace shell rather than arriving with the async bundle. */
export interface WorkspaceIdentity {
  instrumentId: string;
  isin: string | null;
  status: string;
  source: string;
  listedOn: string | null;
  exchange: string | null;
  /** The official/exchange symbol the identity bound; null when unresolved. */
  exchangeSymbol: string | null;
}

export interface StockDetailWorkspaceViewProps {
  symbol: string;
  companyName: string;
  sector: string | null;
  identity: WorkspaceIdentity | null;
  timeframe: Timeframe;
  onTimeframeChange: (tf: Timeframe) => void;
  mode: DetailChartMode;
  onModeChange: (mode: DetailChartMode) => void;
  overlays: Record<OverlayKey, boolean>;
  onOverlayToggle: (key: OverlayKey, next: boolean) => void;
  phase: WorkspacePhase;
  bundle: StockDetailBundle | null;
  unavailableReason: string | null;
  selectedIndex: number | null;
  onSelectBar: (index: number) => void;
  onRetry: () => void;
  chart: ReactNode;
}

const fmt2 = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v)
    ? "—"
    : v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const fmtInt = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : Math.round(v).toLocaleString("en-IN");

const fmtSigned2 = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v >= 0 ? "+" : "-"}${fmt2(Math.abs(v))}`;

const fmtSignedPct = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v)
    ? "—"
    : `${v >= 0 ? "+" : "-"}${Math.abs(v).toFixed(2)}%`;

const fmtPct1 = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v.toFixed(1)}%`;

/** Elapsed text from two instants (observation -> bundle generation). */
function fmtAgeBetween(observedMs: number | null, nowMs: number | null): string {
  if (observedMs === null || !Number.isFinite(observedMs) || nowMs === null || !Number.isFinite(nowMs) || observedMs > nowMs) return "—";
  const totalMin = Math.floor((nowMs - observedMs) / 60_000);
  const d = Math.floor(totalMin / 1440);
  const h = Math.floor((totalMin % 1440) / 60);
  const m = totalMin % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

const utcLabel = (ms: number | null): string =>
  ms === null || !Number.isFinite(ms) ? "—" : `${new Date(ms).toISOString().slice(0, 16).replace("T", " ")} UTC`;

interface DrawerState {
  title: string;
  records: StockEvidenceRecord[];
  note: string | null;
  identity?: WorkspaceIdentity | null;
  /** When the drawer was opened — the live reference for the observation
   *  age (task evidence-drawer-state: an age measured against the bundle's
   *  fetch time went stale the moment the page had been open a while). */
  openedAt: number;
}

export function StockDetailWorkspaceView(props: StockDetailWorkspaceViewProps) {
  const router = useRouter();
  const {
    symbol, companyName, sector, identity, timeframe, onTimeframeChange, mode, onModeChange,
    overlays, onOverlayToggle, phase, bundle, unavailableReason,
    selectedIndex, onSelectBar, onRetry, chart,
  } = props;
  const [drawer, setDrawer] = useState<DrawerState | null>(null);
  // Task evidence-drawer-state: one opener for every drawer — stamps the
  // open time (the live reference for the observation age). Date.now() lives
  // in the event handlers, never in render.
  const openDrawer = (state: Omit<DrawerState, "openedAt">) => setDrawer({ ...state, openedAt: Date.now() });

  // Server identity is authoritative for the header; the bundle copy is the
  // fallback for callers that mount the view without the server prop.
  const identityView: WorkspaceIdentity | null = identity ?? (bundle?.instrument.instrument_id
    ? {
        instrumentId: bundle.instrument.instrument_id,
        isin: bundle.instrument.isin,
        status: bundle.instrument.identity_status,
        source: bundle.instrument.identity_source,
        exchangeSymbol: bundle.instrument.exchange_symbol ?? null,
        listedOn: bundle.instrument.listed_on,
        exchange: bundle.instrument.exchange,
      }
    : null);

  const visible = useMemo(
    () => (bundle ? visibleBars(bundle.price_series) : []),
    [bundle],
  );
  const warmUp = bundle?.price_series.warm_up ?? 0;
  const smaVisible = useMemo(
    () => (bundle ? sliceAligned(bundle.technicals.series.sma20, warmUp) : []),
    [bundle, warmUp],
  );
  const bollMiddleVisible = useMemo(
    () => (bundle ? sliceAligned(bundle.technicals.series.bollinger.middle, warmUp) : []),
    [bundle, warmUp],
  );
  const rsiVisible = useMemo(
    () => (bundle ? sliceAligned(bundle.technicals.series.rsi14, warmUp) : []),
    [bundle, warmUp],
  );
  const macdHistVisible = useMemo(
    () => (bundle ? sliceAligned(bundle.technicals.series.macd.histogram, warmUp) : []),
    [bundle, warmUp],
  );
  const vwapVisible = useMemo(
    () => vwapSeries(visible, timeframe === "1D" ? "session" : "anchored"),
    [visible, timeframe],
  );

  const selected = clampBarIndex(selectedIndex ?? visible.length - 1, visible.length);
  const bar = selected !== null ? visible[selected] : undefined;
  const lastBar = visible[visible.length - 1];
  const lastVwap = vwapVisible[vwapVisible.length - 1] ?? null;
  const lastClose = lastBar?.close ?? null;
  const vwapGapPct =
    lastVwap !== null && lastVwap > 0 && lastClose !== null ? ((lastClose - lastVwap) / lastVwap) * 100 : null;

  const isDaily = bundle?.price_series.cadence === "daily";
  const avg20 = isDaily ? averageVolume20(visible.map((b) => b.volume)) : null;

  const identityName = bundle?.instrument.company_name ?? companyName;
  const exchange = bundle?.instrument.exchange ?? null;
  const quote = bundle?.quote ?? null;
  const range = bundle?.range ?? null;
  const pinPct = clampRangePosition(range?.range_position_pct ?? null);
  const lastValid = bundle?.technicals.last_valid_value ?? null;

  const openEvidence = (title: string, prefixes: string[]) => {
    const records = (bundle?.evidence ?? []).filter((e) => prefixes.some((p) => e.metric_id.startsWith(p)));
    openDrawer({ title, records, note: records.length === 0 ? "No evidence records were returned for these metrics." : null, identity: identityView });
  };
  // v8.8 §08 — entry points OUTSIDE this workspace (the page's Evidence & Filings
  // index) open this drawer for the bundle's own groups through the shared
  // [data-evidence] convention; one fetch, one drawer per data source.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const key = (e.target as HTMLElement | null)?.closest<HTMLElement>("[data-evidence]")?.dataset.evidence;
      const records = (prefixes: string[]) => (bundle?.evidence ?? []).filter((x) => prefixes.some((p) => x.metric_id.startsWith(p)));
      if (key === "quote" || key === "range") {
        const found = records(["quote.", "range."]);
        openDrawer({ title: "Quote & 52-week range evidence", records: found, note: found.length === 0 ? "No evidence records were returned for these metrics." : null, identity: identityView });
      } else if (key === "technicals") {
        const found = records(["technicals.", "price_series."]);
        openDrawer({ title: "Technical evidence", records: found, note: found.length === 0 ? "No evidence records were returned for these metrics." : null });
      } else if (key === "levels") {
        openDrawer({ title: "Support & Resistance", records: [], note: "Unavailable for this bundle: no reproducible support/resistance method (provider or algorithm, source window and timestamp) is configured in the v8.8 stock-detail contract (spec §06). No level is estimated or plotted." });
      }
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [bundle]);

  const openSupportResistance = () =>
    openDrawer({
      title: "Support & Resistance",
      records: [],
      note: "Unavailable for this bundle: no reproducible support/resistance method (provider or algorithm, source window and timestamp) is configured in the v8.8 stock-detail contract (spec §06). No level is estimated or plotted.",
    });

  const openIdentity = () =>
    openDrawer({ title: "Identity & registry", records: [], note: null, identity: identityView });

  const overlayButton = (key: OverlayKey, label: string) => (
    <button
      key={key}
      type="button"
      className="sdw-btn"
      aria-pressed={overlays[key]}
      onClick={() => onOverlayToggle(key, !overlays[key])}
    >
      {label}
    </button>
  );

  return (
    <section className="sdw" data-phase={phase} aria-label={`Stock detail for ${symbol}`}>
      <nav className="sdw-crumb" aria-label="Breadcrumb">
        <Link href="/">Rishi Terminal</Link>
        <span aria-hidden="true"> / </span>
        <Link href="/stocks">Stocks</Link>
        <span aria-hidden="true"> / </span>
        <span aria-current="page">{symbol}</span>
      </nav>

      <div className="sdw-head">
        <div>
          <h2 className="sdw-name">
            {identityName} <span className="sdw-sym">{symbol}</span>
          </h2>
          <p className="sdw-sub">
            {[exchange, sector].filter(Boolean).join(" · ") || "—"}
            {quote && (
              <>
                {" · "}Prev close {fmt2(quote.previous_close)}
              </>
            )}
          </p>
          {identityView?.instrumentId && (
            <p className="sdw-sub" data-testid="sdw-identity-line">
              <code>{identityView.instrumentId}</code>
              {identityView.isin ? <> · ISIN {identityView.isin}</> : null}
              {identityView.exchangeSymbol && identityView.exchangeSymbol !== symbol ? (
                <> · official symbol <span data-testid="sdw-exchange-symbol">{identityView.exchangeSymbol}</span></>
              ) : null}
              {" · "}
              <span data-testid="sdw-identity-status">{identityView.status}</span>
            </p>
          )}
          {/* Present in every phase (v8.8 §09 — no layout shift when the bundle lands). */}
          {quote ? (
            <p className="sdw-sub">
              {quote.observed_at !== null && Number.isFinite(quote.observed_at) ? (
                <>
                  Observed {formatIstDateTime(quote.observed_at)} ({utcLabel(quote.observed_at)}) · age at
                  fetch {fmtAgeBetween(quote.observed_at, bundle?.generated_at ? Date.parse(bundle.generated_at) : null)} · expiry{" "}
                  {bundle?.evidence.find((e) => e.metric_id === "quote.ltp")?.expiry != null
                    ? formatIstDateTime(quote.observed_at + (bundle.evidence.find((e) => e.metric_id === "quote.ltp")?.expiry ?? 0))
                    : "—"}
                </>
              ) : (
                "Observed — (no upstream observation time; never replaced by fetch time)"
              )}
            </p>
          ) : (
            <p className="sdw-sub" aria-hidden="true">
              {"\u00a0"}
            </p>
          )}
        </div>
        {!quote && phase === "loading" && (
          <div className="sdw-quotebox sdw-skel-quote" aria-hidden="true">
            <span>{"\u00a0"}</span>
          </div>
        )}
        {quote && (
          <div className="sdw-quotebox">
            <div className="sdw-price">{fmt2(quote.ltp)}</div>
            <div data-testid="sdw-change" className={quote.absolute_change === null ? "sdw-change sdw-flat" : quote.absolute_change < 0 ? "sdw-change sdw-down" : "sdw-change sdw-up"}>
              {fmtSigned2(quote.absolute_change)} ({fmtSignedPct(quote.percentage_change)})
            </div>
            <div className="sdw-basis">
              <span className="sdw-chip">{quote.status}</span> Last daily close · delayed snapshot
              {quote.source ? <> · <span data-testid="sdw-quote-source">{quote.source}</span></> : null}
            </div>
          </div>
        )}
      </div>

      <div className="sdw-toprow">
        {/* P0-4 (founder fix queue 2026-01-01): return to the screener WITH
            the view the user left (?q= filter + scroll position, saved by
            ScreenerClient on unmount). The static href stays the fallback —
            no saved context (deep link, blocked storage) navigates plainly. */}
        <Link
          className="sdw-btn sdw-back"
          href="/stocks"
          onClick={(e) => {
            const saved = readScreenerBack();
            if (!saved) return; // plain navigation to /stocks
            e.preventDefault();
            router.push(buildScreenerHref(saved.search));
          }}
        >
          ← Back to Screener
        </Link>
        <div className="sdw-controls" role="group" aria-label="Chart timeframe">
          {TIMEFRAMES.map((tf) => (
            <button
              key={tf}
              type="button"
              className="sdw-btn"
              aria-pressed={tf === timeframe}
              aria-label={`Show ${tf} chart`}
              onClick={() => onTimeframeChange(tf)}
            >
              {tf}
            </button>
          ))}
        </div>
        <div className="sdw-controls" role="group" aria-label="Chart mode">
          <button type="button" className="sdw-btn" aria-pressed={mode === "candles"} onClick={() => onModeChange("candles")}>
            Candles
          </button>
          <button type="button" className="sdw-btn" aria-pressed={mode === "area"} onClick={() => onModeChange("area")}>
            Area
          </button>
        </div>
      </div>

      <div className="sdw-controls" role="group" aria-label="Chart overlays">
        {overlayButton("volume", "Volume")}
        {overlayButton("sma20", "SMA 20")}
        {overlayButton("bollinger", "Bollinger (20, 2)")}
        {overlayButton("vwap", timeframe === "1D" ? "VWAP (session)" : "VWAP (first visible bar)")}
        <span className="sdw-sr">
          <button type="button" className="sdw-btn" onClick={openSupportResistance} aria-label="Support and resistance evidence">
            Support / Resistance
          </button>
          <span className="sdw-chip sdw-chip-off">Unavailable</span>
        </span>
      </div>

      {phase === "loading" && (
        <div className="sdw-main" aria-busy="true">
          <div>
            <div className="sdw-chartbox">
              <p className="sdw-state" role="status">
                {`Loading ${symbol} ${timeframe} detail…`}
              </p>
            </div>
            <div className="sdw-hud sdw-skel-hud" aria-hidden="true">
              <span>Loading bar data…</span>
            </div>
            <div className="sdw-skel-summary" aria-hidden="true">
              Accessible chart data table
            </div>
          </div>
          <aside className="sdw-rail" aria-hidden="true">
            <div className="sdw-card sdw-skel-c1" />
            <div className="sdw-card sdw-skel-c2" />
            <div className="sdw-card sdw-skel-c3" />
            <div className="sdw-card sdw-skel-c4" />
          </aside>
        </div>
      )}

      {phase === "unavailable" && (
        <div className="sdw-unavail" role="status">
          <p>
            {`Stock detail unavailable for ${symbol} (${timeframe}). ${unavailableReason ?? "The bundle could not be loaded."}`}
          </p>
          <p>No values are shown for this timeframe — nothing was substituted from another symbol, a cache, or a sample.</p>
          <button type="button" className="sdw-btn" onClick={onRetry}>
            Retry
          </button>
        </div>
      )}

      {phase === "ready" && bundle && (
        <>
          <div className="sdw-main">
            <div>
              <div className="sdw-chartbox" data-sdw-chart="">
                {chart}
              </div>
              <div className="sdw-hud" aria-live="polite">
                <button
                  type="button"
                  className="sdw-btn sdw-icon"
                  aria-label="Previous bar"
                  disabled={selected === null || selected <= 0}
                  onClick={() => selected !== null && onSelectBar(selected - 1)}
                >
                  ‹
                </button>
                <span>
                  {bar && selected !== null
                    ? `Bar ${selected + 1} of ${visible.length} · ${formatIstDateTime(bar.timestamp)} · O ${fmt2(bar.open)} H ${fmt2(bar.high)} L ${fmt2(bar.low)} C ${fmt2(bar.close)} · Vol ${fmtInt(bar.volume)} · SMA20 ${fmt2(smaVisible[selected] ?? null)} · Boll mid ${fmt2(bollMiddleVisible[selected] ?? null)} · RSI ${fmt2(rsiVisible[selected] ?? null)} · MACD hist ${fmt2(macdHistVisible[selected] ?? null)} · VWAP ${fmt2(vwapVisible[selected] ?? null)}`
                    : "No visible bars"}
                </span>
                <button
                  type="button"
                  className="sdw-btn sdw-icon"
                  aria-label="Next bar"
                  disabled={selected === null || selected >= visible.length - 1}
                  onClick={() => selected !== null && onSelectBar(selected + 1)}
                >
                  ›
                </button>
                <button
                  type="button"
                  className="sdw-btn"
                  disabled={visible.length === 0}
                  onClick={() => onSelectBar(visible.length - 1)}
                >
                  Latest bar
                </button>
              </div>
              <details className="sdw-tablebox">
                <summary>Accessible chart data table ({visible.length} visible bars)</summary>
                <div className="sdw-tablewrap">
                  <table>
                    <caption>
                      {symbol} {timeframe} visible bars (warm-up bars excluded), IST
                    </caption>
                    <thead>
                      <tr>
                        <th scope="col">Date (IST)</th>
                        <th scope="col">Open</th>
                        <th scope="col">High</th>
                        <th scope="col">Low</th>
                        <th scope="col">Close</th>
                        <th scope="col">Volume</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((b, i) => (
                        <tr key={`${b.timestamp}-${i}`} aria-current={i === selected ? "true" : undefined}>
                          <td>{formatIstDateTime(b.timestamp)}</td>
                          <td>{fmt2(b.open)}</td>
                          <td>{fmt2(b.high)}</td>
                          <td>{fmt2(b.low)}</td>
                          <td>{fmt2(b.close)}</td>
                          <td>{fmtInt(b.volume)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </details>
            </div>

            <aside className="sdw-rail" aria-label="Technical and range summary">
              <div className="sdw-card">
                <h3>Technical pulse</h3>
                <dl>
                  <div>
                    <dt>RSI (14)</dt>
                    <dd>{fmt2(lastValid?.rsi14 ?? null)}</dd>
                  </div>
                  <div>
                    <dt>ADX (14)</dt>
                    <dd>{fmt2(lastValid?.adx14 ?? null)}</dd>
                  </div>
                  <div>
                    <dt>MACD hist (12, 26, 9)</dt>
                    <dd>{fmt2(lastValid?.macd_histogram ?? null)}</dd>
                  </div>
                  <div>
                    <dt>VWAP ({timeframe === "1D" ? "session" : "first visible bar"})</dt>
                    <dd>
                      {fmt2(lastVwap)}
                      {vwapGapPct !== null ? ` · ${lastClose !== null && lastVwap !== null && lastClose >= lastVwap ? "Above" : "Below"} by ${Math.abs(vwapGapPct).toFixed(2)}%` : ""}
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="sdw-card">
                <h3>52-week range</h3>
                <dl>
                  <div>
                    <dt>Low</dt>
                    <dd>{fmt2(range?.low_52w ?? null)}</dd>
                  </div>
                  <div>
                    <dt>High</dt>
                    <dd>{fmt2(range?.high_52w ?? null)}</dd>
                  </div>
                  <div>
                    <dt>Position</dt>
                    <dd>{fmtPct1(range?.range_position_pct ?? null)}</dd>
                  </div>
                </dl>
                <div className="sdw-rangebar" role="img" aria-label={`52-week position ${fmtPct1(range?.range_position_pct ?? null)}`}>
                  <span className="sdw-rangefill" style={{ width: `${pinPct ?? 0}%` }} />
                  {pinPct !== null && <span className="sdw-rangepin" style={{ left: `${pinPct}%` }} />}
                </div>
              </div>

              <div className="sdw-card">
                <h3>Volume</h3>
                <dl>
                  <div>
                    <dt>Latest bar volume</dt>
                    <dd>{fmtInt(lastBar?.volume ?? null)}</dd>
                  </div>
                  <div>
                    <dt>Average volume (20 daily bars)</dt>
                    <dd>{avg20 !== null ? fmtInt(avg20) : "Unavailable — needs 20 daily observations"}</dd>
                  </div>
                </dl>
                {!isDaily && (
                  <p className="sdw-note">Current series cadence is {bundle.price_series.cadence}; a 20-day average is only computed from daily bars.</p>
                )}
              </div>

              <div className="sdw-card">
                <h3>Evidence</h3>
                <button type="button" className="sdw-btn" onClick={openIdentity}>
                  Identity &amp; registry
                </button>
                <button type="button" className="sdw-btn" onClick={() => openEvidence("Quote & 52-week range evidence", ["quote.", "range."])}>
                  Quote evidence
                </button>
                <button type="button" className="sdw-btn" onClick={() => openEvidence("Technical evidence", ["technicals.", "price_series."])}>
                  Technical evidence
                </button>
              </div>
            </aside>
          </div>
          <p className="sdw-note">
            Chart: TradingView Lightweight Charts™ (Apache-2.0). Indicators computed from this bundle&apos;s visible
            series; warm-up bars feed calculations only and are not plotted.
          </p>
        </>
      )}

      <EvidenceDrawer
        open={drawer !== null}
        title={drawer?.title ?? "Evidence"}
        onClose={() => setDrawer(null)}
      >
        {drawer?.note && <p className="sdw-note">{drawer.note}</p>}
        {drawer?.identity && (
          <div className="sdw-evrow" data-testid="sdw-identity-drawer">
            <h4>Canonical instrument identity</h4>
            <dl>
              <div><dt>Instrument ID</dt><dd><code>{drawer.identity.instrumentId}</code></dd></div>
              <div><dt>ISIN</dt><dd>{drawer.identity.isin ?? "Unavailable — identity unconfirmed"}</dd></div>
              <div><dt>Exchange</dt><dd>{drawer.identity.exchange ?? "—"}</dd></div>
              <div><dt>Exchange symbol</dt><dd>{drawer.identity.exchangeSymbol ?? "—"}</dd></div>
              <div><dt>Identity status</dt><dd>{drawer.identity.status}</dd></div>
              <div><dt>Listed</dt><dd>{drawer.identity.listedOn ?? "—"}</dd></div>
              <div><dt>Source</dt><dd><code>{drawer.identity.source}</code></dd></div>
            </dl>
            {drawer.identity.status === "UNRESOLVED" && (
              <p className="sdw-note">
                No authoritative exchange listing is bound to this symbol yet, so no ISIN is inferred.
                Quotes and charts stay provider-labelled and never borrow another instrument&apos;s identity.
              </p>
            )}
            <p className="sdw-note">
              NSE and BSE listings of one company are distinct instruments. The BSE equity registry is not
              connected in this build — BSE resolution is an explicit unavailable state, never guessed from a
              shared ticker.
            </p>
          </div>
        )}
        {drawer?.records.map((r) => (
          <div key={r.metric_id} className="sdw-evrow">
            <h4>
              {r.metric_id} — {r.status}
            </h4>
            <dl>
              <div><dt>Value</dt><dd>{typeof r.value === "number" ? fmt2(r.value) : (r.value ?? "—")}{r.unit ? ` ${r.unit}` : ""}</dd></div>
              <div><dt>Provenance</dt><dd>{r.source} ({r.provenance})</dd></div>
              <div><dt>Freshness</dt><dd>{r.freshness}</dd></div>
              <div><dt>Value type</dt><dd>{r.valueType}{r.derivation.kind === "DERIVED" ? " · DERIVED" : ""}</dd></div>
              <div><dt>Cadence</dt><dd>{r.cadence === "ok" ? "not applicable (market observation)" : r.cadence}</dd></div>
              <div><dt>Derivation</dt><dd>{r.derivation.lineage ?? "Direct observation"}</dd></div>
              <div><dt>Observation age</dt><dd>{r.observationAge ? `${formatIstDateTime(Date.parse(r.observationAge))} · age at open ${fmtAgeBetween(Date.parse(r.observationAge), drawer.openedAt)}` : "— (no upstream observation time)"}</dd></div>
              <div><dt>Expiry</dt><dd>{r.expiry != null && r.observationAge ? formatIstDateTime(Date.parse(r.observationAge) + r.expiry) : "—"}</dd></div>
            </dl>
            {r.limitations.length > 0 && (
              <ul className="sdw-note">
                {r.limitations.map((l) => (
                  <li key={l}>{l}</li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </EvidenceDrawer>
    </section>
  );
}

// Re-exported for the container's chart wiring (keeps the dynamic-import
// site free of a second timeframe vocabulary).
export { TIMEFRAMES };
export type { Timeframe };
