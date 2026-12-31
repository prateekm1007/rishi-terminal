"use client";

// components/commodityWorkspace/CommodityAnchorNav.tsx — v8.8.4 Commodity
// instrument research workspace: the scroll-aware anchor strip over the five
// single-scroll sections (Chart · Metrics · Research · Evidence · Research
// Chat). The strip itself is the stock detail's shared component
// (components/stock/detail/AnchorNav — links in the first byte, a lazily
// loaded scroll-spy); only the section list, its label and the legacy `?tab=`
// map are this class's. Composed, never forked.
import { useMemo } from "react";
import { useLanguage } from "@/lib/language";
import { AnchorNav } from "@/components/stock/detail/AnchorNav";
import { COMMODITY_LEGACY_TABS, COMMODITY_WORKSPACE_SECTIONS } from "./sections";

export function CommodityAnchorNav() {
  // `t` changes only when the locale changes (the provider memoises it), so
  // the section list — and with it the scroll-spy's subscription — is stable.
  const { t } = useLanguage();
  const sections = useMemo(
    () => COMMODITY_WORKSPACE_SECTIONS.map((s) => ({ ...s, title: t(`commodityWorkspace.nav.${s.key}`) })),
    [t],
  );
  return (
    <AnchorNav
      sections={sections}
      ariaLabel={t("commodityWorkspace.ariaLabel")}
      legacyTabs={COMMODITY_LEGACY_TABS}
    />
  );
}
