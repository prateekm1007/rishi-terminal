#!/usr/bin/env node
// One-timestamp price comparison for ONE symbol across every surface that
// shows it: the home page (SSR HTML), the stock page's server HTML, the
// hydrated stock page (after the mount fetch) and the price APIs.
//
// Why (owner order 2026-12-31): on production DIXON showed two prices — the
// header and /api/prices/batch said ₹11,446.00 (−5.56 %) while
// /api/stock-detail/DIXON said LTP 12,120 (−1.66 %) with a 30 Dec observation
// time, because the 30 Dec daily bar carried no close and the bundle fell back
// to the previous session's close. This probe prints every surface side by side
// so that class of disagreement is visible in one run.
//
// Usage: node scripts/probe-price-surfaces.mjs <baseUrl> <symbol> [--assert]
//   --assert  exit 1 when the batch price and the stock-detail bundle's LTP
//             differ by more than 0.5 % (a tripwire, not a fix). The verdict
//             says whether the two surfaces were observed at the same market
//             moment: two valid observations from different moments differ by
//             ordinary market movement, and that is a different finding from
//             two surfaces disagreeing about one moment.
// Read-only against the app: GET/POST read endpoints plus one headless page load.
import { chromium } from "playwright";

const args = process.argv.slice(2);
const base = (args[0] ?? "http://localhost:3000").replace(/\/$/, "");
const symbol = (args[1] ?? "DIXON").toUpperCase();
const assert = args.includes("--assert");
const stamp = () => new Date().toISOString();
const out = { symbol, base, startedAt: stamp(), surfaces: {} };

const money = (s) => s.match(/₹\s?[\d,]+(?:\.\d+)?/g) ?? [];

// 1. APIs (read endpoints)
const batch = await fetch(`${base}/api/prices/batch`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbols: [symbol] }) });
out.surfaces.apiBatch = { at: stamp(), http: batch.status, entry: (await batch.json().catch(() => null))?.[symbol] ?? null };
const detail = await fetch(`${base}/api/stock-detail/${symbol}?tf=1Y`);
const detailJson = await detail.json().catch(() => null);
out.surfaces.apiStockDetail = {
  at: stamp(), http: detail.status,
  quote: detailJson?.quote
    ? { ltp: detailJson.quote.ltp, previous_close: detailJson.quote.previous_close, status: detailJson.quote.status, observed_at: detailJson.quote.observed_at, unavailable_reason: detailJson.quote.unavailable_reason ?? null }
    : null,
  lastBarClose: detailJson?.price_series?.close?.at(-1) ?? null,
  lastBarAt: detailJson?.price_series?.timestamps?.at(-1) ?? null,
  seriesStatus: detailJson?.price_series?.status ?? null,
  source: detailJson?.price_series?.source ?? null,
  instrument: detailJson?.instrument ? { company_name: detailJson.instrument.company_name, currency: detailJson.instrument.currency } : null,
};

// 2. Home page SSR HTML: every tile/row mentioning the symbol, with the ₹ amounts near it
const home = await (await fetch(`${base}/`)).text();
const homeHits = [];
for (const m of home.matchAll(new RegExp(symbol, "g"))) {
  const window = home.slice(Math.max(0, m.index - 600), m.index + 900);
  homeHits.push({ at: m.index, amounts: money(window).slice(0, 4), snippet: window.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().slice(0, 220) });
  if (homeHits.length >= 6) break;
}
out.surfaces.homeSsr = { at: stamp(), bytes: home.length, mentions: (home.match(new RegExp(symbol, "g")) ?? []).length, hits: homeHits };

// 3. Stock page server HTML: the price widget region
const stockHtml = await (await fetch(`${base}/stock/${symbol}`)).text();
const text = stockHtml.replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const priceIdx = text.search(/PRICE/i);
out.surfaces.stockServerHtml = {
  at: stamp(), bytes: stockHtml.length,
  priceWidget: priceIdx >= 0 ? text.slice(priceIdx, priceIdx + 260) : null,
  amounts: money(text.slice(0, 6000)).slice(0, 8),
  seedBanner: /Illustrative sample data/i.test(stockHtml),
  ledgerMarker: stockHtml.includes("data-ledger-verdict"),
};

// 4. Hydrated stock page: the price widget after the mount fetch, plus the bundle quote
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const page = await ctx.newPage();
const apiCalls = [];
page.on("response", async (r) => {
  const u = r.url();
  if (u.includes("/api/prices/batch") || u.includes("/api/stock-detail/")) {
    try { apiCalls.push({ url: u.replace(base, ""), at: stamp(), body: JSON.stringify(await r.json()).slice(0, 400) }); } catch { /* non-JSON */ }
  }
});
await page.addInitScript(() => localStorage.setItem("rishi_disclaimer_v2", "accepted"));
await page.goto(`${base}/stock/${symbol}`, { waitUntil: "load", timeout: 90000 });
await page.waitForSelector('.sdw[data-phase="ready"], .sdw[data-phase="unavailable"]', { timeout: 60000 }).catch(() => {});
await page.waitForTimeout(3500);
out.surfaces.stockHydrated = {
  at: stamp(),
  priceTexts: await page.evaluate(() => [...document.querySelectorAll("main")].map((m) => (m.innerText.match(/₹\s?[\d,]+(?:\.\d+)?/g) ?? []).slice(0, 12))),
  workspaceQuote: (await page.locator(".sdw-quotebox").first().innerText().catch(() => null))?.replace(/\s+/g, " "),
  apiCalls,
};
await browser.close();
out.finishedAt = stamp();

// 5. Agreement summary: the batch price against the bundle's LTP, WITH the
//    observation times. The batch entry carries `observedAt` (ISO, the quote
//    cache's observation) and the bundle quote `observed_at` (epoch ms); a
//    verdict that ignores them reads a fresher batch quote against a delayed
//    close as a broken surface (review finding on #699).
const batchEntry = out.surfaces.apiBatch.entry;
const batchPrice = batchEntry?.price ?? null;
const bundleQuote = out.surfaces.apiStockDetail.quote;
const bundleLtp = bundleQuote?.ltp ?? null;
const pct = batchPrice !== null && bundleLtp !== null ? Math.abs((bundleLtp - batchPrice) / batchPrice) * 100 : null;
const toMs = (v) => (typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" && Number.isFinite(Date.parse(v)) ? Date.parse(v) : null);
const batchAt = toMs(batchEntry?.observedAt ?? batchEntry?.lastUpdated);
const bundleAt = toMs(bundleQuote?.observed_at);
const observationGapMin = batchAt !== null && bundleAt !== null ? Math.round(Math.abs(batchAt - bundleAt) / 60_000) : null;
/** Two observations further apart than this are not one market moment (the quote cache lags by minutes, not hours). */
const SAME_MOMENT_WINDOW_MIN = 15;
const verdictOf = (diffPct, gapMin) => {
  if (diffPct === null) return "UNKNOWN (a surface did not answer)";
  if (diffPct <= 0.5) return "AGREE";
  if (gapMin === null) return "DISAGREE (a surface discloses no observation time)";
  return gapMin <= SAME_MOMENT_WINDOW_MIN
    ? `DISAGREE (same market moment: observed ${gapMin} min apart)`
    : `DISAGREE (different observation times: ${gapMin} min apart — the surfaces show two moments, not one)`;
};
out.agreement = {
  batchPrice, bundleLtp, differencePct: pct === null ? null : Number(pct.toFixed(3)),
  batchObservedAt: batchEntry?.observedAt ?? null,
  bundleObservedAt: bundleQuote?.observed_at ?? null,
  observationGapMin,
  verdict: verdictOf(pct, observationGapMin),
};
console.log(JSON.stringify(out, null, 1));
if (assert && out.agreement.verdict !== "AGREE") {
  console.error(`price surfaces ${out.agreement.verdict}: batch ${batchPrice} (${out.agreement.batchObservedAt ?? "no observation time"}) vs stock-detail LTP ${bundleLtp} (${out.agreement.bundleObservedAt ?? "no observation time"}), ${out.agreement.differencePct} %`);
  process.exit(1);
}
