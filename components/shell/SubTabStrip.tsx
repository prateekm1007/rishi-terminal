"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { subTabsForPath } from "@/lib/shell/subtabs";

function readSearch(): string {
  if (typeof window === "undefined") return "";
  return window.location.search.replace(/^\?/, "");
}

export function SubTabStrip() {
  const pathname = usePathname() ?? "/";
  const tabs = subTabsForPath(pathname);
  // Read the query after mount so this strip can server-render. useSearchParams
  // would suspend the row and shift the page when the fallback (null) swaps in.
  const [search, setSearch] = useState("");
  useEffect(() => {
    const sync = () => setSearch(readSearch());
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, [pathname]);
  if (tabs.length === 0) return null;

  const current = `${pathname}${search ? `?${search}` : ""}`;
  const tabParam = new URLSearchParams(search).get("tab");
  // The tab a section shows when its URL carries no ?tab= — /pulse ALWAYS
  // opens on Overview (founder TRACK A, locked 6-tab design, 2027-01-01:
  // "Clicking top-nav Markets or visiting /pulse with no query param MUST
  // default to tab=overview (never Macro Regime)").
  const defaultTab = pathname === "/pulse" ? "overview" : "overview";

  return (
    <div className="shell-row2">
      <nav className="subtab-strip" aria-label="Section tabs">
        {tabs.map((tab) => {
          const hrefTab = tab.href.includes("?tab=")
            ? new URLSearchParams(tab.href.split("?")[1] ?? "").get("tab")
            : null;
          const active =
            tab.href === pathname ||
            current === tab.href ||
            (hrefTab !== null && tabParam === hrefTab) ||
            // Default tab (no ?tab= in the URL): only a tab of the CURRENT path can
            // be the default — so /forex never lights up the Economy Plus "Overview".
            (!tabParam &&
              hrefTab === defaultTab &&
              tab.href.startsWith(`${pathname}?tab=${defaultTab}`));
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={active ? "is-active" : undefined}
              onClick={() => {
                const q = tab.href.includes("?") ? tab.href.slice(tab.href.indexOf("?") + 1) : "";
                setSearch(q);
              }}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
