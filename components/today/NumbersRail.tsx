// components/today/NumbersRail.tsx — today-v7-unified-intelligence.
//
// SERVER components for the numbers rail: its head and state legend, the
// mover map, leaders & laggards with the stake-impact column, the DERIVED
// ratios, money prices and "what remains unknown". Everything renders from
// props the page's ISR regeneration already computed — no fetch, no clock,
// no storage. The stake column paints after hydration (the stake is the
// reader's), so the server renders an honest em-dash in every cell.

import Link from "next/link";
import type { MoverRow } from "@/lib/movers/types";
import { moverRowFace } from "@/lib/movers/presentation";
import { signedPct, type ObservedMove } from "@/lib/today/edition";
import { moverMapRows, type DerivedRatio, type UnknownRow } from "@/lib/today/numbers";
import { coverageLine, convictionReadiness, priceBandNote, priceBandRows } from "@/lib/today/v8";
import { candidateSetLabel, dataQualityLabel } from "@/lib/verdicts/presentation";
import type { VerdictsTodayFace } from "@/lib/verdicts/types";
import { tapeQuote } from "@/lib/today/faces";
import { TOP_CRYPTO } from "@/lib/dashboardSymbols";
import { stampOf } from "@/lib/today/edition";
import type { PriceData } from "@/hooks/useLivePrices";

export function RailHead({ stale }: { stale: boolean }) {
  return (
    <>
      <div className="market-column-head">
        <div>
          <span className="eyebrow">THE OTHER HALF OF THE PAGE</span>
          <h2>Numbers, while you read.</h2>
        </div>
        <span className={`tag ${stale ? "tag-stale" : "tag-muted"}`}>{stale ? "STALE SNAPSHOT" : "DELAYED SNAPSHOT"}</span>
        <Link className="jump-link market-pulse-return" href="/pulse?tab=overview">
          Open full Market Pulse →
        </Link>
      </div>
      <div aria-label="Market data states" className="rail-legend" data-rail-legend>
        <span>
          <i></i>OBSERVED
        </span>
        <span className="older">
          <i></i>OLDER PRINT
        </span>
        <span className="derived">
          <i></i>DERIVED
        </span>
        <span className="missing">
          <i></i>UNAVAILABLE
        </span>
      </div>
    </>
  );
}

/** Diverging bars, zero at centre: selected leaders and laggards only —
 *  labelled as such, never as breadth. */
export function MoverMap({ gainers, losers, label }: { gainers: MoverRow[]; losers: MoverRow[]; label: string | null }) {
  const rows = [...moverMapRows(gainers.slice(0, 2).map((r) => ({ symbol: r.symbol, pct: r.changePct }))), ...moverMapRows(losers.slice(0, 2).map((r) => ({ symbol: r.symbol, pct: r.changePct })))];
  return (
    <section aria-label="Selected leaders and laggards" className="mover-map" data-mover-map>
      <span className="eyebrow">SELECTED STOCKS · {label ? `${label.toUpperCase()} SNAPSHOT` : "SNAPSHOT"}</span>
      <h3 className="mover-map-title">The spread beneath the index</h3>
      <p>Zero at centre · selected leaders and laggards only · not full-market breadth</p>
      {rows.length === 0 ? (
        <p className="mute" data-mover-map-empty>
          — No selected-stock move is observed on this render; no bar is drawn.
        </p>
      ) : (
        rows.map((r) => (
          <div className="mover-row" data-mover-row={r.side} key={r.symbol}>
            <span className="mover-name">{r.symbol}</span>
            <span className="mover-track" aria-hidden="true">
              <i className={`mover-bar ${r.side}`} style={{ width: `${r.widthPct}%` }} />
            </span>
            <b className={`mover-val ${r.pct > 0 ? "up" : r.pct < 0 ? "down" : "mute"}`}>{signedPct(r.pct)}</b>
          </div>
        ))
      )}
    </section>
  );
}

function StockTable({ title, rows }: { title: string; rows: MoverRow[] }) {
  return (
    <section className="stock-list">
      <h3 className="stock-list-title">{title}</h3>
      {rows.length === 0 ? (
        <p className="mute" data-stock-list-empty>
          — None observed on this render.
        </p>
      ) : (
        <table className="compact-stock-table">
          <thead>
            <tr>
              <th>Stock / price</th>
              <th>Move</th>
              <th>Stake impact</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const face = moverRowFace(row);
              const symbol = face.href ? <Link className="stock-symbol-link" href={face.href}>{face.symbol}</Link> : <span className="stock-symbol-link">{face.symbol}</span>;
              const m = row.changePct;
              return (
                <tr data-stock-row={face.symbol} key={`${title}-${row.rank}`}>
                  <td>
                    {symbol}
                    <small className="stock-price">
                      {face.priceText} · {face.attribution}
                    </small>
                  </td>
                  <td>
                    <span className={`num ${face.positive === true ? "up" : face.positive === false ? "down" : "mute"}`}>{face.changeText}</span>
                  </td>
                  <td>
                    {/* painted after hydration from the reader's stake; em-dash until then */}
                    <span className="num stake" data-m={m ?? undefined}>
                      —
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

/** The five leading and five lagging selected stocks with the stake-impact
 *  calculator. The stake is the reader's own; the column is arithmetic. */
export function LeadersLaggards({ gainers, losers, label }: { gainers: MoverRow[]; losers: MoverRow[]; label: string | null }) {
  return (
    <section className="rail-card stocks-card" aria-label="Leaders and laggards with stake impact" data-today-leaders>
      <div className="rail-card-head">
        <div>
          <span className="eyebrow">INDIA · STOCK ACTION{label ? ` · ${label.toUpperCase()}` : ""}</span>
          <h3>Leaders &amp; laggards</h3>
        </div>
        <Link className="jump-link" href="/stocks">
          All stocks →
        </Link>
      </div>
      <p className="stake-control">
        <label>
          Your stake per stock, ₹{" "}
          <input className="in" data-stake-input="" id="amt" inputMode="numeric" min="0" type="number" defaultValue="100000" />
        </label>{" "}
        <span className="mute">The last column shows the observed move on that sum — arithmetic, not a forecast.</span>
      </p>
      <div className="stock-lists">
        <StockTable rows={gainers.slice(0, 5)} title="Five leading" />
        <StockTable rows={losers.slice(0, 5)} title="Five lagging" />
      </div>
    </section>
  );
}

/** Cross-asset ratios, labelled DERIVED, each from two observed prices. */
export function DerivedRatios({ ratios }: { ratios: DerivedRatio[] }) {
  return (
    <div className="rt-ratios" data-derived-ratios data-count={ratios.length}>
      <h3 className="rt-ratio-title">What the levels imply</h3>
      {ratios.length === 0 ? (
        <p className="mute">No ratio is derived: a ratio needs both of its prices observed on this render.</p>
      ) : (
        <ul className="rt-ratio-list">
          {ratios.map((r) => (
            <li key={r.label}>
              <span className="tag tag-sim">DERIVED</span> <b className="num">{r.label}</b> = <b className="num">{r.value}</b>
              <small className="mute"> · computed from {r.basis}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Money prices: observed values, else the explicit "not observed" rows.
 *  Yields live in the yield-curve card (loaded separately); this card names
 *  that rather than printing a second copy. */
export function MoneyPrices({ usdInr: face }: { usdInr: { value: string; move: ObservedMove; attribution: string } }) {
  const observed = face.move.pct !== null || face.value !== "—";
  return (
    <section className={`rail-card unavailable-card ${observed ? "rt-observed" : ""}`} aria-label="Money prices">
      <div className="rail-card-head">
        <div>
          <span className="eyebrow">CURRENCY &amp; RATES</span>
          <h3>Money prices</h3>
        </div>
        <span className={`tag ${observed ? "tag-muted" : "tag-stale"}`}>{observed ? "OBSERVED" : "NOT OBSERVED"}</span>
      </div>
      <div className="asset-row">
        <span>USD / INR</span>
        <b className="num">{observed ? face.value : "—"}</b>
        <small>{observed ? `${face.attribution}${face.move.pct !== null ? ` · ${signedPct(face.move.pct)}` : ""}` : "Spot not observed"}</small>
      </div>
      <div className="asset-row">
        <span>US Treasury yields</span>
        <b className="num">→</b>
        <small>See the yield curve card above; it loads its own stored FRED observations</small>
      </div>
      <div className="asset-row">
        <span>India 10Y G-Sec</span>
        <b className="num">—</b>
        <small>Not fetched by this page; the Macro &amp; Brief desk is the source of record</small>
      </div>
      <p className="rail-source-note">No FX or yield inference is made from an absent quote.</p>
    </section>
  );
}

export function WhatRemainsUnknown({ rows, triggers, breadthLoaded }: { rows: UnknownRow[]; triggers: string[]; breadthLoaded: boolean }) {
  const shown = rows.filter((r) => !(breadthLoaded && /breadth/i.test(r.missing)));
  return (
    <section className="rail-card unknown-card" aria-label="What remains unknown">
      <div className="rail-card-head">
        <div>
          <span className="eyebrow">DATA DISCIPLINE</span>
          <h3>What remains unknown</h3>
          <Link className="context-desk-link" href="/pulse?tab=evidence">
            Open corresponding Market Pulse desk →
          </Link>
        </div>
        <span className="tag tag-muted">WITHHELD</span>
      </div>
      <div className="g2 rail-stack">
        <div>
          {/* tabIndex: a scrollable region must be keyboard-reachable (axe scrollable-region-focusable) */}
          <div aria-label="Missing inputs" className="sc" role="region" tabIndex={0}>
            <table className="terminal-table">
              <thead>
                <tr>
                  <th>Missing</th>
                  <th>So we will not say</th>
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 ? (
                  <tr>
                    <td colSpan={2}>Every input this render tracks was observed.</td>
                  </tr>
                ) : (
                  shown.map((r) => (
                    <tr key={r.missing}>
                      <td>{r.missing}</td>
                      <td>{r.wontSay}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h3 className="rt-ratio-title">What would change this page</h3>
          {triggers.length === 0 ? (
            <p className="mute">No observed level yet, so no trigger is derived.</p>
          ) : (
            <ul className="rt-trigger-list">
              {triggers.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <p className="rail-source-note">Unavailable is not zero. A missing observation is not neutral, and no value is interpolated from another market or timestamp.</p>
    </section>
  );
}

/* ── today-v8-integrated-today: the v8 rail additions ─────────────────── */

/** The conviction gate, exactly as the Today row already states it: a
 *  readiness count and the latest eligible verdict — never a ranked list
 *  before CONVICTION_NEEDED eligible candidates exist. Algorithmic opinion,
 *  with its data-quality state beside it. */
export function ConvictionCard({ verdicts }: { verdicts: VerdictsTodayFace | null }) {
  const readiness = convictionReadiness(verdicts?.count ?? 0);
  const latest = verdicts && verdicts.today.length > 0 ? verdicts.today[verdicts.today.length - 1] : null;
  return (
    <section className="rail-card rt-conviction" aria-label="Top conviction stocks" data-today-conviction data-ready={readiness.shown} data-needed={readiness.needed}>
      <div className="rail-card-head">
        <div>
          <span className="eyebrow">SYSTEMATIC RESEARCH</span>
          <h3>Top conviction stocks</h3>
        </div>
        <span className="tag tag-muted" data-conviction-readiness>{readiness.label}</span>
      </div>
      <div className="rt-progress" aria-hidden="true">
        <i style={{ width: `${readiness.pct}%` }}></i>
      </div>
      {latest ? (
        <div className="rt-conviction-feature">
          <div>
            <span className="eyebrow">LATEST ELIGIBLE VERDICT</span>
            <b>{latest.symbol}</b>
            <p>{latest.category} · {dataQualityLabel(latest.dataQuality)}</p>
          </div>
        </div>
      ) : (
        <p className="mute">No eligible verdict has been produced today.</p>
      )}
      {!readiness.complete ? (
        <p className="rt-small mute" data-conviction-gate>
          No conviction ranking is shown until {readiness.needed} eligible candidates exist ({candidateLabel(verdicts)}).
        </p>
      ) : null}
      <p className="rail-source-note">Verdicts are an algorithmic opinion over disclosed inputs, not a recommendation. Forward-return tracking is reported separately.</p>
    </section>
  );
}

function candidateLabel(verdicts: VerdictsTodayFace | null): string {
  if (!verdicts) return "candidate set not loaded on this render";
  try {
    return candidateSetLabel(verdicts);
  } catch {
    return "candidate set not disclosed on this render";
  }
}

/** Wider market: the snapshot's broad movers with their own clocks, the
 *  coverage count, and a price-band caution where a round double-digit move
 *  may be an exchange limit rather than a traded level. */
export function WiderMarket({
  rows,
  observed,
  screened,
  label,
}: {
  rows: MoverRow[];
  observed: number | null;
  screened: number;
  label: string | null;
}) {
  const band = priceBandNote(priceBandRows(rows));
  const coverage = coverageLine(observed, screened);
  return (
    <section className="rail-card rt-wider" aria-label="Wider market stock activity" data-today-wider-market>
      <div className="rail-card-head">
        <div>
          <span className="eyebrow">BEYOND THE BENCHMARK</span>
          <h3>Wider market</h3>
        </div>
        {label ? <span className="tag tag-muted">{label}</span> : null}
      </div>
      {rows.length === 0 ? (
        <p className="mute">No broad-mover rows are observed in this snapshot.</p>
      ) : (
        <div aria-label="Scrollable market data table" className="sc" role="region" tabIndex={0}>
          <table className="terminal-table">
            <thead>
              <tr><th>Stock</th><th>Price ₹</th><th>Move</th><th>Observed IST</th></tr>
            </thead>
            <tbody>
              {rows.slice(0, 5).map((row) => {
                const face = moverRowFace(row);
                const clock = stampOf(row.observedAt);
                return (
                  <tr key={row.symbol}>
                    <td>{face.href ? <Link className="jump-link" href={face.href}>{face.symbol}</Link> : face.symbol}</td>
                    <td className="num">{face.priceText}</td>
                    <td className="num">{face.changeText}</td>
                    <td className="num">{clock ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {coverage ? <p className="mute rt-small">{coverage}</p> : null}
      {band ? <p className="rt-band-note">{band}</p> : null}
    </section>
  );
}

/** Digital assets trade round the clock: the level prints with its clock and
 *  the day change only when the provider supplied one. */
export function DigitalAssets({ prices }: { prices: Record<string, PriceData> | null | undefined }) {
  const rows = TOP_CRYPTO.map((c) => {
    const q = tapeQuote(prices?.[c.symbol] ?? null, true);
    return { symbol: c.symbol, name: c.name, href: `/crypto/${c.symbol}`, q };
  });
  const observed = rows.filter((r) => r.q !== null).length;
  return (
    <section className={`rail-card rt-digital${observed > 0 ? " rt-observed" : ""}`} aria-label="Digital assets" data-today-digital-assets>
      <div className="rail-card-head">
        <div>
          <span className="eyebrow">DIGITAL ASSETS · 24/7</span>
          <h3>Digital assets</h3>
        </div>
        <span className={`tag ${observed > 0 ? "tag-muted" : "tag-stale"}`}>{observed > 0 ? `${observed} OBSERVED` : "NOT OBSERVED"}</span>
      </div>
      <div className="rt-digital-grid">
        {rows.map((r) => (
          <Link key={r.symbol} href={r.href} className="rt-digital-cell" data-digital-asset={r.symbol}>
            <span>{r.symbol}</span>
            <b className="num">{r.q ? r.q.value : "—"}</b>
            <small>{r.q ? `${r.q.changeText ?? "day change unavailable"} · ${r.q.at ?? "time not disclosed"}` : "not observed"}</small>
          </Link>
        ))}
      </div>
      <p className="rail-source-note">A day change appears only when the provider supplied one; an absent change is never shown as zero.</p>
    </section>
  );
}
