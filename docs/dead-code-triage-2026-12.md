# Dead-Code Inventory Triage — audit 2026-12 (Commit 4)

Scope: the zero-importer modules in `dead-code-inventory.json`.
Baseline for this audit: 39 recorded (generated 2026-10-02); a fresh scan
at the start of this commit read 34 — the committed artifact was stale and
five of its entries (`lib/wisdom/graph.ts` and `wisdom-of-day.ts` among
them) no longer exist in the tree.

Decision rule (from the audit direction): classify every zero-importer
module as (a) WIRE into live code or (b) DEPRECATE/remove in a separate
PR. No bulk deletions in this commit.

## (a) Wired into live code in this commit

All six `lib/adapters/*` modules (assetContext, bondAdapter,
commodityAdapter, cryptoAdapter, forexAdapter, stockAdapter):

- `components/terminal/AssetTerminal.tsx` is the new universal asset
  header (per UNIVERSAL_TERMINAL_ARCHITECTURE.md / REFACTOR_TODO.md):
  `asset: UniversalAsset` prop, with a TEMPORARY back-compat `stock`
  overload that routes through `adaptStock()`.
- Every non-equity detail client now builds its `UniversalAsset` through
  its ONE adapter instead of hand-rolling inline shapes:
  `CryptoDetailClient` (adaptCrypto), `CommodityDetailClient`
  (adaptCommodity), `BondDetailClient` (adaptBond), and
  `ForexDetailClient` (adaptForex — replacing the previous `as any`
  partial literal).
- Post-commit inventory: `lib/adapters/*` drops to **0** unused;
  zero-importer count 34 → 28.

`lib/scorers/index.ts` — superseded barrel, DOCUMENTED in place (not
removed): `lib/scoring/` is the sole active engine (33 importers);
individual scorers are imported directly by `lib/scoring/index.ts`,
`lib/consensus/*` and `lib/scorers/rishiScoreV2`. No dynamic or test
import resolves through the barrel (repo-wide grep + the inventory's
importer scan). Removal deferred to the dead-code PR.

## (b) Deprecate/remove candidates — deferred to a separate PR

Track in a follow-up focused deletion PR (Rule 26) with per-module
verification. The current zero-importer list after this commit:

- `lib/consensus/graph.ts`, `lib/consensus/universalKnowledgeGraph.ts`
- `lib/freshness.ts`, `lib/portfolio.ts`, `lib/responsive.ts`
- `lib/stockApi.ts`, `lib/text/sanitizeEncoding.ts`, `lib/theme.tsx`
- `lib/types/bonds.ts`, `lib/types/forex.ts`, `lib/types/portfolio.ts`
- `lib/useTranslation.ts`, `lib/utils/hydration.ts`, `lib/watchlist.ts`
- `lib/wisdom/lens.ts`
- `components/PageWrapper.tsx`, `components/RishiLogo.tsx`
- `components/fno/PayoffChart.tsx`
- `components/shared/PriceChartPanel.tsx`,
  `components/shared/TechnicalIndicatorsPanel.tsx`
- `components/stock/{LensInsights,LensSelector,RishiDialogue,ShareButton}.tsx`
- `hooks/{useHydration,useLivePrice,useSession}.ts`

## Tracking note: `lib/consensus/*` and `lib/wisdom/*` (out of scope here)

The audit direction explicitly keeps `lib/consensus/graph.ts`,
`lib/consensus/universalKnowledgeGraph.ts` and `lib/wisdom/lens.ts` out
of this commit unless a live UI surface already expects them. Verified:
no live surface imports them today (the knowledge-graph tabs use
per-class client-local implementations, and the stock page resolves
parallels through `lib/wisdom/historicalParallels` + `parallels.ts`,
which ARE live). A universal knowledge-graph surface (the
UNIVERSAL_TERMINAL_ARCHITECTURE 'AssetKnowledgeGraph' step) would be the
wiring point — until that surface exists these stay in the (b) list.

`lib/wisdom/graph.ts` and `lib/wisdom/wisdom-of-day.ts` from the old
inventory were already deleted upstream (they do not exist in the tree).
