// License-safe LIVE reference FX: ECB euro foreign exchange reference rates,
// served by Frankfurter (frankfurter.dev, open-source, no API key). DAILY
// REFERENCE rates (ECB ~16:00 CET), NOT tradable quotes — never bid/ask/spread.
// Fail-closed to UNAVAILABLE on any error; no fabricated values (C35/PRR-2.5).
export const ECB_REFERENCE_SOURCE =
  "ECB euro foreign exchange reference rates via Frankfurter (frankfurter.dev)";

export interface EcbReferenceRates {
  status: "LIVE" | "UNAVAILABLE";
  kind: "reference-daily";
  source: string;
  base: string;
  date: string | null;
  rates: Record<string, number>;
  fetchedAt: string;
  reason?: string;
}

export async function fetchEcbReference(
  symbols: string[] = ["INR", "EUR", "GBP", "JPY"],
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 8000,
): Promise<EcbReferenceRates> {
  const fetchedAt = new Date().toISOString();
  const unavailable = (reason: string): EcbReferenceRates => ({
    status: "UNAVAILABLE", kind: "reference-daily", source: ECB_REFERENCE_SOURCE,
    base: "USD", date: null, rates: {}, fetchedAt, reason,
  });
  const url = `https://api.frankfurter.dev/v1/latest?base=USD&symbols=${symbols.join(",")}`;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetchImpl(url, { signal: ctrl.signal, cache: "no-store" });
    clearTimeout(t);
    if (!res.ok) return unavailable(`provider HTTP ${res.status}`);
    const body = (await res.json()) as { base?: string; date?: string; rates?: Record<string, number> };
    if (!body || typeof body !== "object" || !body.rates || typeof body.date !== "string") {
      return unavailable("provider schema unexpected");
    }
    const rates: Record<string, number> = {};
    for (const [k, v] of Object.entries(body.rates)) {
      if (typeof v === "number" && Number.isFinite(v) && v > 0) rates[k] = v;
    }
    if (Object.keys(rates).length === 0) return unavailable("no valid rates");
    return {
      status: "LIVE", kind: "reference-daily", source: ECB_REFERENCE_SOURCE,
      base: body.base ?? "USD", date: body.date, rates, fetchedAt,
    };
  } catch (e) {
    return unavailable(e instanceof Error ? e.message : "fetch failed");
  }
}
