// Diagnostic (token `overlaytimer`): resolve ONE symbol exactly the way
// overlayVerdict does, outside any Next.js context, and print why the engine
// classes the record as it does. Usage: npx tsx <this> SYMBOL
import { fetchFullFundamentals } from "@/lib/liveFundamentals";
import { STOCKS } from "@/data/stocks";
import { resolveStockMetrics, getStockScore } from "@/lib/scoring";

async function main(): Promise<void> {
  const symbol = (process.argv[2] ?? "HDFCBANK").toUpperCase();
  const fund = await fetchFullFundamentals(symbol);
  console.log("fetched:", fund ? { source: fund.source, lastUpdated: fund.lastUpdated, pe: fund.pe, roe: fund.roe, isLive: (fund as { isLive?: boolean }).isLive } : null);
  const seed = STOCKS[symbol];
  const live = fund && fund.source !== "static" ? { ...fund, isLive: true } : null;
  const resolved = live ? resolveStockMetrics(symbol, live) : null;
  console.log("resolved:", resolved ? "yes" : "null (→ seed report)");
  if (resolved) {
    console.log("fields:", Object.fromEntries(Object.entries(resolved.fields).map(([k, f]) => [k, `${f.source}:${f.value}`])));
    const report = getStockScore(resolved);
    console.log("report.dataQuality:", report.dataQuality, "consensus:", report.consensus);
  }
  console.log("seed report:", getStockScore(seed).dataQuality);
}

void main();
