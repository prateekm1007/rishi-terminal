// components/stock/LedgerVerdictCard.tsx — AUDIT 2026-12-27 (P0): the
// homepage counts verdicts the ledger actually produced ("3 verdicts
// produced today on live fundamentals"), while a stock page whose seed data
// suppresses its own verdict said only "no verdict — illustrative seed
// data". Both statements were true about different sources, which read as a
// contradiction and hid the record the home page counted.
//
// This card renders the symbol's OWN newest produced verdict from the
// permanent ledger (verdicts_produced, migration 036/037 — append-only,
// C22), with the fields the record itself carries: consensus, category,
// data-quality class, engine version, the fundamentals transport that served
// the inputs, its production time (IST) and the IST day it counts under.
//
// Honesty rules (Rules 1/3/16):
//   - every number here is READ from the ledger, never recomputed on the page
//     (a recomputation could disagree with the counted verdict);
//   - an absent field renders "—", never a plausible guess;
//   - the official/unofficial transport is named as recorded, so a verdict
//     built on an unofficial feed cannot read as a licensed one;
//   - it is never presented as advice, and it does not replace the page's own
//     seed-state disclosure.
//
// SERVER component (no 'use client'): zero first-load JS.

import "server-only";

import Link from "next/link";

import type { ProducedVerdict } from "@/lib/verdicts/types";

const IST = "Asia/Kolkata";

function istStamp(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return "—";
  return `${new Intl.DateTimeFormat("en-GB", {
    timeZone: IST,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(t))} IST`;
}

function scoreColor(score: number): string {
  return score >= 75 ? "var(--accent)" : score >= 55 ? "var(--accent)" : "var(--neg-fg)";
}

export function LedgerVerdictCard({ verdict }: { verdict: ProducedVerdict }) {
  const quality =
    verdict.dataQuality === "live"
      ? "live fundamentals"
      : "delayed live fundamentals (undated provider observations)";
  return (
    <section
      data-ledger-verdict
      data-ledger-verdict-symbol={verdict.symbol}
      style={{
        border: "1px solid rgba(212,175,55,0.35)",
        borderRadius: 10,
        padding: "16px 18px",
        marginBottom: 16,
        background: "rgba(212,175,55,0.05)",
      }}
      aria-label={`Ledger verdict for ${verdict.symbol}`}
    >
      <div style={{ fontSize: 9, letterSpacing: 2, color: "var(--text-muted)", textTransform: "uppercase" }}>
        Verdict in the permanent record
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 8, flexWrap: "wrap" }}>
        <span
          data-ledger-verdict-score
          style={{ fontSize: 34, fontWeight: 900, fontFamily: "monospace", color: scoreColor(verdict.consensus) }}
        >
          {verdict.consensus}
        </span>
        <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>{verdict.category}</span>
        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>/100 · heuristic score, not advice</span>
      </div>
      <p style={{ margin: "10px 0 0", fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
        Produced {istStamp(verdict.producedAt)} on {quality} · engine {verdict.engineVersion} · IST day{" "}
        {verdict.istDate} · fundamentals via {verdict.fundamentalsSource ?? "—"}.
      </p>
      <p style={{ margin: "6px 0 0", fontSize: 11.5, color: "var(--text-muted)", lineHeight: 1.7 }}>
        This page&apos;s own metrics are illustrative seed data, so the page does not recompute a verdict from
        them. The number above is what the day&apos;s production run recorded, against the inputs it recorded —
        it is not derived from the placeholder fundamentals shown here, and it is not investment advice. See{" "}
        <Link href="/methodology" style={{ color: "var(--accent)" }}>
          methodology
        </Link>
        .
      </p>
    </section>
  );
}
