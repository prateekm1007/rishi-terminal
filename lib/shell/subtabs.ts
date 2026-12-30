export interface ShellSubTab {
  href: string;
  label: string;
}

/** The Markets section strip (v8.7 §01: Crypto and Forex are Markets
 *  sub-destinations — their routes and APIs are unchanged). */
const MARKETS_TABS: ShellSubTab[] = [
  { href: "/pulse?tab=overview", label: "Overview" },
  { href: "/pulse?tab=macro", label: "Macro Regime" },
  { href: "/pulse?tab=rotation", label: "Sector Rotation" },
  { href: "/pulse?tab=evidence", label: "Evidence" },
  { href: "/pulse?tab=currency", label: "Currency" },
  { href: "/pulse?tab=brief", label: "Daily Brief" },
  { href: "/pulse?tab=breadth", label: "Breadth" },
  { href: "/pulse?tab=blocks", label: "Block Deals" },
  { href: "/pulse/markets", label: "World Markets" },
  { href: "/crypto", label: "Crypto" },
  { href: "/forex", label: "Forex" },
];

export function subTabsForPath(pathname: string): ShellSubTab[] {
  if (pathname === "/pulse" || pathname.startsWith("/pulse")) {
    return MARKETS_TABS;
  }
  if (pathname.startsWith("/stock/")) {
    const base = pathname.split("?")[0];
    return [
      { href: `${base}?tab=overview`, label: "Overview" },
      { href: `${base}?tab=fundamentals`, label: "Fundamentals & Consensus" },
      { href: `${base}?tab=technicals`, label: "Technicals" },
      { href: `${base}?tab=price-action`, label: "Price Action & Indicators" },
      { href: `${base}?tab=wisdom`, label: "Rishi Wisdom" },
      { href: `${base}?tab=chat`, label: "Chat" },
      { href: `${base}?tab=evidence`, label: "Evidence" },
      { href: `${base}?tab=peers`, label: "Peers" },
    ];
  }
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
    return [...MARKETS_TABS, { href: "/forex/rishis", label: "Macro Rishis" }];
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
