export interface ShellSubTab {
  href: string;
  label: string;
}

/** The Markets section strip — the owner-locked six tabs (token:
 *  pulse-shell-6tab; the locked mockup replaces the legacy 11-entry
 *  strip). Crypto and Forex keep their own routes and APIs (unchanged,
 *  v8.7 §01) — they are no longer top-level pulse tabs; their content
 *  folds into Global/forex pages and /crypto, /forex stay reachable
 *  from the nav. Legacy ?tab= values alias into these six via
 *  lib/pulse/pulseTabs.ts (canonicalPulseTab) — no dead panes. */
export const MARKETS_TABS: ShellSubTab[] = [
  { href: "/pulse?tab=overview", label: "Overview" },
  { href: "/pulse?tab=global", label: "Global" },
  { href: "/pulse?tab=sectors", label: "Sectors" },
  { href: "/pulse?tab=macro", label: "Macro & Brief" },
  { href: "/pulse?tab=deals", label: "Block Deals" },
  { href: "/pulse?tab=evidence", label: "Evidence" },
];

export function subTabsForPath(pathname: string): ShellSubTab[] {
  if (pathname === "/pulse" || pathname.startsWith("/pulse")) {
    return MARKETS_TABS;
  }
  // v8.8 §05: the stock detail is a chart-first workspace with its own
  // anchor navigation — no section tab strip (the former eight look-alike
  // tabs). Legacy ?tab= links still work (StockPageClient scrolls to the
  // matching section).
  if (pathname === "/lab" || pathname.startsWith("/lab")) {
    return [
      { href: "/lab?tab=overview", label: "Overview" },
      { href: "/lab?tab=holdings", label: "Holdings" },
      { href: "/lab?tab=watchlist", label: "Watchlist" },
      { href: "/lab?tab=compare", label: "Compare" },
      { href: "/lab?tab=intelligence", label: "Rishi Intelligence" },
    ];
  }
  if (pathname === "/stocks") {
    return [
      { href: "/stocks", label: "Screener" },
      { href: "/lab?tab=compare", label: "Compare" },
    ];
  }
  // Crypto and Forex sit inside the Markets section: the same strip, so the
  // section's other destinations stay one tap away. Forex pair pages keep
  // their own eight-tab strip (deep pages), reached from /forex below.
  if (pathname === "/crypto" || pathname.startsWith("/crypto")) {
    return MARKETS_TABS;
  }
  if (pathname === "/forex" || pathname === "/forex/rishis") {
    // "Macro Rishis" folded out of the strip (pulse-shell-6tab): the six
    // owner-locked tabs only; /forex/rishis keeps its own route.
    return MARKETS_TABS;
  }
  if (pathname === "/commodities" || pathname.startsWith("/commodities/")) {
    return [{ href: "/commodities", label: "Instruments" }];
  }
  if (pathname === "/bonds" || pathname.startsWith("/bonds/")) {
    return [
      { href: "/bonds", label: "Instruments" },
      { href: "/bonds/screener", label: "Screener" },
    ];
  }
  if (pathname.startsWith("/forex/") && pathname !== "/forex/pairs" && pathname !== "/forex/rishis") {
    const base = pathname.split("?")[0];
    return [
      { href: `${base}?tab=overview`, label: "1. Overview" },
      { href: `${base}?tab=fundamentals`, label: "2. Rates & Fund." },
      { href: `${base}?tab=technicals`, label: "3. Technicals" },
      { href: `${base}?tab=indicators`, label: "4. Indicators" },
      { href: `${base}?tab=wisdom`, label: "5. Macro Wisdom" },
      { href: `${base}?tab=central-bank`, label: "6. Central Bank" },
      { href: `${base}?tab=knowledge`, label: "7. Knowledge Graph" },
      { href: `${base}?tab=bulls-bears`, label: "8. Bulls vs Bears" },
    ];
  }
  return [];
}
