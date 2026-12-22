# UNIVERSAL TERMINAL REFACTOR TODO

## HIGH PRIORITY

### AssetTerminal.tsx
- RESOLVED 2026-12: the file no longer exists in the tree (deleted earlier;
  only stale docs referenced it). The universal asset surface that remains
  live is `components/terminal/AssetPriceChart.tsx`, fed by the detail
  clients. The adapters are now wired there (see below) instead of into a
  re-created AssetTerminal.
- Original asks (obsolete): Replace Stock interface / stock prop with asset
  prop / move stock assumptions into metadata

### Universal asset adapters (audit 2026-12)
- WIRED into live code: `lib/adapters/{crypto,commodity,bond,forex}Adapter.ts`
  in `CryptoDetailClient`, `CommodityDetailClient`, `BondDetailClient`,
  `ForexDetailClient` (replacing hand-built UniversalAsset literals).
- DEPRECATE/REMOVE in a separate PR: `lib/adapters/stockAdapter.ts` and
  `lib/adapters/assetContext.ts` — no live consumer: nothing in the tree
  renders a Stock through the universal asset surface, and no AI path builds
  asset context from UniversalAsset. Wire them when such a surface returns;
  do not delete speculatively.

### Dead-module classification (G11 inventory, audit 2026-12)
- (a) Wire into live code: adapters above.
- (b) Deprecate/remove in a separate focused PR (Rule 26): `lib/scorers/index.ts`
  (documented in-file as zero-importer), and the consensus/wisdom graph
  modules below. Regenerate `dead-code-inventory.json` with
  `node scripts/deadCodeInventory.mjs` before any deletion.
- TRACKING NOTE (out of scope for the audit-remediation PR): `lib/consensus/*`
  (`graph.ts`, `universalKnowledgeGraph.ts`) and `lib/wisdom/*`
  (`graph.ts`, `lens.ts`, `wisdom-of-day.ts`) have zero importers today. No
  live UI surface expects them yet; wiring or deleting them is its own PR.

### AssetWisdomSidebar.tsx
- Generalize historical parallels
- Add crypto cycles
- Add bond crises
- Add forex carry trades
- Add commodity supercycles

### AssetKnowledgeGraph.tsx
- Remove equity-only assumptions
- Add macro ontology
- Add inflation graphing
- Add monetary cycle graphing

## MEDIUM PRIORITY

### AssetTechnicalIndicators.tsx
- Add asset-aware indicators
- Bond yield analysis
- Forex carry analysis
- Crypto momentum analysis

### AssetPriceChart.tsx
- Add real historical data
- Add candlesticks
- Add macro overlays

## LONG TERM

- Multi-agent debates
- Real-time macro graph
- AI consensus engine
- Voice interface
- Macro simulation engine
