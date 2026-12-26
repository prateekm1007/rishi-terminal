// W1 (master brief PR-W1): the /stocks whole-dataset query pipeline.
//
// Defect (live audit): search, preset filtering and column sorting ran
// in the browser over the 50-row server page slice — searching TCS
// returned "No stocks found", Buffett Mode returned only page-1 A*
// rows, and PE sorting ordered by a value the cells did not display.
// The pipeline here runs the FULL query (preset -> text search ->
// sector -> sort) over the complete slim universe BEFORE pagination;
// the page slices last. Pure and client-safe (no server-only imports):
// app/stocks/page.tsx re-exports applyStocksQuery for the contract test,
// ScreenerClient imports the href builder and the types, and the custom
// NL-query mode reuses the same pipeline client-side over its result set.
import { SCREENER_PRESETS, applyFilters } from "./presets";
import type { ScreenerPickerRow } from "@/lib/transport/slimWire";

/** Server-sortable columns — the numeric value IS the displayed value
 *  (W1.3/W1.4: canonical slim row field, never an async overlay), plus
 *  lexical SYMBOL. PRICE / 24H render live client quotes and are
 *  deliberately not sortable: a server sort over per-browser quotes
 *  would be incoherent, and over the seed slice it was wrong. */
export type StocksSortKey = "symbol" | "pe" | "roe" | "consensus";
export type StocksSortDir = "asc" | "desc";

export interface StocksQuery {
  /** Free text matched against symbol and name (trimmed, case-insensitive). */
  q?: string;
  /** Exact sector, or "All"/undefined for no sector filter. */
  sector?: string;
  /** SCREENER_PRESETS id; unknown ids are ignored (no preset filter). */
  preset?: string | null;
  sort?: StocksSortKey;
  dir?: StocksSortDir;
}

export const STOCKS_SORT_KEYS: readonly StocksSortKey[] = ["symbol", "pe", "roe", "consensus"];

/** Display slice size (F008): the page renders one 50-row slice;
 *  app/stocks/page.tsx re-exports this as PAGE_SIZE and the client
 *  slices its custom-query mode with the same constant. */
export const STOCKS_PAGE_SIZE = 50;

/** Validate raw transport params into a StocksQuery (invalid -> defaults:
 *  sort=consensus desc, the table's historical default). */
export function normalizeStocksQuery(raw: StocksQuery): Required<StocksQuery> {
  const sort = raw.sort && STOCKS_SORT_KEYS.includes(raw.sort) ? raw.sort : "consensus";
  const dir: StocksSortDir =
    raw.dir === "asc" || raw.dir === "desc"
      ? raw.dir
      : sort === "symbol"
        ? "asc"
        : "desc";
  const preset =
    raw.preset && SCREENER_PRESETS.some((p) => p.id === raw.preset) ? raw.preset : null;
  return {
    q: (raw.q ?? "").trim(),
    sector: raw.sector && raw.sector !== "All" ? raw.sector : "All",
    preset,
    sort,
    dir,
  };
}

/** Run the whole-dataset query: preset -> search -> sector -> sort.
 *  Numeric sorts are strictly numeric over the displayed row field with
 *  null/NaN ALWAYS last (both directions); ties break by symbol so the
 *  order is deterministic across renders (rule 18). */
export function applyStocksQuery(
  rows: readonly ScreenerPickerRow[],
  rawQuery: StocksQuery,
): ScreenerPickerRow[] {
  const query = normalizeStocksQuery(rawQuery);
  let result: ScreenerPickerRow[] = [...rows];

  if (query.preset) {
    const preset = SCREENER_PRESETS.find((p) => p.id === query.preset);
    if (preset) result = applyFilters(result, preset.filters) as ScreenerPickerRow[];
  }

  if (query.q) {
    const q = query.q.toLowerCase();
    result = result.filter(
      (s) => s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q),
    );
  }

  if (query.sector !== "All") {
    result = result.filter((s) => s.sector === query.sector);
  }

  const dirSign = query.dir === "desc" ? -1 : 1;
  result.sort((a, b) => {
    if (query.sort === "symbol") {
      const c = a.symbol.localeCompare(b.symbol);
      return c !== 0 ? dirSign * c : 0;
    }
    const av = a[query.sort];
    const bv = b[query.sort];
    const aMissing = av === null || !Number.isFinite(av);
    const bMissing = bv === null || !Number.isFinite(bv);
    if (aMissing && bMissing) return a.symbol.localeCompare(b.symbol);
    if (aMissing) return 1; // nulls last, both directions (T11)
    if (bMissing) return -1;
    const c = (av as number) - (bv as number);
    return c !== 0 ? dirSign * c : a.symbol.localeCompare(b.symbol);
  });

  return result;
}

/** Canonical /stocks URL for a query state (page omitted on page 1). */
export function stocksHref(query: StocksQuery, page = 1): string {
  const q = normalizeStocksQuery(query);
  const params = new URLSearchParams();
  if (q.q) params.set("q", q.q);
  if (q.sector !== "All") params.set("sector", q.sector);
  if (q.preset) params.set("preset", q.preset);
  // Omit the default sort/dir pair so the bare /stocks URL stays clean.
  if (!(q.sort === "consensus" && q.dir === "desc")) {
    params.set("sort", q.sort);
    params.set("dir", q.dir);
  }
  if (page > 1) params.set("page", String(page));
  const qs = params.toString();
  return qs ? `/stocks?${qs}` : "/stocks";
}

/** Parse Next searchParams (string | string[]) into a validated query + page. */
export function parseStocksParams(
  params: Record<string, string | string[] | undefined>,
): { query: Required<StocksQuery>; page: number } {
  const pick = (key: string): string | undefined => {
    const v = params?.[key];
    const s = Array.isArray(v) ? v[0] : v;
    return typeof s === "string" && s.length > 0 ? s : undefined;
  };
  const rawPage = Number.parseInt(pick("page") ?? "1", 10);
  return {
    query: normalizeStocksQuery({
      q: pick("q"),
      sector: pick("sector"),
      preset: pick("preset"),
      sort: pick("sort") as StocksSortKey | undefined,
      dir: pick("dir") as StocksSortDir | undefined,
    }),
    page: Number.isNaN(rawPage) ? 1 : rawPage,
  };
}
