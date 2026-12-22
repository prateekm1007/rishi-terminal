# Commit M1 — free-access inventory (classified, pre-deletion)

Generated: 2026-12-22T08:56:40.156Z · commit `dbc5f5836c01a10b22f35cab83b60a06d9c78408` · scanner: `scripts/freeAccessInventory.mjs`

Scan vocabulary (Coder Directions §6): `TIER_CONFIG`, `WisdomTier`, `isPremium`, `isDisciple`, `canAccess`, `canViewStock`, `getRishisVisible`, `getRishisByTier`, `student`, `disciple`, `seeker`, `tierExpiresAt`, `tier_purchased`, `pricing`, `upgrade`, `checkout`, `Razorpay`, `paid`, `premium`.
**568 occurrences across 87 files.** Every matching file is classified below; an unclassified match fails the scanner.

## Summary by category

| Category | Files | Occurrences | Disposition |
|---|---|---|---|
| runtime-entitlement — runtime entitlement - tier gates feature access | 6 | 17 | REMOVE the entitlement condition (M3/M5) — feature stays, gate goes |
| payment-surface — payment purchase surface (UI + HTTP) | 6 | 39 | RETIRE (M4) — /api/payment 410, dead payment UI/code deleted, records/migrations preserved |
| ui-copy — UI copy / navigation touching tiers or pricing | 8 | 40 | UPDATE (M4/M6) — honest copy; no upgrade/plan language remains |
| db-persistence — database persistence / historical payment record (PRESERVED) | 5 | 145 | PRESERVE verbatim (historical DB schema / payment records / evidence) |
| dead-code — unused code carrying tier semantics | 0 | 0 | DELETE (Rule 17) — unused module carrying a tier axis |
| documentation — documentation / configuration / legal copy | 16 | 107 | UPDATE (M6) — stale commercial claims removed, FD-7 resolved; historical reports preserved |
| test — test coverage / tooling | 14 | 93 | UPDATE/DELETE with the code under test; fail-first free-access tests added (M2) |
| legitimate-concept — legitimate non-entitlement concept (display rank, XP level, market terminology, provenance anti-upgrade) | 32 | 127 | KEEP — display rank, XP level, market terminology, provenance anti-upgrade, auth |

## File-by-file classification

### runtime-entitlement — runtime entitlement - tier gates feature access

| File | Matched terms | Note |
|---|---|---|
| `app/api/chat/route.ts` | student×1, disciple×2, seeker×1, paid×1 | persona 403 by tier + tier-keyed DAILY_QUOTA |
| `app/stock/[symbol]/page.tsx` | seeker×1, upgrade×1, paid×1 | RSC embeds only the seeker slice |
| `components/stock/KnowledgeGraphView.tsx` | upgrade×1, paid×2 | comments describe the paid-tier graph upgrade path (logic is prop-driven) |
| `components/stock/RishiGrid.tsx` | upgrade×1 | upgrade banner / lock teasers keyed on tier |
| `components/stock/StockPageClient.tsx` | upgrade×1 | skips verdict upgrade when tier === seeker |
| `lib/auth/session.ts` | student×1, disciple×1, seeker×1, tierExpiresAt×1 | Tier type + resolveTier — DB tier currently drives product policy |

### payment-surface — payment purchase surface (UI + HTTP)

| File | Matched terms | Note |
|---|---|---|
| `app/api/payment/route.ts` | checkout×1, Razorpay×1, paid×1 | Razorpay order create (POST) + client verify (PUT) |
| `app/api/payment/webhook/route.ts` | Razorpay×2 | Razorpay webhook -> grant_tier_for_payment |
| `app/pricing/layout.tsx` | pricing×4 | pricing page metadata mentioning tiers |
| `app/pricing/page.tsx` | student×1, disciple×1, seeker×1, pricing×14, upgrade×2, checkout×3, Razorpay×1, paid×1 | paid-tier storefront with upgrade buttons + Razorpay checkout |
| `next.config.ts` | upgrade×3, checkout×1, Razorpay×1 | CSP allows checkout.razorpay.com / api.razorpay.com origins — obsolete once payments retire |
| `scripts/checkEnv.ts` | Razorpay×1 | env checker referencing RAZORPAY vars |

### ui-copy — UI copy / navigation touching tiers or pricing

| File | Matched terms | Note |
|---|---|---|
| `components/Sidebar.tsx` | pricing×2 | nav link to /pricing — kept (page becomes the free-access notice) |
| `messages/bn.json` | pricing×2, checkout×2, premium×1 | locale copy (same treatment as en.json) |
| `messages/en.json` | pricing×4, upgrade×1, checkout×2, premium×2 | locale copy: pricing/tiers/personaLocked keys (updated), formula premium strings (kept) |
| `messages/gu.json` | pricing×2, checkout×2 | locale copy (same treatment as en.json) |
| `messages/hi.json` | pricing×2, checkout×2, premium×1 | locale copy (same treatment as en.json) |
| `messages/mr.json` | pricing×2, checkout×2, premium×1 | locale copy (same treatment as en.json) |
| `messages/ta.json` | pricing×2, checkout×2, premium×1 | locale copy (same treatment as en.json) |
| `messages/te.json` | pricing×2, checkout×2, premium×1 | locale copy (same treatment as en.json) |

### db-persistence — database persistence / historical payment record (PRESERVED)

| File | Matched terms | Note |
|---|---|---|
| `lib/db/migrations/001_initial_schema.sql` | student×1, disciple×1, seeker×3, tierExpiresAt×1, tier_purchased×1, Razorpay×5, paid×1, premium×1 | users.tier, tier_expires_at, transactions(tier_purchased) — historical schema; PRESERVED (Coder Directions 12) |
| `lib/db/migrations/002_supabase_auth.sql` | seeker×4, tierExpiresAt×5 | handle_new_user trigger defaulting tier — historical; PRESERVED |
| `lib/db/migrations/007_grant_tier_rpc.sql` | student×5, disciple×5, seeker×5, tierExpiresAt×13, tier_purchased×2, upgrade×4, Razorpay×7, paid×7 | grant_tier_for_payment RPC — historical settlement logic; PRESERVED |
| `production-receipt.json` | student×2, disciple×2, seeker×2, pricing×1 | historical deployment receipt (probe output mentions tiers) — superseded by the M12 receipt |
| `production-ugly-path-matrix.json` | student×41, disciple×17, seeker×9 | historical probe evidence — superseded by the M11 matrix |

### documentation — documentation / configuration / legal copy

| File | Matched terms | Note |
|---|---|---|
| `.env.example` | checkout×1, Razorpay×1 | RAZORPAY_* section + CHAT_MODEL default |
| `app/privacy/page.tsx` | Razorpay×1 | privacy copy: subscription/tier/Razorpay statements — updated to reflect the free product + retained historical records |
| `app/terms/page.tsx` | pricing×1, checkout×1, paid×3 | terms section 4 (paid tiers and refunds) — rewritten for the free product; counsel review still FD-14 |
| `CONSTITUTION.md` | pricing×1, paid×5 | governing rules — DO NOT MODIFY (tier mentions are rule evidence) |
| `data/security-master/SOURCES.md` | paid×1 | NSE column documentation (PAID UP VALUE is an exchange field name) |
| `docs/AI_LOOP.md` | upgrade×2 | AI loop doc tier references |
| `docs/archive/AUDIT_FINDINGS_COMPREHENSIVE.md` | disciple×1, pricing×1, paid×1, premium×5 | historical audit report — preserved verbatim (evidence); archived 2026-12-22 |
| `docs/archive/AUDIT_REPORT_20260616_233109.md` | paid×1, premium×2 | historical audit report — preserved verbatim (evidence); archived 2026-12-22, superseded notice added |
| `docs/DATA_SOURCES.md` | Razorpay×1, paid×1 | data-source doc mentioning tiers |
| `docs/FREE_OPEN_DATA_RESEARCH.md` | premium×1 | provider research mention (premium = paid API tier of a vendor) |
| `docs/PAID_CONTENT.md` | student×2, disciple×2, seeker×2, upgrade×1, checkout×1, paid×9 | paid/free matrix — superseded by the free-access decision |
| `docs/PROVENANCE.md` | pricing×1 | pricing field-name mention (data provenance, not commerce) |
| `docs/RELEASE.md` | pricing×3, upgrade×1, Razorpay×2 | release notes mentioning tiers |
| `docs/ROADMAP-STATUS.md` | student×1, disciple×1, seeker×1, pricing×9, upgrade×7, checkout×2, Razorpay×5, paid×8, premium×2 | FD-7 register + tier references |
| `docs/ROADMAP.md` | disciple×1, tierExpiresAt×2, pricing×5, Razorpay×1, paid×6 | task definitions mentioning pricing |
| `README.md` | pricing×1 | pricing mention in overview |

### test — test coverage / tooling

| File | Matched terms | Note |
|---|---|---|
| `scripts/evalChatRunner.ts` | student×1, disciple×1, seeker×1 | eval harness tier field — updated with the quota change |
| `scripts/prodReceipt.mjs` | student×2, disciple×2, seeker×2, pricing×1 | receipt generator tier probes — updated for the M12 receipt |
| `scripts/prodUglyPathMatrix.mjs` | student×4, disciple×3, seeker×7, tierExpiresAt×4 | tier probes — updated for the M11 matrix |
| `test/chat.grounding.l2.test.ts` | upgrade×9 | provenance ANTI-UPGRADE tests (AI concept, not commerce) — kept |
| `test/chat.quota.order.test.ts` | disciple×2 | quota order (tier mention in mocks) — updated |
| `test/chat.route.personaAuth.test.ts` | student×1, disciple×2, seeker×5, tierExpiresAt×1 | persona 403-by-tier contract — replaced by all-personas-for-all-users contract |
| `test/clientBoundary.test.ts` | paid×1 | client-graph boundary incl. premium.ts import rules — updated |
| `test/csp.headers.test.ts` | upgrade×7 | upgrade-insecure-requests CSP tests — kept |
| `test/evalChat.golden.test.ts` | disciple×3, tierExpiresAt×4 | golden-set tier references — updated |
| `test/fixtures/eval-chat/golden.ts` | student×1, disciple×6, seeker×2, upgrade×3 | golden questions tier references — updated |
| `test/persona.registry.test.ts` | getRishisByTier×1, student×1 | registry access-axis expectations — updated |
| `test/rishis.route.test.ts` | student×4, disciple×2, seeker×2, tierExpiresAt×4, upgrade×1 | tier-slice expectations for /api/rishis/[symbol] — updated |
| `test/seo.sitemap.test.ts` | pricing×1 | /pricing sitemap entry — kept (page remains as the free-access notice) |
| `test/setup.ts` | Razorpay×2 | test bootstrap tier references — updated |

### legitimate-concept — legitimate non-entitlement concept (display rank, XP level, market terminology, provenance anti-upgrade)

| File | Matched terms | Note |
|---|---|---|
| `app/sitemap.ts` | pricing×1 | /pricing sitemap entry — kept (route remains as the free-access notice) |
| `components/bonds/BondDetailClient.tsx` | premium×2 | bond premium market term |
| `components/markets/WorldMarketsGrid.tsx` | pricing×1 | pricing-power market commentary |
| `data/economyPlus/macroData.bn.ts` | pricing×6, premium×2 | macro glossary (locale) |
| `data/economyPlus/macroData.mr.ts` | pricing×6, premium×2 | macro glossary (locale) |
| `data/economyPlus/macroData.ta.ts` | pricing×6, premium×2 | macro glossary (locale) |
| `data/economyPlus/macroData.te.ts` | pricing×6, premium×2 | macro glossary (locale) |
| `data/economyPlus/macroData.ts` | pricing×5, premium×2 | macro glossary (pricing power, risk premium) |
| `data/glossary.ts` | pricing×9, paid×3 | glossary definitions (pricing power) |
| `data/news/index.ts` | upgrade×3 | seed news copy (rating upgrades) |
| `data/rishi-portfolios/global-plays.ts` | pricing×6, paid×1, premium×2 | investment thesis copy (pricing power) |
| `data/stocks/index.ts` | paid×1 | comment describing the N1 boundary + Zaggle PREPAID company name |
| `lib/adapters/stockAdapter.ts` | pricing×1 | Core pricing field-group comment |
| `lib/ai/evidence.ts` | upgrade×8 | provenance ANTI-UPGRADE vocabulary — AI provenance concept, not commerce |
| `lib/ai/router.ts` | upgrade×2 | anti-upgrade wording rule in the model contract |
| `lib/ai/schemas.ts` | upgrade×1 | anti-upgrade comment |
| `lib/chat/registry.ts` | student×2, disciple×1, pricing×3, paid×1, premium×1 | rank axis = display (kept); access + fnoAccess axes = entitlement (removed in M3) |
| `lib/chat/registryDisplay.ts` | student×1 | rank strings / formula copy (Listing Premium, PE Premium) / bios (Graham student) |
| `lib/fno/strategyEngine.ts` | premium×5 | options premium = price paid for an option (market term) |
| `lib/gurus/crypto.ts` | paid×1 | comment describing the (now removed) paid-verdict boundary — comment updated in M3 |
| `lib/livePrice.ts` | pricing×1 | live pricing module comment |
| `lib/scorers/bond/buffett.ts` | premium×2 | bond premium valuation term |
| `lib/scorers/commentary.ts` | pricing×2 | valuation commentary (premium = valuation concept) |
| `lib/scorers/commodity/crude.ts` | premium×1 | commodity commentary |
| `lib/scorers/commodity/danielyergin.ts` | pricing×1, premium×1 | energy commentary |
| `lib/scorers/commodity/jimrogers.ts` | pricing×1 | commodity commentary |
| `lib/scorers/config.ts` | pricing×1, premium×1 | pillar weight labels (premium as valuation concept) |
| `lib/scorers/graham.ts` | premium×1 | margin-of-safety commentary |
| `lib/scorers/pillars/moat.ts` | pricing×1, premium×13 | pricing-power pillar (13 mentions — the moat concept) |
| `lib/types/asset.ts` | pricing×1 | Core pricing field-group comment |
| `lib/wisdom/parallels.ts` | pricing×2, paid×1, premium×1 | wisdom parallels copy |
| `scripts/populateSecurityMasterImpl.ts` | paid×1 | NSE PAID UP VALUE exchange column name |

## UNCLASSIFIED (scanner failure)

- `app/api/intelligence/route.ts`: {"upgrade":1}
- `components/screener/IntelligenceDrawer.tsx`: {"upgrade":1}
- `docs/ACCESS_MODEL.md`: {"student":2,"disciple":2,"seeker":2,"pricing":3,"upgrade":2,"Razorpay":1,"paid":3,"premium":3}
- `docs/DR.md`: {"checkout":1}
- `docs/HF_STAGING_MEASUREMENTS.md`: {"paid":1}
- `docs/INTELLIGENCE_INVENTORY.md`: {"upgrade":1,"paid":1}
- `docs/INTELLIGENCE_ROADMAP.md`: {"pricing":2}
- `docs/evidence/commit-m/m5-gate-bite-proof.txt`: {"TIER_CONFIG":1,"seeker":1,"checkout":2,"Razorpay":1,"premium":2}
- `docs/evidence/commit-m/m9-ci-jobs.txt`: {"checkout":6}
- `docs/evidence/commit-m/m9-ci-workflow-runs.json`: {"pricing":1}
- `docs/evidence/commit-m/production-free-access-matrix.json`: {"student":7,"disciple":8,"seeker":10,"pricing":1,"upgrade":2,"checkout":1}
- `docs/evidence/commit-n/n1-failfirst-lab-data.txt`: {"student":23,"disciple":22,"seeker":16,"tierExpiresAt":3,"pricing":1,"upgrade":1,"checkout":1,"Razorpay":1,"paid":1}
- `docs/evidence/commit-n/production-free-access-matrix.json`: {"student":7,"disciple":8,"seeker":10,"pricing":1,"upgrade":2,"checkout":1}
- `docs/evidence/commit-o/deploy-blocker-and-closure-runbook.md`: {"checkout":1}
- `docs/evidence/commit-o/failfirst-o7-route-audit-raw.txt`: {"pricing":1}
- `docs/evidence/commit-o/raw-provider-diagnostics.md`: {"upgrade":1}
- `docs/evidence/round10/ai-latency-battery-r10-baseline.json`: {"pricing":1}
- `docs/evidence/round10/production-receipt-03ef7fe.json`: {"student":2,"disciple":2,"seeker":2,"pricing":1}
- `docs/evidence/round10/r912-registry-production-proof.json`: {"pricing":1}
- `docs/evidence/round11/ai-latency-battery-r10-03-after-7dbe1e8.json`: {"seeker":1}
- `docs/evidence/round11/ai-multitool-composition-probe.json`: {"upgrade":1}
- `docs/evidence/round11/x1-deploy-budget.md`: {"upgrade":1}
- `docs/evidence/round12/feature-depth-audit-round1.md`: {"pricing":1,"upgrade":1}
- `docs/evidence/round12/production-closure-e214b52.md`: {"disciple":1,"checkout":1}
- `docs/evidence/round12/production-receipt-751d5b6.json`: {"student":2,"disciple":2,"seeker":2,"pricing":1}
- `docs/evidence/round12/production-receipt-e214b52.json`: {"student":2,"disciple":2,"seeker":2,"pricing":1}
- `docs/evidence/round12/ugly-path-matrix-e214b52.json`: {"student":8,"disciple":12,"seeker":8}
- `docs/evidence/round12/y1-failfirst-vitest.txt`: {"seeker":2,"upgrade":2,"paid":2}
- `docs/evidence/round14/rate-limit-catchup.md`: {"upgrade":1}
- `docs/evidence/round14/x3-07-portfolio-import.md`: {"pricing":1}
- `docs/evidence/round15/ai-latency-battery-r15-after.json`: {"upgrade":1}
- `docs/evidence/round15/ai-latency-battery-r15-baseline.json`: {"upgrade":1}
- `docs/evidence/round15/ai-latency-battery-r15l-baseline.json`: {"seeker":1}
- `docs/evidence/round15/b7-e6-09-rollback-drill.md`: {"checkout":1}
- `docs/evidence/round15/b7-r4-06-i18n.md`: {"pricing":4}
- `docs/evidence/round16/ai-battery-r16-fresh.json`: {"pricing":1,"upgrade":1}
- `docs/evidence/round18/ai-battery-r18-after.json`: {"seeker":1}
- `docs/evidence/round18/ai-latency-battery-r18-authenticated.json`: {"seeker":1}
- `docs/evidence/round18/e4-scheduler-decision.md`: {"paid":3}
- `docs/evidence/round18/e4-scheduler-diagnostic.md`: {"paid":1}
- `docs/evidence/round23/g7-latency-battery.json`: {"pricing":1,"upgrade":2}
- `docs/evidence/round25/g7-driver1-battery.json`: {"seeker":1}
- `docs/evidence/round25/g7-fastpath-after.json`: {"upgrade":1}
- `docs/evidence/round42/red-d3-output.txt`: {"seeker":1,"upgrade":1,"paid":1}
- `docs/evidence/round44/defect-repro-output.txt`: {"pricing":6}
- `docs/evidence/round44/defect-repro2-output.txt`: {"pricing":2}
- `docs/evidence/round44/int-wp1.md`: {"pricing":5}
- `docs/evidence/round44/red-pricing-claim.txt`: {"pricing":5}
- `docs/evidence/round44/red-rishi-count.txt`: {"pricing":2}
- `docs/evidence/round44/wp1-crawl-RED3.txt`: {"pricing":2}
- `docs/evidence/round45/b1-removal.md`: {"pricing":1}
- `docs/evidence/round45/green-c1-vitest.txt`: {"seeker":21}
- `docs/evidence/round45/red-b1-vitest.txt`: {"seeker":1,"upgrade":1,"paid":1}
- `docs/evidence/round45/red-c1-vitest-full.txt`: {"seeker":21}
- `docs/evidence/round45/red-d3-removal.txt`: {"seeker":1,"upgrade":1,"paid":1}
- `docs/evidence/round46/audit-intake.md`: {"pricing":1}
- `docs/evidence/round46/green-p02-build.txt`: {"pricing":1}
- `docs/evidence/round46/green-p02-vitest.txt`: {"seeker":21}
- `docs/evidence/round46/green-p02b-vitest.txt`: {"seeker":21}
- `docs/evidence/round47/p0-8-license-gate.md`: {"pricing":1}
- `docs/evidence/round47/red-p07-personaattribution-vitest.txt`: {"pricing":7,"upgrade":1,"checkout":1,"paid":2,"premium":2}
- `docs/evidence/round47/red-p08-liveclaims-vitest.txt`: {"pricing":9,"upgrade":1,"checkout":1,"premium":2}
- `docs/evidence/round49/red-resp2-news-unhide.txt`: {"pricing":4}
- `docs/evidence/round50/rules3-rishi-count-wording.md`: {"pricing":3}
- `docs/evidence/round51/red-rishi21-decision.txt`: {"disciple":1,"tierExpiresAt":2,"pricing":2,"Razorpay":1,"paid":6}
- `docs/evidence/round51/red-rishis-formula.txt`: {"premium":4}
- `docs/evidence/round55/r55-batch2-adoption-record.md`: {"upgrade":1}
- `docs/evidence/round56/promptfoo-ci.md`: {"upgrade":3}
- `docs/evidence/round57/nseperm-live-today.md`: {"premium":1}
- `docs/evidence/round9/production-receipt.json`: {"student":2,"disciple":2,"seeker":2,"pricing":1}
- `docs/intelligence/chatContext.md`: {"upgrade":2}
- `docs/intelligence/stockIntelligence.md`: {"upgrade":1}
- `docs/methodology/lynch.md`: {"paid":1}
- `lib/chat/challenge.ts`: {"paid":1}
- `lib/chat/globalSpend.ts`: {"paid":1}
- `lib/i18n/coreNamespaces.ts`: {"pricing":2}
- `lib/intelligence/types.ts`: {"upgrade":2}
- `lib/quoteCache.ts`: {"paid":1}
- `lib/scorers/sectorGate.ts`: {"paid":1}
- `lib/services/rishiMemory.ts`: {"paid":1}
- `lib/wisdom/historicalParallels.ts`: {"pricing":1,"premium":1}
- `messages/pseudo.json`: {"pricing":4,"upgrade":1,"checkout":2,"premium":2}
- `scripts/aiLatencyBattery.mjs`: {"seeker":1}
- `scripts/aiLoopAudit.mjs`: {"Razorpay":1}
- `scripts/ci/account_deletion_invariants.sql`: {"student":1,"tier_purchased":1}
- `scripts/ci/branchCheck.mjs`: {"checkout":1}
- `scripts/drill/rollbackDrill.mjs`: {"checkout":1}
- `scripts/prodFreeAccessMatrix.mjs`: {"student":6,"disciple":7,"seeker":14,"tierExpiresAt":2,"pricing":2,"upgrade":2,"checkout":3,"Razorpay":1}
- `scripts/provenanceAudit.ts`: {"checkout":2}
- `scripts/round44/defectRepro.mjs`: {"pricing":7}
- `scripts/round44/defectRepro2.mjs`: {"pricing":4}
- `scripts/wp1RouteCrawl.mjs`: {"pricing":1}
- `test/anonymous.access.test.ts`: {"upgrade":1}
- `test/copyAudit.zero.test.ts`: {"pricing":15,"checkout":1}
- `test/financialIntent.test.ts`: {"seeker":1}
- `test/freeAccess.contract.test.ts`: {"TIER_CONFIG":1,"student":9,"disciple":10,"seeker":12,"tierExpiresAt":3,"pricing":4,"upgrade":5,"checkout":5,"Razorpay":2,"paid":2}
- `test/liveClaims.zero.test.ts`: {"pricing":6,"checkout":3}
- `test/portfolio.import.test.ts`: {"pricing":1}
- `test/pricingClaim.honesty.test.ts`: {"pricing":9}
- `test/rishiCount.decision.test.ts`: {"pricing":3}
- `test/rishiCount.unification.test.ts`: {"pricing":13}
- `test/session.free.test.ts`: {"student":1,"disciple":3,"seeker":3,"tierExpiresAt":4}
- `test/vercelIgnore.test.ts`: {"checkout":2}
- `test/wp1.routeMetadata.test.ts`: {"pricing":2}
- `test/z1.vercelIgnore.test.ts`: {"checkout":3}
