/**
 * Prompt chips for the Today hero's Ask Rishi bar (v8.7 §01: "Decision-
 * making home … anchored" on what the page actually observed).
 *
 * Every data-derived chip is built from a value the Today panel already
 * holds — the Stock of the Day pick, the first hero clause, the USD/INR
 * face — and DROPS when that value was not observed. Nothing here invents a
 * symbol, a percentage or a rate (data-integrity rule: no fabricated data).
 * The one chip that needs no observation is the portfolio stress-test.
 */
export interface AskChip {
  /** Short button label. */
  label: string;
  /** The question the Ask Rishi sheet opens with. */
  question: string;
}

export interface AskChipInput {
  /** Stock of the Day pick with a DISCLOSED percent change (null = not disclosed). */
  pick?: { symbol: string; changePct: number | null } | null;
  /** The data-backed hero clauses in order, e.g. ["NIFTY 50 ▼ 0.68%", "Top story: …"]. */
  heroClauses?: readonly string[];
  /** Clauses starting with this prefix are news headlines, not market moves — never a chip. */
  headlinePrefix?: string;
  /** USD/INR as displayed, e.g. "93.5670" — null when not observed. */
  usdInrValue?: string | null;
}

const signed = (pct: number) => `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`;

/** Chip labels stay scannable: 32 characters in total, then an ellipsis. */
const CHIP_LABEL_MAX = 32;
const EXPLAIN_PREFIX = "Explain: ";
function explainLabel(clause: string): string {
  const room = CHIP_LABEL_MAX - EXPLAIN_PREFIX.length;
  return clause.length <= room ? `${EXPLAIN_PREFIX}${clause}` : `${EXPLAIN_PREFIX}${clause.slice(0, room - 1).trimEnd()}…`;
}

export function buildAskChips(input: AskChipInput): AskChip[] {
  const chips: AskChip[] = [];
  const pick = input.pick;
  if (pick && typeof pick.symbol === "string" && pick.symbol && typeof pick.changePct === "number") {
    chips.push({
      label: `${pick.symbol} ${signed(pick.changePct)}`,
      question: `Why did ${pick.symbol} move ${signed(pick.changePct)} today?`,
    });
  }
  const headlinePrefix = input.headlinePrefix ?? "Top story";
  const clause = (input.heroClauses ?? []).map((c) => c.trim()).find((c) => c && !c.startsWith(headlinePrefix));
  if (clause) {
    chips.push({ label: explainLabel(clause), question: `Explain today's market move: ${clause}. What is driving it?` });
  }
  const fx = input.usdInrValue?.trim();
  if (fx) {
    chips.push({ label: `USD/INR ₹${fx}`, question: `How does USD/INR at ₹${fx} affect Indian equities?` });
  }
  chips.push({
    label: "Stress-test my book",
    question: "Stress-test my portfolio and show me its biggest concentration risks.",
  });
  return chips;
}
