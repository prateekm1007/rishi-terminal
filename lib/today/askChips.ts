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
  /** The first clause of the data-backed hero headline, e.g. "NIFTY 50 ▼ 0.68%". */
  heroClause?: string | null;
  /** USD/INR as displayed, e.g. "93.5670" — null when not observed. */
  usdInrValue?: string | null;
}

const signed = (pct: number) => `${pct > 0 ? "+" : ""}${pct.toFixed(2)}%`;

export function buildAskChips(input: AskChipInput): AskChip[] {
  const chips: AskChip[] = [];
  const pick = input.pick;
  if (pick && typeof pick.symbol === "string" && pick.symbol && typeof pick.changePct === "number") {
    chips.push({
      label: `${pick.symbol} ${signed(pick.changePct)}`,
      question: `Why did ${pick.symbol} move ${signed(pick.changePct)} today?`,
    });
  }
  const clause = input.heroClause?.trim();
  if (clause) {
    chips.push({ label: `Explain: ${clause}`, question: `Explain today's market move: ${clause}. What is driving it?` });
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
