"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { subTabsForPath } from "@/lib/shell/subtabs";

export function SubTabStrip() {
  const pathname = usePathname() ?? "/";
  const tabs = subTabsForPath(pathname);
  // Read the query after mount so this strip can server-render. useSearchParams
  // would suspend the row and shift the page when the fallback (null) swaps in.
  const [search, setSearch] = useState("");
  useEffect(() => {
    setSearch(window.location.search.replace(/^\?/, ""));
  }, [pathname]);
  if (tabs.length === 0) return null;

  const current = `${pathname}${search ? `?${search}` : ""}`;

  return (
    <div className="shell-row2">
      <nav className="subtab-strip" aria-label="Section tabs">
        {tabs.map((tab) => {
          const active =
            tab.href === pathname ||
            current === tab.href ||
            (tab.href.includes("?tab=") && current.startsWith(tab.href)) ||
            (!search && tab.href === `${pathname}?tab=overview`);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={active ? "is-active" : undefined}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
