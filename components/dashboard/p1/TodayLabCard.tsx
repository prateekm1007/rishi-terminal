"use client";

import Link from "next/link";
import { useMemo, useSyncExternalStore } from "react";

import { useLivePrices, type PriceData } from "@/hooks/useLivePrices";
import { formatINR, formatSignedINR } from "@/lib/lab/money";
import { PORTFOLIO_STORAGE_KEY, loadPortfolio, type PortfolioHolding } from "@/lib/portfolio/index";
import { summarizeLab } from "@/lib/today/labSummary";

/**
 * "Your Portfolio Lab" — the Today hero's book-first card (v8.7.1 blueprint
 * P0 rule: the Lab's figures stay locked to the user's SAVED holdings).
 * Reads the same localStorage book the Lab reads and prices it with the same
 * live-price hook; every figure comes from the Phase 0 modules (lib/lab).
 * No saved holdings → an honest empty state that links to the Lab; a sample
 * book is never substituted.
 */
const EMPTY: PortfolioHolding[] = [];
let cache: { raw: string | null; holdings: PortfolioHolding[] } | null = null;

function readHoldings(): PortfolioHolding[] {
  if (typeof window === "undefined") return EMPTY;
  const raw = window.localStorage.getItem(PORTFOLIO_STORAGE_KEY);
  if (!cache || cache.raw !== raw) cache = { raw, holdings: raw ? loadPortfolio().holdings : EMPTY };
  return cache.holdings;
}

function subscribeHoldings(listener: () => void) {
  window.addEventListener("storage", listener);
  return () => window.removeEventListener("storage", listener);
}

const serverSnapshot = () => EMPTY;

export function TodayLabCard({ initialPrices = null }: { initialPrices?: Record<string, PriceData> | null }) {
  const holdings = useSyncExternalStore(subscribeHoldings, readHoldings, serverSnapshot);
  const symbols = useMemo(() => holdings.map((h) => h.symbol), [holdings]);
  const { prices } = useLivePrices(symbols, 60000, initialPrices);
  const summary = useMemo(() => summarizeLab({ holdings, prices }), [holdings, prices]);

  if (summary.holdingsCount === 0) {
    return (
      <section className="card v81" data-today-lab-card data-lab-state="empty" aria-label="Your Portfolio Lab" style={{ padding: "12px 16px", minHeight: 96 }}>
        <div className="row" style={{ justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
          <div>
            <div className="lbl">Your Portfolio Lab</div>
            <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
              No holdings saved yet. Add positions in the Lab to see value, holding-period return and the day&apos;s P&amp;L here.
            </div>
          </div>
          <Link href="/lab?tab=holdings" className="btn-ghost">Open Portfolio Lab →</Link>
        </div>
      </section>
    );
  }

  const unpriced = summary.holdingsCount - summary.pricedCount;
  return (
    <section className="card v81" data-today-lab-card data-lab-state={summary.pricedCount > 0 ? "priced" : "unpriced"} aria-label="Your Portfolio Lab" style={{ padding: "12px 16px", minHeight: 96 }}>
      <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 8 }}>
        <div>
          <div className="lbl">Your Portfolio Lab · {summary.holdingsCount} holding{summary.holdingsCount === 1 ? "" : "s"}{summary.topHolding ? ` · ${summary.topHolding.symbol} ${summary.topHolding.weightPct}%` : ""}</div>
          <div className="mono" style={{ fontSize: 24, fontWeight: 800, lineHeight: 1.15, marginTop: 2 }}>
            {summary.valuePaise === null ? "—" : formatINR(summary.valuePaise, 0)}
          </div>
          <div style={{ fontSize: 12.5, marginTop: 3, display: "flex", gap: 10, flexWrap: "wrap" }}>
            <span className={summary.hpr.ratio !== null && summary.hpr.ratio < 0 ? "neg mono" : "pos mono"} style={{ fontWeight: 700 }}>
              {summary.hpr.display} {summary.hpr.ratio === null ? "" : "HPR"}
            </span>
            <span className={summary.dailyPnlPaise !== null && summary.dailyPnlPaise < 0 ? "neg mono" : "pos mono"} style={{ fontWeight: 700 }}>
              {summary.dailyPnlPaise === null ? "—" : formatSignedINR(summary.dailyPnlPaise)} today
            </span>
          </div>
        </div>
        <Link href="/lab?tab=overview" className="btn-ghost">Diagnose →</Link>
      </div>
      <div className="ks" style={{ marginTop: 6 }}>
        {unpriced > 0
          ? `${unpriced} holding${unpriced === 1 ? "" : "s"} without an observed price ${summary.pricedCount === 0 ? "— " : "excluded from the totals; "}nothing is estimated.`
          : "Figures from your saved holdings and observed prices. Holding-period return is not annualised."}
      </div>
    </section>
  );
}
