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
    <section className="rail-card stocks-card" aria-label="Leaders and laggards with stake impact">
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
