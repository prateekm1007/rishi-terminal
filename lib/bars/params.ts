// lib/bars/params.ts — P3-BARS-REPLAY: the /api/v1/bars query trust boundary (zod).
import { z } from "zod";
import { BARS_ASSETS, BARS_TIMEFRAMES } from "./types";

/** An ISO instant with an explicit offset ("2026-12-29T05:30:00Z", "+05:30"). */
const isoInstant = z
  .string()
  .max(40)
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?(Z|[+-]\d{2}:\d{2})$/)
  .refine((s) => Number.isFinite(Date.parse(s)), "not a calendar instant")
  .transform((s) => Date.parse(s));

export const barsQuerySchema = z
  .object({
    asset: z.enum(BARS_ASSETS),
    symbol: z.string().trim().min(1).max(20),
    tf: z.enum(BARS_TIMEFRAMES).default("10m"),
    from: isoInstant.optional(),
    to: isoInstant.optional(),
  })
  .refine((q) => q.from === undefined || q.to === undefined || q.from < q.to, {
    message: "from must precede to",
  });

export type BarsQuery = z.infer<typeof barsQuerySchema>;
