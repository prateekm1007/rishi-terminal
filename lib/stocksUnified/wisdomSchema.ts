// lib/stocksUnified/wisdomSchema.ts — the strict wire schema for a Rishi
// Wisdom answer (stocks-unified-v9 §5: "strictly validated 5-field JSON").
// Every response is parsed through this before it leaves the route: a reply
// missing any of the five fields, or carrying anything else, is refused.
// Server and tests only (zod never enters a client bundle).
import { z } from "zod";

const cardSchema = z
  .object({
    name: z.string().min(1),
    group: z.enum(["India", "Global"]),
    title: z.string().min(1),
    score: z.number().nullable(),
    answer: z.string().min(1),
    framework: z.string().min(1),
    methodology: z.string().min(1),
    inputs_used: z.string().min(1),
    evidence_cited: z.string().min(1),
    clear_limitations: z.string().min(1),
  })
  .strict();

export const WisdomAnswerSchema = z
  .object({
    mode: z.enum(["single", "council"]),
    instrument_id: z.string().min(1),
    symbol: z.string().min(1),
    speaker: z.string().min(1),
    answer: z.string().min(1),
    framework: z.string().min(1),
    methodology: z.string().min(1),
    inputs_used: z.string().min(1),
    evidence_cited: z.string().min(1),
    clear_limitations: z.string().min(1),
    council_cards: z.array(cardSchema).nullable(),
  })
  .strict();

export type WisdomAnswerWire = z.infer<typeof WisdomAnswerSchema>;
