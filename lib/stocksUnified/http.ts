// lib/stocksUnified/http.ts — shared request/response plumbing for the
// stocks-unified route handlers (v2 spec §3 + the v9 blueprint: screener
// sliders and filtered medians, CSV export, symbol search, the Wisdom reply).
// Server-only.
//
//   - input gates BEFORE any upstream call: malformed params → 400 (zod), a
//     bare ticker → 400, an unknown canonical id → 404 — all `no-store`
//   - every route carries the repo's persistent per-IP rate limit (fails open)
//   - errors are generic outward, detailed inward (rule 10)
//   - cache headers follow the spec's per-surface horizons (§5.6): an
//     UNAVAILABLE state is never cached (C18)
import "server-only";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rateLimit";
import { SU_SCREENER_MAX_LIMIT, resolveInstrument, type CanonicalInstrument } from "./server";
import { SU_TIMEFRAMES } from "./contract";

export const SU_CACHE_SNIPPET = "public, max-age=0, s-maxage=60, stale-while-revalidate=300";
export const SU_CACHE_SCREENER = "public, max-age=0, s-maxage=60, stale-while-revalidate=300";
export const SU_CACHE_BARS_SHORT = "public, max-age=0, s-maxage=60, stale-while-revalidate=300";
export const SU_CACHE_BARS_5Y = "public, max-age=0, s-maxage=3600, stale-while-revalidate=86400";
export const SU_CACHE_REPLAY = "public, max-age=0, s-maxage=60, stale-while-revalidate=60";
export const SU_NO_STORE = "no-store";

export function sendJson(body: unknown, status: number, cacheControl: string): NextResponse {
  return NextResponse.json(body, { status, headers: { "Cache-Control": cacheControl } });
}

/** Repo-wide per-IP limiter; a refusal is 429 + no-store. */
export async function refuseWhenRateLimited(key: string, limit: number, windowSeconds: number): Promise<NextResponse | null> {
  const rl = await checkRateLimit(key, limit, windowSeconds);
  return rl.allowed ? null : sendJson({ error: "Too many requests" }, 429, SU_NO_STORE);
}

/** Resolve the `[instrumentId]` path segment; a refusal is already a typed response. */
export function instrumentOrRefusal(raw: string): { instrument: CanonicalInstrument } | { response: NextResponse } {
  const r = resolveInstrument(raw);
  if (r.ok) return { instrument: r.instrument };
  console.warn(`[/api/v1/stocks] rejected instrument id (len ${raw.length}): ${r.error}`);
  return { response: sendJson({ error: r.error }, r.status, SU_NO_STORE) };
}

/** Validate query params with a zod schema; a failure is 400 generic, detailed inward. */
export function parseOrRefusal<T>(schema: z.ZodType<T>, input: Record<string, string | string[] | undefined>): { data: T } | { response: NextResponse } {
  const parsed = schema.safeParse(input);
  if (parsed.success) return { data: parsed.data };
  console.warn("[/api/v1/stocks] invalid params:", parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ").slice(0, 300));
  return { response: sendJson({ error: "Invalid parameters" }, 400, SU_NO_STORE) };
}

const page = z.coerce.number().int().min(1).default(1);
const tf = z.enum(SU_TIMEFRAMES);

/** A v9 slider bound: a positive number, or absent/null for "no filter". Anything else is a 400 (the API is strict — C2). */
const bound = z.coerce.number().positive().max(100_000).nullish();

/** `dir` is the v9 name for the direction; `order` keeps the v2 spelling working. */
export const screenerQuerySchema = z
  .object({
    sector: z.string().trim().max(60).default("all"),
    q: z.string().trim().max(80).default(""),
    sort: z.enum(["mktCap", "pe", "roe", "symbol", "consensus"]).default("mktCap"),
    // plain optional enums: in zod 4 `enum.default(x).optional()` returns x even for a supplied value
    order: z.enum(["asc", "desc"]).optional(),
    dir: z.enum(["asc", "desc"]).optional(),
    page,
    limit: z.coerce.number().int().min(1).max(SU_SCREENER_MAX_LIMIT).default(50),
    maxPe: bound,
    minRoe: bound,
    max52: z.coerce.number().positive().max(100).nullish(),
  })
  .transform((d) => ({
    sector: d.sector,
    q: d.q,
    sort: d.sort,
    order: d.dir ?? d.order ?? "desc",
    page: d.page,
    limit: d.limit,
    maxPe: d.maxPe ?? null,
    minRoe: d.minRoe ?? null,
    max52: d.max52 ?? null,
  }));

/** `GET /api/v1/stocks/search?q=` — the Ctrl+K palette's symbol lookup. */
export const searchQuerySchema = z.object({
  q: z.string().trim().min(1).max(40),
  limit: z.coerce.number().int().min(1).max(10).default(8),
});

export const barsQuerySchema = z.object({ tf });

export const replayQuerySchema = z.object({
  interval: z.literal("10m").default("10m"),
  date: z.literal("latest").default("latest"),
});

/** The chat body the dossier posts; the symbol comes from the PATH, never from the client. */
export const chatBodySchema = z.object({
  personaId: z.string().trim().min(1).max(60),
  message: z.string().trim().min(1).max(2000),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), content: z.string().max(4000) })).max(20).optional(),
});

/** The Wisdom request body (v9 §6). The instrument comes from the PATH — the body cannot name another stock. */
export const wisdomBodySchema = z
  .object({
    mode: z.enum(["single", "council"]),
    persona_id: z.string().trim().min(1).max(60).nullish(),
    group: z.enum(["All", "India", "Global"]).default("All"),
    question: z.string().trim().max(400).default(""),
  })
  .strict()
  .transform((b) => ({ mode: b.mode, persona_id: b.persona_id ?? null, group: b.group, question: b.question }));

export function queryObject(url: string): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const [k, v] of new URL(url).searchParams.entries()) {
    const prev = out[k];
    out[k] = prev === undefined ? v : Array.isArray(prev) ? [...prev, v] : [prev, v];
  }
  return out;
}
