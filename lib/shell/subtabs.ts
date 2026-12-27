export interface ShellSubTab {
  href: string;
  label: string;
}

export function subTabsForPath(pathname: string): ShellSubTab[] {
  if (pathname === "/pulse" || pathname.startsWith("/pulse?")) {
    return [
      { href: "/pulse?tab=overview", label: "Overview" },
      { href: "/pulse?tab=macro", label: "Macro Regime" },
      { href: "/pulse?tab=rotation", label: "Sector Rotation" },
      { href: "/pulse?tab=evidence", label: "Evidence" },
      { href: "/pulse?tab=currency", label: "Currency" },
      { href: "/pulse?tab=brief", label: "Daily Brief" },
      { href: "/pulse?tab=breadth", label: "Breadth" },
      { href: "/pulse?tab=blocks", label: "Block Deals" },
      { href: "/pulse/markets", label: "Markets → /pulse/markets" },
    ];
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
  if (pathname === "/crypto" || pathname.startsWith("/crypto/")) {
    return [
      { href: "/crypto", label: "Markets" },
    ];
  }
  if (pathname === "/forex") {
    return [
      { href: "/forex", label: "Pairs" },
      { href: "/forex/rishis", label: "Macro Rishis" },
    ];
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
