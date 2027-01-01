import { NextRequest, NextResponse } from "next/server";
import { STOCKS } from "@/data/stocks";
import { CRYPTO_ASSETS } from "@/data/crypto";
import { COMMODITIES } from "@/data/markets";
import { FOREX_PAIRS } from "@/data/forex";
import { BONDS } from "@/data/bonds";
import { INDIAN_INDEXES, GLOBAL_INDEXES } from "@/data/indexes";
import { INDEX_DISPLAY_ALIASES } from "@/lib/registry/validateInput";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// R11-06 (founder directive 11, Rule 14): every search candidate is
// DERIVED from the canonical registries — the same data files the detail
// pages themselves serve. The previous implementation hand-listed
// crypto/commodity/forex arrays that had already drifted from the
// registries (it advertised XRP/DOGE/SHIB and six commodities the
// platform never served, and served zero bonds despite the Category type
// promising them). A second ticker set is a loaded gun (rule 14): any
// registry change used to silently leave dead search links to pages that
// render notFound().
//
// Today v8 §5 (live Chromium audit 2027-01-01, defect A): the universe
// also carried NO indices — "NIFTY" answered "No results found" while the
// homepage rendered NIFTY 50 in the same viewport. The index candidates
// below derive from data/indexes.ts (the canonical index registry) and
// the alias tokens from the ONE canonical alias registry
// (INDEX_DISPLAY_ALIASES in lib/registry/validateInput — no new alias
// map). An index links to the Market Pulse desk that actually renders it;
// indices have no /stock/ page, so a /stock/ URL here would be the exact
// R11-06 dead end the registry derivation exists to prevent.

type Category = "stock" | "crypto" | "commodity" | "forex" | "bond" | "index";

type SearchResult = {
  symbol: string;
  name: string;
  category: Category;
  url: string;
  sector?: string;
};

/**
 * Unlisted subsidiaries that must never surface as tradable stocks in
 * search (audit 2026-12-25): RRVL (Reliance Retail Ventures Ltd) is an
 * unlisted Reliance Industries subsidiary — no NSE/BSE listing exists
 * and no live quote can ever arrive for it, yet it was returned as a
 * stock beside listed names. The seed registry row itself is owned by
 * the universe lanes (#358/#430) and untouched; this exclusion is
 * search-surface only.
 */
const UNLISTED_SEARCH_EXCLUSIONS = new Set(["RRVL"]);

/** The searchable candidates, derived once from the registries. */
const CANDIDATES: Array<{ symbol: string; name: string; category: Category; url: string; sector?: string; aliases?: string[] }> = [
  ...Object.values(STOCKS)
    .filter((s) => !UNLISTED_SEARCH_EXCLUSIONS.has(s.symbol))
    .map((s) => ({
    symbol: s.symbol,
    name: s.name,
    category: "stock" as const,
    url: `/stock/${s.symbol}`,
    sector: s.sector,
  })),
  ...CRYPTO_ASSETS.map((a) => ({
    symbol: a.symbol,
    name: a.name,
    category: "crypto" as const,
    url: `/crypto/${a.symbol}`,
  })),
  ...COMMODITIES.map((c) => ({
    symbol: c.symbol,
    name: c.name,
    category: "commodity" as const,
    url: `/commodities/${c.symbol}`,
  })),
  ...FOREX_PAIRS.map((f) => ({
    symbol: f.symbol,
    name: f.name,
    category: "forex" as const,
    url: `/forex/${f.symbol}`,
  })),
  ...BONDS.map((b) => ({
    symbol: b.symbol,
    name: b.name,
    category: "bond" as const,
    url: `/bonds/${b.symbol}`,
  })),
  // Today v8 §5 defect A: indices join the searchable universe, derived
  // from the canonical index registry (Rule 14 — no second index list).
  // Aliases are the wire-vocabulary spellings from the one canonical
  // alias registry (e.g. NIFTYBANK is quoted as BANK_NIFTY on the wire).
  // The canonical destination is the index's own detail page
  // (/index/[symbol] — served from the same registry and listed in
  // app/sitemap.ts), never a /stock/ dead end.
  ...[...INDIAN_INDEXES, ...GLOBAL_INDEXES].map((idx) => ({
    symbol: idx.symbol,
    name: idx.name,
    category: "index" as const,
    url: `/index/${encodeURIComponent(idx.symbol)}`,
    aliases: Object.prototype.hasOwnProperty.call(INDEX_DISPLAY_ALIASES, idx.symbol)
      ? [INDEX_DISPLAY_ALIASES[idx.symbol as keyof typeof INDEX_DISPLAY_ALIASES]]
      : undefined,
  })),
];

/** Collapses spacing/underscore spellings: "BANK NIFTY" ≡ "BANKNIFTY" ≡ "BANK_NIFTY". */
function collapseSpacing(s: string): string {
  return s.replace(/[\s_]+/g, "");
}

function matchScore(
  sym: string,
  name: string,
  q: string,
  qn: string,
  aliases?: string[],
) {
  const S = sym.toUpperCase();
  const N = name.toUpperCase();
  if (S === q) return 0;
  if (S.startsWith(q)) return 1;
  if (N.includes(q)) return 2;
  // Alias tokens rank exactly like the symbol itself (an alias IS the
  // instrument's other canonical spelling, not a weaker match).
  for (const alias of aliases ?? []) {
    const A = alias.toUpperCase();
    const An = collapseSpacing(A);
    if (A === q || An === qn) return 0;
    if (A.startsWith(q) || An.startsWith(qn)) return 1;
  }
  // Spacing-insensitive name match: "NIFTY 50" must find "Nifty 50".
  if (qn && collapseSpacing(N).includes(qn)) return 2;
  return 9;
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const rawQ = (searchParams.get("q") ?? "").trim();
    if (!rawQ) {
      return NextResponse.json(
        { results: [] as SearchResult[] },
        { headers: { "Cache-Control": "no-store, max-age=0" } }
      );
    }

    const q = rawQ.toUpperCase();
    const qn = collapseSpacing(q);
    const limit = Math.min(Number(searchParams.get("limit") ?? "8") || 8, 15);

    // R11-06: collect every registry match, THEN rank and slice. The old
    // implementation truncated per hand-listed class before sorting, so a
    // few stock name-substrings could crowd out an exact crypto/bond
    // symbol match. With 900+ candidates this is still trivially cheap and
    // exact-symbol matches always win.
    const scored: Array<{ entry: (typeof CANDIDATES)[number]; score: number }> = [];
    for (const entry of CANDIDATES) {
      const score = matchScore(entry.symbol, entry.name, q, qn, entry.aliases);
      if (score !== 9) scored.push({ entry, score });
    }

    scored.sort((a, b) => {
      if (a.score !== b.score) return a.score - b.score;
      // Deterministic tiebreak: registry order is stable (categories in
      // service order, symbols within each registry's own order).
      return 0;
    });

    const results: SearchResult[] = scored.slice(0, limit).map(({ entry }) => ({
      symbol: entry.symbol,
      name: entry.name,
      category: entry.category,
      url: entry.url,
      ...(entry.sector !== undefined ? { sector: entry.sector } : {}),
    }));

    return NextResponse.json(
      { results },
      { headers: { "Cache-Control": "no-store, max-age=0" } }
    );
  } catch (err) {
    console.error("[/api/search] error:", err);
    return NextResponse.json({ results: [] }, { status: 500 });
  }
}
