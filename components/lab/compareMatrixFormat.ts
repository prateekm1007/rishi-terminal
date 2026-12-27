// Pure, dependency-free formatters for the Portfolio Lab Compare matrix.
//
// Extracted from CompareTab so the null-handling rules can be unit-tested
// without a React/DOM environment (vitest runs in `node`).
//
// THE BUG THIS GUARDS (audit 2026-12-27, Task 2): the tension cell used to
// call `e.tension.split(' ')[0]`. After the F007/D1 verdict gate suppresses
// every derived judgement on seed data, `tension` arrives as `null`, so
// `.split` threw `TypeError: Cannot read properties of null` — adding a
// single stock (e.g. TCS) to the arena crashed the Compare tab into its
// error boundary. The same applied to `topBull`/`topBear` once those were
// carried as `null` instead of the literal placeholder string.
//
// Rule (C1 / rule 16): an unobserved value renders "—", never 0 / null /
// NaN / a thrown exception. A suppressed verdict is "not observed", not
// "zero disagreement".

/** The tension words only ("Strong Consensus" -> "Strong"); null -> "—". */
export function tensionWord(tension: string | null | undefined): string {
  if (typeof tension !== 'string' || tension.trim() === '') return '—';
  return tension.split(' ')[0];
}

/** The Rishi surname only ("Warren Buffett" -> "Warren"); null -> "—". */
export function rishiShortName(name: string | null | undefined): string {
  if (typeof name !== 'string' || name.trim() === '') return '—';
  return name.split(' ')[0];
}

/** The spread cell text: an unobserved spread is "—", never 0/null/NaN. */
export function spreadLabel(spread: number | null | undefined): string {
  return typeof spread === 'number' && Number.isFinite(spread) ? String(spread) : '—';
}
